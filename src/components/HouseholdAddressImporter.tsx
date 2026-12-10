import React, { useEffect, useMemo, useRef, useState } from 'react';
import ExcelJS from 'exceljs';
import { db } from '../services/db';
import { appCache } from '../services/cache';
import type { Household, Resident } from '../types';
import { showToast } from '../utils/toast';
import { DEFAULT_ADMIN_ADDRESS, combineFullAddress, hasStreetAddress, splitFullAddress } from '../utils/addressUtils';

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
  sameGroup: boolean;
}

interface MatchPreviewItem extends ParsedExcelRow {
  status: 'matched' | 'ambiguous' | 'unmatched';
  ambiguousReason?: string;
  candidates: MatchCandidate[];
  selectedHouseholdId: string;
  checked: boolean;
}

interface AddressBackupRecord {
  id: string;
  household_number: string;
  oldAddress: string;
  newAddress: string;
}

interface AddressImportBackup {
  timestamp: string;
  fileName: string;
  records: AddressBackupRecord[];
}

const BACKUP_STORAGE_KEY = 'tdp_address_import_last_backup_v1';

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

const stripParenthetical = (str: string): string =>
  (str || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const PLACEHOLDER_EXACT = new Set([
  'chờ', 'cho', 'trống', 'trong', 'đất trống', 'dat trong',
  'đất dự phòng', 'dat du phong', 'chưa có', 'chua co', 'k', '-', '—',
  'tổng', 'tong', 'tổng cộng', 'tong cong', 'cộng', 'cong', 'ghi chú', 'ghi chu',
]);

const SUMMARY_OR_LANDMARK_PREFIXES = [
  'so cho', 'bien gan', 'so bien', 'so duong', 'so ngo', 'so ngach', 'cot bien',
  'tong so', 'tong cong',
  'nha vh', 'nha van hoa', 'nha tho', 'nho tho', 'chua ', 'cho ',
  'truong tieu hoc', 'truong mam non', 'truong thcs', 'truong thpt', 'co so mam non',
  'tram y te', 'cong so', 'buu dien', 'tuong dai', 'san van dong',
  'cay xang', 'tram vien thong', 'den nghiem', 'tiem thuoc', 'nha nuoc mam',
  'ban ca', 'ubnd', 'nha may', 'dinh lang',
];

const LANDMARK_EXACT_NO_ACCENT = new Set([
  'chua', 'cho', 'nha vh', 'nha van hoa', 'cong so', 'buu dien',
  'tuong dai', 'san van dong', 'cay xang', 'tram y te', 'tram y te xa',
  'nha tho ho', 'nho tho ho', 'ho moi',
]);

const isNoiseOrLandmarkRow = (rawName: string): boolean => {
  const norm = normalizeVN(rawName);
  if (!norm) return true;
  if (PLACEHOLDER_EXACT.has(norm)) return true;
  if (/^\d+$/.test(norm)) return true;

  const noAcc = removeAccentsVN(rawName);
  if (LANDMARK_EXACT_NO_ACCENT.has(noAcc)) return true;
  for (const prefix of SUMMARY_OR_LANDMARK_PREFIXES) {
    if (noAcc.startsWith(prefix)) return true;
  }
  return false;
};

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
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const match = clean.match(/(tổ\s+(?:việt\s+trung|\d+[a-z]?))/i);
  if (match) return match[1].replace(/\s+/g, ' ').trim();
  return '';
};

const loadLastBackup = (): AddressImportBackup | null => {
  try {
    const raw = localStorage.getItem(BACKUP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.records) && parsed.records.length > 0) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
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
  const [isUndoing, setIsUndoing] = useState(false);
  const [previewItems, setPreviewItems] = useState<MatchPreviewItem[] | null>(null);
  const [skippedNoiseCount, setSkippedNoiseCount] = useState(0);
  const [previewTab, setPreviewTab] = useState<'matched' | 'ambiguous' | 'unmatched'>('matched');
  const [onlyFillEmpty, setOnlyFillEmpty] = useState(true);
  const [adminSuffix, setAdminSuffix] = useState(DEFAULT_ADMIN_ADDRESS);
  const [searchQuery, setSearchQuery] = useState('');
  const [fileName, setFileName] = useState('');
  const [householdsCache, setHouseholdsCache] = useState<Household[]>([]);
  const [lastBackup, setLastBackup] = useState<AddressImportBackup | null>(null);
  const [isBulkSuffixOpen, setIsBulkSuffixOpen] = useState(false);
  const [isLoadingBulkSuffix, setIsLoadingBulkSuffix] = useState(false);
  const [bulkSuffixValue, setBulkSuffixValue] = useState(DEFAULT_ADMIN_ADDRESS);
  const [bulkSuffixHouseholds, setBulkSuffixHouseholds] = useState<Household[]>([]);

  useEffect(() => {
    setLastBackup(loadLastBackup());
  }, []);

  const hhMap = useMemo(() => {
    const m = new Map<string, Household>();
    householdsCache.forEach((h) => m.set(h.id, h));
    return m;
  }, [householdsCache]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    try {
      setIsParsing(true);
      setFileName(file.name);
      setSearchQuery('');
      setOnlyFillEmpty(true);
      setAdminSuffix(DEFAULT_ADMIN_ADDRESS);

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

      // Parse Excel workbook (supports multiple sheets)
      const workbook = new ExcelJS.Workbook();
      const buffer = await file.arrayBuffer();
      await workbook.xlsx.load(buffer);

      const parsedRows: ParsedExcelRow[] = [];
      let noiseSkipped = 0;

      workbook.eachSheet((ws) => {
        try {
          let currentGroup = extractGroupLabel(ws.name);
          let colName = -1;
          let colHouseNum = -1;
          let colNgach = -1;
          let colNgo = -1;
          let colStreet = -1;
          let colNote = -1;

          ws.eachRow((row, rowNumber) => {
            try {
              const cells: string[] = [''];
              const maxCols = Math.min(Math.max(row.cellCount || 0, 12), 25);
              for (let c = 1; c <= maxCols; c++) {
                cells[c] = cellToText(row.getCell(c).value);
              }

              const nonEmpty = cells.filter(Boolean);
              const rowJoined = nonEmpty.join(' ').trim();
              if (!rowJoined) return;

              // Detect section banner like "TỔ 7" or "TỔ VIỆT TRUNG"
              if (nonEmpty.length <= 2) {
                const g = extractGroupLabel(rowJoined);
                if (g) {
                  currentGroup = g;
                  return;
                }
              }

              // Detect header row (contains Hộ / Họ và tên AND Số nhà / Đường)
              const lowerCells = cells.map((t) => normalizeVN(t || ''));
              const foundNameCol = lowerCells.findIndex(
                (t) =>
                  t === 'hộ' ||
                  t === 'chủ hộ' ||
                  (t || '').includes('họ và tên') ||
                  (t || '').includes('họ tên') ||
                  t === 'tên chủ hộ'
              );
              const foundHouseCol = lowerCells.findIndex((t) => (t || '').includes('số nhà'));
              const foundStreetCol = lowerCells.findIndex(
                (t) => t === 'đường' || (t || '').includes('tên đường')
              );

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
              if (!excelName) return;

              if (isNoiseOrLandmarkRow(excelName)) {
                noiseSkipped += 1;
                return;
              }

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
            } catch (rowErr) {
              console.warn(`[HouseholdAddressImporter] Skipped row ${rowNumber} in ${ws.name}:`, rowErr);
            }
          });
        } catch (sheetErr) {
          console.warn(`[HouseholdAddressImporter] Skipped sheet ${ws.name}:`, sheetErr);
        }
      });

      setSkippedNoiseCount(noiseSkipped);

      if (parsedRows.length === 0) {
        showToast(
          'Không tìm thấy dòng dữ liệu địa chỉ hộ dân nào (cần có cột "Hộ" / "Họ và tên" và cột "Số nhà" / "Đường").',
          'warning'
        );
        return;
      }

      const groupMatches = (hhGroup: string | undefined, detectedGroup: string): boolean => {
        if (!detectedGroup) return true;
        const a = removeAccentsVN(hhGroup || '');
        const b = removeAccentsVN(detectedGroup);
        if (!a || !b) return false;
        return a === b || a.includes(b) || b.includes(a);
      };

      const nameMatchesTarget = (targetNorm: string, targetNoAcc: string, excelRaw: string): 'exact' | 'no_accent' | null => {
        const variants = [excelRaw];
        const stripped = stripParenthetical(excelRaw);
        if (stripped && stripped !== excelRaw) variants.push(stripped);

        for (const v of variants) {
          if (targetNorm && targetNorm === normalizeVN(v)) return 'exact';
        }
        for (const v of variants) {
          if (targetNoAcc && targetNoAcc === removeAccentsVN(v)) return 'no_accent';
        }
        return null;
      };

      // Pass 1: Match each Excel row against households
      const firstPass: MatchPreviewItem[] = parsedRows.map((row) => {
        const findHeadMatches = (restrictGroup: boolean): MatchCandidate[] => {
          const exact: MatchCandidate[] = [];
          const loose: MatchCandidate[] = [];
          for (const h of activeHouseholds) {
            const isSameGroup = groupMatches(h.self_management_group, row.detectedGroup);
            if (restrictGroup && row.detectedGroup && !isSameGroup) continue;

            const info = headInfoByHh.get(h.id);
            if (!info || !info.norm) continue;

            const hit = nameMatchesTarget(info.norm, info.noAccent, row.excelName);
            if (hit === 'exact') {
              exact.push({ household: h, headName: info.name, matchedVia: 'head', sameGroup: isSameGroup });
            } else if (hit === 'no_accent') {
              loose.push({ household: h, headName: info.name, matchedVia: 'head', sameGroup: isSameGroup });
            }
          }
          return exact.length > 0 ? exact : loose;
        };

        const findMemberMatches = (restrictGroup: boolean): MatchCandidate[] => {
          const found: MatchCandidate[] = [];
          const seenHh = new Set<string>();
          for (const h of activeHouseholds) {
            const isSameGroup = groupMatches(h.self_management_group, row.detectedGroup);
            if (restrictGroup && row.detectedGroup && !isSameGroup) continue;

            const members = membersByHh.get(h.id) || [];
            const matchMember = members.find(
              (m) =>
                m.status !== 'deceased' &&
                m.status !== 'moved_out' &&
                nameMatchesTarget(normalizeVN(m.full_name), removeAccentsVN(m.full_name), row.excelName) !== null
            );
            if (matchMember && !seenHh.has(h.id)) {
              seenHh.add(h.id);
              const info = headInfoByHh.get(h.id);
              found.push({
                household: h,
                headName: info?.name || matchMember.full_name,
                matchedVia: 'member',
                matchedMemberName: matchMember.full_name,
                sameGroup: isSameGroup,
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
          const c = candidates[0];
          const isStrictSafe = c.matchedVia === 'head' && c.sameGroup;
          if (isStrictSafe) {
            return {
              ...row,
              status: 'matched',
              candidates,
              selectedHouseholdId: c.household.id,
              checked: true,
            };
          }
          // Member match or cross-group match -> move to 'ambiguous' for human review (not auto-applied!)
          const reason =
            c.matchedVia === 'member'
              ? `Khớp qua thành viên (${c.matchedMemberName}), không phải Chủ hộ — hãy kiểm tra`
              : `Khác Tổ (${row.detectedGroup} ≠ ${c.household.self_management_group || 'Chưa rõ tổ'}) — hãy kiểm tra`;
          return {
            ...row,
            status: 'ambiguous',
            ambiguousReason: reason,
            candidates,
            selectedHouseholdId: '',
            checked: false,
          };
        }

        if (candidates.length > 1) {
          return {
            ...row,
            status: 'ambiguous',
            ambiguousReason: `Trùng tên với ${candidates.length} hộ trong phần mềm — hãy chọn đúng hộ`,
            candidates,
            selectedHouseholdId: '',
            checked: false,
          };
        }

        return {
          ...row,
          status: 'unmatched',
          candidates: [],
          selectedHouseholdId: '',
          checked: false,
        };
      });

      // Pass 2 (2-Way Duplicate Blocking): If >=2 Excel rows map to the SAME household ID (e.g., 1 person owns multiple houses),
      // demote ALL of them to 'ambiguous' so we NEVER blindly overwrite with the wrong house!
      const hhHitCount = new Map<string, number>();
      firstPass.forEach((item) => {
        if (item.status === 'matched' && item.selectedHouseholdId) {
          hhHitCount.set(item.selectedHouseholdId, (hhHitCount.get(item.selectedHouseholdId) || 0) + 1);
        }
      });

      const finalItems: MatchPreviewItem[] = firstPass.map((item) => {
        if (
          item.status === 'matched' &&
          item.selectedHouseholdId &&
          (hhHitCount.get(item.selectedHouseholdId) || 0) > 1
        ) {
          const count = hhHitCount.get(item.selectedHouseholdId)!;
          return {
            ...item,
            status: 'ambiguous',
            ambiguousReason: `Hộ này xuất hiện ${count} số nhà khác nhau trong Excel — hãy chọn 1 nhà chính`,
            selectedHouseholdId: '',
            checked: false,
          };
        }
        return item;
      });

      setPreviewItems(finalItems);
      setPreviewTab('matched');
    } catch (err: any) {
      console.error('[HouseholdAddressImporter] Parse error:', err);
      showToast(err?.message || 'Lỗi khi đọc file Excel địa chỉ.', 'danger');
    } finally {
      setIsParsing(false);
    }
  };

  // Compute items that will ACTUALLY be written, honoring:
  // - checked (for matched tab) / selectedHouseholdId (for ambiguous tab)
  // - onlyFillEmpty toggle (skip households that already have a non-empty address)
  const effectiveItemsToApply = useMemo(() => {
    if (!previewItems) return [];
    const seenHhIds = new Set<string>();
    const result: MatchPreviewItem[] = [];

    for (const item of previewItems) {
      if (!item.selectedHouseholdId) continue;
      if (item.status === 'matched' && !item.checked) continue;

      const orig = hhMap.get(item.selectedHouseholdId);
      if (!orig) continue;

      const hasExistingAddress = hasStreetAddress(orig.address || '', adminSuffix || DEFAULT_ADMIN_ADDRESS);
      if (onlyFillEmpty && hasExistingAddress) continue;

      if (seenHhIds.has(orig.id)) continue;
      seenHhIds.add(orig.id);
      result.push(item);
    }
    return result;
  }, [previewItems, hhMap, onlyFillEmpty]);

  const skippedHasAddressCount = useMemo(() => {
    if (!previewItems || !onlyFillEmpty) return 0;
    return previewItems.filter((item) => {
      if (!item.selectedHouseholdId) return false;
      if (item.status === 'matched' && !item.checked) return false;
      const orig = hhMap.get(item.selectedHouseholdId);
      return Boolean(orig && hasStreetAddress(orig.address || '', adminSuffix || DEFAULT_ADMIN_ADDRESS));
    }).length;
  }, [previewItems, hhMap, onlyFillEmpty, adminSuffix]);

  const handleDownloadBackupJson = () => {
    const records: AddressBackupRecord[] = effectiveItemsToApply
      .map((item) => {
        const orig = hhMap.get(item.selectedHouseholdId);
        if (!orig) return null;
        return {
          id: orig.id,
          household_number: orig.household_number,
          oldAddress: orig.address || '',
          newAddress: combineFullAddress(item.formattedAddress, adminSuffix),
        };
      })
      .filter(Boolean) as AddressBackupRecord[];

    const payload: AddressImportBackup = {
      timestamp: new Date().toISOString(),
      fileName: fileName || 'excel',
      records,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DuPhong_DiaChi_HoDan_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã tải file dự phòng địa chỉ về máy!', 'success');
  };

  const handleConfirmApply = async () => {
    if (effectiveItemsToApply.length === 0) {
      showToast('Chưa có hộ nào đủ điều kiện để cập nhật.', 'warning');
      return;
    }

    try {
      setIsSaving(true);
      const backupRecords: AddressBackupRecord[] = [];
      const updatedList: Household[] = [];

      effectiveItemsToApply.forEach((item) => {
        const orig = hhMap.get(item.selectedHouseholdId);
        if (!orig) return;

        const fullAddr = combineFullAddress(item.formattedAddress, adminSuffix);
        backupRecords.push({
          id: orig.id,
          household_number: orig.household_number,
          oldAddress: orig.address || '',
          newAddress: fullAddr,
        });

        // SAFETY LAYER 2: ONLY touch `address`. Never modify any other field!
        updatedList.push({
          ...orig,
          address: fullAddr,
        });
      });

      // SAFETY LAYER 5: Save automatic undo backup BEFORE writing to DB
      const backupSnapshot: AddressImportBackup = {
        timestamp: new Date().toISOString(),
        fileName,
        records: backupRecords,
      };
      try {
        localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(backupSnapshot));
        setLastBackup(backupSnapshot);
      } catch (storageErr) {
        console.warn('[HouseholdAddressImporter] Could not persist undo backup in localStorage:', storageErr);
      }

      await db.saveHouseholdsBulk(updatedList);
      await appCache.invalidate('households');
      window.dispatchEvent(new CustomEvent('db-changed', { detail: { table: 'households' } }));

      showToast(
        `✅ Đã cập nhật địa chỉ thành công cho ${updatedList.length} hộ! (Đã lưu bản dự phòng để hoàn tác nếu cần)`,
        'success'
      );
      setPreviewItems(null);
      onDone?.();
    } catch (err: any) {
      console.error('[HouseholdAddressImporter] Save error:', err);
      showToast(err?.message || 'Lỗi khi lưu địa chỉ hộ gia đình.', 'danger');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenBulkSuffix = async () => {
    try {
      setIsLoadingBulkSuffix(true);
      const households = await db.getHouseholds(true);
      const active = households.filter((h) => h.status !== 'moved_out');
      setBulkSuffixHouseholds(active);
      setBulkSuffixValue(DEFAULT_ADMIN_ADDRESS);
      setIsBulkSuffixOpen(true);
    } catch (err: any) {
      console.error('[HouseholdAddressImporter] Bulk suffix load error:', err);
      showToast(err?.message || 'Lỗi khi tải danh sách hộ gia đình.', 'danger');
    } finally {
      setIsLoadingBulkSuffix(false);
    }
  };

  const bulkSuffixPreview = useMemo(() => {
    const suffixClean = (bulkSuffixValue || '').trim();
    const candidates: Array<{ household: Household; oldAddress: string; newAddress: string }> = [];
    let emptyIncluded = 0;
    let skippedAlready = 0;

    for (const h of bulkSuffixHouseholds) {
      const oldAddr = (h.address || '').trim();
      if (!suffixClean) {
        skippedAlready += 1;
        continue;
      }
      // Tách giữ nguyên phần Số nhà / Ngách / Ngõ / Đường ở đầu, thay đuôi hành chính cũ bằng đuôi mới
      const { streetPart } = splitFullAddress(oldAddr);
      const nextAddr = combineFullAddress(streetPart, suffixClean);
      if (nextAddr === oldAddr) {
        skippedAlready += 1;
        continue;
      }
      if (!streetPart) emptyIncluded += 1;
      candidates.push({ household: h, oldAddress: oldAddr, newAddress: nextAddr });
    }
    return { candidates, emptyIncluded, skippedAlready };
  }, [bulkSuffixHouseholds, bulkSuffixValue]);

  const handleApplyBulkSuffix = async () => {
    if (bulkSuffixPreview.candidates.length === 0) {
      showToast('Không có hộ nào cần nối thêm địa chỉ hành chính.', 'info');
      return;
    }

    try {
      setIsSaving(true);
      const backupRecords: AddressBackupRecord[] = [];
      const updatedList: Household[] = [];

      bulkSuffixPreview.candidates.forEach(({ household, oldAddress, newAddress }) => {
        backupRecords.push({
          id: household.id,
          household_number: household.household_number,
          oldAddress,
          newAddress,
        });
        updatedList.push({
          ...household,
          address: newAddress,
        });
      });

      const backupSnapshot: AddressImportBackup = {
        timestamp: new Date().toISOString(),
        fileName: `Nối đuôi hành chính (${bulkSuffixValue.trim()})`,
        records: backupRecords,
      };
      try {
        localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(backupSnapshot));
        setLastBackup(backupSnapshot);
      } catch (storageErr) {
        console.warn('[HouseholdAddressImporter] Could not persist undo backup:', storageErr);
      }

      await db.saveHouseholdsBulk(updatedList);
      await appCache.invalidate('households');
      window.dispatchEvent(new CustomEvent('db-changed', { detail: { table: 'households' } }));

      showToast(
        `✅ Đã nối địa chỉ hành chính thành công cho ${updatedList.length} hộ! (Có thể bấm Hoàn tác nếu cần)`,
        'success'
      );
      setIsBulkSuffixOpen(false);
      onDone?.();
    } catch (err: any) {
      console.error('[HouseholdAddressImporter] Bulk suffix save error:', err);
      showToast(err?.message || 'Lỗi khi nối địa chỉ hành chính hàng loạt.', 'danger');
    } finally {
      setIsSaving(false);
    }
  };

  const handleUndoLastImport = async () => {
    const backup = loadLastBackup();
    if (!backup || backup.records.length === 0) {
      showToast('Không có bản sao lưu nhập địa chỉ nào để hoàn tác.', 'warning');
      return;
    }

    const ok = window.confirm(
      `Bạn muốn KHÔI PHỤC lại địa chỉ cũ cho ${backup.records.length} hộ từ lần nhập file "${backup.fileName}"?\n\nToàn bộ địa chỉ của ${backup.records.length} hộ này sẽ quay về nguyên trạng trước khi nhập.`
    );
    if (!ok) return;

    try {
      setIsUndoing(true);
      const latestHouseholds = await db.getHouseholds(true);
      const latestMap = new Map(latestHouseholds.map((h) => [h.id, h]));
      const toRestore: Household[] = [];

      backup.records.forEach((rec) => {
        const current = latestMap.get(rec.id);
        if (!current) return;
        toRestore.push({
          ...current,
          address: rec.oldAddress,
        });
      });

      if (toRestore.length > 0) {
        await db.saveHouseholdsBulk(toRestore);
        await appCache.invalidate('households');
        window.dispatchEvent(new CustomEvent('db-changed', { detail: { table: 'households' } }));
      }

      localStorage.removeItem(BACKUP_STORAGE_KEY);
      setLastBackup(null);
      showToast(`↩️ Đã hoàn tác khôi phục địa chỉ cũ cho ${toRestore.length} hộ gia đình!`, 'success');
      onDone?.();
    } catch (err: any) {
      console.error('[HouseholdAddressImporter] Undo error:', err);
      showToast(err?.message || 'Lỗi khi hoàn tác địa chỉ.', 'danger');
    } finally {
      setIsUndoing(false);
    }
  };

  const matchedItems = useMemo(
    () => (previewItems ? previewItems.filter((i) => i.status === 'matched') : []),
    [previewItems]
  );
  const ambiguousItems = useMemo(
    () => (previewItems ? previewItems.filter((i) => i.status === 'ambiguous') : []),
    [previewItems]
  );
  const unmatchedItems = useMemo(
    () => (previewItems ? previewItems.filter((i) => i.status === 'unmatched') : []),
    [previewItems]
  );

  const visibleItems = useMemo(() => {
    const base =
      previewTab === 'matched'
        ? matchedItems
        : previewTab === 'ambiguous'
          ? ambiguousItems
          : unmatchedItems;

    const q = removeAccentsVN(searchQuery);
    if (!q) return base;
    return base.filter(
      (i) =>
        removeAccentsVN(i.excelName).includes(q) ||
        removeAccentsVN(i.formattedAddress).includes(q) ||
        removeAccentsVN(i.detectedGroup).includes(q) ||
        i.candidates.some(
          (c) =>
            removeAccentsVN(c.headName).includes(q) ||
            removeAccentsVN(c.household.household_number).includes(q)
        )
    );
  }, [previewTab, matchedItems, ambiguousItems, unmatchedItems, searchQuery]);

  const allMatchedChecked =
    matchedItems.length > 0 && matchedItems.every((i) => i.checked);

  const toggleAllMatched = (checked: boolean) => {
    setPreviewItems((prev) =>
      prev ? prev.map((x) => (x.status === 'matched' ? { ...x, checked } : x)) : prev
    );
  };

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
          title="Nhập an toàn Số nhà, Ngách, Ngõ, Đường từ file Excel vào đúng hộ khẩu"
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
              Bảo vệ 5 lớp: chỉ cập nhật cột <strong>Địa chỉ</strong>, mặc định không ghi đè địa chỉ cũ, chặn trùng 2 chiều và có nút <strong>Hoàn tác</strong>.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {lastBackup && (
              <button
                type="button"
                disabled={isUndoing}
                onClick={handleUndoLastImport}
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1.5px solid #f59e0b',
                  background: '#fffbeb',
                  color: '#b45309',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  cursor: isUndoing ? 'wait' : 'pointer',
                  whiteSpace: 'nowrap',
                }}
                title={`Khôi phục địa chỉ cũ cho ${lastBackup.records.length} hộ từ lần nhập gần nhất`}
              >
                {isUndoing ? '⏳ Đang khôi phục...' : `↩️ Hoàn tác (${lastBackup.records.length} hộ)`}
              </button>
            )}
            <button
              type="button"
              disabled={isLoadingBulkSuffix || isSaving}
              onClick={handleOpenBulkSuffix}
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1.5px solid #0284c7',
                background: '#f0f9ff',
                color: '#0369a1',
                fontWeight: 700,
                fontSize: '0.78rem',
                cursor: isLoadingBulkSuffix ? 'wait' : 'pointer',
                whiteSpace: 'nowrap',
              }}
              title="Nối mới hoặc đổi đuôi địa chỉ hành chính (TDP, Phường, Tỉnh) cho tất cả hộ dân"
            >
              {isLoadingBulkSuffix ? '⏳ Đang kiểm tra...' : '🏛️ Nối / Đổi đuôi hành chính'}
            </button>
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
        </div>
      )}

      {/* Modal xem trước kết quả khớp địa chỉ với 5 lớp bảo vệ an toàn */}
      {previewItems && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.58)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2000,
            padding: '12px',
          }}
          onClick={() => !isSaving && setPreviewItems(null)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              width: '100%',
              maxWidth: '860px',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0,0,0,0.28)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                  🛡️ Xem trước & kiểm duyệt ghép địa chỉ hộ khẩu
                </h3>
                <div style={{ fontSize: '0.79rem', color: '#475569', marginTop: '3px', lineHeight: 1.4 }}>
                  File: <strong>{fileName}</strong> • Đọc được <strong>{previewItems.length}</strong> dòng hộ dân
                  {skippedNoiseCount > 0 && (
                    <span> • Đã tự lọc bỏ <strong>{skippedNoiseCount}</strong> dòng tổng kết / công trình công cộng</span>
                  )}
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

            {/* Safety control bar */}
            <div style={{ padding: '10px 18px', background: '#f0fdf4', borderBottom: '1px solid #bbf7d0', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', fontWeight: 700, color: '#166534', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={onlyFillEmpty}
                    onChange={(e) => setOnlyFillEmpty(e.target.checked)}
                    style={{ width: '16px', height: '16px', accentColor: '#16a34a' }}
                  />
                  <span>
                    Chỉ điền vào hộ đang trống địa chỉ (an toàn, không ghi đè địa chỉ cũ)
                    {skippedHasAddressCount > 0 && (
                      <span style={{ fontWeight: 600, color: '#0369a1' }}> — đang giữ nguyên {skippedHasAddressCount} hộ đã có ĐC</span>
                    )}
                  </span>
                </label>

                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="🔍 Tìm tên, số nhà, Tổ..."
                  style={{
                    padding: '5px 10px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.8rem',
                    minWidth: '180px',
                    background: '#fff',
                  }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap' }}>
                  🏛️ Địa chỉ hành chính nối sau:
                </span>
                <input
                  type="text"
                  value={adminSuffix}
                  onChange={(e) => setAdminSuffix(e.target.value)}
                  placeholder="Để trống nếu không muốn nối thêm đuôi hành chính"
                  style={{
                    flex: '1 1 280px',
                    padding: '5px 10px',
                    borderRadius: '7px',
                    border: '1px solid #86efac',
                    fontSize: '0.79rem',
                    background: '#fff',
                    color: '#0f172a',
                  }}
                />
                {adminSuffix !== DEFAULT_ADMIN_ADDRESS && (
                  <button
                    type="button"
                    onClick={() => setAdminSuffix(DEFAULT_ADMIN_ADDRESS)}
                    style={{
                      border: '1px solid #bae6fd',
                      background: '#f0f9ff',
                      color: '#0369a1',
                      borderRadius: '6px',
                      padding: '4px 8px',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    ↺ Mặc định
                  </button>
                )}
              </div>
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
                ✅ Khớp chuẩn 1-1 ({matchedItems.length})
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
                ⚠️ Cần kiểm tra / Trùng ({ambiguousItems.length})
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
                ❌ Chưa tìm thấy ({unmatchedItems.length})
              </button>
            </div>

            {/* Body list */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '10px 18px' }}>
              {visibleItems.length === 0 ? (
                <div style={{ padding: '28px', textAlign: 'center', color: '#64748b', fontSize: '0.88rem' }}>
                  Không có dòng nào trong mục này.
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead>
                    <tr style={{ background: '#f1f5f9', textAlign: 'left' }}>
                      {previewTab === 'matched' && (
                        <th style={{ padding: '8px 6px', width: '36px', textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={allMatchedChecked}
                            onChange={(e) => toggleAllMatched(e.target.checked)}
                            title="Chọn / Bỏ chọn tất cả"
                            style={{ width: '15px', height: '15px', accentColor: '#16a34a' }}
                          />
                        </th>
                      )}
                      <th style={{ padding: '8px 10px' }}>Tên trong Excel</th>
                      <th style={{ padding: '8px 10px' }}>Địa chỉ sẽ ghép</th>
                      <th style={{ padding: '8px 10px' }}>Hộ khẩu khớp trong phần mềm</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleItems.map((item) => {
                      const targetHh = item.selectedHouseholdId ? hhMap.get(item.selectedHouseholdId) : undefined;
                      const existingAddr = (targetHh?.address || '').trim();
                      const blockedByExisting = Boolean(
                        onlyFillEmpty && hasStreetAddress(existingAddr, adminSuffix || DEFAULT_ADMIN_ADDRESS)
                      );

                      return (
                        <tr
                          key={item.rowKey}
                          style={{
                            borderBottom: '1px solid #e2e8f0',
                            opacity: (item.status === 'matched' && !item.checked) || blockedByExisting ? 0.55 : 1,
                          }}
                        >
                          {previewTab === 'matched' && (
                            <td style={{ padding: '8px 6px', textAlign: 'center' }}>
                              <input
                                type="checkbox"
                                checked={item.checked}
                                onChange={(e) => {
                                  const nextChecked = e.target.checked;
                                  setPreviewItems((prev) =>
                                    prev
                                      ? prev.map((x) =>
                                        x.rowKey === item.rowKey ? { ...x, checked: nextChecked } : x
                                      )
                                      : prev
                                  );
                                }}
                                style={{ width: '15px', height: '15px', accentColor: '#16a34a' }}
                              />
                            </td>
                          )}
                          <td style={{ padding: '8px 10px' }}>
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>{item.excelName}</div>
                            {item.detectedGroup && (
                              <div style={{ fontSize: '0.73rem', color: '#64748b' }}>{item.detectedGroup}</div>
                            )}
                          </td>
                          <td style={{ padding: '8px 10px' }}>
                            <div style={{ fontWeight: 600, color: '#0369a1' }}>
                              {combineFullAddress(item.formattedAddress, adminSuffix)}
                            </div>
                            {existingAddr && (
                              <div style={{ fontSize: '0.72rem', color: blockedByExisting ? '#b45309' : '#64748b', marginTop: '2px' }}>
                                {blockedByExisting ? '🔒 Đang giữ ĐC cũ: ' : 'ĐC cũ: '}
                                {existingAddr}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '8px 10px' }}>
                            {item.status === 'matched' && item.candidates[0] && (
                              <div>
                                <div style={{ fontWeight: 700, color: '#15803d' }}>
                                  {item.candidates[0].household.household_number} • {item.candidates[0].headName}
                                </div>
                                <div style={{ fontSize: '0.73rem', color: '#64748b' }}>
                                  {item.candidates[0].household.self_management_group || '—'} • Chủ hộ khớp chuẩn 1-1
                                </div>
                              </div>
                            )}
                            {item.status === 'ambiguous' && (
                              <div>
                                {item.ambiguousReason && (
                                  <div style={{ fontSize: '0.73rem', color: '#b45309', fontWeight: 600, marginBottom: '4px' }}>
                                    ⚠️ {item.ambiguousReason}
                                  </div>
                                )}
                                <select
                                  value={item.selectedHouseholdId}
                                  onChange={(e) => {
                                    const nextId = e.target.value;
                                    setPreviewItems((prev) =>
                                      prev
                                        ? prev.map((x) =>
                                          x.rowKey === item.rowKey
                                            ? { ...x, selectedHouseholdId: nextId, checked: Boolean(nextId) }
                                            : x
                                        )
                                        : prev
                                    );
                                  }}
                                  style={{
                                    width: '100%',
                                    padding: '5px 8px',
                                    borderRadius: '6px',
                                    border: '1px solid #f59e0b',
                                    fontSize: '0.79rem',
                                    background: '#fff',
                                  }}
                                >
                                  <option value="">-- Bỏ qua (không cập nhật) --</option>
                                  {item.candidates.map((c) => (
                                    <option key={c.household.id} value={c.household.id}>
                                      {c.household.household_number} - {c.headName} ({c.household.self_management_group || 'Chưa rõ tổ'})
                                      {c.matchedVia === 'member' ? ` [TV: ${c.matchedMemberName}]` : ''}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                            {item.status === 'unmatched' && (
                              <span style={{ color: '#dc2626', fontSize: '0.78rem' }}>
                                Không có chủ hộ/thành viên trùng tên trong hệ thống
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* Footer */}
            <div style={{ padding: '12px 18px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <div style={{ fontSize: '0.81rem', color: '#334155' }}>
                Sẽ cập nhật <strong>chỉ cột Địa chỉ</strong> cho{' '}
                <strong style={{ color: '#15803d', fontSize: '0.96rem' }}>{effectiveItemsToApply.length}</strong> hộ
                (tự lưu bản dự phòng để hoàn tác 1 bấm).
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  disabled={isSaving || effectiveItemsToApply.length === 0}
                  onClick={handleDownloadBackupJson}
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid #0284c7',
                    background: '#f0f9ff',
                    color: '#0369a1',
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    cursor: isSaving || effectiveItemsToApply.length === 0 ? 'not-allowed' : 'pointer',
                  }}
                >
                  💾 Tải dự phòng
                </button>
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
                  disabled={isSaving || effectiveItemsToApply.length === 0}
                  onClick={handleConfirmApply}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '8px',
                    border: 'none',
                    background: isSaving || effectiveItemsToApply.length === 0 ? '#94a3b8' : '#16a34a',
                    color: '#fff',
                    fontWeight: 700,
                    cursor: isSaving || effectiveItemsToApply.length === 0 ? 'not-allowed' : 'pointer',
                  }}
                >
                  {isSaving ? '⏳ Đang cập nhật...' : `✅ Xác nhận cập nhật ${effectiveItemsToApply.length} hộ`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal nối địa chỉ hành chính hàng loạt cho tất cả hộ đã có số nhà */}
      {isBulkSuffixOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.58)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2000,
            padding: '12px',
          }}
          onClick={() => !isSaving && setIsBulkSuffixOpen(false)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              width: '100%',
              maxWidth: '760px',
              maxHeight: '88vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0,0,0,0.28)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: '#0f172a' }}>
                  🏛️ Nối / Đổi địa chỉ hành chính cho TẤT CẢ hộ dân
                </h3>
                <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: '2px' }}>
                  Tự giữ nguyên phần Số nhà / Ngõ / Đường ở đầu và thay đuôi hành chính cũ bằng đuôi mới (gồm cả <strong>{bulkSuffixPreview.emptyIncluded}</strong> hộ chưa có số nhà). Tự bỏ qua {bulkSuffixPreview.skippedAlready} hộ đã giống y hệt.
                </div>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsBulkSuffixOpen(false)}
                style={{ background: 'none', border: 'none', fontSize: '1.2rem', cursor: 'pointer', color: '#64748b' }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: '12px 18px', background: '#f0f9ff', borderBottom: '1px solid #bae6fd' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#0369a1', marginBottom: '5px' }}>
                Địa chỉ hành chính mặc định sẽ nối sau (có thể chỉnh sửa trước khi bấm):
              </label>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  value={bulkSuffixValue}
                  onChange={(e) => setBulkSuffixValue(e.target.value)}
                  style={{
                    flex: '1 1 280px',
                    padding: '7px 10px',
                    borderRadius: '8px',
                    border: '1.5px solid #7dd3fc',
                    fontSize: '0.84rem',
                    background: '#fff',
                  }}
                />
                {bulkSuffixValue !== DEFAULT_ADMIN_ADDRESS && (
                  <button
                    type="button"
                    onClick={() => setBulkSuffixValue(DEFAULT_ADMIN_ADDRESS)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '8px',
                      border: '1px solid #0284c7',
                      background: '#fff',
                      color: '#0369a1',
                      fontWeight: 700,
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                    }}
                  >
                    ↺ Mặc định
                  </button>
                )}
              </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '10px 18px' }}>
              {bulkSuffixPreview.candidates.length === 0 ? (
                <div style={{ padding: '28px', textAlign: 'center', color: '#15803d', fontWeight: 600, fontSize: '0.88rem' }}>
                  ✅ Tất cả các hộ có địa chỉ đều đã có đuôi hành chính đầy đủ!
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                  <thead>
                    <tr style={{ background: '#f1f5f9', textAlign: 'left' }}>
                      <th style={{ padding: '8px 10px' }}>Số HK</th>
                      <th style={{ padding: '8px 10px' }}>Địa chỉ hiện tại</th>
                      <th style={{ padding: '8px 10px' }}>Địa chỉ sau khi nối</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bulkSuffixPreview.candidates.slice(0, 150).map(({ household, oldAddress, newAddress }) => (
                      <tr key={household.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '7px 10px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                          {household.household_number}
                        </td>
                        <td style={{ padding: '7px 10px', color: oldAddress ? '#475569' : '#94a3b8', fontStyle: oldAddress ? 'normal' : 'italic' }}>
                          {oldAddress || '(Chưa có số nhà/đường)'}
                        </td>
                        <td style={{ padding: '7px 10px', fontWeight: 600, color: '#0369a1' }}>{newAddress}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {bulkSuffixPreview.candidates.length > 150 && (
                <div style={{ textAlign: 'center', fontSize: '0.76rem', color: '#64748b', padding: '8px' }}>
                  ... và còn {bulkSuffixPreview.candidates.length - 150} hộ khác sẽ được nối tương tự.
                </div>
              )}
            </div>

            <div style={{ padding: '12px 18px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <div style={{ fontSize: '0.81rem', color: '#334155' }}>
                Sẽ nối đuôi hành chính cho <strong style={{ color: '#15803d', fontSize: '0.95rem' }}>{bulkSuffixPreview.candidates.length}</strong> hộ (tự lưu bản dự phòng Hoàn tác).
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setIsBulkSuffixOpen(false)}
                  style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer' }}
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={isSaving || bulkSuffixPreview.candidates.length === 0}
                  onClick={handleApplyBulkSuffix}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '8px',
                    border: 'none',
                    background: isSaving || bulkSuffixPreview.candidates.length === 0 ? '#94a3b8' : '#16a34a',
                    color: '#fff',
                    fontWeight: 700,
                    cursor: isSaving || bulkSuffixPreview.candidates.length === 0 ? 'not-allowed' : 'pointer',
                  }}
                >
                  {isSaving ? '⏳ Đang cập nhật...' : `✅ Xác nhận nối ${bulkSuffixPreview.candidates.length} hộ`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
