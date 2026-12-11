import React, { useMemo, useState } from 'react';
import { Star, X, Search, Sparkles, Copy, Trash2, Plus, Eye, EyeOff } from 'lucide-react';
import {
  DEFAULT_WATERMARK,
  type AdminDocumentData,
  type WatermarkConfig,
} from './docRegimes';
import {
  DOC_TEMPLATES,
  fillTemplateText,
  type DocTemplateItem,
  type TemplateTab,
} from './docTemplates';
import { getGeminiApiKey, setGeminiApiKey, testGeminiApiKey } from '../../services/ai';

/* ============================================================
 * 1. THƯ VIỆN MẪU VĂN BẢN (68 MẪU)
 * ============================================================ */
interface TemplateLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  favorites: string[];
  recentIds: string[];
  onToggleFavorite: (id: string) => void;
  onApplyTemplate: (tpl: DocTemplateItem, abstract: string, bodyHtml: string, asNew: boolean) => void;
  aiEnabled: boolean;
  onAiSuggestTemplate: (desc: string) => Promise<string | null>;
}

export const TemplateLibraryModal: React.FC<TemplateLibraryModalProps> = ({
  isOpen,
  onClose,
  favorites,
  recentIds,
  onToggleFavorite,
  onApplyTemplate,
  aiEnabled,
  onAiSuggestTemplate,
}) => {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<TemplateTab>('all');
  const [selectedId, setSelectedId] = useState<string>(DOC_TEMPLATES[0].id);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [fillDefaults, setFillDefaults] = useState(true);
  const [aiDesc, setAiDesc] = useState('');
  const [isSuggesting, setIsSuggesting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return DOC_TEMPLATES.filter((t) => {
      if (tab === 'hanh_chinh' && t.tabGroup !== 'hanh_chinh') return false;
      if (tab === 'dang' && t.tabGroup !== 'dang') return false;
      if (tab === 'bieu_mau' && t.tabGroup !== 'bieu_mau') return false;
      if (tab === 'favorites' && !favorites.includes(t.id)) return false;
      if (tab === 'recent' && !recentIds.includes(t.id)) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.docType.toLowerCase().includes(q)
      );
    });
  }, [search, tab, favorites, recentIds]);

  const grouped = useMemo(() => {
    const map = new Map<string, DocTemplateItem[]>();
    filtered.forEach((t) => {
      if (!map.has(t.category)) map.set(t.category, []);
      map.get(t.category)!.push(t);
    });
    return Array.from(map.entries());
  }, [filtered]);

  if (!isOpen) return null;

  const selectedTpl = DOC_TEMPLATES.find((t) => t.id === selectedId) || DOC_TEMPLATES[0];
  const resolvedAbstract = fillTemplateText(
    selectedTpl.abstractTemplate,
    fieldValues,
    selectedTpl.fields,
    fillDefaults
  );
  const resolvedBody = fillTemplateText(
    selectedTpl.bodyTemplate,
    fieldValues,
    selectedTpl.fields,
    fillDefaults
  );

  const handleAiSuggest = async () => {
    if (!aiDesc.trim()) return;
    setIsSuggesting(true);
    try {
      const matchedId = await onAiSuggestTemplate(aiDesc.trim());
      if (matchedId) {
        setSelectedId(matchedId);
        setFieldValues({});
      }
    } finally {
      setIsSuggesting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.6)',
        zIndex: 3000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '14px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: '#fff',
          borderRadius: '14px',
          width: '100%',
          maxWidth: '1020px',
          height: '86vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 25px 60px rgba(0,0,0,0.28)',
        }}
      >
        <div style={{ padding: '14px 18px', background: '#b71c1c', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.02rem' }}>📚 Thư viện mẫu văn bản ({DOC_TEMPLATES.length} mẫu chuẩn)</div>
            <div style={{ fontSize: '0.76rem', opacity: 0.9 }}>Hành chính NĐ 30/2020 • Đảng HD 05-HD/VPTW • Biểu mẫu thực tế • Khổ ngang</div>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'rgba(255,255,255,0.16)', border: 'none', color: '#fff', borderRadius: '8px', width: '32px', height: '32px', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>

        <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>
          {/* Left Pane */}
          <div style={{ width: '44%', minWidth: '280px', borderRight: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', background: '#f8fafc' }}>
            <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '8px', borderBottom: '1px solid #e2e8f0' }}>
              <div style={{ position: 'relative' }}>
                <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm mẫu văn bản..."
                  style={{ width: '100%', padding: '7px 10px 7px 30px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                {([
                  ['all', 'Tất cả'],
                  ['hanh_chinh', 'Hành chính'],
                  ['dang', 'Đảng'],
                  ['bieu_mau', 'Biểu mẫu'],
                  ['favorites', '★ Yêu thích'],
                  ['recent', 'Gần đây'],
                ] as Array<[TemplateTab, string]>).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setTab(k)}
                    style={{
                      padding: '4px 8px',
                      borderRadius: '6px',
                      border: tab === k ? '1px solid #b71c1c' : '1px solid #cbd5e1',
                      background: tab === k ? '#fef2f2' : '#fff',
                      color: tab === k ? '#b71c1c' : '#334155',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {aiEnabled && (
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="text"
                    value={aiDesc}
                    onChange={(e) => setAiDesc(e.target.value)}
                    placeholder="Mô tả để AI gợi ý mẫu..."
                    style={{ flex: 1, padding: '6px 8px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
                  />
                  <button
                    type="button"
                    disabled={isSuggesting}
                    onClick={handleAiSuggest}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '7px',
                      border: 'none',
                      background: '#b71c1c',
                      color: '#fff',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <Sparkles size={13} />
                    <span>{isSuggesting ? '...' : 'Gợi ý'}</span>
                  </button>
                </div>
              )}
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '8px 10px' }}>
              {grouped.length === 0 ? (
                <div style={{ textAlign: 'center', color: '#64748b', padding: '24px', fontSize: '0.82rem' }}>
                  Không tìm thấy mẫu phù hợp.
                </div>
              ) : (
                grouped.map(([cat, items]) => (
                  <div key={cat} style={{ marginBottom: '10px' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', padding: '4px 6px' }}>
                      {cat} ({items.length})
                    </div>
                    {items.map((item) => {
                      const active = item.id === selectedTpl.id;
                      const isFav = favorites.includes(item.id);
                      return (
                        <div
                          key={item.id}
                          onClick={() => {
                            setSelectedId(item.id);
                            setFieldValues({});
                          }}
                          style={{
                            padding: '7px 9px',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            background: active ? '#fee2e2' : 'transparent',
                            color: active ? '#991b1b' : '#1e293b',
                            fontWeight: active ? 700 : 500,
                            fontSize: '0.82rem',
                            marginBottom: '2px',
                          }}
                        >
                          <span>
                            {item.title}
                            {item.orientation === 'landscape' && (
                              <span style={{ marginLeft: '6px', fontSize: '0.68rem', background: '#e0f2fe', color: '#0369a1', padding: '1px 5px', borderRadius: '4px' }}>
                                A4 Ngang
                              </span>
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleFavorite(item.id);
                            }}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: isFav ? '#f59e0b' : '#cbd5e1', padding: '2px' }}
                            title="Yêu thích"
                          >
                            <Star size={14} fill={isFav ? '#f59e0b' : 'none'} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Right Pane: Details + Placeholder Fill-in + Preview */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ flex: 1, overflowY: 'auto', padding: '16px 18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                <div>
                  <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>{selectedTpl.title}</h4>
                  <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '2px' }}>
                    {selectedTpl.category} • Căn cứ: <strong>{selectedTpl.legalBasis}</strong>
                  </div>
                </div>
                <span style={{ fontSize: '0.74rem', fontWeight: 700, padding: '3px 8px', borderRadius: '999px', background: '#fef2f2', color: '#b71c1c' }}>
                  {selectedTpl.orientation === 'landscape' ? 'Khổ A4 Ngang' : 'Khổ A4 Dọc'}
                </span>
              </div>

              <div style={{ marginTop: '14px', padding: '12px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#0f172a', marginBottom: '8px' }}>
                  Thông tin cần điền nhanh:
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '8px' }}>
                  {selectedTpl.fields.map((f) => (
                    <div key={f.key}>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: '#475569', marginBottom: '3px' }}>
                        {f.label}
                      </label>
                      <input
                        type="text"
                        value={fieldValues[f.key] ?? ''}
                        onChange={(e) => setFieldValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        placeholder={f.defaultValue}
                        style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem', boxSizing: 'border-box' }}
                      />
                    </div>
                  ))}
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginTop: '10px', fontSize: '0.78rem', color: '#334155', cursor: 'pointer' }}>
                  <input type="checkbox" checked={fillDefaults} onChange={(e) => setFillDefaults(e.target.checked)} />
                  <span>Điền nội dung mẫu cho ô để trống</span>
                </label>
              </div>

              <div style={{ marginTop: '14px' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#64748b', marginBottom: '6px' }}>XEM TRƯỚC NỘI DUNG MẪU:</div>
                <div
                  style={{
                    border: '1px solid #cbd5e1',
                    borderRadius: '10px',
                    padding: '14px 16px',
                    fontFamily: "'Times New Roman', serif",
                    fontSize: '0.92rem',
                    lineHeight: 1.5,
                    background: '#fff',
                  }}
                >
                  <div style={{ textAlign: 'center', fontWeight: 700, marginBottom: '8px' }}>
                    {selectedTpl.docType.toUpperCase()} — {resolvedAbstract}
                  </div>
                  <div dangerouslySetInnerHTML={{ __html: resolvedBody }} />
                </div>
              </div>
            </div>

            <div style={{ padding: '12px 18px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => onApplyTemplate(selectedTpl, resolvedAbstract, resolvedBody, false)}
                style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #b71c1c', background: '#fff', color: '#b71c1c', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer' }}
              >
                Áp dụng vào văn bản đang mở
              </button>
              <button
                type="button"
                onClick={() => onApplyTemplate(selectedTpl, resolvedAbstract, resolvedBody, true)}
                style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: '#b71c1c', color: '#fff', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer' }}
              >
                + Tạo văn bản mới từ mẫu này
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
 * 2. NGĂN KÉO VĂN BẢN CỦA TÔI (SAVED DOCUMENTS DRAWER)
 * ============================================================ */
interface SavedDocsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  docs: AdminDocumentData[];
  currentDocId: string;
  onSelect: (id: string) => void;
  onCreateNew: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}

export const SavedDocsDrawer: React.FC<SavedDocsDrawerProps> = ({
  isOpen,
  onClose,
  docs,
  currentDocId,
  onSelect,
  onCreateNew,
  onDuplicate,
  onDelete,
}) => {
  const [q, setQ] = useState('');
  if (!isOpen) return null;

  const list = docs.filter(
    (d) =>
      !q.trim() ||
      (d.title || '').toLowerCase().includes(q.toLowerCase()) ||
      (d.docType || '').toLowerCase().includes(q.toLowerCase()) ||
      (d.abstract || '').toLowerCase().includes(q.toLowerCase())
  );

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', zIndex: 3000, display: 'flex', justifyContent: 'flex-start' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: '360px', maxWidth: '92vw', background: '#fff', height: '100%', display: 'flex', flexDirection: 'column', boxShadow: '10px 0 30px rgba(0,0,0,0.2)' }}>
        <div style={{ padding: '14px 16px', background: '#b71c1c', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontWeight: 800 }}>📂 Văn bản của tôi ({docs.length})</div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}><X size={18} /></button>
        </div>

        <div style={{ padding: '10px 12px', borderBottom: '1px solid #e2e8f0', display: 'flex', gap: '8px' }}>
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm văn bản..."
            style={{ flex: 1, padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
          />
          <button
            type="button"
            onClick={() => { onCreateNew(); onClose(); }}
            style={{ padding: '7px 12px', borderRadius: '8px', border: 'none', background: '#b71c1c', color: '#fff', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
          >
            <Plus size={14} /> Mới
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '10px' }}>
          {list.map((d) => {
            const active = d.id === currentDocId;
            return (
              <div
                key={d.id}
                onClick={() => { onSelect(d.id); onClose(); }}
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: active ? '1.5px solid #b71c1c' : '1px solid #e2e8f0',
                  background: active ? '#fef2f2' : '#fff',
                  marginBottom: '8px',
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#0f172a' }}>
                    {d.title || d.docType}
                    {active && <span style={{ marginLeft: '6px', fontSize: '0.68rem', color: '#b71c1c' }}>● Đang mở</span>}
                  </div>
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onDuplicate(d.id); }}
                      style={{ background: '#f1f5f9', border: 'none', borderRadius: '6px', padding: '4px', cursor: 'pointer', color: '#334155' }}
                      title="Nhân bản"
                    >
                      <Copy size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onDelete(d.id); }}
                      style={{ background: '#fef2f2', border: 'none', borderRadius: '6px', padding: '4px', cursor: 'pointer', color: '#dc2626' }}
                      title="Xóa"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '3px' }}>
                  {d.docType} • {d.fullDocNumber || 'Không số'} • {new Date(d.updatedAt).toLocaleString('vi-VN')}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ============================================================
 * 3. CẤU HÌNH WATERMARK (CHỮ & LOGO)
 * ============================================================ */
interface WatermarkModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: WatermarkConfig;
  onChange: (next: WatermarkConfig) => void;
}

const WM_PRESETS_KEY = 'kimtuyen_nd30_wm_presets_v1';

export const WatermarkModal: React.FC<WatermarkModalProps> = ({ isOpen, onClose, config, onChange }) => {
  const [presetName, setPresetName] = useState('');
  const [presets, setPresets] = useState<Array<{ name: string; config: WatermarkConfig }>>(() => {
    try {
      return JSON.parse(localStorage.getItem(WM_PRESETS_KEY) || '[]');
    } catch {
      return [];
    }
  });

  if (!isOpen) return null;

  const savePreset = () => {
    if (!presetName.trim()) return;
    const next = [...presets.filter((p) => p.name !== presetName.trim()), { name: presetName.trim(), config }];
    setPresets(next);
    localStorage.setItem(WM_PRESETS_KEY, JSON.stringify(next));
    setPresetName('');
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onChange({ ...config, mode: 'logo', logoUrl: String(reader.result || ''), enabled: true });
    };
    reader.readAsDataURL(file);
  };

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 3000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: '#fff', borderRadius: '14px', width: '100%', maxWidth: '520px', maxHeight: '88vh', overflowY: 'auto', boxShadow: '0 20px 50px rgba(0,0,0,0.25)' }}>
        <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontWeight: 800, color: '#0f172a' }}>💧 Cấu hình Watermark (Chữ & Logo chìm)</div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
        </div>

        <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '0.82rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, cursor: 'pointer' }}>
            <input type="checkbox" checked={config.enabled} onChange={(e) => onChange({ ...config, enabled: e.target.checked })} />
            <span>Bật Watermark trên trang A4</span>
          </label>

          <div style={{ display: 'flex', gap: '8px' }}>
            {(['text', 'logo'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onChange({ ...config, mode: m })}
                style={{
                  flex: 1,
                  padding: '7px',
                  borderRadius: '8px',
                  border: config.mode === m ? '1.5px solid #b71c1c' : '1px solid #cbd5e1',
                  background: config.mode === m ? '#fef2f2' : '#fff',
                  color: config.mode === m ? '#b71c1c' : '#334155',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {m === 'text' ? 'Chữ (Text)' : 'Logo (Ảnh)'}
              </button>
            ))}
          </div>

          {config.mode === 'text' ? (
            <>
              <div>
                <label style={{ fontWeight: 600, display: 'block', marginBottom: '4px' }}>Nội dung chữ:</label>
                <input
                  type="text"
                  value={config.text}
                  onChange={(e) => onChange({ ...config, text: e.target.value })}
                  style={{ width: '100%', padding: '7px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: '8px', alignItems: 'end' }}>
                <div>
                  <label style={{ fontWeight: 600, display: 'block', marginBottom: '4px' }}>Font chữ:</label>
                  <select
                    value={config.font}
                    onChange={(e) => onChange({ ...config, font: e.target.value })}
                    style={{ width: '100%', padding: '7px', borderRadius: '7px', border: '1px solid #cbd5e1' }}
                  >
                    {['Times New Roman', 'Arial', 'Tahoma', 'Verdana', 'Georgia', 'Courier New'].map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ fontWeight: 600, display: 'block', marginBottom: '4px' }}>Màu:</label>
                  <input type="color" value={config.color} onChange={(e) => onChange({ ...config, color: e.target.value })} style={{ width: '40px', height: '34px', border: '1px solid #cbd5e1', borderRadius: '6px' }} />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '5px', paddingBottom: '7px', fontWeight: 700 }}>
                  <input type="checkbox" checked={config.bold} onChange={(e) => onChange({ ...config, bold: e.target.checked })} />
                  <span>Đậm</span>
                </label>
              </div>

              <div>
                <label style={{ fontWeight: 600 }}>Cỡ chữ: {config.fontSize} pt</label>
                <input type="range" min={12} max={160} value={config.fontSize} onChange={(e) => onChange({ ...config, fontSize: Number(e.target.value) })} style={{ width: '100%' }} />
              </div>
            </>
          ) : (
            <div>
              <label style={{ fontWeight: 600, display: 'block', marginBottom: '6px' }}>Tải ảnh Logo chìm (PNG/JPG):</label>
              <input type="file" accept="image/*" onChange={handleLogoUpload} />
            </div>
          )}

          <div style={{ display: 'flex', gap: '6px' }}>
            {([
              ['horizontal', 'Ngang'],
              ['diagonal', 'Chéo'],
              ['repeat', 'Lặp lại'],
            ] as const).map(([lay, label]) => (
              <button
                key={lay}
                type="button"
                onClick={() => onChange({ ...config, layout: lay })}
                style={{
                  flex: 1,
                  padding: '6px',
                  borderRadius: '7px',
                  border: config.layout === lay ? '1.5px solid #b71c1c' : '1px solid #cbd5e1',
                  background: config.layout === lay ? '#fef2f2' : '#fff',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <label style={{ fontWeight: 600 }}>Độ mờ: {config.opacity}%</label>
              <input type="range" min={0} max={100} value={config.opacity} onChange={(e) => onChange({ ...config, opacity: Number(e.target.value) })} style={{ width: '100%' }} />
            </div>
            <div>
              <label style={{ fontWeight: 600 }}>Góc xoay: {config.rotation}°</label>
              <input type="range" min={0} max={360} value={config.rotation} onChange={(e) => onChange({ ...config, rotation: Number(e.target.value) })} style={{ width: '100%' }} />
            </div>
            <div>
              <label style={{ fontWeight: 600 }}>Vị trí ngang: {config.posX}%</label>
              <input type="range" min={0} max={100} value={config.posX} onChange={(e) => onChange({ ...config, posX: Number(e.target.value) })} style={{ width: '100%' }} />
            </div>
            <div>
              <label style={{ fontWeight: 600 }}>Vị trí dọc: {config.posY}%</label>
              <input type="range" min={0} max={100} value={config.posY} onChange={(e) => onChange({ ...config, posY: Number(e.target.value) })} style={{ width: '100%' }} />
            </div>
          </div>

          <div>
            <label style={{ fontWeight: 600, display: 'block', marginBottom: '4px' }}>Phạm vi trang:</label>
            <select
              value={config.pageRange}
              onChange={(e) => onChange({ ...config, pageRange: e.target.value as WatermarkConfig['pageRange'] })}
              style={{ width: '100%', padding: '7px', borderRadius: '7px', border: '1px solid #cbd5e1' }}
            >
              <option value="all">Tất cả trang</option>
              <option value="first">Chỉ trang đầu</option>
              <option value="from2">Từ trang 2 trở đi</option>
              <option value="custom">Trang chỉ định</option>
            </select>
          </div>

          <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '10px' }}>
            <div style={{ fontWeight: 700, marginBottom: '6px' }}>Cấu hình đã lưu:</div>
            <div style={{ display: 'flex', gap: '6px', marginBottom: '6px' }}>
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Tên cấu hình (VD: Bản nháp TDP)..."
                style={{ flex: 1, padding: '6px 8px', borderRadius: '7px', border: '1px solid #cbd5e1' }}
              />
              <button type="button" onClick={savePreset} style={{ padding: '6px 12px', borderRadius: '7px', border: 'none', background: '#0284c7', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                Lưu
              </button>
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {presets.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => onChange(p.config)}
                  style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '0.75rem', cursor: 'pointer' }}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '8px' }}>
            <button type="button" onClick={() => onChange(DEFAULT_WATERMARK)} style={{ padding: '7px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontWeight: 600 }}>
              Khôi phục mặc định
            </button>
            <button type="button" onClick={onClose} style={{ padding: '7px 16px', borderRadius: '8px', border: 'none', background: '#b71c1c', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              Xong
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
 * 4. BẢNG LỆNH NHANH (CTRL+K COMMAND PALETTE)
 * ============================================================ */
export interface CommandAction {
  id: string;
  label: string;
  shortcut?: string;
  run: () => void;
}

export const CommandPaletteModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  actions: CommandAction[];
}> = ({ isOpen, onClose, actions }) => {
  const [q, setQ] = useState('');
  if (!isOpen) return null;

  const filtered = actions.filter((a) => !q.trim() || a.label.toLowerCase().includes(q.toLowerCase()));

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 3100, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '12vh' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: '#fff', borderRadius: '14px', width: '100%', maxWidth: '500px', overflow: 'hidden', boxShadow: '0 25px 60px rgba(0,0,0,0.3)' }}>
        <div style={{ padding: '12px 14px', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Search size={16} color="#64748b" />
          <input
            autoFocus
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Gõ lệnh nhanh (VD: Xuất Word, In PDF, Thư viện mẫu, Watermark)..."
            style={{ flex: 1, border: 'none', outline: 'none', fontSize: '0.88rem' }}
          />
          <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>ESC</span>
        </div>
        <div style={{ maxHeight: '320px', overflowY: 'auto', padding: '6px' }}>
          {filtered.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => { a.run(); onClose(); }}
              style={{
                width: '100%',
                textAlign: 'left',
                padding: '9px 12px',
                borderRadius: '8px',
                border: 'none',
                background: 'transparent',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                cursor: 'pointer',
                fontSize: '0.84rem',
                color: '#0f172a',
              }}
            >
              <span>{a.label}</span>
              {a.shortcut && <span style={{ fontSize: '0.72rem', color: '#64748b', background: '#f1f5f9', padding: '2px 6px', borderRadius: '5px' }}>{a.shortcut}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ============================================================
 * 5. CÀI ĐẶT AI & GEMINI API KEY MODAL
 * ============================================================ */
export const AiKeySettingsModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  aiEnabled: boolean;
  onToggleAi: (enabled: boolean) => void;
}> = ({ isOpen, onClose, aiEnabled, onToggleAi }) => {
  const [keyInput, setKeyInput] = useState(() => getGeminiApiKey());
  const [showKey, setShowKey] = useState(false);
  const [remember, setRemember] = useState(true);
  const [testing, setTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  if (!isOpen) return null;

  const handleTestAndSave = async () => {
    const clean = keyInput.trim();
    if (!clean) {
      setStatusMsg('Vui lòng nhập khóa Gemini API Key.');
      return;
    }
    setTesting(true);
    setStatusMsg('Đang kiểm tra kết nối Google Gemini...');
    try {
      const res = await testGeminiApiKey(clean);
      setStatusMsg(res.message);
      if (res.success) {
        if (remember) {
          setGeminiApiKey(clean);
        } else {
          sessionStorage.setItem('gemini_api_key_session', clean);
        }
        onToggleAi(true);
      }
    } finally {
      setTesting(false);
    }
  };

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 3000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: '#fff', borderRadius: '14px', width: '100%', maxWidth: '480px', padding: '18px 20px', boxShadow: '0 20px 50px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <div style={{ fontWeight: 800, fontSize: '1rem', color: '#0f172a' }}>✨ Cấu hình Trợ lý AI (Google Gemini)</div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '0.84rem', marginBottom: '12px', cursor: 'pointer' }}>
          <input type="checkbox" checked={aiEnabled} onChange={(e) => onToggleAi(e.target.checked)} />
          <span>Dùng tính năng AI (Soạn nội dung, chuẩn hóa câu chữ, kiểm tra chính tả, gợi ý mẫu)</span>
        </label>

        <div style={{ fontSize: '0.78rem', color: '#475569', background: '#f8fafc', padding: '10px 12px', borderRadius: '8px', marginBottom: '12px', lineHeight: 1.5 }}>
          Dùng chung khóa Google Gemini của ứng dụng hoặc lấy khóa miễn phí tại{' '}
          <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" style={{ color: '#0284c7', fontWeight: 700 }}>
            aistudio.google.com/apikey
          </a>.
        </div>

        <div style={{ position: 'relative', marginBottom: '10px' }}>
          <input
            type={showKey ? 'text' : 'password'}
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="Dán mã AIzaSy... vào đây"
            style={{ width: '100%', padding: '9px 36px 9px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.84rem', boxSizing: 'border-box' }}
          />
          <button
            type="button"
            onClick={() => setShowKey((s) => !s)}
            style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
            title={showKey ? 'Ẩn khóa' : 'Hiện khóa'}
          >
            {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', marginBottom: '10px', cursor: 'pointer' }}>
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span>Nhớ trên trình duyệt này</span>
        </label>

        {statusMsg && (
          <div style={{ fontSize: '0.78rem', padding: '8px 10px', borderRadius: '8px', background: statusMsg.includes('✓') ? '#f0fdf4' : '#fef2f2', color: statusMsg.includes('✓') ? '#15803d' : '#b91c1c', marginBottom: '10px' }}>
            {statusMsg}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
          <button type="button" onClick={onClose} style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontWeight: 600 }}>
            Đóng
          </button>
          <button
            type="button"
            disabled={testing}
            onClick={handleTestAndSave}
            style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: '#b71c1c', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
          >
            {testing ? 'Đang kiểm tra...' : 'Kiểm tra & lưu'}
          </button>
        </div>
      </div>
    </div>
  );
};
