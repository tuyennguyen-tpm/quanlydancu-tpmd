import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ensureCadDataForRecord,
  formatFileSizeMB,
  getCadastralMap,
  processAndSaveCadastralMap,
  syncCadastralMapFromCloud,
  type CadGeometryData,
  type CadTextItem,
  type CadastralMapRecord,
} from '../services/cadastralMapDb';
import { showToast } from '../utils/toast';

interface CadastralMapViewerProps {
  isGuest?: boolean;
}

/** Map AutoCAD ACI color index (1..255) to readable hex color on dark or light canvas */
const aciToColor = (aci: number, darkBg: boolean): string => {
  switch (aci) {
    case 1: return darkBg ? '#ff5555' : '#dc2626'; // Red
    case 2: return darkBg ? '#facc15' : '#ca8a04'; // Yellow
    case 3: return darkBg ? '#4ade80' : '#16a34a'; // Green
    case 4: return darkBg ? '#22d3ee' : '#0891b2'; // Cyan
    case 5: return darkBg ? '#60a5fa' : '#2563eb'; // Blue
    case 6: return darkBg ? '#e879f9' : '#c026d3'; // Magenta
    case 7: return darkBg ? '#e2e8f0' : '#0f172a'; // White/Black
    case 8: return darkBg ? '#94a3b8' : '#64748b'; // Gray
    case 9: return darkBg ? '#cbd5e1' : '#475569'; // Light Gray
    default: {
      if (aci >= 10 && aci < 40) return darkBg ? '#fb923c' : '#ea580c';
      if (aci >= 40 && aci < 80) return darkBg ? '#a3e635' : '#65a30d';
      if (aci >= 80 && aci < 130) return darkBg ? '#34d399' : '#059669';
      if (aci >= 130 && aci < 180) return darkBg ? '#38bdf8' : '#0284c7';
      if (aci >= 180 && aci < 220) return darkBg ? '#a78bfa' : '#7c3aed';
      if (aci >= 220 && aci < 250) return darkBg ? '#f472b6' : '#db2777';
      return darkBg ? '#cbd5e1' : '#334155';
    }
  }
};

export const CadastralMapViewer: React.FC<CadastralMapViewerProps> = ({ isGuest = false }) => {
  const [record, setRecord] = useState<CadastralMapRecord | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [loadingMsg, setLoadingMsg] = useState('Đang tải bản đồ địa chính...');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');

  // Image Zoom & Pan state (for non-DWG image files)
  const [imgScale, setImgScale] = useState(1);
  const [imgOffset, setImgOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, origX: 0, origY: 0 });

  // CAD Canvas viewport state (world center & pixels-per-world-unit)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [darkBg, setDarkBg] = useState(true);
  const [showText, setShowText] = useState(true);
  const [zoomPercent, setZoomPercent] = useState(100);
  const viewRef = useRef({
    cx: 0,
    cy: 0,
    ppu: 1, // pixels per world unit (meter)
    basePpu: 1,
  });

  // Search text on CAD drawing
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightPoint, setHighlightPoint] = useState<{ x: number; y: number; label: string } | null>(null);

  // Mobile touch pan & pinch-zoom tracking
  const touchRef = useRef<{
    mode: 'none' | 'pan' | 'pinch';
    startX: number;
    startY: number;
    origCx: number;
    origCy: number;
    startDist: number;
    origPpu: number;
  }>({ mode: 'none', startX: 0, startY: 0, origCx: 0, origCy: 0, startDist: 0, origPpu: 1 });

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadMap = useCallback(async () => {
    setLoading(true);
    setLoadingMsg('Đang tải bản đồ địa chính...');
    try {
      // 1. Đọc bản cục bộ trước cho nhanh, đồng thời đồng bộ từ đám mây nếu máy/điện thoại chưa có hoặc có bản mới hơn
      let rec = await getCadastralMap();
      if (!rec) {
        setLoadingMsg('Đang kiểm tra & tải bản đồ từ đám mây...');
        rec = await syncCadastralMapFromCloud((m) => setLoadingMsg(m));
      } else {
        // Kiểm tra ngầm xem có bản mới hơn trên đám mây không
        syncCadastralMapFromCloud().then(cloudRec => {
          if (cloudRec && cloudRec.uploadedAt !== rec?.uploadedAt) {
            setRecord(cloudRec);
          }
        }).catch(() => {});
      }

      if (rec && rec.fileType === 'dwg' && !rec.cadData && rec.originalBlob) {
        setLoadingMsg('Đang nâng cấp dữ liệu bản vẽ DWG để hiển thị siêu mượt...');
        const upgraded = await ensureCadDataForRecord(rec, (m) => setLoadingMsg(m));
        setRecord(upgraded);
      } else {
        setRecord(rec);
      }
    } catch (err: any) {
      console.error('[CadastralMapViewer] loadMap error:', err);
      showToast(err?.message || 'Lỗi khi đọc dữ liệu bản đồ.', 'danger');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMap();
    const handler = () => loadMap();
    window.addEventListener('cadastral-map-updated', handler);
    return () => window.removeEventListener('cadastral-map-updated', handler);
  }, [loadMap]);

  // Preview URL only for PDF & Image files
  useEffect(() => {
    if (!record || record.fileType === 'dwg') {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(record.originalBlob);
    setPreviewUrl(url);
    setImgScale(1);
    setImgOffset({ x: 0, y: 0 });
    return () => URL.revokeObjectURL(url);
  }, [record]);

  // Draw CAD geometry onto HTML5 Canvas
  const drawCadCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    const cad: CadGeometryData | undefined = record?.cadData;
    if (!canvas || !container || !cad) return;

    const rect = container.getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(300, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Clear background
    ctx.fillStyle = darkBg ? '#0b1120' : '#ffffff';
    ctx.fillRect(0, 0, w, h);

    const { cx, cy, ppu } = viewRef.current;
    const halfW = w / 2;
    const halfH = h / 2;

    // Visible world bounds for frustum culling
    const viewMinX = cx - halfW / ppu;
    const viewMaxX = cx + halfW / ppu;
    const viewMinY = cy - halfH / ppu;
    const viewMaxY = cy + halfH / ppu;

    const toScreenX = (wx: number) => halfW + (wx - cx) * ppu;
    const toScreenY = (wy: number) => halfH - (wy - cy) * ppu; // Y-up CAD -> Y-down Canvas

    // Batch segments by color for blazing-fast rendering
    const segs = cad.segments;
    const segColors = cad.segmentColors;
    const segCount = segColors.length;
    const byColor = new Map<string, number[]>();

    for (let i = 0; i < segCount; i++) {
      const idx = i * 4;
      const x1 = segs[idx];
      const y1 = segs[idx + 1];
      const x2 = segs[idx + 2];
      const y2 = segs[idx + 3];

      // Fast frustum cull
      if (
        (x1 < viewMinX && x2 < viewMinX) ||
        (x1 > viewMaxX && x2 > viewMaxX) ||
        (y1 < viewMinY && y2 < viewMinY) ||
        (y1 > viewMaxY && y2 > viewMaxY)
      ) {
        continue;
      }

      const sx1 = toScreenX(x1);
      const sy1 = toScreenY(y1);
      const sx2 = toScreenX(x2);
      const sy2 = toScreenY(y2);

      // Skip sub-pixel tiny noise when zoomed far out
      if (Math.abs(sx2 - sx1) < 0.35 && Math.abs(sy2 - sy1) < 0.35) continue;

      const color = aciToColor(segColors[i], darkBg);
      let arr = byColor.get(color);
      if (!arr) {
        arr = [];
        byColor.set(color, arr);
      }
      arr.push(sx1, sy1, sx2, sy2);
    }

    ctx.lineWidth = 1;
    byColor.forEach((coords, color) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      for (let i = 0; i < coords.length; i += 4) {
        ctx.moveTo(coords[i], coords[i + 1]);
        ctx.lineTo(coords[i + 2], coords[i + 3]);
      }
      ctx.stroke();
    });

    // Draw circles
    const circles = cad.circles;
    const cColors = cad.circleColors;
    for (let i = 0; i < cColors.length; i++) {
      const cxW = circles[i * 3];
      const cyW = circles[i * 3 + 1];
      const rW = circles[i * 3 + 2];
      if (cxW + rW < viewMinX || cxW - rW > viewMaxX || cyW + rW < viewMinY || cyW - rW > viewMaxY) continue;
      const rPx = rW * ppu;
      if (rPx < 0.5) continue;
      ctx.beginPath();
      ctx.strokeStyle = aciToColor(cColors[i], darkBg);
      ctx.arc(toScreenX(cxW), toScreenY(cyW), rPx, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw texts (only when font size on screen is readable >= 7px, capped at 2500 labels per frame for 60fps)
    if (showText && cad.texts.length > 0) {
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      let drawnTexts = 0;
      const maxTexts = 2500;

      for (let i = 0; i < cad.texts.length; i++) {
        const t = cad.texts[i];
        if (t.x < viewMinX || t.x > viewMaxX || t.y < viewMinY || t.y > viewMaxY) continue;
        const pxSize = Math.min(24, t.h * ppu);
        if (pxSize < 7.5) continue;

        ctx.font = `${Math.round(pxSize)}px "Segoe UI", Arial, sans-serif`;
        ctx.fillStyle = aciToColor(t.c, darkBg);
        ctx.fillText(t.text, toScreenX(t.x), toScreenY(t.y));
        drawnTexts++;
        if (drawnTexts >= maxTexts) break;
      }
    }

    // Draw search highlight ring if active
    if (highlightPoint) {
      const hx = toScreenX(highlightPoint.x);
      const hy = toScreenY(highlightPoint.y);
      ctx.beginPath();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 3;
      ctx.arc(hx, hy, 22, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.2)';
      ctx.arc(hx, hy, 22, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = 'bold 13px "Segoe UI", Arial, sans-serif';
      const tag = `📍 ${highlightPoint.label}`;
      const tw = ctx.measureText(tag).width + 14;
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(hx + 26, hy - 13, tw, 24);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(tag, hx + 33, hy - 1);
    }

    ctx.restore();
  }, [record, darkBg, showText, highlightPoint]);

  // Fit entire CAD drawing into viewport
  const fitCadToView = useCallback(() => {
    const container = containerRef.current;
    const cad = record?.cadData;
    if (!container || !cad) return;
    const rect = container.getBoundingClientRect();
    const w = Math.max(300, rect.width);
    const h = Math.max(300, rect.height);
    const worldW = Math.max(1, cad.maxX - cad.minX);
    const worldH = Math.max(1, cad.maxY - cad.minY);
    const ppu = Math.min((w * 0.92) / worldW, (h * 0.92) / worldH);
    viewRef.current = {
      cx: (cad.minX + cad.maxX) / 2,
      cy: (cad.minY + cad.maxY) / 2,
      ppu,
      basePpu: ppu,
    };
    setZoomPercent(100);
    drawCadCanvas();
  }, [record, drawCadCanvas]);

  // Fit on initial load & window resize
  useEffect(() => {
    if (record?.fileType === 'dwg' && record.cadData) {
      const timer = setTimeout(() => fitCadToView(), 30);
      const onResize = () => drawCadCanvas();
      window.addEventListener('resize', onResize);
      return () => {
        clearTimeout(timer);
        window.removeEventListener('resize', onResize);
      };
    }
  }, [record, fitCadToView, drawCadCanvas]);

  // Redraw when visual options change
  useEffect(() => {
    if (record?.fileType === 'dwg' && record.cadData) {
      drawCadCanvas();
    }
  }, [darkBg, showText, highlightPoint, record, drawCadCanvas]);

  // CAD Canvas zoom centered on mouse pointer
  const handleCadWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const halfW = rect.width / 2;
    const halfH = rect.height / 2;

    const v = viewRef.current;
    const worldBeforeX = v.cx + (mx - halfW) / v.ppu;
    const worldBeforeY = v.cy - (my - halfH) / v.ppu;

    const factor = e.deltaY < 0 ? 1.25 : 1 / 1.25;
    const nextPpu = Math.min(v.basePpu * 200, Math.max(v.basePpu * 0.25, v.ppu * factor));
    v.ppu = nextPpu;
    v.cx = worldBeforeX - (mx - halfW) / nextPpu;
    v.cy = worldBeforeY + (my - halfH) / nextPpu;

    setZoomPercent(Math.round((v.ppu / v.basePpu) * 100));
    drawCadCanvas();
  };

  const handleCadZoomBtn = (factor: number) => {
    const v = viewRef.current;
    v.ppu = Math.min(v.basePpu * 200, Math.max(v.basePpu * 0.25, v.ppu * factor));
    setZoomPercent(Math.round((v.ppu / v.basePpu) * 100));
    drawCadCanvas();
  };

  const handleCadMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, origX: viewRef.current.cx, origY: viewRef.current.cy };
  };

  const handleCadMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    const v = viewRef.current;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    v.cx = dragStartRef.current.origX - dx / v.ppu;
    v.cy = dragStartRef.current.origY + dy / v.ppu;
    drawCadCanvas();
  };

  const handleCadMouseUp = () => setIsDragging(false);

  // Mobile touch handlers (1-finger pan + 2-finger pinch zoom)
  const handleCadTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const v = viewRef.current;
    if (e.touches.length === 1) {
      touchRef.current = {
        mode: 'pan',
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        origCx: v.cx,
        origCy: v.cy,
        startDist: 0,
        origPpu: v.ppu,
      };
    } else if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchRef.current = {
        mode: 'pinch',
        startX: (e.touches[0].clientX + e.touches[1].clientX) / 2,
        startY: (e.touches[0].clientY + e.touches[1].clientY) / 2,
        origCx: v.cx,
        origCy: v.cy,
        startDist: Math.hypot(dx, dy) || 1,
        origPpu: v.ppu,
      };
    }
  };

  const handleCadTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const v = viewRef.current;
    const t = touchRef.current;
    if (t.mode === 'pan' && e.touches.length === 1) {
      const dx = e.touches[0].clientX - t.startX;
      const dy = e.touches[0].clientY - t.startY;
      v.cx = t.origCx - dx / v.ppu;
      v.cy = t.origCy + dy / v.ppu;
      drawCadCanvas();
    } else if (t.mode === 'pinch' && e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy) || 1;
      const nextPpu = Math.min(v.basePpu * 200, Math.max(v.basePpu * 0.25, t.origPpu * (dist / t.startDist)));
      v.ppu = nextPpu;
      setZoomPercent(Math.round((v.ppu / v.basePpu) * 100));
      drawCadCanvas();
    }
  };

  const handleCadTouchEnd = () => {
    touchRef.current.mode = 'none';
  };

  // Search matching text labels in CAD
  const searchResults = useMemo<CadTextItem[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !record?.cadData?.texts) return [];
    const results: CadTextItem[] = [];
    for (let i = 0; i < record.cadData.texts.length; i++) {
      const t = record.cadData.texts[i];
      if (t.text.toLowerCase().includes(q)) {
        results.push(t);
        if (results.length >= 12) break;
      }
    }
    return results;
  }, [searchQuery, record]);

  const jumpToTextItem = (item: CadTextItem) => {
    const v = viewRef.current;
    v.cx = item.x;
    v.cy = item.y;
    v.ppu = Math.max(v.basePpu * 18, 12 / Math.max(0.2, item.h));
    setZoomPercent(Math.round((v.ppu / v.basePpu) * 100));
    setHighlightPoint({ x: item.x, y: item.y, label: item.text });
    setSearchQuery('');
    setShowText(true);
    drawCadCanvas();
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      setIsUploading(true);
      setUploadStatus('Đang chuẩn bị...');
      await processAndSaveCadastralMap(file, (msg) => setUploadStatus(msg));
      setHighlightPoint(null);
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

  if (loading) {
    return (
      <div style={{ padding: '48px', textAlign: 'center', color: '#0369a1', fontWeight: 600, background: '#f0f9ff', borderRadius: '14px', border: '1px solid #bae6fd' }}>
        ⏳ {loadingMsg}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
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
              gap: '8px',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              padding: '10px 14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 700, fontSize: '0.86rem', color: '#0f172a' }}>
                📄 {record.fileName}
              </span>
              <span style={{ fontSize: '0.75rem', color: '#64748b', background: '#f1f5f9', padding: '2px 8px', borderRadius: '999px' }}>
                {formatFileSizeMB(record.fileSize)}
                {record.entityCount ? ` • ${record.entityCount.toLocaleString('vi-VN')} đối tượng` : ''}
                {record.layerCount ? ` • ${record.layerCount} lớp` : ''}
              </span>

              {/* Tìm kiếm số thửa / chữ trên bản vẽ DWG */}
              {record.fileType === 'dwg' && record.cadData && record.cadData.texts.length > 0 && (
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="🔍 Tìm số thửa / chữ trên bản vẽ..."
                    style={{
                      padding: '5px 10px',
                      borderRadius: '7px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.8rem',
                      width: '215px',
                      background: '#f8fafc',
                    }}
                  />
                  {searchResults.length > 0 && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '100%',
                        left: 0,
                        right: 0,
                        marginTop: '4px',
                        background: '#ffffff',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        boxShadow: '0 10px 25px rgba(0,0,0,0.15)',
                        zIndex: 60,
                        maxHeight: '220px',
                        overflowY: 'auto',
                      }}
                    >
                      {searchResults.map((item, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => jumpToTextItem(item)}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            padding: '7px 10px',
                            border: 'none',
                            borderBottom: '1px solid #f1f5f9',
                            background: '#ffffff',
                            fontSize: '0.8rem',
                            cursor: 'pointer',
                            color: '#0f172a',
                          }}
                        >
                          📍 <strong>{item.text}</strong>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              {record.fileType === 'dwg' && (
                <>
                  <button
                    type="button"
                    onClick={() => handleCadZoomBtn(1 / 1.4)}
                    style={{ padding: '5px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 700, cursor: 'pointer' }}
                    title="Thu nhỏ"
                  >
                    −
                  </button>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, minWidth: '50px', textAlign: 'center', color: '#334155' }}>
                    {zoomPercent}%
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCadZoomBtn(1.4)}
                    style={{ padding: '5px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 700, cursor: 'pointer' }}
                    title="Phóng to"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHighlightPoint(null);
                      fitCadToView();
                    }}
                    style={{ padding: '5px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Toàn bản đồ
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowText(v => !v)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '7px',
                      border: '1px solid #cbd5e1',
                      background: showText ? '#eff6ff' : '#f8fafc',
                      color: showText ? '#1d4ed8' : '#64748b',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {showText ? '🔤 Hiện chữ' : '🔤 Ẩn chữ'}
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

              {record.fileType === 'image' && (
                <>
                  <button type="button" onClick={() => setImgScale(s => Math.max(0.25, s / 1.35))} style={{ padding: '5px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 700, cursor: 'pointer' }}>−</button>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, minWidth: '48px', textAlign: 'center' }}>{Math.round(imgScale * 100)}%</span>
                  <button type="button" onClick={() => setImgScale(s => Math.min(25, s * 1.35))} style={{ padding: '5px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 700, cursor: 'pointer' }}>+</button>
                  <button type="button" onClick={() => { setImgScale(1); setImgOffset({ x: 0, y: 0 }); }} style={{ padding: '5px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}>Đặt lại</button>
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

          {/* Khung hiển thị */}
          {record.fileType === 'dwg' && record.cadData ? (
            <div
              ref={containerRef}
              style={{
                position: 'relative',
                height: '72vh',
                minHeight: '520px',
                borderRadius: '12px',
                overflow: 'hidden',
                border: '1px solid #cbd5e1',
                background: darkBg ? '#0b1120' : '#ffffff',
                userSelect: 'none',
              }}
            >
              <canvas
                ref={canvasRef}
                onWheel={handleCadWheel}
                onMouseDown={handleCadMouseDown}
                onMouseMove={handleCadMouseMove}
                onMouseUp={handleCadMouseUp}
                onMouseLeave={handleCadMouseUp}
                onTouchStart={handleCadTouchStart}
                onTouchMove={handleCadTouchMove}
                onTouchEnd={handleCadTouchEnd}
                style={{
                  display: 'block',
                  width: '100%',
                  height: '100%',
                  cursor: isDragging ? 'grabbing' : 'grab',
                  touchAction: 'none',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  bottom: '12px',
                  left: '12px',
                  background: 'rgba(15, 23, 42, 0.8)',
                  color: '#f8fafc',
                  fontSize: '0.75rem',
                  padding: '5px 10px',
                  borderRadius: '8px',
                  pointerEvents: 'none',
                }}
              >
                💡 Lăn chuột để phóng to tại vị trí trỏ chuột (phóng to sẽ tự hiện số thửa & chữ) • Kéo chuột trái để di chuyển
              </div>
            </div>
          ) : record.fileType === 'pdf' ? (
            <div style={{ height: '72vh', minHeight: '520px', borderRadius: '12px', overflow: 'hidden', border: '1px solid #cbd5e1', background: '#fff' }}>
              <iframe src={previewUrl} title={record.fileName} style={{ width: '100%', height: '100%', border: 'none' }} />
            </div>
          ) : (
            <div
              onWheel={(e) => {
                e.preventDefault();
                const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
                setImgScale(prev => Math.min(25, Math.max(0.25, prev * factor)));
              }}
              onMouseDown={(e) => {
                if (e.button !== 0) return;
                setIsDragging(true);
                dragStartRef.current = { x: e.clientX, y: e.clientY, origX: imgOffset.x, origY: imgOffset.y };
              }}
              onMouseMove={(e) => {
                if (!isDragging) return;
                setImgOffset({
                  x: dragStartRef.current.origX + (e.clientX - dragStartRef.current.x),
                  y: dragStartRef.current.origY + (e.clientY - dragStartRef.current.y),
                });
              }}
              onMouseUp={() => setIsDragging(false)}
              onMouseLeave={() => setIsDragging(false)}
              style={{
                position: 'relative',
                height: '72vh',
                minHeight: '520px',
                borderRadius: '12px',
                overflow: 'hidden',
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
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
                    transform: `translate3d(${imgOffset.x}px, ${imgOffset.y}px, 0) scale(${imgScale})`,
                    transformOrigin: 'center center',
                    willChange: 'transform',
                    pointerEvents: 'none',
                  }}
                />
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
