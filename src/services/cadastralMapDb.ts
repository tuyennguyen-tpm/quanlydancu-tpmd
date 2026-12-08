// IndexedDB storage + Supabase Storage cloud sync + client-side DWG-to-Canvas-Geometry converter
// Syncs across all computers & phones via Supabase Storage bucket 'cadastral-maps' + app_config metadata,
// while caching locally in IndexedDB for instant offline access.

import { getActualSessionUserId, getSessionUserId, supabase } from './db';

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
  cloudSynced?: boolean;
  storagePath?: string;
  publicUrl?: string;
  cloudError?: string;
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
const STORAGE_BUCKET = 'cadastral-maps';
const CONFIG_KEY = 'cadastral_map_meta';

const getEffectiveTenantUserId = async (): Promise<string | null> => {
  const isGuest = localStorage.getItem('guest_mode') === 'true';
  const guestTenantId = localStorage.getItem('guest_tenant_id');
  if (isGuest && guestTenantId) {
    return guestTenantId === 'b3c31146-3399-4add-b600-7f39f34a1bac'
      ? 'b6986043-87f9-446b-b317-80476fa67a7e'
      : guestTenantId;
  }
  const sessionId = await getSessionUserId();
  if (sessionId) return sessionId;
  return localStorage.getItem('supabase_user_id') || 'b6986043-87f9-446b-b317-80476fa67a7e';
};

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
    cloudSynced: rec.cloudSynced,
    storagePath: rec.storagePath,
    publicUrl: rec.publicUrl,
    cloudError: rec.cloudError,
  };
};

export const deleteCadastralMap = async (): Promise<void> => {
  const existing = await getCadastralMap();
  // 1. Delete locally first
  const db = await openMapDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(MAP_RECORD_ID);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Lỗi khi xóa bản đồ.'));
    };
  });

  // 2. Also remove from Supabase Storage & app_config if connected
  if (supabase) {
    try {
      const uId = await getEffectiveTenantUserId();
      if (existing?.storagePath) {
        await supabase.storage.from(STORAGE_BUCKET).remove([existing.storagePath]);
      }
      if (uId) {
        await supabase.from('app_config').delete().eq('user_id', uId).eq('key', CONFIG_KEY);
      }
    } catch (err) {
      console.warn('[CadastralMapDb] Cloud delete warning:', err);
    }
  }

  window.dispatchEvent(new CustomEvent('cadastral-map-updated'));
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

/** Upload a local CadastralMapRecord to Supabase Storage + app_config so all other devices & phones can view it */
export const uploadRecordToCloud = async (
  record: CadastralMapRecord,
  onProgress?: (status: string) => void
): Promise<CadastralMapRecord> => {
  if (!supabase) {
    return { ...record, cloudSynced: false, cloudError: 'Chưa kết nối Supabase.' };
  }
  try {
    const uId = await getEffectiveTenantUserId();
    if (!uId) {
      return { ...record, cloudSynced: false, cloudError: 'Chưa xác định tài khoản Tổ dân phố.' };
    }

    onProgress?.('Đang đồng bộ file bản đồ lên đám mây (Supabase Storage)...');
    const ext = (record.fileName.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
    const storagePath = `${uId}/cadastral_map.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(storagePath, record.originalBlob, {
        upsert: true,
        contentType: record.originalBlob.type || 'application/octet-stream',
      });

    if (uploadErr) {
      console.warn('[CadastralMapDb] Supabase Storage upload error:', uploadErr);
      const hint = uploadErr.message?.toLowerCase().includes('bucket') || uploadErr.message?.toLowerCase().includes('not found')
        ? 'Chưa tạo kho lưu trữ cadastral-maps trên Supabase (hãy chạy file SQL supabase_migration_cadastral_storage.sql).'
        : uploadErr.message;
      const updatedErr: CadastralMapRecord = { ...record, cloudSynced: false, cloudError: hint };
      await putRecord(updatedErr);
      return updatedErr;
    }

    const { data: urlData } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(storagePath);
    const publicUrl = urlData?.publicUrl || '';

    const metaPayload = {
      fileName: record.fileName,
      fileType: record.fileType,
      fileSize: record.fileSize,
      uploadedAt: record.uploadedAt,
      entityCount: record.entityCount,
      layerCount: record.layerCount,
      storagePath,
      publicUrl,
    };

    const authUserId = (await getActualSessionUserId()) || uId;
    const { error: cfgErr } = await supabase.from('app_config').upsert({
      user_id: authUserId,
      key: CONFIG_KEY,
      value: JSON.stringify(metaPayload),
      updated_at: new Date().toISOString(),
    });

    if (cfgErr) {
      console.warn('[CadastralMapDb] app_config save error:', cfgErr);
    }

    const syncedRecord: CadastralMapRecord = {
      ...record,
      cloudSynced: true,
      storagePath,
      publicUrl,
      cloudError: undefined,
    };
    await putRecord(syncedRecord);
    window.dispatchEvent(new CustomEvent('cadastral-map-updated'));
    return syncedRecord;
  } catch (err: any) {
    console.warn('[CadastralMapDb] Cloud sync failed:', err);
    const updatedErr: CadastralMapRecord = {
      ...record,
      cloudSynced: false,
      cloudError: err?.message || 'Lỗi đồng bộ đám mây.',
    };
    await putRecord(updatedErr);
    return updatedErr;
  }
};

/** Push the already-saved local map to Supabase Storage in 1 click */
export const syncCurrentLocalMapToCloud = async (
  onProgress?: (status: string) => void
): Promise<CadastralMapMeta | null> => {
  const rec = await getCadastralMap();
  if (!rec) return null;
  const updated = await uploadRecordToCloud(rec, onProgress);
  return {
    id: updated.id,
    fileName: updated.fileName,
    fileType: updated.fileType,
    fileSize: updated.fileSize,
    uploadedAt: updated.uploadedAt,
    entityCount: updated.entityCount,
    layerCount: updated.layerCount,
    cloudSynced: updated.cloudSynced,
    storagePath: updated.storagePath,
    publicUrl: updated.publicUrl,
    cloudError: updated.cloudError,
  };
};

/** Check Supabase cloud for a cadastral map and download/cache it locally if missing or newer */
export const syncCadastralMapFromCloud = async (
  onProgress?: (status: string) => void
): Promise<CadastralMapRecord | null> => {
  const localRec = await getCadastralMap();
  if (!supabase) return localRec;

  try {
    const uId = await getEffectiveTenantUserId();

    // 1. Tìm metadata theo đúng user_id hiện tại trước
    let configValue: string | null = null;
    if (uId) {
      const { data } = await supabase
        .from('app_config')
        .select('value')
        .eq('user_id', uId)
        .eq('key', CONFIG_KEY)
        .maybeSingle();
      if (data?.value) configValue = data.value;
    }

    // 2. Fallback: nếu điện thoại đăng nhập chế độ Khách / tài khoản khác cùng hệ thống, lấy bản đồ mới nhất trong app_config
    if (!configValue) {
      const { data: fallbackData } = await supabase
        .from('app_config')
        .select('value')
        .eq('key', CONFIG_KEY)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (fallbackData?.value) configValue = fallbackData.value;
    }

    if (!configValue) return localRec;

    const cloudMeta = JSON.parse(configValue) as {
      fileName: string;
      fileType: 'dwg' | 'pdf' | 'image';
      fileSize: number;
      uploadedAt: string;
      entityCount?: number;
      layerCount?: number;
      storagePath: string;
      publicUrl: string;
    };

    if (!cloudMeta?.publicUrl) return localRec;

    // If local already matches cloud uploadedAt and has cadData (for dwg), no need to re-download
    if (
      localRec &&
      localRec.uploadedAt === cloudMeta.uploadedAt &&
      (localRec.fileType !== 'dwg' || Boolean(localRec.cadData))
    ) {
      if (!localRec.cloudSynced) {
        const marked = { ...localRec, cloudSynced: true, storagePath: cloudMeta.storagePath, publicUrl: cloudMeta.publicUrl, cloudError: undefined };
        await putRecord(marked);
        return marked;
      }
      return localRec;
    }

    onProgress?.(`Đang tải bản đồ "${cloudMeta.fileName}" từ đám mây...`);
    const cacheBustUrl = `${cloudMeta.publicUrl}${cloudMeta.publicUrl.includes('?') ? '&' : '?'}t=${encodeURIComponent(cloudMeta.uploadedAt)}`;
    const resp = await fetch(cacheBustUrl);
    if (!resp.ok) {
      throw new Error(`Không tải được bản đồ từ đám mây (HTTP ${resp.status}).`);
    }
    const blob = await resp.blob();

    let cadData: CadGeometryData | undefined;
    let entityCount = cloudMeta.entityCount;
    let layerCount = cloudMeta.layerCount;

    if (cloudMeta.fileType === 'dwg') {
      const parsed = await parseDwgBlobToCadData(blob, onProgress);
      cadData = parsed.cadData;
      entityCount = parsed.entityCount;
      layerCount = parsed.layerCount;
    }

    const syncedRecord: CadastralMapRecord = {
      id: MAP_RECORD_ID,
      fileName: cloudMeta.fileName,
      fileType: cloudMeta.fileType,
      fileSize: cloudMeta.fileSize || blob.size,
      uploadedAt: cloudMeta.uploadedAt,
      entityCount,
      layerCount,
      originalBlob: blob,
      cadData,
      cloudSynced: true,
      storagePath: cloudMeta.storagePath,
      publicUrl: cloudMeta.publicUrl,
      cloudError: undefined,
    };

    await putRecord(syncedRecord);
    return syncedRecord;
  } catch (err) {
    console.warn('[CadastralMapDb] syncCadastralMapFromCloud warning:', err);
    return localRec;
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

  onProgress?.('Đang lưu bản đồ vào bộ nhớ máy...');
  const localRecord: CadastralMapRecord = {
    id: MAP_RECORD_ID,
    fileName: file.name,
    fileType: isDwg ? 'dwg' : isPdf ? 'pdf' : 'image',
    fileSize: file.size,
    uploadedAt: new Date().toISOString(),
    originalBlob: file,
    cadData,
    entityCount,
    layerCount,
    cloudSynced: false,
  };

  await putRecord(localRecord);

  // Automatically sync to Supabase Storage so phones & other PCs can view it immediately
  const finalRecord = await uploadRecordToCloud(localRecord, onProgress);
  window.dispatchEvent(new CustomEvent('cadastral-map-updated'));

  return {
    id: finalRecord.id,
    fileName: finalRecord.fileName,
    fileType: finalRecord.fileType,
    fileSize: finalRecord.fileSize,
    uploadedAt: finalRecord.uploadedAt,
    entityCount: finalRecord.entityCount,
    layerCount: finalRecord.layerCount,
    cloudSynced: finalRecord.cloudSynced,
    storagePath: finalRecord.storagePath,
    publicUrl: finalRecord.publicUrl,
    cloudError: finalRecord.cloudError,
  };
};

export const formatFileSizeMB = (bytes: number): string => {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};
