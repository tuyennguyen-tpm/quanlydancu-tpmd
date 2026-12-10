import React, { useRef, useState } from 'react';
import ExcelJS from 'exceljs';
import { db } from '../services/db';
import { appCache } from '../services/cache';
import type { Household, Resident } from '../types';
import { showToast } from '../utils/toast';

interface ParsedExcelRow {
  rowKey: string;
  sheetName: string;
  detectedGroup: string;
  excelName: string;
  formattedAddress: string;
  note: string;
}

interface MatchCandidate {
  household: Household;
  headName: string;
  matchedVia: 'head' | 'member';
  matchedMemberName?: string;
}

interface MatchPreviewItem extends ParsedExcelRow {
  status: 'matched' | 'ambiguous' | 'unmatched';
  candidates: MatchCandidate[];
  selectedHouseholdId: string;
}

const normalizeVN = (str: string): string =>
  (str || '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const removeAccentsVN = (str: string): string =>
  normalizeVN(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');

const PLACEHOLDER_NAMES = new Set([
  'chờ', 'cho', 'trống', 'trong', 'đất trống', 'dat trong',
  'đất dự phòng', 'chưa có', 'chua co', 'k', '-', '—'
]);

const cellToText = (val: any): string => {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') {
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((rt: any) => rt.text || '').join('').trim();
    }
    if ('result' in val && val.result !== undefined) return String(val.result).trim();
    if ('text' in val && val.text !== undefined) return String(val.text).trim();
  }
  return String(val).trim();
};

const buildFormattedAddress = (
  houseNum: string,
  ngach: string,
  ngo: string,
  street: string
): string => {
  const parts: string[] = [];
  const hClean = houseNum.trim();
  const ngachClean = ngach.trim();
  const ngoClean = ngo.trim();
  const streetClean = street.trim();

  if (hClean) {
    parts.push(/^số\b/i.test(hClean) ? hClean : `Số ${hClean}`);
  }
  if (ngachClean) {
    parts.push(/^ngách\b/i.test(ngachClean) ? ngachClean : `Ngách ${ngachClean}`);
  }
  if (ngoClean) {
    parts.push(/^ngõ\b/i.test(ngoClean) ? ngoClean : `Ngõ ${ngoClean}`);
  }
  if (streetClean) {
    parts.push(streetClean);
  }
  return parts.join(', ');
};

const extractGroupLabel = (text: string): string => {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const match = clean.match(/(tổ\s+(?:việt\s+trung|\d+[a-z]?))/i);
  if (match) return match[1].replace(/\s+/g, ' ').trim();
  return '';
};

interface HouseholdAddressImporterProps {
  compactTrigger?: boolean;
  onDone?: () => void;
}

export const HouseholdAddressImporter: React.FC<HouseholdAddressImporterProps> = ({
  compactTrigger = false,
  onDone,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [previewItems, setPreviewItems] = useState<MatchPreviewItem[] | null>(null);
  const [previewTab, setPreviewTab] = useState<'matched' | 'ambiguous' | 'unmatched'>('matched');
  const [fileName, setFileName] = useState('');
  const [householdsCache, setHouseholdsCache] = useState<Household[]>([]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    try {
      setIsParsing(true);
      setFileName(file.name);

      const [households, residents] = await Promise.all([
        db.getHouseholds(true),
        db.getResidents(true),
      ]);
      const activeHouseholds = households.filter((h) => h.status !== 'moved_out');
      setHouseholdsCache(activeHouseholds);

      // Build lookup maps for households & residents
      const resById = new Map<string, Resident>();
      const membersByHh = new Map<string, Resident[]>();
      residents.forEach((r) => {
        resById.set(r.id, r);
        if (!membersByHh.has(r.household_id)) membersByHh.set(r.household_id, []);
        membersByHh.get(r.household_id)!.push(r);
      });

      const headInfoByHh = new Map<string, { name: string; norm: string; noAccent: string }>();
      activeHouseholds.forEach((h) => {
        const members = membersByHh.get(h.id) || [];
        const head =
          (h.head_of_household_id ? resById.get(h.head_of_household_id) : undefined) ||
          members.find((m) => m.is_head);
        const name = head?.full_name || '';
        headInfoByHh.set(h.id, {
          name,
          norm: normalizeVN(name),
          noAccent: removeAccentsVN(name),
        });
      });

      // Parse Excel workbook (supports all sheets)
      const workbook = new ExcelJS.Workbook();
      const buffer = await file.arrayBuffer();
      await workbook.xlsx.load(buffer);

      const parsedRows: ParsedExcelRow[] = [];

      workbook.eachSheet((ws) => {
        let currentGroup = extractGroupLabel(ws.name);
        let colName = -1;
        let colHouseNum = -1;
        let colNgach = -1;
        let colNgo = -1;
        let colStreet = -1;
        let colNote = -1;

        ws.eachRow((row, rowNumber) => {
          const cells: string[] = [''];
          for (let c = 1; c <= Math.max(row.cellCount, 12); c++) {
            cells[c] = cellToText(row.getCell(c).value);
          }

          const rowJoined = cells.filter(Boolean).join(' ').trim();
          if (!rowJoined) return;

          // Detect section banner like "TỔ 7" or "TỔ VIỆT TRUNG"
          if (cells.filter(Boolean).length <= 2) {
            const g = extractGroupLabel(rowJoined);
            if (g) {
              currentGroup = g;
              return;
            }
          }

          // Detect header row (contains Hộ / Họ và tên AND Số nhà / Đường)
          const lowerCells = cells.map((t) => normalizeVN(t || ''));
          const foundNameCol = lowerCells.findIndex(
            (t) => t === 'hộ' || t === 'chủ hộ' || (t || '').includes('họ và tên') || (t || '').includes('họ tên') || t === 'tên chủ hộ'
          );
          const foundHouseCol = lowerCells.findIndex((t) => (t || '').includes('số nhà'));
          const foundStreetCol = lowerCells.findIndex((t) => t === 'đường' || (t || '').includes('tên đường'));

          if (foundNameCol > 0 && (foundHouseCol > 0 || foundStreetCol > 0)) {
            colName = foundNameCol;
            colHouseNum = foundHouseCol;
            colNgach = lowerCells.findIndex((t) => t === 'ngách' || (t || '').includes('ngách'));
            colNgo = lowerCells.findIndex((t) => t === 'ngõ' || (t || '').includes('ngõ'));
            colStreet = foundStreetCol;
            colNote = lowerCells.findIndex((t) => (t || '').includes('ghi chú'));
            return;
          }

          if (colName <= 0) return;

          const excelName = (cells[colName] || '').trim();
          if (!excelName || PLACEHOLDER_NAMES.has(normalizeVN(excelName))) return;

          const formattedAddress = buildFormattedAddress(
            colHouseNum > 0 ? cells[colHouseNum] || '' : '',
            colNgach > 0 ? cells[colNgach] || '' : '',
            colNgo > 0 ? cells[colNgo] || '' : '',
            colStreet > 0 ? cells[colStreet] || '' : ''
          );
          if (!formattedAddress) return;

          parsedRows.push({
            rowKey: `${ws.name}-${rowNumber}`,
            sheetName: ws.name,
            detectedGroup: currentGroup,
            excelName,
            formattedAddress,
            note: colNote > 0 ? cells[colNote] || '' : '',
          });
        });
      });

      if (parsedRows.length === 0) {
        showToast(
          'Không tìm thấy dòng dữ liệu địa chỉ nào (cần có cột "Hộ" / "Họ và tên" và cột "Số nhà" / "Đường").',
          'warning'
        );
        return;
      }

      // Smart matching: 1) Head name in same Tổ -> 2) Head name anywhere -> 3) Member name in same Tổ -> 4) Member name anywhere
      const groupMatches = (hhGroup: string | undefined, detectedGroup: string): boolean => {
        if (!detectedGroup) return true;
        const a = removeAccentsVN(hhGroup || '');
        const b = removeAccentsVN(detectedGroup);
        if (!a || !b) return false;
        return a === b || a.includes(b) || b.includes(a);
      };

      const matchedList: MatchPreviewItem[] = parsedRows.map((row) => {
        const qNorm = normalizeVN(row.excelName);
        const qNoAcc = removeAccentsVN(row.excelName);

        const findHeadMatches = (restrictGroup: boolean): MatchCandidate[] => {
          const exact: MatchCandidate[] = [];
          const loose: MatchCandidate[] = [];
          for (const h of activeHouseholds) {
            if (restrictGroup && row.detectedGroup && !groupMatches(h.self_management_group, row.detectedGroup)) {
              continue;
            }
            const info = headInfoByHh.get(h.id);
            if (!info || !info.norm) continue;
            if (info.norm === qNorm) {
              exact.push({ household: h, headName: info.name, matchedVia: 'head' });
            } else if (info.noAccent === qNoAcc) {
              loose.push({ household: h, headName: info.name, matchedVia: 'head' });
            }
          }
          return exact.length > 0 ? exact : loose;
        };

        const findMemberMatches = (restrictGroup: boolean): MatchCandidate[] => {
          const found: MatchCandidate[] = [];
          const seenHh = new Set<string>();
          for (const h of activeHouseholds) {
            if (restrictGroup && row.detectedGroup && !groupMatches(h.self_management_group, row.detectedGroup)) {
              continue;
            }
            const members = membersByHh.get(h.id) || [];
            const matchMember = members.find(
              (m) =>
                m.status !== 'deceased' &&
                m.status !== 'moved_out' &&
                (normalizeVN(m.full_name) === qNorm || removeAccentsVN(m.full_name) === qNoAcc)
            );
            if (matchMember && !seenHh.has(h.id)) {
              seenHh.add(h.id);
              const info = headInfoByHh.get(h.id);
              found.push({
                household: h,
                headName: info?.name || matchMember.full_name,
                matchedVia: 'member',
                matchedMemberName: matchMember.full_name,
              });
            }
          }
          return found;
        };

        let candidates: MatchCandidate[] = [];
        if (row.detectedGroup) candidates = findHeadMatches(true);
        if (candidates.length === 0) candidates = findHeadMatches(false);
        if (candidates.length === 0 && row.detectedGroup) candidates = findMemberMatches(true);
        if (candidates.length === 0) candidates = findMemberMatches(false);

        if (candidates.length === 1) {
          return {
            ...row,
            status: 'matched',
            candidates,
            selectedHouseholdId: candidates[0].household.id,
          };
        }
        if (candidates.length > 1) {
          return {
            ...row,
            status: 'ambiguous',
            candidates,
            selectedHouseholdId: '',
          };
        }
        return {
          ...row,
          status: 'unmatched',
          candidates: [],
          selectedHouseholdId: '',
        };
      });

      setPreviewItems(matchedList);
      setPreviewTab('matched');
    } catch (err: any) {
      console.error('[HouseholdAddressImporter] Parse error:', err);
      showToast(err?.message || 'Lỗi khi đọc file Excel địa chỉ.', 'danger');
    } finally {
      setIsParsing(false);
    }
  };

  const handleConfirmApply = async () => {
    if (!previewItems) return;
    const toApply = previewItems.filter((item) => item.selectedHouseholdId);
    if (toApply.length === 0) {
      showToast('Chưa có hộ nào được chọn để cập nhật.', 'warning');
      return;
    }

    try {
      setIsSaving(true);
      const hhMap = new Map(householdsCache.map((h) => [h.id, h]));
      const updatedMap = new Map<string, Household>();

      toApply.forEach((item) => {
        const orig = hhMap.get(item.selectedHouseholdId);
        if (!orig) return;
        updatedMap.set(orig.id, {
          ...orig,
          address: item.formattedAddress,
          self_management_group: orig.self_management_group || item.detectedGroup || undefined,
        });
      });

      const updatedList = Array.from(updatedMap.values());
      await db.saveHouseholdsBulk(updatedList);
      await appCache.invalidate('households');
      window.dispatchEvent(new CustomEvent('db-changed', { detail: { table: 'households' } }));

      showToast(`✅ Đã cập nhật địa chỉ thành công cho ${updatedList.length} hộ gia đình!`, 'success');
      setPreviewItems(null);
      onDone?.();
    } catch (err: any) {
      console.error('[HouseholdAddressImporter] Save error:', err);
      showToast(err?.message || 'Lỗi khi lưu địa chỉ hộ gia đình.', 'danger');
    } finally {
      setIsSaving(false);
    }
  };

  const matchedCount = previewItems ? previewItems.filter((i) => i.status === 'matched').length : 0;
  const ambiguousCount = previewItems ? previewItems.filter((i) => i.status === 'ambiguous').length : 0;
  const unmatchedCount = previewItems ? previewItems.filter((i) => i.status === 'unmatched').length : 0;
  const selectedTotal = previewItems ? previewItems.filter((i) => i.selectedHouseholdId).length : 0;

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls"
        onChange={handleFileChange}
        style={{ display: 'none' }}
      />

      {compactTrigger ? (
        <button
          type="button"
          disabled={isParsing}
          onClick={() => fileInputRef.current?.click()}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            height: '36px',
            padding: '0 12px',
            borderRadius: '9px',
            border: '1.5px solid #bae6fd',
            backgroundColor: '#f0f9ff',
            color: '#0369a1',
            fontWeight: 700,
            fontSize: '0.82rem',
            cursor: isParsing ? 'wait' : 'pointer',
            whiteSpace: 'nowrap',
          }}
          title="Nhập tự động Số nhà, Ngách, Ngõ, Đường từ file Excel vào đúng hộ khẩu"
        >
          <span>{isParsing ? '⏳ Đang đọc...' : '📍 Nhập địa chỉ Excel'}</span>
        </button>
      ) : (
        <div
          style={{
            marginTop: '16px',
            padding: '14px 16px',
            borderRadius: '12px',
            background: '#ecfeff',
            border: '1.5px solid #a5f3fc',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ flex: '1 1 240px' }}>
            <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#0e7490' }}>
              📍 Tích hợp Địa chỉ (Số nhà, Ngách, Ngõ, Đường) từ file Excel
            </div>
            <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: '2px', lineHeight: 1.45 }}>
              Tự động đọc các cột <strong>Hộ / Số nhà / Ngách / Ngõ / Đường</strong> (hỗ trợ nhiều sheet theo từng Tổ), khớp vào đúng hộ gia đình và cho xem trước trước khi lưu.
            </div>
          </div>
          <button
            type="button"
            disabled={isParsing}
            onClick={() => fileInputRef.current?.click()}
            style={{
              padding: '8px 14px',
              borderRadius: '8px',
              border: 'none',
              background: isParsing ? '#94a3b8' : '#0891b2',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: '0.8rem',
              cursor: isParsing ? 'wait' : 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {isParsing ? '⏳ Đang đọc Excel...' : '📤 Chọn file Excel địa chỉ'}
          </button>
        </div>
      )}

      {/* Modal xem trước kết quả khớp địa chỉ trước khi lưu */}
      {previewItems && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2000,
            padding: '14px',
          }}
          onClick={() => !isSaving && setPreviewItems(null)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              width: '100%',
              maxWidth: '780px',
              maxHeight: '88vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                  📍 Xem trước kết quả ghép địa chỉ hộ khẩu
                </h3>
                <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '2px' }}>
                  File: <strong>{fileName}</strong> • Đọc được <strong>{previewItems.length}</strong> dòng có tên & địa chỉ hợp lệ
                </div>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setPreviewItems(null)}
                style={{ background: 'none', border: 'none', fontSize: '1.2rem', cursor: 'pointer', color: '#64748b' }}
              >
                ✕
              </button>
            </div>

            {/* Summary Tabs */}
            <div style={{ display: 'flex', gap: '8px', padding: '10px 18px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setPreviewTab('matched')}
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  border: previewTab === 'matched' ? '1.5px solid #16a34a' : '1px solid #cbd5e1',
                  background: previewTab === 'matched' ? '#f0fdf4' : '#fff',
                  color: '#15803d',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                ✅ Khớp chính xác ({matchedCount})
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('ambiguous')}
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  border: previewTab === 'ambiguous' ? '1.5px solid #d97706' : '1px solid #cbd5e1',
                  background: previewTab === 'ambiguous' ? '#fffbeb' : '#fff',
                  color: '#b45309',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                ⚠️ Trùng tên cần chọn ({ambiguousCount})
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('unmatched')}
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  border: previewTab === 'unmatched' ? '1.5px solid #dc2626' : '1px solid #cbd5e1',
                  background: previewTab === 'unmatched' ? '#fef2f2' : '#fff',
                  color: '#b91c1c',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                ❌ Chưa tìm thấy ({unmatchedCount})
              </button>
            </div>

            {/* Body list */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '12px 18px' }}>
              {previewItems.filter((i) => i.status === previewTab).length === 0 ? (
                <div style={{ padding: '28px', textAlign: 'center', color: '#64748b', fontSize: '0.88rem' }}>
                  Không có dòng nào trong mục này.
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem' }}>
                  <thead>
                    <tr style={{ background: '#f1f5f9', textAlign: 'left' }}>
                      <th style={{ padding: '8px 10px' }}>Tên trong Excel</th>
                      <th style={{ padding: '8px 10px' }}>Địa chỉ sẽ ghép</th>
                      <th style={{ padding: '8px 10px' }}>Hộ khẩu khớp trong phần mềm</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewItems
                      .filter((i) => i.status === previewTab)
                      .map((item) => (
                        <tr key={item.rowKey} style={{ borderBottom: '1px solid #e2e8f0' }}>
                          <td style={{ padding: '8px 10px' }}>
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>{item.excelName}</div>
                            {item.detectedGroup && (
                              <div style={{ fontSize: '0.73rem', color: '#64748b' }}>{item.detectedGroup}</div>
                            )}
                          </td>
                          <td style={{ padding: '8px 10px', fontWeight: 600, color: '#0369a1' }}>
                            {item.formattedAddress}
                          </td>
                          <td style={{ padding: '8px 10px' }}>
                            {item.status === 'matched' && item.candidates[0] && (
                              <div>
                                <div style={{ fontWeight: 700, color: '#15803d' }}>
                                  {item.candidates[0].household.household_number} • {item.candidates[0].headName}
                                </div>
                                <div style={{ fontSize: '0.73rem', color: '#64748b' }}>
                                  {item.candidates[0].household.self_management_group || '—'}
                                  {item.candidates[0].matchedVia === 'member'
                                    ? ` (khớp qua thành viên: ${item.candidates[0].matchedMemberName})`
                                    : ''}
                                </div>
                              </div>
                            )}
                            {item.status === 'ambiguous' && (
                              <select
                                value={item.selectedHouseholdId}
                                onChange={(e) => {
                                  const nextId = e.target.value;
                                  setPreviewItems((prev) =>
                                    prev
                                      ? prev.map((x) =>
                                          x.rowKey === item.rowKey ? { ...x, selectedHouseholdId: nextId } : x
                                        )
                                      : prev
                                  );
                                }}
                                style={{
                                  width: '100%',
                                  padding: '5px 8px',
                                  borderRadius: '6px',
                                  border: '1px solid #f59e0b',
                                  fontSize: '0.8rem',
                                }}
                              >
                                <option value="">-- Bỏ qua (chưa chọn) --</option>
                                {item.candidates.map((c) => (
                                  <option key={c.household.id} value={c.household.id}>
                                    {c.household.household_number} - {c.headName} ({c.household.self_management_group || 'Chưa rõ tổ'})
                                  </option>
                                ))}
                              </select>
                            )}
                            {item.status === 'unmatched' && (
                              <span style={{ color: '#dc2626', fontSize: '0.78rem' }}>
                                Không có chủ hộ/thành viên trùng tên trong hệ thống
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Footer */}
            <div style={{ padding: '12px 18px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <div style={{ fontSize: '0.82rem', color: '#334155' }}>
                Sẽ cập nhật địa chỉ cho <strong style={{ color: '#15803d', fontSize: '0.95rem' }}>{selectedTotal}</strong> hộ gia đình (không làm mất dữ liệu cũ).
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setPreviewItems(null)}
                  style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer' }}
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={isSaving || selectedTotal === 0}
                  onClick={handleConfirmApply}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '8px',
                    border: 'none',
                    background: isSaving || selectedTotal === 0 ? '#94a3b8' : '#16a34a',
                    color: '#fff',
                    fontWeight: 700,
                    cursor: isSaving || selectedTotal === 0 ? 'not-allowed' : 'pointer',
                  }}
                >
                  {isSaving ? '⏳ Đang cập nhật...' : `✅ Xác nhận cập nhật ${selectedTotal} hộ`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
