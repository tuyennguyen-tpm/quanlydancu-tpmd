import React, { useEffect, useRef, useState } from 'react';
import {
  deleteCadastralMap,
  formatFileSizeMB,
  getCadastralMapMeta,
  processAndSaveCadastralMap,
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
  };

  useEffect(() => {
    loadMeta();
    const handler = () => {
      loadMeta();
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
      showToast(`Đã tải lên bản đồ "${saved.fileName}" thành công!`, 'success');
    } catch (err: any) {
      console.error('[CadastralMapUploader] Upload error:', err);
      setStatusMsg('');
      showToast(err?.message || 'Lỗi khi tải lên bản đồ địa chính.', 'danger');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDelete = async () => {
    if (!meta) return;
    if (!window.confirm(`Bạn có chắc chắn muốn xóa file bản đồ "${meta.fileName}"?`)) return;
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
            Tải trực tiếp file <strong>.dwg</strong> (không cần cài AutoCAD), <strong>.pdf</strong> hoặc ảnh để xem phóng to/thu nhỏ trong mục <strong>Bản đồ số dân cư</strong>.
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
          </div>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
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
          {isProcessing ? '⏳ Đang chuyển đổi file...' : (meta ? '🔄 Tải lên file bản đồ khác (.dwg / .pdf / ảnh)' : '📤 Tải lên bản đồ (.dwg / .pdf / ảnh)')}
        </button>
      </div>
    </div>
  );
};
