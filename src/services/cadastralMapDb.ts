// IndexedDB storage + client-side DWG-to-Canvas-Geometry converter (100% offline, lazy-loaded)
// Extracts compact typed arrays (lines, polylines, circles, cleaned texts) with robust bounds
// so even 100,000+ entity VN-2000 cadastral DWG maps render crisply at 60fps.

export interface CadTextItem {
  x: number;
  y: number;
  text: string;
  h: number;
  c: number; // AutoCAD ACI color index
}

export interface CadGeometryData {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** Packed [x1, y1, x2, y2, ...] */
  segments: Float64Array;
  /** Color index per segment */
  segmentColors: Uint16Array;
  /** Packed [cx, cy, r, ...] */
  circles: Float64Array;
  circleColors: Uint16Array;
  texts: CadTextItem[];
}

export interface CadastralMapMeta {
  id: string;
  fileName: string;
  fileType: 'dwg' | 'pdf' | 'image';
  fileSize: number;
  uploadedAt: string;
  entityCount?: number;
  layerCount?: number;
}

export interface CadastralMapRecord extends CadastralMapMeta {
  originalBlob: Blob;
  cadData?: CadGeometryData;
  svgBlob?: Blob; // legacy field kept optional for backward compatibility
}

const DB_NAME = 'tdp_cadastral_maps_db';
const STORE_NAME = 'maps';
const DB_VERSION = 1;
const MAP_RECORD_ID = 'main_cadastral_map';

const openMapDb = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Trình duyệt không hỗ trợ IndexedDB.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Không thể mở kho lưu trữ bản đồ.'));
  });
};

const putRecord = async (record: CadastralMapRecord): Promise<void> => {
  const db = await openMapDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Lỗi khi lưu bản đồ vào IndexedDB.'));
    };
  });
};

export const getCadastralMap = async (): Promise<CadastralMapRecord | null> => {
  try {
    const db = await openMapDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(MAP_RECORD_ID);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as CadastralMapRecord) || null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch (err) {
    console.error('[CadastralMapDb] getCadastralMap error:', err);
    return null;
  }
};

export const getCadastralMapMeta = async (): Promise<CadastralMapMeta | null> => {
  const rec = await getCadastralMap();
  if (!rec) return null;
  return {
    id: rec.id,
    fileName: rec.fileName,
    fileType: rec.fileType,
    fileSize: rec.fileSize,
    uploadedAt: rec.uploadedAt,
    entityCount: rec.entityCount,
    layerCount: rec.layerCount,
  };
};

export const deleteCadastralMap = async (): Promise<void> => {
  const db = await openMapDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(MAP_RECORD_ID);
    tx.oncomplete = () => {
      db.close();
      window.dispatchEvent(new CustomEvent('cadastral-map-updated'));
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Lỗi khi xóa bản đồ.'));
    };
  });
};

/** Clean AutoCAD MTEXT formatting escapes like \H1x; \W0.85; \fArial; \P { } */
const cleanCadText = (raw: string): string => {
  if (!raw) return '';
  return raw
    .replace(/\\P/g, ' ')
    .replace(/\\[A-Za-z][^;]*;/g, '')
    .replace(/\\~/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};

/** Parse a DWG Blob into compact Canvas geometry with outlier-resistant bounds */
export const parseDwgBlobToCadData = async (
  blob: Blob,
  onProgress?: (status: string) => void
): Promise<{ cadData: CadGeometryData; entityCount: number; layerCount: number }> => {
  onProgress?.('Đang khởi tạo bộ đọc bản vẽ AutoCAD (.dwg)...');
  const { Dwg_File_Type, LibreDwg } = await import('@mlightcad/libredwg-web');
  const wasmPath = new URL('./wasm/', window.location.href).href;
  const libredwg = await LibreDwg.create(wasmPath);

  onProgress?.('Đang đọc dữ liệu bản vẽ DWG (có thể mất vài giây với file lớn)...');
  const arrayBuffer = await blob.arrayBuffer();
  const dwgPtr = libredwg.dwg_read_data(arrayBuffer, Dwg_File_Type.DWG);
  if (!dwgPtr) {
    throw new Error('Không thể giải mã file DWG này. File có thể bị hỏng hoặc phiên bản chưa hỗ trợ.');
  }

  try {
    onProgress?.('Đang trích xuất hình học và chữ từ bản vẽ CAD...');
    const model: any = libredwg.convert(dwgPtr);
    const entities: any[] = model?.entities || [];
    const layers: any[] = model?.tables?.LAYER?.entries || [];

    const layerColorMap = new Map<string, number>();
    for (const l of layers) {
      if (l?.name) {
        layerColorMap.set(l.name, Math.abs(l.colorIndex || 7));
      }
    }

    const resolveColor = (e: any): number => {
      const ci = e?.colorIndex;
      if (typeof ci === 'number' && ci > 0 && ci < 256) return ci;
      if (e?.layer && layerColorMap.has(e.layer)) return layerColorMap.get(e.layer)!;
      return 7;
    };

    const segList: number[] = [];
    const segColors: number[] = [];
    const circList: number[] = [];
    const circColors: number[] = [];
    const texts: CadTextItem[] = [];
    const sampleXs: number[] = [];
    const sampleYs: number[] = [];

    const pushSeg = (x1: number, y1: number, x2: number, y2: number, c: number) => {
      if (!isFinite(x1) || !isFinite(y1) || !isFinite(x2) || !isFinite(y2)) return;
      segList.push(x1, y1, x2, y2);
      segColors.push(c);
      sampleXs.push(x1, x2);
      sampleYs.push(y1, y2);
    };

    for (let i = 0; i < entities.length; i++) {
      const e = entities[i];
      if (!e || e.isVisible === false) continue;
      const c = resolveColor(e);

      if (e.type === 'LINE') {
        const s = e.startPoint;
        const end = e.endPoint;
        if (s && end) pushSeg(s.x, s.y, end.x, end.y, c);
      } else if (e.type === 'LWPOLYLINE' || e.type === 'POLYLINE2D' || e.type === 'LEADER') {
        const verts: any[] = e.vertices || [];
        if (verts.length >= 2) {
          for (let j = 0; j < verts.length - 1; j++) {
            pushSeg(verts[j].x, verts[j].y, verts[j + 1].x, verts[j + 1].y, c);
          }
          const isClosed = e.type !== 'LEADER' && Boolean((e.flag || 0) & 1);
          if (isClosed) {
            pushSeg(verts[verts.length - 1].x, verts[verts.length - 1].y, verts[0].x, verts[0].y, c);
          }
        }
      } else if (e.type === 'CIRCLE') {
        const ct = e.center;
        const r = e.radius;
        if (ct && isFinite(ct.x) && isFinite(ct.y) && isFinite(r) && r > 0) {
          circList.push(ct.x, ct.y, r);
          circColors.push(c);
          sampleXs.push(ct.x);
          sampleYs.push(ct.y);
        }
      } else if (e.type === 'ARC') {
        const ct = e.center;
        const r = e.radius;
        if (ct && isFinite(ct.x) && isFinite(ct.y) && isFinite(r) && r > 0) {
          const a1 = e.startAngle || 0;
          let a2 = e.endAngle || Math.PI * 2;
          if (a2 <= a1) a2 += Math.PI * 2;
          const steps = 12;
          for (let s = 0; s < steps; s++) {
            const t1 = a1 + ((a2 - a1) * s) / steps;
            const t2 = a1 + ((a2 - a1) * (s + 1)) / steps;
            pushSeg(
              ct.x + r * Math.cos(t1),
              ct.y + r * Math.sin(t1),
              ct.x + r * Math.cos(t2),
              ct.y + r * Math.sin(t2),
              c
            );
          }
        }
      } else if (e.type === 'TEXT' || e.type === 'MTEXT') {
        const pt = e.startPoint || e.insertionPoint || e.position;
        const txt = cleanCadText(e.text || '');
        if (pt && isFinite(pt.x) && isFinite(pt.y) && txt) {
          texts.push({
            x: pt.x,
            y: pt.y,
            text: txt,
            h: isFinite(e.textHeight) && e.textHeight > 0 ? e.textHeight : 1.5,
            c,
          });
          sampleXs.push(pt.x);
          sampleYs.push(pt.y);
        }
      }
    }

    if (sampleXs.length === 0) {
      throw new Error('File DWG không chứa đối tượng hình học hiển thị được.');
    }

    // Compute robust bounding box using 0.5% - 99.5% percentiles to ignore stray outlier points at (0,0)
    sampleXs.sort((a, b) => a - b);
    sampleYs.sort((a, b) => a - b);
    const lowIdx = Math.floor(sampleXs.length * 0.005);
    const highIdx = Math.min(sampleXs.length - 1, Math.floor(sampleXs.length * 0.995));
    const minX = sampleXs[lowIdx];
    const maxX = sampleXs[highIdx];
    const minY = sampleYs[lowIdx];
    const maxY = sampleYs[highIdx];

    const cadData: CadGeometryData = {
      minX,
      minY,
      maxX: maxX > minX ? maxX : minX + 100,
      maxY: maxY > minY ? maxY : minY + 100,
      segments: new Float64Array(segList),
      segmentColors: new Uint16Array(segColors),
      circles: new Float64Array(circList),
      circleColors: new Uint16Array(circColors),
      texts,
    };

    return {
      cadData,
      entityCount: entities.length,
      layerCount: layers.length,
    };
  } finally {
    libredwg.dwg_free(dwgPtr);
  }
};

/** Upgrade a legacy SVG-only DWG record in IndexedDB to fast Canvas cadData automatically */
export const ensureCadDataForRecord = async (
  record: CadastralMapRecord,
  onProgress?: (status: string) => void
): Promise<CadastralMapRecord> => {
  if (record.fileType !== 'dwg' || record.cadData) return record;
  const { cadData, entityCount, layerCount } = await parseDwgBlobToCadData(record.originalBlob, onProgress);
  const upgraded: CadastralMapRecord = {
    ...record,
    cadData,
    svgBlob: undefined, // free old 30MB SVG blob
    entityCount,
    layerCount,
  };
  await putRecord(upgraded);
  return upgraded;
};

export const processAndSaveCadastralMap = async (
  file: File,
  onProgress?: (status: string) => void
): Promise<CadastralMapMeta> => {
  const lower = file.name.toLowerCase();
  const isDwg = lower.endsWith('.dwg');
  const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';
  const isImage =
    /\.(png|jpe?g|webp|svg|bmp|gif)$/i.test(lower) || file.type.startsWith('image/');

  if (!isDwg && !isPdf && !isImage) {
    throw new Error('Định dạng không hỗ trợ. Vui lòng chọn file .dwg, .pdf hoặc ảnh (.png, .jpg, .svg).');
  }

  let cadData: CadGeometryData | undefined;
  let entityCount: number | undefined;
  let layerCount: number | undefined;

  if (isDwg) {
    const parsed = await parseDwgBlobToCadData(file, onProgress);
    cadData = parsed.cadData;
    entityCount = parsed.entityCount;
    layerCount = parsed.layerCount;
  }

  onProgress?.('Đang lưu bản đồ vào bộ nhớ phần mềm...');
  const record: CadastralMapRecord = {
    id: MAP_RECORD_ID,
    fileName: file.name,
    fileType: isDwg ? 'dwg' : isPdf ? 'pdf' : 'image',
    fileSize: file.size,
    uploadedAt: new Date().toISOString(),
    originalBlob: file,
    cadData,
    entityCount,
    layerCount,
  };

  await putRecord(record);
  window.dispatchEvent(new CustomEvent('cadastral-map-updated'));

  return {
    id: record.id,
    fileName: record.fileName,
    fileType: record.fileType,
    fileSize: record.fileSize,
    uploadedAt: record.uploadedAt,
    entityCount: record.entityCount,
    layerCount: record.layerCount,
  };
};

export const formatFileSizeMB = (bytes: number): string => {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};
