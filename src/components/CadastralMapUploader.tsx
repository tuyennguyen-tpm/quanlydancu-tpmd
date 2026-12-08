import React, { useEffect, useRef, useState } from 'react';
import {
  deleteCadastralMap,
  formatFileSizeMB,
  getCadastralMapMeta,
  processAndSaveCadastralMap,
  syncCadastralMapFromCloud,
  syncCurrentLocalMapToCloud,
  type CadastralMapMeta,
} from '../services/cadastralMapDb';
import { showToast } from '../utils/toast';

interface CadastralMapUploaderProps {
  onOpenViewer?: () => void;
}

export const CadastralMapUploader: React.FC<CadastralMapUploaderProps> = ({ onOpenViewer }) => {
  const [meta, setMeta] = useState<CadastralMapMeta | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadMeta = async () => {
    const m = await getCadastralMapMeta();
    setMeta(m);
    if (!m) {
      // Thử kiểm tra đám mây xem máy khác đã tải bản đồ lên chưa
      const synced = await syncCadastralMapFromCloud();
      if (synced) {
        setMeta({
          id: synced.id,
          fileName: synced.fileName,
          fileType: synced.fileType,
          fileSize: synced.fileSize,
          uploadedAt: synced.uploadedAt,
          entityCount: synced.entityCount,
          layerCount: synced.layerCount,
          cloudSynced: synced.cloudSynced,
          storagePath: synced.storagePath,
          publicUrl: synced.publicUrl,
          cloudError: synced.cloudError,
        });
      }
    }
  };

  useEffect(() => {
    loadMeta();
    const handler = () => {
      getCadastralMapMeta().then(setMeta);
    };
    window.addEventListener('cadastral-map-updated', handler);
    return () => window.removeEventListener('cadastral-map-updated', handler);
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    try {
      setIsProcessing(true);
      setStatusMsg('Đang chuẩn bị tải lên...');
      const saved = await processAndSaveCadastralMap(file, (msg) => setStatusMsg(msg));
      setMeta(saved);
      setStatusMsg('');
      if (saved.cloudSynced) {
        showToast(`Đã tải lên & đồng bộ đám mây "${saved.fileName}" thành công!`, 'success');
      } else {
        showToast(`Đã lưu "${saved.fileName}" trên máy này. ${saved.cloudError || ''}`, 'warning');
      }
    } catch (err: any) {
      console.error('[CadastralMapUploader] Upload error:', err);
      setStatusMsg('');
      showToast(err?.message || 'Lỗi khi tải lên bản đồ địa chính.', 'danger');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSyncToCloud = async () => {
    try {
      setIsProcessing(true);
      setStatusMsg('Đang đẩy bản đồ lên đám mây...');
      const updated = await syncCurrentLocalMapToCloud((msg) => setStatusMsg(msg));
      if (updated) {
        setMeta(updated);
        if (updated.cloudSynced) {
          showToast('Đã đồng bộ bản đồ lên đám mây! Máy khác và điện thoại đã xem được ngay.', 'success');
        } else {
          showToast(updated.cloudError || 'Chưa đồng bộ được lên đám mây.', 'warning');
        }
      }
    } catch (err: any) {
      showToast(err?.message || 'Lỗi đồng bộ đám mây.', 'danger');
    } finally {
      setIsProcessing(false);
      setStatusMsg('');
    }
  };

  const handleDelete = async () => {
    if (!meta) return;
    if (!window.confirm(`Bạn có chắc chắn muốn xóa file bản đồ "${meta.fileName}" trên máy này và đám mây?`)) return;
    try {
      await deleteCadastralMap();
      setMeta(null);
      showToast('Đã xóa bản đồ địa chính.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Lỗi khi xóa bản đồ.', 'danger');
    }
  };

  return (
    <div
      style={{
        marginTop: '16px',
        padding: '14px 16px',
        borderRadius: '12px',
        background: '#f0f9ff',
        border: '1.5px solid #bae6fd',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#0369a1' }}>
            📐 Bản đồ địa chính / Tổng mặt bằng (AutoCAD .DWG / PDF / Ảnh)
          </div>
          <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: '2px' }}>
            Tải trực tiếp file <strong>.dwg</strong> (không cần cài AutoCAD), <strong>.pdf</strong> hoặc ảnh. Tự động đồng bộ đám mây để xem trên mọi máy tính và điện thoại.
          </div>
        </div>
      </div>

      {meta && (
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '8px',
            padding: '10px 12px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ fontSize: '0.82rem', color: '#0f172a' }}>
            <div style={{ fontWeight: 700 }}>📄 {meta.fileName}</div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>
              Dung lượng: <strong>{formatFileSizeMB(meta.fileSize)}</strong>
              {meta.entityCount ? ` • ${meta.entityCount.toLocaleString('vi-VN')} đối tượng CAD` : ''}
              {meta.layerCount ? ` • ${meta.layerCount} lớp` : ''}
            </div>
            <div style={{ marginTop: '4px' }}>
              {meta.cloudSynced ? (
                <span style={{ fontSize: '0.73rem', fontWeight: 700, color: '#047857', background: '#ecfdf5', border: '1px solid #a7f3d0', padding: '2px 8px', borderRadius: '999px' }}>
                  ☁️ Đã đồng bộ đám mây (xem được trên mọi máy & điện thoại)
                </span>
              ) : (
                <span style={{ fontSize: '0.73rem', fontWeight: 600, color: '#b45309', background: '#fffbeb', border: '1px solid #fde68a', padding: '2px 8px', borderRadius: '999px' }}>
                  💾 Mới lưu trên máy này — bấm "Đồng bộ đám mây" để xem trên điện thoại
                </span>
              )}
            </div>
            {meta.cloudError && !meta.cloudSynced && (
              <div style={{ fontSize: '0.72rem', color: '#b91c1c', marginTop: '4px' }}>
                ⚠️ {meta.cloudError}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {!meta.cloudSynced && (
              <button
                type="button"
                onClick={handleSyncToCloud}
                disabled={isProcessing}
                style={{
                  padding: '6px 11px',
                  borderRadius: '7px',
                  border: 'none',
                  background: '#059669',
                  color: 'white',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  cursor: isProcessing ? 'wait' : 'pointer',
                }}
              >
                ☁️ Đồng bộ đám mây
              </button>
            )}
            {onOpenViewer && (
              <button
                type="button"
                onClick={onOpenViewer}
                style={{
                  padding: '6px 12px',
                  borderRadius: '7px',
                  border: 'none',
                  background: '#0284c7',
                  color: 'white',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                🗺️ Mở xem ngay
              </button>
            )}
            <button
              type="button"
              onClick={handleDelete}
              disabled={isProcessing}
              style={{
                padding: '6px 10px',
                borderRadius: '7px',
                border: '1px solid #fecaca',
                background: '#fef2f2',
                color: '#dc2626',
                fontWeight: 600,
                fontSize: '0.78rem',
                cursor: 'pointer',
              }}
            >
              🗑️ Xóa
            </button>
          </div>
        </div>
      )}

      {isProcessing && (
        <div
          style={{
            fontSize: '0.8rem',
            color: '#0369a1',
            fontWeight: 600,
            background: '#e0f2fe',
            padding: '8px 12px',
            borderRadius: '8px',
          }}
        >
          ⏳ {statusMsg || 'Đang xử lý file bản đồ...'}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <input
          ref={fileInputRef}
          type="file"
          accept=".dwg,.pdf,.png,.jpg,.jpeg,.webp,.svg"
          onChange={handleFileChange}
          style={{ display: 'none' }}
        />
        <button
          type="button"
          disabled={isProcessing}
          onClick={() => fileInputRef.current?.click()}
          style={{
            padding: '8px 14px',
            borderRadius: '8px',
            border: '1.5px solid #0284c7',
            background: isProcessing ? '#94a3b8' : '#ffffff',
            color: isProcessing ? '#ffffff' : '#0369a1',
            fontWeight: 700,
            fontSize: '0.82rem',
            cursor: isProcessing ? 'wait' : 'pointer',
          }}
        >
          {isProcessing ? '⏳ Đang xử lý...' : (meta ? '🔄 Tải lên file bản đồ khác (.dwg / .pdf / ảnh)' : '📤 Tải lên bản đồ (.dwg / .pdf / ảnh)')}
        </button>
      </div>
    </div>
  );
};
