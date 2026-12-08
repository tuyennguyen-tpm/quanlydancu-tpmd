// IndexedDB storage + client-side DWG-to-SVG converter (100% offline, lazy-loaded)
// Does NOT touch localStorage or Supabase tables, so zero risk to existing app data.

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
  svgBlob?: Blob;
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

  let svgBlob: Blob | undefined;
  let entityCount: number | undefined;
  let layerCount: number | undefined;

  if (isDwg) {
    onProgress?.('Đang khởi tạo bộ đọc bản vẽ AutoCAD (.dwg)...');
    const { Dwg_File_Type, LibreDwg } = await import('@mlightcad/libredwg-web');
    const wasmPath = new URL('./wasm/', window.location.href).href;
    const libredwg = await LibreDwg.create(wasmPath);

    onProgress?.('Đang đọc dữ liệu bản vẽ DWG (có thể mất vài giây với file lớn)...');
    const arrayBuffer = await file.arrayBuffer();
    const dwgPtr = libredwg.dwg_read_data(arrayBuffer, Dwg_File_Type.DWG);
    if (!dwgPtr) {
      throw new Error('Không thể giải mã file DWG này. File có thể bị hỏng hoặc phiên bản chưa hỗ trợ.');
    }

    try {
      onProgress?.('Đang chuyển đổi đối tượng CAD sang bản đồ vector...');
      const model = libredwg.convert(dwgPtr);
      entityCount = model?.entities?.length || 0;
      layerCount = model?.tables?.LAYER?.entries?.length || 0;

      const svgText = libredwg.dwg_to_svg(model);
      if (!svgText || !svgText.includes('<svg')) {
        throw new Error('File DWG không chứa đối tượng hình học hiển thị được.');
      }
      svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    } finally {
      libredwg.dwg_free(dwgPtr);
    }
  }

  onProgress?.('Đang lưu bản đồ vào bộ nhớ phần mềm...');
  const record: CadastralMapRecord = {
    id: MAP_RECORD_ID,
    fileName: file.name,
    fileType: isDwg ? 'dwg' : isPdf ? 'pdf' : 'image',
    fileSize: file.size,
    uploadedAt: new Date().toISOString(),
    originalBlob: file,
    svgBlob,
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
