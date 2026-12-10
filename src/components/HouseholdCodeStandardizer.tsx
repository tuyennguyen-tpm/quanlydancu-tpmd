import React, { useState } from 'react';
import { db } from '../services/db';
import { appCache } from '../services/cache';
import { computeStandardizedHouseholdNumbers } from '../utils/householdCodeUtils';
import { showToast } from '../utils/toast';

export const HouseholdCodeStandardizer: React.FC = () => {
  const [isRunning, setIsRunning] = useState(false);
  const [resultMsg, setResultMsg] = useState('');

  const handleStandardize = async () => {
    try {
      setIsRunning(true);
      setResultMsg('Đang kiểm tra danh sách hộ gia đình & CCCD chủ hộ...');

      const [households, residents] = await Promise.all([
        db.getHouseholds(true),
        db.getResidents(true),
      ]);

      const { changedHouseholds, changedCount, skippedNoCccdCount } =
        computeStandardizedHouseholdNumbers(households, residents);

      if (changedCount === 0) {
        setResultMsg(
          `Tất cả các hộ có CCCD đã đúng chuẩn HK-6 số cuối CCCD (${skippedNoCccdCount} hộ chưa có CCCD được giữ nguyên).`
        );
        showToast('Tất cả mã hộ có CCCD đã đúng chuẩn HK-XXXXXX!', 'info');
        return;
      }

      const samplePreview = changedHouseholds
        .slice(0, 3)
        .map((h) => {
          const oldH = households.find((x) => x.id === h.id);
          return `• ${oldH?.household_number || '(trống)'} → ${h.household_number}`;
        })
        .join('\n');

      const confirmed = window.confirm(
        `Hệ thống sẽ chuyển đổi ${changedCount} hộ sang chuẩn "HK- + 6 số cuối CCCD chủ hộ".\n` +
          (skippedNoCccdCount > 0
            ? `(${skippedNoCccdCount} hộ chưa có CCCD sẽ được giữ nguyên mã cũ.)\n`
            : '') +
          `\nVí dụ:\n${samplePreview}\n\n` +
          `An toàn 100%, không làm mất nhân khẩu, quỹ hay dữ liệu khác. Bạn có chắc chắn muốn thực hiện?`
      );

      if (!confirmed) {
        setResultMsg('');
        return;
      }

      setResultMsg(`Đang cập nhật ${changedCount} hộ gia đình...`);
      await db.saveHouseholdsBulk(changedHouseholds);
      await appCache.invalidate('households');
      window.dispatchEvent(new CustomEvent('db-changed', { detail: { table: 'households' } }));

      const doneText = `✅ Đã chuyển đổi thành công ${changedCount} hộ sang chuẩn HK-6 số cuối CCCD${
        skippedNoCccdCount > 0 ? ` (${skippedNoCccdCount} hộ chưa có CCCD giữ nguyên mã cũ)` : ''
      }.`;
      setResultMsg(doneText);
      showToast(`Đã chuẩn hóa ${changedCount} mã hộ sang HK-XXXXXX thành công!`, 'success');
    } catch (err: any) {
      console.error('[HouseholdCodeStandardizer] Error:', err);
      setResultMsg('');
      showToast(err?.message || 'Có lỗi khi chuyển đổi mã hộ khẩu.', 'danger');
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div
      style={{
        marginTop: '16px',
        padding: '14px 16px',
        borderRadius: '12px',
        background: '#f5f3ff',
        border: '1.5px solid #ddd6fe',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 240px' }}>
          <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#5b21b6' }}>
            🏷️ Chuẩn hóa số hộ khẩu sang HK-6 số cuối CCCD chủ hộ
          </div>
          <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: '2px', lineHeight: 1.45 }}>
            Chuyển hàng loạt mã hộ hiện có (VD: <code>16516-004867</code>) sang <strong>HK-001234</strong> theo 6 số cuối CCCD của Chủ hộ. Không làm mất nhân khẩu hay dữ liệu quỹ.
          </div>
        </div>
        <button
          type="button"
          disabled={isRunning}
          onClick={handleStandardize}
          style={{
            padding: '8px 14px',
            borderRadius: '8px',
            border: 'none',
            background: isRunning ? '#94a3b8' : '#7c3aed',
            color: '#ffffff',
            fontWeight: 700,
            fontSize: '0.8rem',
            cursor: isRunning ? 'wait' : 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          {isRunning ? '⏳ Đang chuyển đổi...' : '🔄 Chuyển sang HK-CCCD'}
        </button>
      </div>

      {resultMsg && (
        <div
          style={{
            fontSize: '0.79rem',
            color: '#4c1d95',
            fontWeight: 600,
            background: '#ede9fe',
            padding: '7px 11px',
            borderRadius: '8px',
          }}
        >
          {resultMsg}
        </div>
      )}
    </div>
  );
};
