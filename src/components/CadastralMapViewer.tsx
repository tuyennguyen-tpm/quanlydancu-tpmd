import React, { useEffect, useRef, useState } from 'react';
import {
  formatFileSizeMB,
  getCadastralMap,
  processAndSaveCadastralMap,
  type CadastralMapRecord,
} from '../services/cadastralMapDb';
import { showToast } from '../utils/toast';

interface CadastralMapViewerProps {
  isGuest?: boolean;
}

export const CadastralMapViewer: React.FC<CadastralMapViewerProps> = ({ isGuest = false }) => {
  const [record, setRecord] = useState<CadastralMapRecord | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');

  // Zoom & Pan state
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, origX: 0, origY: 0 });
  const [darkBg, setDarkBg] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadMap = async () => {
    setLoading(true);
    try {
      const rec = await getCadastralMap();
      setRecord(rec);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMap();
    const handler = () => loadMap();
    window.addEventListener('cadastral-map-updated', handler);
    return () => window.removeEventListener('cadastral-map-updated', handler);
  }, []);

  useEffect(() => {
    if (!record) {
      setPreviewUrl('');
      return;
    }
    const blobToShow = record.fileType === 'dwg' ? record.svgBlob : record.originalBlob;
    if (!blobToShow) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(blobToShow);
    setPreviewUrl(url);
    setScale(1);
    setOffset({ x: 0, y: 0 });
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [record]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      setIsUploading(true);
      setUploadStatus('Đang chuẩn bị...');
      await processAndSaveCadastralMap(file, (msg) => setUploadStatus(msg));
      await loadMap();
      showToast(`Đã tải lên bản đồ "${file.name}" thành công!`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Lỗi khi tải lên bản đồ.', 'danger');
    } finally {
      setIsUploading(false);
      setUploadStatus('');
    }
  };

  const handleDownloadOriginal = () => {
    if (!record?.originalBlob) return;
    const url = URL.createObjectURL(record.originalBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = record.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    setScale(prev => Math.min(25, Math.max(0.25, prev * factor)));
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, origX: offset.x, origY: offset.y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    setOffset({
      x: dragStartRef.current.origX + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.origY + (e.clientY - dragStartRef.current.y),
    });
  };

  const handleMouseUp = () => setIsDragging(false);

  const handleResetView = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  if (loading) {
    return (
      <div style={{ padding: '48px', textAlign: 'center', color: '#64748b', background: '#fff', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
        ⏳ Đang tải bản đồ địa chính...
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <input
        ref={fileInputRef}
        type="file"
        accept=".dwg,.pdf,.png,.jpg,.jpeg,.webp,.svg"
        onChange={handleUpload}
        style={{ display: 'none' }}
      />

      {!record ? (
        <div
          style={{
            background: '#ffffff',
            border: '1.5px dashed #93c5fd',
            borderRadius: '14px',
            padding: '48px 24px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <div style={{ fontSize: '2.5rem' }}>📐</div>
          <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#0f172a' }}>
            Chưa có bản đồ địa chính / tổng mặt bằng
          </h3>
          <p style={{ margin: 0, maxWidth: '480px', fontSize: '0.88rem', color: '#64748b', lineHeight: 1.5 }}>
            Bạn có thể tải trực tiếp file <strong>AutoCAD (.dwg)</strong> (không cần cài AutoCAD), <strong>PDF</strong> hoặc <strong>Ảnh bản đồ</strong> tại đây hoặc trong mục <strong>Cài đặt</strong> để xem phóng to/thu nhỏ trực tiếp.
          </p>
          {isUploading && (
            <div style={{ fontSize: '0.84rem', color: '#0369a1', fontWeight: 600, background: '#e0f2fe', padding: '8px 14px', borderRadius: '8px' }}>
              ⏳ {uploadStatus || 'Đang xử lý bản vẽ...'}
            </div>
          )}
          {!isGuest && (
            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              style={{
                marginTop: '6px',
                padding: '10px 20px',
                borderRadius: '10px',
                border: 'none',
                background: '#0284c7',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: '0.9rem',
                cursor: isUploading ? 'wait' : 'pointer',
              }}
            >
              {isUploading ? '⏳ Đang chuyển đổi file...' : '📤 Tải lên bản đồ (.dwg / .pdf / ảnh)'}
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Thanh điều khiển bản đồ CAD */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              padding: '10px 14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 700, fontSize: '0.88rem', color: '#0f172a' }}>
                📄 {record.fileName}
              </span>
              <span style={{ fontSize: '0.76rem', color: '#64748b', background: '#f1f5f9', padding: '2px 8px', borderRadius: '999px' }}>
                {formatFileSizeMB(record.fileSize)}
                {record.entityCount ? ` • ${record.entityCount.toLocaleString('vi-VN')} đối tượng` : ''}
                {record.layerCount ? ` • ${record.layerCount} lớp` : ''}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              {record.fileType !== 'pdf' && (
                <>
                  <button
                    type="button"
                    onClick={() => setScale(s => Math.max(0.25, s / 1.35))}
                    style={{ padding: '5px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 700, cursor: 'pointer' }}
                    title="Thu nhỏ"
                  >
                    −
                  </button>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, minWidth: '48px', textAlign: 'center', color: '#334155' }}>
                    {Math.round(scale * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setScale(s => Math.min(25, s * 1.35))}
                    style={{ padding: '5px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 700, cursor: 'pointer' }}
                    title="Phóng to"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={handleResetView}
                    style={{ padding: '5px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Đặt lại
                  </button>
                  <button
                    type="button"
                    onClick={() => setDarkBg(v => !v)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '7px',
                      border: '1px solid #cbd5e1',
                      background: darkBg ? '#0f172a' : '#fff',
                      color: darkBg ? '#f8fafc' : '#0f172a',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {darkBg ? '🌙 Nền tối CAD' : '☀️ Nền sáng'}
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleDownloadOriginal}
                style={{
                  padding: '5px 10px',
                  borderRadius: '7px',
                  border: '1px solid #bae6fd',
                  background: '#f0f9ff',
                  color: '#0369a1',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                ⬇️ Tải file gốc
              </button>

              {!isGuest && (
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    padding: '5px 10px',
                    borderRadius: '7px',
                    border: '1px solid #cbd5e1',
                    background: '#fff',
                    color: '#334155',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: isUploading ? 'wait' : 'pointer',
                  }}
                >
                  {isUploading ? '⏳ Đang tải...' : '🔄 Đổi file'}
                </button>
              )}
            </div>
          </div>

          {isUploading && (
            <div style={{ fontSize: '0.82rem', color: '#0369a1', fontWeight: 600, background: '#e0f2fe', padding: '8px 14px', borderRadius: '8px' }}>
              ⏳ {uploadStatus || 'Đang xử lý file bản đồ...'}
            </div>
          )}

          {/* Khung xem bản đồ */}
          {record.fileType === 'pdf' ? (
            <div style={{ height: '72vh', minHeight: '520px', borderRadius: '12px', overflow: 'hidden', border: '1px solid #cbd5e1', background: '#fff' }}>
              <iframe src={previewUrl} title={record.fileName} style={{ width: '100%', height: '100%', border: 'none' }} />
            </div>
          ) : (
            <div
              onWheel={handleWheel}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              style={{
                position: 'relative',
                height: '72vh',
                minHeight: '520px',
                borderRadius: '12px',
                overflow: 'hidden',
                border: '1px solid #cbd5e1',
                background: darkBg ? '#0b1120' : '#ffffff',
                cursor: isDragging ? 'grabbing' : 'grab',
                userSelect: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt={record.fileName}
                  draggable={false}
                  style={{
                    maxWidth: '96%',
                    maxHeight: '96%',
                    objectFit: 'contain',
                    transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
                    transformOrigin: 'center center',
                    willChange: 'transform',
                    pointerEvents: 'none',
                  }}
                />
              )}
              <div
                style={{
                  position: 'absolute',
                  bottom: '12px',
                  left: '12px',
                  background: 'rgba(15, 23, 42, 0.75)',
                  color: '#f8fafc',
                  fontSize: '0.75rem',
                  padding: '5px 10px',
                  borderRadius: '8px',
                  pointerEvents: 'none',
                }}
              >
                💡 Lăn chuột để phóng to/thu nhỏ • Kéo giữ chuột trái để di chuyển bản vẽ
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
