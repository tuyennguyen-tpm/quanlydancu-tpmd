import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Plus,
  BookOpen,
  Printer,
  Droplets,
  Command,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Download,
  ChevronLeft,
  ChevronRight,
  Undo2,
  Redo2,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Indent,
  Outdent,
  Table as TableIcon,
  Square,
  Search,
  Code,
  Maximize2,
  Minimize2,
  RemoveFormatting,
  X,
} from 'lucide-react';
import {
  REGIMES,
  DEFAULT_WATERMARK,
  checkDocumentFormat,
  composeDocNumber,
  createDefaultDocument,
  getDefaultAgencyProfiles,
  getRegimeConfig,
  type AdminDocumentData,
  type AgencyProfile,
  type FormatCheckIssue,
  type RegimeId,
  type WatermarkConfig,
} from './docRegimes';
import { DOC_TEMPLATES, fillTemplateText, type DocTemplateItem } from './docTemplates';
import { exportAdminDocToDocx, printAdminDocPdf } from './docExport';
import { AdminDocPreview } from './AdminDocPreview';
import {
  AiKeySettingsModal,
  CommandPaletteModal,
  SavedDocsDrawer,
  TemplateLibraryModal,
  WatermarkModal,
  type CommandAction,
} from './AdminDocModals';
import { askGemini, getGeminiApiKey } from '../../services/ai';
import { showToast } from '../../utils/toast';

const DOCS_STORAGE_KEY = 'kimtuyen_nd30_docs_v1';
const PROFILES_STORAGE_KEY = 'kimtuyen_nd30_profiles_v1';
const FAVS_STORAGE_KEY = 'kimtuyen_nd30_favs_v1';
const RECENT_STORAGE_KEY = 'kimtuyen_nd30_recent_v1';
const SEQ_COUNTER_KEY = 'kimtuyen_nd30_seq_counter_v1';

export const AdminDocEditorPage: React.FC = () => {
  // Saved documents list
  const [docs, setDocs] = useState<AdminDocumentData[]>(() => {
    try {
      const raw = localStorage.getItem(DOCS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [createDefaultDocument()];
  });
  const [currentDocId, setCurrentDocId] = useState<string>(() => docs[0]?.id || '');

  const currentDoc = useMemo(
    () => docs.find((d) => d.id === currentDocId) || docs[0],
    [docs, currentDocId]
  );

  // Agency profiles
  const [profiles, setProfiles] = useState<AgencyProfile[]>(() => {
    try {
      const raw = localStorage.getItem(PROFILES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return getDefaultAgencyProfiles();
  });
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [newProfileName, setNewProfileName] = useState<string>('');

  // UI state
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [panelWidth, setPanelWidth] = useState<number>(460);
  const [panelCollapsed, setPanelCollapsed] = useState<boolean>(false);
  const [watermark, setWatermark] = useState<WatermarkConfig>(DEFAULT_WATERMARK);
  const [aiEnabled, setAiEnabled] = useState<boolean>(true);
  const [aiPrompt, setAiPrompt] = useState<string>('');
  const [aiBusy, setAiBusy] = useState<string>('');
  const [formatIssues, setFormatIssues] = useState<FormatCheckIssue[] | null>(null);
  const [spellResult, setSpellResult] = useState<string>('');

  // Rich-text editor state
  const editorRef = useRef<HTMLDivElement | null>(null);
  const [rawMode, setRawMode] = useState<boolean>(false);
  const [editorFullscreen, setEditorFullscreen] = useState<boolean>(false);
  const [showFindReplace, setShowFindReplace] = useState<boolean>(false);
  const [findText, setFindText] = useState<string>('');
  const [replaceText, setReplaceText] = useState<string>('');

  // Modals / Drawers
  const [showDocsDrawer, setShowDocsDrawer] = useState(false);
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);
  const [showWatermarkModal, setShowWatermarkModal] = useState(false);
  const [showCmdPalette, setShowCmdPalette] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);

  // Template favorites & recent
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(FAVS_STORAGE_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [recentTplIds, setRecentTplIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT_STORAGE_KEY) || '[]');
    } catch {
      return [];
    }
  });

  // Persist documents
  useEffect(() => {
    try {
      localStorage.setItem(DOCS_STORAGE_KEY, JSON.stringify(docs));
    } catch {
      // ignore
    }
  }, [docs]);

  // Sync contentEditable when switching doc or exiting rawMode
  useEffect(() => {
    if (editorRef.current && !rawMode) {
      if (editorRef.current.innerHTML !== currentDoc.bodyHtml) {
        editorRef.current.innerHTML = currentDoc.bodyHtml;
      }
    }
  }, [currentDoc.id, rawMode, step]);

  const updateCurrentDoc = useCallback(
    (patch: Partial<AdminDocumentData>) => {
      setDocs((prev) =>
        prev.map((d) => {
          if (d.id !== currentDoc.id) return d;
          const next: AdminDocumentData = {
            ...d,
            ...patch,
            updatedAt: new Date().toISOString(),
          };
          if (
            next.autoComposeNumber &&
            ('regime' in patch ||
              'docType' in patch ||
              'seqNumber' in patch ||
              'unitCode' in patch ||
              'issueDate' in patch ||
              'autoComposeNumber' in patch)
          ) {
            next.fullDocNumber = composeDocNumber(
              next.regime,
              next.docType,
              next.seqNumber,
              next.unitCode,
              next.issueDate
            );
          }
          if ('abstract' in patch && patch.abstract?.trim()) {
            next.title = `${next.docType}: ${patch.abstract.trim().slice(0, 48)}`;
          }
          return next;
        })
      );
      setFormatIssues(null);
    },
    [currentDoc.id]
  );

  // Global keyboard shortcuts (Ctrl+K, Ctrl+P)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCmdPalette((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        printAdminDocPdf(currentDoc, watermark);
      } else if (e.key === 'Escape') {
        setShowCmdPalette(false);
        setEditorFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentDoc, watermark]);

  // Vertical splitter drag
  const handleStartResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = panelWidth;
    const onMove = (mv: MouseEvent) => {
      const next = Math.max(320, Math.min(900, startW + (mv.clientX - startX)));
      setPanelWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Document CRUD
  const handleCreateNewDoc = () => {
    const fresh = createDefaultDocument();
    setDocs((prev) => [fresh, ...prev]);
    setCurrentDocId(fresh.id);
    setStep(1);
    showToast('Đã tạo văn bản mới!', 'success');
  };

  const handleDuplicateDoc = (id: string) => {
    const target = docs.find((d) => d.id === id);
    if (!target) return;
    const copy: AdminDocumentData = {
      ...target,
      id: `doc-${Date.now()}`,
      title: `${target.title} (Bản sao)`,
      updatedAt: new Date().toISOString(),
    };
    setDocs((prev) => [copy, ...prev]);
    setCurrentDocId(copy.id);
    showToast('Đã nhân bản văn bản!', 'success');
  };

  const handleDeleteDoc = (id: string) => {
    if (docs.length <= 1) {
      showToast('Cần giữ lại ít nhất 1 văn bản đang mở.', 'warning');
      return;
    }
    const next = docs.filter((d) => d.id !== id);
    setDocs(next);
    if (currentDocId === id) setCurrentDocId(next[0].id);
    showToast('Đã xóa văn bản.', 'info');
  };

  // Next sequence number
  const handleNextSeq = () => {
    const cur = parseInt(localStorage.getItem(SEQ_COUNTER_KEY) || currentDoc.seqNumber || '0', 10) || 0;
    const nextNum = cur + 1;
    const formatted = String(nextNum).padStart(2, '0');
    localStorage.setItem(SEQ_COUNTER_KEY, String(nextNum));
    updateCurrentDoc({ seqNumber: formatted });
    showToast(`Đã lấy số kế tiếp: ${formatted}`, 'info');
  };

  // Apply agency profile
  const handleApplyProfile = (profId: string) => {
    setSelectedProfileId(profId);
    const p = profiles.find((x) => x.id === profId);
    if (!p) return;
    updateCurrentDoc({
      parentAgency: p.parentAgency,
      issuingAgency: p.issuingAgency,
      unitCode: p.unitCode,
      location: p.location,
      signerAuthority: p.signerAuthority,
      signerTitle: p.signerTitle,
      signerName: p.signerName,
    });
    showToast(`Đã nạp hồ sơ đơn vị: ${p.name}`, 'success');
  };

  const handleSaveCurrentProfile = () => {
    const name = newProfileName.trim() || currentDoc.issuingAgency.trim() || 'Hồ sơ đơn vị mới';
    const nextProf: AgencyProfile = {
      id: `prof-${Date.now()}`,
      name,
      parentAgency: currentDoc.parentAgency,
      issuingAgency: currentDoc.issuingAgency,
      unitCode: currentDoc.unitCode,
      location: currentDoc.location,
      signerAuthority: currentDoc.signerAuthority,
      signerTitle: currentDoc.signerTitle,
      signerName: currentDoc.signerName,
    };
    const nextList = [...profiles, nextProf];
    setProfiles(nextList);
    localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(nextList));
    setSelectedProfileId(nextProf.id);
    setNewProfileName('');
    showToast(`Đã lưu hồ sơ đơn vị "${name}"!`, 'success');
  };

  // Apply built-in boilerplate for current docType
  const handleLoadTypeBoilerplate = () => {
    const found =
      DOC_TEMPLATES.find((t) => t.regime === currentDoc.regime && t.docType === currentDoc.docType) ||
      DOC_TEMPLATES.find((t) => t.docType === currentDoc.docType) ||
      DOC_TEMPLATES[0];
    const abs = fillTemplateText(found.abstractTemplate, {}, found.fields, true);
    const body = fillTemplateText(found.bodyTemplate, {}, found.fields, true);
    updateCurrentDoc({
      abstract: abs,
      bodyHtml: body,
      orientation: found.orientation,
      ...(found.kinhGui ? { kinhGui: found.kinhGui } : {}),
    });
    if (editorRef.current) editorRef.current.innerHTML = body;
    showToast(`Đã nạp nội dung mẫu chuẩn của ${currentDoc.docType}!`, 'success');
  };

  // Apply template from 68-template library
  const handleApplyLibraryTemplate = (
    tpl: DocTemplateItem,
    abstract: string,
    bodyHtml: string,
    asNew: boolean
  ) => {
    const nextRecent = [tpl.id, ...recentTplIds.filter((x) => x !== tpl.id)].slice(0, 12);
    setRecentTplIds(nextRecent);
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(nextRecent));

    if (asNew) {
      const fresh = createDefaultDocument();
      const populated: AdminDocumentData = {
        ...fresh,
        title: `${tpl.title}`,
        regime: tpl.regime,
        docType: tpl.docType,
        orientation: tpl.orientation,
        abstract,
        bodyHtml,
        fullDocNumber: composeDocNumber(tpl.regime, tpl.docType, fresh.seqNumber, fresh.unitCode, fresh.issueDate),
        ...(tpl.kinhGui ? { kinhGui: tpl.kinhGui } : {}),
      };
      setDocs((prev) => [populated, ...prev]);
      setCurrentDocId(populated.id);
    } else {
      updateCurrentDoc({
        regime: tpl.regime,
        docType: tpl.docType,
        orientation: tpl.orientation,
        abstract,
        bodyHtml,
        ...(tpl.kinhGui ? { kinhGui: tpl.kinhGui } : {}),
      });
      if (editorRef.current) editorRef.current.innerHTML = bodyHtml;
    }
    setShowTemplatesModal(false);
    setStep(2);
    showToast(`Đã áp dụng mẫu "${tpl.title}"!`, 'success');
  };

  const toggleFavorite = (id: string) => {
    const next = favorites.includes(id) ? favorites.filter((x) => x !== id) : [...favorites, id];
    setFavorites(next);
    localStorage.setItem(FAVS_STORAGE_KEY, JSON.stringify(next));
  };

  // Rich-Text Editor Commands (23 controls)
  const syncEditorToState = () => {
    if (editorRef.current) {
      updateCurrentDoc({ bodyHtml: editorRef.current.innerHTML });
    }
  };

  const execCmd = (cmd: string, value?: string) => {
    if (rawMode) return;
    editorRef.current?.focus();
    document.execCommand(cmd, false, value);
    syncEditorToState();
  };

  const handleUppercaseSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.toString()) {
      showToast('Hãy bôi đen đoạn chữ cần chuyển sang CHỮ IN HOA.', 'info');
      return;
    }
    execCmd('insertText', sel.toString().toUpperCase());
  };

  const handleInsertNextArticle = () => {
    const matches = currentDoc.bodyHtml.match(/Điều\s+(\d+)/gi) || [];
    let maxNum = 0;
    matches.forEach((m) => {
      const n = parseInt(m.replace(/\D/g, ''), 10);
      if (n > maxNum) maxNum = n;
    });
    const nextHtml = `<p><strong>Điều ${maxNum + 1}.</strong> Nội dung điều khoản...</p>`;
    if (rawMode) {
      updateCurrentDoc({ bodyHtml: `${currentDoc.bodyHtml}\n${nextHtml}` });
    } else {
      execCmd('insertHTML', nextHtml);
    }
  };

  const handleInsertEndMark = () => {
    if (rawMode) {
      updateCurrentDoc({ bodyHtml: `${currentDoc.bodyHtml}./.` });
    } else {
      execCmd('insertText', './.');
    }
  };

  const handleInsertTable = () => {
    const html = `<table style="width:100%;border-collapse:collapse;margin:8px 0;"><thead><tr><th style="border:1px solid #000;padding:5px;">STT</th><th style="border:1px solid #000;padding:5px;">Nội dung</th><th style="border:1px solid #000;padding:5px;">Ghi chú</th></tr></thead><tbody><tr><td style="border:1px solid #000;padding:5px;text-align:center;">1</td><td style="border:1px solid #000;padding:5px;">...</td><td style="border:1px solid #000;padding:5px;">...</td></tr></tbody></table><p></p>`;
    if (rawMode) {
      updateCurrentDoc({ bodyHtml: `${currentDoc.bodyHtml}\n${html}` });
    } else {
      execCmd('insertHTML', html);
    }
  };

  const handleInsertTextBox = () => {
    const html = `<table style="width:100%;border-collapse:collapse;margin:8px 0;"><tbody><tr><td style="border:1.5px solid #000;padding:8px 10px;">Nội dung trong ô khung...</td></tr></tbody></table><p></p>`;
    if (rawMode) {
      updateCurrentDoc({ bodyHtml: `${currentDoc.bodyHtml}\n${html}` });
    } else {
      execCmd('insertHTML', html);
    }
  };

  const handleReplaceAll = () => {
    if (!findText) return;
    const updated = currentDoc.bodyHtml.split(findText).join(replaceText);
    updateCurrentDoc({ bodyHtml: updated });
    if (editorRef.current) editorRef.current.innerHTML = updated;
    showToast(`Đã thay thế tất cả "${findText}"!`, 'success');
  };

  // AI Actions (using existing Gemini service)
  const ensureAiKey = (): boolean => {
    const key = getGeminiApiKey();
    if (!key) {
      setShowAiModal(true);
      showToast('Vui lòng gắn khóa Gemini API Key để dùng tính năng AI.', 'warning');
      return false;
    }
    return true;
  };

  const handleAiGenerateBody = async () => {
    if (!ensureAiKey()) return;
    setAiBusy('generate');
    try {
      const cfg = getRegimeConfig(currentDoc.regime);
      const prompt = `Bạn là chuyên gia soạn thảo văn bản hành chính Việt Nam chuẩn ${cfg.badge}.
Hãy soạn PHẦN NỘI DUNG CHI TIẾT (chỉ trả về các thẻ HTML <p>, <strong>, <em>, <table>, KHÔNG bao gồm Quốc hiệu, Tiêu ngữ, Số ký hiệu, Chữ ký vì hệ thống đã tự tạo) cho văn bản:
- Loại văn bản: ${currentDoc.docType} (${cfg.label})
- Cơ quan ban hành: ${currentDoc.issuingAgency}
- Trích yếu: ${currentDoc.abstract}
- Yêu cầu bổ sung: ${aiPrompt || 'Viết đầy đủ, chuẩn mực văn phong hành chính công vụ Việt Nam, có đánh số mục rõ ràng và kết thúc bằng ./.'}
Chỉ trả về mã HTML sạch, không bọc trong \`\`\`html.`;

      const res = await askGemini(prompt);
      const cleanHtml = res.replace(/^```html\s*/i, '').replace(/```$/i, '').trim();
      if (cleanHtml) {
        updateCurrentDoc({ bodyHtml: cleanHtml });
        if (editorRef.current) editorRef.current.innerHTML = cleanHtml;
        showToast('✨ AI đã soạn xong nội dung văn bản!', 'success');
      }
    } catch (err: any) {
      showToast(err?.message || 'Lỗi khi gọi Gemini AI.', 'danger');
    } finally {
      setAiBusy('');
    }
  };

  const handleAiPolishText = async () => {
    if (!ensureAiKey()) return;
    setAiBusy('polish');
    try {
      const prompt = `Hãy chuẩn hóa câu chữ văn bản sau sang văn phong hành chính công vụ Việt Nam chuẩn Nghị định 30/2020/NĐ-CP (trang trọng, súc tích, rõ ràng, giữ nguyên cấu trúc HTML <p>, <strong>, <table>). Chỉ trả về HTML sạch, không giải thích:\n\n${currentDoc.bodyHtml}`;
      const res = await askGemini(prompt);
      const cleanHtml = res.replace(/^```html\s*/i, '').replace(/```$/i, '').trim();
      if (cleanHtml) {
        updateCurrentDoc({ bodyHtml: cleanHtml });
        if (editorRef.current) editorRef.current.innerHTML = cleanHtml;
        showToast('✨ Đã chuẩn hóa câu chữ theo văn phong hành chính!', 'success');
      }
    } catch (err: any) {
      showToast(err?.message || 'Lỗi khi chuẩn hóa câu chữ.', 'danger');
    } finally {
      setAiBusy('');
    }
  };

  const handleAiSpellCheck = async () => {
    if (!ensureAiKey()) return;
    setAiBusy('spell');
    setSpellResult('');
    try {
      const plain = currentDoc.bodyHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const prompt = `Kiểm tra lỗi chính tả tiếng Việt, lỗi dấu câu, lỗi viết hoa sai quy tắc Nghị định 30/2020 trong văn bản sau. Liệt kê ngắn gọn từng lỗi (hoặc ghi "Không phát hiện lỗi chính tả nào!" nếu chuẩn):\n\nTrích yếu: ${currentDoc.abstract}\nNội dung: ${plain}`;
      const res = await askGemini(prompt);
      setSpellResult(res.trim());
    } catch (err: any) {
      showToast(err?.message || 'Lỗi kiểm tra chính tả.', 'danger');
    } finally {
      setAiBusy('');
    }
  };

  const handleAiSuggestTemplate = async (desc: string): Promise<string | null> => {
    if (!ensureAiKey()) return null;
    const listStr = DOC_TEMPLATES.map((t) => `${t.id}: ${t.title} (${t.category})`).join('\n');
    const prompt = `Người dùng cần soạn văn bản với mô tả: "${desc}".\nChọn ĐÚNG 1 ID mẫu phù hợp nhất trong danh sách sau và CHỈ trả về đúng ID đó (không giải thích):\n${listStr}`;
    try {
      const res = (await askGemini(prompt)).trim();
      const found = DOC_TEMPLATES.find((t) => res.includes(t.id));
      if (found) {
        showToast(`AI gợi ý mẫu: ${found.title}`, 'success');
        return found.id;
      }
    } catch {
      // ignore
    }
    return null;
  };

  const handleRunFormatCheck = () => {
    const issues = checkDocumentFormat(currentDoc);
    setFormatIssues(issues);
    if (issues.length === 0) {
      showToast('✅ Không phát hiện lỗi thể thức!', 'success');
    } else {
      showToast(`Phát hiện ${issues.length} điểm cần lưu ý về thể thức.`, 'warning');
    }
  };

  const handleExportWord = async () => {
    try {
      await exportAdminDocToDocx(currentDoc);
      showToast('✅ Đã xuất file Word (.docx) chuẩn thể thức NĐ 30!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Lỗi xuất file Word.', 'danger');
    }
  };

  const commandActions: CommandAction[] = [
    { id: 'new', label: '➕ Tạo văn bản mới', run: handleCreateNewDoc },
    { id: 'tpl', label: '📚 Mở Thư viện 68 mẫu văn bản', run: () => setShowTemplatesModal(true) },
    { id: 'docs', label: '📂 Mở danh sách Văn bản của tôi', run: () => setShowDocsDrawer(true) },
    { id: 'docx', label: '📄 Xuất file Word (.docx) chuẩn NĐ 30', run: handleExportWord },
    { id: 'pdf', label: '🖨️ In / Xuất PDF (A4)', shortcut: 'Ctrl+P', run: () => printAdminDocPdf(currentDoc, watermark) },
    { id: 'wm', label: '💧 Cấu hình Watermark (Chữ / Logo)', run: () => setShowWatermarkModal(true) },
    { id: 'check', label: '✅ Kiểm tra thể thức văn bản', run: handleRunFormatCheck },
    { id: 'ai', label: '✨ Cài đặt khóa Gemini AI', run: () => setShowAiModal(true) },
    { id: 's1', label: '1️⃣ Chuyển tới Bước 1: Cấu hình chung', run: () => setStep(1) },
    { id: 's2', label: '2️⃣ Chuyển tới Bước 2: Nội dung văn bản', run: () => setStep(2) },
    { id: 's3', label: '3️⃣ Chuyển tới Bước 3: Trợ lý AI & Hoàn thiện', run: () => setStep(3) },
  ];

  // Live stats
  const plainText = currentDoc.bodyHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const wordCount = plainText ? plainText.split(/\s+/).length : 0;
  const charCount = plainText.length;
  const paraCount = (currentDoc.bodyHtml.match(/<p[\s>]/gi) || []).length || (plainText ? 1 : 0);

  const activeRegime = getRegimeConfig(currentDoc.regime);
  const hasGeminiKey = Boolean(getGeminiApiKey());

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 64px)', minHeight: '620px', background: '#f3f4f6', borderRadius: '12px', overflow: 'hidden', border: '1px solid #e2e8f0' }}>
      {/* TOP CRIMSON RED NAVBAR — vanbanhanhchinh.kimtuyenAI */}
      <div
        style={{
          background: 'linear-gradient(90deg, #b71c1c 0%, #c62828 100%)',
          color: '#ffffff',
          padding: '8px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap',
        }}
      >
        {/* Brand */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div
            style={{
              width: '30px',
              height: '30px',
              borderRadius: '50%',
              background: '#ffffff',
              color: '#b71c1c',
              fontWeight: 900,
              fontSize: '0.78rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            VN
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: '0.92rem', lineHeight: 1.15 }}>
              vanbanhanhchinh.kimtuyenAI
            </div>
            <div style={{ fontSize: '0.68rem', opacity: 0.88 }}>
              Soạn thảo văn bản chuẩn thể thức nhà nước
            </div>
          </div>
        </div>

        {/* Action Pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setShowDocsDrawer(true)} style={navPillStyle}>
            <FileText size={13} /> <span>Văn bản ({docs.length})</span>
          </button>
          <button type="button" onClick={handleCreateNewDoc} style={navPillStyle}>
            <Plus size={13} /> <span>Mới</span>
          </button>
          <button type="button" onClick={() => setShowTemplatesModal(true)} style={navPillStyle}>
            <BookOpen size={13} /> <span>Thư viện mẫu</span>
          </button>
          <button type="button" onClick={() => printAdminDocPdf(currentDoc, watermark)} style={navPillStyle} title="In / Lưu PDF (Ctrl+P)">
            <Printer size={13} /> <span>In</span>
          </button>
          <button type="button" onClick={() => setShowWatermarkModal(true)} style={navPillStyle}>
            <Droplets size={13} /> <span>Watermark{watermark.enabled ? ' ●' : ''}</span>
          </button>
          <button type="button" onClick={() => setShowCmdPalette(true)} style={navPillStyle} title="Bảng lệnh nhanh">
            <Command size={13} /> <span>Ctrl+K</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAiModal(true)}
            style={{
              ...navPillStyle,
              background: '#facc15',
              color: '#713f12',
              border: 'none',
              fontWeight: 800,
            }}
          >
            <Sparkles size={13} />
            <span>{aiEnabled && hasGeminiKey ? 'AI: Sẵn sàng' : 'AI: Gắn khóa'}</span>
          </button>
          <span
            style={{
              padding: '4px 10px',
              borderRadius: '999px',
              background: 'rgba(255,255,255,0.18)',
              border: '1px solid rgba(255,255,255,0.3)',
              fontSize: '0.73rem',
              fontWeight: 700,
              whiteSpace: 'nowrap',
            }}
          >
            {activeRegime.badge}
          </span>
        </div>
      </div>

      {/* 3-STEP HORIZONTAL STEPPER */}
      <div
        style={{
          background: '#ffffff',
          borderBottom: '1px solid #e2e8f0',
          padding: '6px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {([
            [1, '1. Cấu hình chung'],
            [2, '2. Nội dung văn bản'],
            [3, '3. Trợ lý AI & Hoàn thiện'],
          ] as Array<[1 | 2 | 3, string]>).map(([num, label]) => (
            <button
              key={num}
              type="button"
              onClick={() => {
                setStep(num);
                if (panelCollapsed) setPanelCollapsed(false);
              }}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: step === num ? '1.5px solid #b71c1c' : '1px solid #e2e8f0',
                background: step === num ? '#fef2f2' : '#f8fafc',
                color: step === num ? '#b71c1c' : '#475569',
                fontWeight: step === num ? 800 : 600,
                fontSize: '0.8rem',
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setPanelCollapsed((c) => !c)}
          style={{
            padding: '5px 10px',
            borderRadius: '7px',
            border: '1px solid #cbd5e1',
            background: '#fff',
            color: '#334155',
            fontSize: '0.76rem',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
          }}
        >
          {panelCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          <span>{panelCollapsed ? 'Mở bảng soạn thảo' : 'Thu gọn bảng soạn thảo'}</span>
        </button>
      </div>

      {/* MAIN 2-COLUMN WORKSPACE */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden', position: 'relative' }}>
        {/* LEFT EDITOR PANEL */}
        {!panelCollapsed && (
          <div
            style={{
              width: editorFullscreen ? '100%' : `${panelWidth}px`,
              maxWidth: editorFullscreen ? '100%' : '90vw',
              flexShrink: 0,
              background: '#ffffff',
              borderRight: '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              zIndex: editorFullscreen ? 50 : 1,
            }}
          >
            <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '0.82rem' }}>
              {/* STEP 1: CẤU HÌNH CHUNG */}
              {step === 1 && (
                <>
                  {/* Hồ sơ đơn vị */}
                  <div style={{ padding: '10px 12px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                    <div style={{ fontWeight: 800, color: '#0f172a', marginBottom: '6px' }}>🏢 Hồ sơ đơn vị</div>
                    <select
                      value={selectedProfileId}
                      onChange={(e) => handleApplyProfile(e.target.value)}
                      style={inputStyle}
                    >
                      <option value="">-- Chọn nhanh hồ sơ đơn vị đã lưu --</option>
                      {profiles.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                    <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                      <input
                        type="text"
                        value={newProfileName}
                        onChange={(e) => setNewProfileName(e.target.value)}
                        placeholder="Tên hồ sơ mới..."
                        style={{ ...inputStyle, flex: 1 }}
                      />
                      <button type="button" onClick={handleSaveCurrentProfile} style={secondaryBtnStyle}>
                        Lưu hồ sơ hiện tại
                      </button>
                    </div>
                  </div>

                  {/* Hình thức & Loại văn bản */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <div>
                      <label style={labelStyle}>Hình thức văn bản</label>
                      <select
                        value={currentDoc.regime}
                        onChange={(e) => {
                          const nextRegime = e.target.value as RegimeId;
                          const nextCfg = getRegimeConfig(nextRegime);
                          updateCurrentDoc({
                            regime: nextRegime,
                            docType: nextCfg.types[0].name,
                          });
                        }}
                        style={inputStyle}
                      >
                        {REGIMES.map((r) => (
                          <option key={r.id} value={r.id}>{r.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={labelStyle}>Loại văn bản ({activeRegime.types.length})</label>
                      <select
                        value={currentDoc.docType}
                        onChange={(e) => updateCurrentDoc({ docType: e.target.value })}
                        style={inputStyle}
                      >
                        {activeRegime.types.map((t) => (
                          <option key={t.name} value={t.name}>{t.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleLoadTypeBoilerplate}
                    style={{
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: '1px dashed #b71c1c',
                      background: '#fef2f2',
                      color: '#b71c1c',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                    }}
                  >
                    📋 Dùng nội dung mẫu chuẩn của {currentDoc.docType}
                  </button>

                  {/* Dynamic fields by regime */}
                  {activeRegime.isContract ? (
                    <>
                      <div style={{ padding: '10px 12px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <div style={{ fontWeight: 800, color: '#0f172a' }}>Thông tin Bên A</div>
                        <input type="text" placeholder="Tên đơn vị / Cá nhân Bên A" value={currentDoc.partyA.unitName} onChange={(e) => updateCurrentDoc({ partyA: { ...currentDoc.partyA, unitName: e.target.value } })} style={inputStyle} />
                        <input type="text" placeholder="Địa chỉ Bên A" value={currentDoc.partyA.address} onChange={(e) => updateCurrentDoc({ partyA: { ...currentDoc.partyA, address: e.target.value } })} style={inputStyle} />
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                          <input type="text" placeholder="Mã số thuế" value={currentDoc.partyA.taxCode} onChange={(e) => updateCurrentDoc({ partyA: { ...currentDoc.partyA, taxCode: e.target.value } })} style={inputStyle} />
                          <input type="text" placeholder="Điện thoại" value={currentDoc.partyA.phone} onChange={(e) => updateCurrentDoc({ partyA: { ...currentDoc.partyA, phone: e.target.value } })} style={inputStyle} />
                          <input type="text" placeholder="Người đại diện" value={currentDoc.partyA.representative} onChange={(e) => updateCurrentDoc({ partyA: { ...currentDoc.partyA, representative: e.target.value } })} style={inputStyle} />
                          <input type="text" placeholder="Chức vụ" value={currentDoc.partyA.position} onChange={(e) => updateCurrentDoc({ partyA: { ...currentDoc.partyA, position: e.target.value } })} style={inputStyle} />
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.76rem', cursor: 'pointer' }}>
                          <input type="checkbox" checked={currentDoc.showPartyAHeader} onChange={(e) => updateCurrentDoc({ showPartyAHeader: e.target.checked })} />
                          <span>Hiển thị tên Đơn vị Bên A trên tiêu đề hợp đồng</span>
                        </label>
                      </div>

                      <div style={{ padding: '10px 12px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <div style={{ fontWeight: 800, color: '#0f172a' }}>Thông tin Bên B</div>
                        <input type="text" placeholder="Tên đơn vị / Cá nhân Bên B" value={currentDoc.partyB.unitName} onChange={(e) => updateCurrentDoc({ partyB: { ...currentDoc.partyB, unitName: e.target.value } })} style={inputStyle} />
                        <input type="text" placeholder="Địa chỉ Bên B" value={currentDoc.partyB.address} onChange={(e) => updateCurrentDoc({ partyB: { ...currentDoc.partyB, address: e.target.value } })} style={inputStyle} />
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                          <input type="text" placeholder="Mã số thuế" value={currentDoc.partyB.taxCode} onChange={(e) => updateCurrentDoc({ partyB: { ...currentDoc.partyB, taxCode: e.target.value } })} style={inputStyle} />
                          <input type="text" placeholder="Điện thoại" value={currentDoc.partyB.phone} onChange={(e) => updateCurrentDoc({ partyB: { ...currentDoc.partyB, phone: e.target.value } })} style={inputStyle} />
                          <input type="text" placeholder="Người đại diện" value={currentDoc.partyB.representative} onChange={(e) => updateCurrentDoc({ partyB: { ...currentDoc.partyB, representative: e.target.value } })} style={inputStyle} />
                          <input type="text" placeholder="Chức vụ" value={currentDoc.partyB.position} onChange={(e) => updateCurrentDoc({ partyB: { ...currentDoc.partyB, position: e.target.value } })} style={inputStyle} />
                        </div>
                      </div>
                    </>
                  ) : activeRegime.isPersonalPetition ? (
                    <div>
                      <label style={labelStyle}>Kính gửi</label>
                      <input type="text" value={currentDoc.kinhGui} onChange={(e) => updateCurrentDoc({ kinhGui: e.target.value })} placeholder="VD: UBND phường Nam Sầm Sơn" style={inputStyle} />
                    </div>
                  ) : (
                    <>
                      <div>
                        <label style={labelStyle}>Cơ quan chủ quản (nếu có)</label>
                        <input type="text" value={currentDoc.parentAgency} onChange={(e) => updateCurrentDoc({ parentAgency: e.target.value })} placeholder="VD: UBND PHƯỜNG NAM SẦM SƠN" style={inputStyle} />
                      </div>
                      <div>
                        <label style={labelStyle}>Cơ quan ban hành *</label>
                        <input type="text" value={currentDoc.issuingAgency} onChange={(e) => updateCurrentDoc({ issuingAgency: e.target.value })} placeholder="VD: TỔ DÂN PHỐ QUẢNG GIAO" style={inputStyle} />
                      </div>
                    </>
                  )}

                  {!activeRegime.isPersonalPetition && (
                    <>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                        <div>
                          <label style={labelStyle}>Số thứ tự</label>
                          <div style={{ display: 'flex', gap: '4px' }}>
                            <input type="text" value={currentDoc.seqNumber} onChange={(e) => updateCurrentDoc({ seqNumber: e.target.value })} style={{ ...inputStyle, flex: 1 }} />
                            <button type="button" onClick={handleNextSeq} style={{ ...secondaryBtnStyle, padding: '6px 8px', whiteSpace: 'nowrap' }} title="Tự tăng số thứ tự">
                              Lấy số kế tiếp
                            </button>
                          </div>
                        </div>
                        <div>
                          <label style={labelStyle}>Mã đơn vị / Ký hiệu</label>
                          <input type="text" value={currentDoc.unitCode} onChange={(e) => updateCurrentDoc({ unitCode: e.target.value })} placeholder="TDPQG" style={inputStyle} />
                        </div>
                      </div>

                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                          <label style={{ ...labelStyle, marginBottom: 0 }}>Số & Ký hiệu đầy đủ</label>
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.74rem', cursor: 'pointer' }}>
                            <input type="checkbox" checked={currentDoc.autoComposeNumber} onChange={(e) => updateCurrentDoc({ autoComposeNumber: e.target.checked })} />
                            <span>Tự động ghép</span>
                          </label>
                        </div>
                        <input
                          type="text"
                          value={currentDoc.fullDocNumber}
                          disabled={currentDoc.autoComposeNumber}
                          onChange={(e) => updateCurrentDoc({ fullDocNumber: e.target.value })}
                          style={{ ...inputStyle, background: currentDoc.autoComposeNumber ? '#f1f5f9' : '#fff' }}
                        />
                      </div>
                    </>
                  )}

                  {/* Địa danh & Ngày ban hành */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <div>
                      <label style={labelStyle}>Địa danh</label>
                      <input type="text" value={currentDoc.location} onChange={(e) => updateCurrentDoc({ location: e.target.value })} placeholder="Nam Sầm Sơn" style={inputStyle} />
                    </div>
                    <div>
                      <label style={labelStyle}>Ngày ban hành</label>
                      <input type="date" value={currentDoc.issueDate} onChange={(e) => updateCurrentDoc({ issueDate: e.target.value })} style={inputStyle} />
                    </div>
                  </div>

                  {/* Khổ giấy A4 & Căn chỉnh Header */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', padding: '10px 12px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                    <div>
                      <label style={labelStyle}>Khổ giấy A4</label>
                      <div style={{ display: 'flex', gap: '12px', paddingTop: '4px' }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                          <input type="radio" name="a4orient" checked={currentDoc.orientation === 'portrait'} onChange={() => updateCurrentDoc({ orientation: 'portrait' })} />
                          <span>Dọc</span>
                        </label>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                          <input type="radio" name="a4orient" checked={currentDoc.orientation === 'landscape'} onChange={() => updateCurrentDoc({ orientation: 'landscape' })} />
                          <span>Ngang</span>
                        </label>
                      </div>
                    </div>
                    <div>
                      <label style={labelStyle}>Căn chỉnh Header: {currentDoc.headerSplitPercent}%</label>
                      <input
                        type="range"
                        min={30}
                        max={70}
                        value={currentDoc.headerSplitPercent}
                        onChange={(e) => updateCurrentDoc({ headerSplitPercent: Number(e.target.value) })}
                        style={{ width: '100%' }}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    style={{
                      padding: '10px 14px',
                      borderRadius: '10px',
                      border: 'none',
                      background: '#b71c1c',
                      color: '#fff',
                      fontWeight: 800,
                      fontSize: '0.86rem',
                      cursor: 'pointer',
                    }}
                  >
                    Tiếp tục: Soạn nội dung ➔
                  </button>
                </>
              )}

              {/* STEP 2: NỘI DUNG VĂN BẢN */}
              {step === 2 && (
                <>
                  <div>
                    <label style={labelStyle}>Trích yếu nội dung</label>
                    <textarea
                      rows={2}
                      value={currentDoc.abstract}
                      onChange={(e) => updateCurrentDoc({ abstract: e.target.value })}
                      placeholder="VD: Về việc tổ chức tổng vệ sinh môi trường toàn Tổ dân phố..."
                      style={{ ...inputStyle, resize: 'vertical' }}
                    />
                  </div>

                  {aiEnabled && (
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <input
                        type="text"
                        value={aiPrompt}
                        onChange={(e) => setAiPrompt(e.target.value)}
                        placeholder="Yêu cầu cho AI (tùy chọn)..."
                        style={{ ...inputStyle, flex: 1 }}
                      />
                      <button
                        type="button"
                        disabled={Boolean(aiBusy)}
                        onClick={handleAiGenerateBody}
                        style={{
                          padding: '7px 12px',
                          borderRadius: '8px',
                          border: 'none',
                          background: 'linear-gradient(135deg, #b71c1c, #dc2626)',
                          color: '#fff',
                          fontWeight: 700,
                          fontSize: '0.78rem',
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <Sparkles size={13} />
                        <span>{aiBusy === 'generate' ? 'Đang viết...' : 'AI tạo nội dung'}</span>
                      </button>
                    </div>
                  )}

                  {/* 23-BUTTON RICH-TEXT EDITOR */}
                  <div style={{ border: '1px solid #cbd5e1', borderRadius: '10px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                    <div style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', padding: '6px', display: 'flex', flexWrap: 'wrap', gap: '3px' }}>
                      <button type="button" onClick={() => execCmd('undo')} style={tbBtn} title="Hoàn tác (Ctrl+Z)"><Undo2 size={14} /></button>
                      <button type="button" onClick={() => execCmd('redo')} style={tbBtn} title="Làm lại (Ctrl+Y)"><Redo2 size={14} /></button>
                      <button type="button" onClick={() => execCmd('bold')} style={tbBtn} title="In đậm (Ctrl+B)"><Bold size={14} /></button>
                      <button type="button" onClick={() => execCmd('italic')} style={tbBtn} title="In nghiêng (Ctrl+I)"><Italic size={14} /></button>
                      <button type="button" onClick={() => execCmd('underline')} style={tbBtn} title="Gạch chân (Ctrl+U)"><Underline size={14} /></button>
                      <button type="button" onClick={() => execCmd('strikeThrough')} style={tbBtn} title="Gạch ngang"><Strikethrough size={14} /></button>
                      <button type="button" onClick={() => execCmd('superscript')} style={tbBtn} title="Chỉ số trên">X²</button>
                      <button type="button" onClick={() => execCmd('subscript')} style={tbBtn} title="Chỉ số dưới">X₂</button>
                      <button type="button" onClick={() => execCmd('justifyLeft')} style={tbBtn} title="Căn trái"><AlignLeft size={14} /></button>
                      <button type="button" onClick={() => execCmd('justifyCenter')} style={tbBtn} title="Căn giữa"><AlignCenter size={14} /></button>
                      <button type="button" onClick={() => execCmd('justifyRight')} style={tbBtn} title="Căn phải"><AlignRight size={14} /></button>
                      <button type="button" onClick={() => execCmd('justifyFull')} style={tbBtn} title="Căn đều 2 bên"><AlignJustify size={14} /></button>
                      <button type="button" onClick={() => execCmd('outdent')} style={tbBtn} title="Giảm thụt lề"><Outdent size={14} /></button>
                      <button type="button" onClick={() => execCmd('indent')} style={tbBtn} title="Thụt lề 1 cm"><Indent size={14} /></button>
                      <button type="button" onClick={handleUppercaseSelection} style={tbBtn} title="Chuyển thành CHỮ IN HOA">AA</button>
                      <button type="button" onClick={() => execCmd('removeFormat')} style={tbBtn} title="Xóa định dạng"><RemoveFormatting size={14} /></button>
                      <button type="button" onClick={handleInsertNextArticle} style={{ ...tbBtn, width: 'auto', padding: '0 6px', fontWeight: 700, color: '#b71c1c' }} title="Chèn Điều tiếp theo">+Điều</button>
                      <button type="button" onClick={handleInsertEndMark} style={{ ...tbBtn, width: 'auto', padding: '0 6px', fontWeight: 700 }} title="Chèn dấu kết thúc ./.">./.</button>
                      <button type="button" onClick={handleInsertTable} style={tbBtn} title="Chèn bảng"><TableIcon size={14} /></button>
                      <button type="button" onClick={handleInsertTextBox} style={tbBtn} title="Chèn ô văn bản (khung 1 ô)"><Square size={14} /></button>
                      <button type="button" onClick={() => setShowFindReplace((v) => !v)} style={{ ...tbBtn, background: showFindReplace ? '#fee2e2' : '#fff' }} title="Tìm và thay thế"><Search size={14} /></button>
                      <button type="button" onClick={() => setRawMode((v) => !v)} style={{ ...tbBtn, background: rawMode ? '#fee2e2' : '#fff' }} title="Mã thô (sửa HTML trực tiếp)"><Code size={14} /></button>
                      <button type="button" onClick={() => setEditorFullscreen((v) => !v)} style={tbBtn} title="Toàn màn hình">{editorFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}</button>
                    </div>

                    {showFindReplace && (
                      <div style={{ padding: '6px 8px', background: '#fffbeb', borderBottom: '1px solid #fde68a', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <input type="text" value={findText} onChange={(e) => setFindText(e.target.value)} placeholder="Tìm..." style={{ ...inputStyle, flex: 1, minWidth: '100px' }} />
                        <input type="text" value={replaceText} onChange={(e) => setReplaceText(e.target.value)} placeholder="Thay bằng..." style={{ ...inputStyle, flex: 1, minWidth: '100px' }} />
                        <button type="button" onClick={handleReplaceAll} style={secondaryBtnStyle}>Thay tất cả</button>
                      </div>
                    )}

                    {rawMode ? (
                      <textarea
                        rows={10}
                        value={currentDoc.bodyHtml}
                        onChange={(e) => updateCurrentDoc({ bodyHtml: e.target.value })}
                        style={{ width: '100%', padding: '10px', border: 'none', outline: 'none', fontFamily: 'monospace', fontSize: '0.8rem', boxSizing: 'border-box' }}
                      />
                    ) : (
                      <div
                        ref={editorRef}
                        contentEditable
                        suppressContentEditableWarning
                        onInput={syncEditorToState}
                        style={{
                          minHeight: editorFullscreen ? '420px' : '200px',
                          maxHeight: editorFullscreen ? '65vh' : '320px',
                          overflowY: 'auto',
                          padding: '10px 12px',
                          outline: 'none',
                          fontFamily: "'Times New Roman', serif",
                          fontSize: '0.95rem',
                          lineHeight: 1.5,
                        }}
                      />
                    )}

                    <div style={{ background: '#f8fafc', borderTop: '1px solid #e2e8f0', padding: '4px 10px', fontSize: '0.72rem', color: '#64748b', display: 'flex', justifyContent: 'space-between' }}>
                      <span>{wordCount} từ · {charCount} ký tự · {paraCount} đoạn</span>
                      <span>Hỗ trợ dán trực tiếp từ Word</span>
                    </div>
                  </div>

                  {/* Thẩm quyền ký */}
                  {!activeRegime.isContract && (
                    <div style={{ padding: '10px 12px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div style={{ fontWeight: 800, color: '#0f172a' }}>✍️ Thẩm quyền ký</div>
                      {!activeRegime.isPersonalPetition && (
                        <>
                          <input type="text" value={currentDoc.signerAuthority} onChange={(e) => updateCurrentDoc({ signerAuthority: e.target.value })} placeholder="Quyền hạn ký (VD: TM. ỦY BAN NHÂN DÂN, KT. CHỦ TỊCH)" style={inputStyle} />
                          <input type="text" value={currentDoc.signerTitle} onChange={(e) => updateCurrentDoc({ signerTitle: e.target.value })} placeholder="Chức vụ (VD: TỔ TRƯỞNG, BÍ THƯ)" style={inputStyle} />
                        </>
                      )}
                      <input type="text" value={currentDoc.signerName} onChange={(e) => updateCurrentDoc({ signerName: e.target.value })} placeholder="Họ tên người ký" style={inputStyle} />
                    </div>
                  )}

                  {/* Nơi nhận */}
                  {!activeRegime.isContract && !activeRegime.isPersonalPetition && (
                    <div style={{ padding: '10px 12px', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                        <span style={{ fontWeight: 800, color: '#0f172a' }}>📨 Nơi nhận</span>
                        <button
                          type="button"
                          onClick={() => updateCurrentDoc({ recipients: [...currentDoc.recipients, ''] })}
                          style={{ ...secondaryBtnStyle, padding: '3px 8px', fontSize: '0.74rem' }}
                        >
                          + Thêm nơi nhận
                        </button>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                        {currentDoc.recipients.map((rec, idx) => (
                          <div key={idx} style={{ display: 'flex', gap: '4px' }}>
                            <input
                              type="text"
                              value={rec}
                              onChange={(e) => {
                                const next = [...currentDoc.recipients];
                                next[idx] = e.target.value;
                                updateCurrentDoc({ recipients: next });
                              }}
                              style={{ ...inputStyle, flex: 1 }}
                            />
                            <button
                              type="button"
                              onClick={() => updateCurrentDoc({ recipients: currentDoc.recipients.filter((_, i) => i !== idx) })}
                              style={{ border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', borderRadius: '6px', width: '28px', cursor: 'pointer' }}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Format Check Result Banner */}
                  {formatIssues !== null && (
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: '10px',
                        background: formatIssues.length === 0 ? '#f0fdf4' : '#fffbeb',
                        border: formatIssues.length === 0 ? '1px solid #86efac' : '1px solid #fcd34d',
                        color: formatIssues.length === 0 ? '#166534' : '#92400e',
                        fontSize: '0.78rem',
                      }}
                    >
                      {formatIssues.length === 0 ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
                          <CheckCircle2 size={15} /> Không phát hiện lỗi thể thức ({activeRegime.badge})!
                        </div>
                      ) : (
                        <>
                          <div style={{ fontWeight: 800, marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <AlertTriangle size={14} /> Cần lưu ý ({formatIssues.length}):
                          </div>
                          {formatIssues.map((iss, i) => (
                            <div key={i}>• {iss.message}</div>
                          ))}
                        </>
                      )}
                    </div>
                  )}

                  {spellResult && (
                    <div style={{ padding: '10px 12px', borderRadius: '10px', background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a', fontSize: '0.78rem', whiteSpace: 'pre-wrap' }}>
                      <strong>🔍 Kết quả kiểm tra chính tả AI:</strong>
                      <div style={{ marginTop: '4px' }}>{spellResult}</div>
                    </div>
                  )}

                  {/* Bottom Step 2 Action Buttons */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    <button type="button" onClick={handleRunFormatCheck} style={secondaryBtnStyle}>✅ Kiểm tra thể thức</button>
                    {aiEnabled && (
                      <>
                        <button type="button" disabled={Boolean(aiBusy)} onClick={handleAiPolishText} style={secondaryBtnStyle}>
                          {aiBusy === 'polish' ? 'Đang xử lý...' : '✨ AI chuẩn hoá câu chữ'}
                        </button>
                        <button type="button" disabled={Boolean(aiBusy)} onClick={handleAiSpellCheck} style={secondaryBtnStyle}>
                          {aiBusy === 'spell' ? 'Đang kiểm...' : '🔎 AI kiểm tra chính tả'}
                        </button>
                      </>
                    )}
                    <button type="button" onClick={handleExportWord} style={{ ...primaryBtnStyle, background: '#1d4ed8' }}>
                      <Download size={13} /> Xuất DOCX
                    </button>
                    <button type="button" onClick={() => printAdminDocPdf(currentDoc, watermark)} style={primaryBtnStyle}>
                      <Printer size={13} /> Xuất PDF
                    </button>
                  </div>
                </>
              )}

              {/* STEP 3: TRỢ LÝ AI & HOÀN THIỆN */}
              {step === 3 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ padding: '14px', borderRadius: '12px', background: '#fef2f2', border: '1px solid #fecaca' }}>
                    <div style={{ fontWeight: 800, color: '#991b1b', fontSize: '0.92rem', marginBottom: '4px' }}>
                      ✨ Trợ lý AI & Hoàn thiện văn bản
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#7f1d1d', lineHeight: 1.5 }}>
                      Rà soát thể thức chuẩn <strong>{activeRegime.badge}</strong>, chuẩn hóa câu chữ hành chính và xuất bản chính thức.
                    </div>
                  </div>

                  {!aiEnabled || !hasGeminiKey ? (
                    <div style={{ padding: '14px', borderRadius: '10px', background: '#fffbeb', border: '1px solid #fde68a', fontSize: '0.8rem' }}>
                      <div style={{ fontWeight: 700, color: '#92400e', marginBottom: '6px' }}>Chưa kích hoạt khóa Gemini AI</div>
                      <button type="button" onClick={() => setShowAiModal(true)} style={primaryBtnStyle}>
                        Gắn khóa Gemini AI ngay
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <label style={labelStyle}>Yêu cầu AI viết lại hoặc bổ sung nội dung:</label>
                      <textarea
                        rows={3}
                        value={aiPrompt}
                        onChange={(e) => setAiPrompt(e.target.value)}
                        placeholder="VD: Bổ sung thêm điều khoản khen thưởng và nhấn mạnh thời hạn hoàn thành trước ngày 25 hàng tháng..."
                        style={inputStyle}
                      />
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <button type="button" disabled={Boolean(aiBusy)} onClick={handleAiGenerateBody} style={primaryBtnStyle}>
                          <Sparkles size={14} /> {aiBusy === 'generate' ? 'Đang soạn...' : 'AI viết lại toàn bộ'}
                        </button>
                        <button type="button" disabled={Boolean(aiBusy)} onClick={handleAiPolishText} style={secondaryBtnStyle}>
                          ✨ Chuẩn hóa câu chữ
                        </button>
                        <button type="button" disabled={Boolean(aiBusy)} onClick={handleAiSpellCheck} style={secondaryBtnStyle}>
                          🔎 Kiểm tra chính tả
                        </button>
                      </div>
                    </div>
                  )}

                  <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <button type="button" onClick={handleRunFormatCheck} style={{ ...secondaryBtnStyle, padding: '10px', fontWeight: 700 }}>
                      ✅ Chạy kiểm tra thể thức ({activeRegime.badge})
                    </button>
                    <button type="button" onClick={handleExportWord} style={{ ...primaryBtnStyle, background: '#1d4ed8', padding: '11px', justifyContent: 'center', fontSize: '0.88rem' }}>
                      <Download size={16} /> Xuất file Word (.docx) chuẩn NĐ 30
                    </button>
                    <button type="button" onClick={() => printAdminDocPdf(currentDoc, watermark)} style={{ ...primaryBtnStyle, padding: '11px', justifyContent: 'center', fontSize: '0.88rem' }}>
                      <Printer size={16} /> In trực tiếp / Xuất PDF (Ctrl+P)
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Utility Footer */}
            <div style={{ padding: '7px 14px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', fontSize: '0.72rem', color: '#64748b', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span><strong>vanbanhanhchinh.kimtuyenAI</strong> • Lưu cục bộ</span>
              <span>Ctrl+K: bảng lệnh</span>
            </div>
          </div>
        )}

        {/* VERTICAL DRAG SPLITTER */}
        {!panelCollapsed && !editorFullscreen && (
          <div
            onMouseDown={handleStartResize}
            style={{
              width: '6px',
              cursor: 'col-resize',
              background: '#e2e8f0',
              flexShrink: 0,
            }}
            title="Kéo để thay đổi độ rộng bảng soạn thảo"
          />
        )}

        {/* RIGHT LIVE A4 PAPER PREVIEW */}
        {!editorFullscreen && <AdminDocPreview doc={currentDoc} watermark={watermark} />}
      </div>

      {/* ALL 5 MODALS & DRAWERS */}
      <TemplateLibraryModal
        isOpen={showTemplatesModal}
        onClose={() => setShowTemplatesModal(false)}
        favorites={favorites}
        recentIds={recentTplIds}
        onToggleFavorite={toggleFavorite}
        onApplyTemplate={handleApplyLibraryTemplate}
        aiEnabled={aiEnabled}
        onAiSuggestTemplate={handleAiSuggestTemplate}
      />

      <SavedDocsDrawer
        isOpen={showDocsDrawer}
        onClose={() => setShowDocsDrawer(false)}
        docs={docs}
        currentDocId={currentDoc.id}
        onSelect={setCurrentDocId}
        onCreateNew={handleCreateNewDoc}
        onDuplicate={handleDuplicateDoc}
        onDelete={handleDeleteDoc}
      />

      <WatermarkModal
        isOpen={showWatermarkModal}
        onClose={() => setShowWatermarkModal(false)}
        config={watermark}
        onChange={setWatermark}
      />

      <CommandPaletteModal
        isOpen={showCmdPalette}
        onClose={() => setShowCmdPalette(false)}
        actions={commandActions}
      />

      <AiKeySettingsModal
        isOpen={showAiModal}
        onClose={() => setShowAiModal(false)}
        aiEnabled={aiEnabled}
        onToggleAi={setAiEnabled}
      />
    </div>
  );
};

const navPillStyle: React.CSSProperties = {
  background: 'rgba(255, 255, 255, 0.14)',
  border: '1px solid rgba(255, 255, 255, 0.24)',
  color: '#ffffff',
  borderRadius: '8px',
  padding: '5px 9px',
  fontSize: '0.76rem',
  fontWeight: 700,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  whiteSpace: 'nowrap',
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '0.75rem',
  fontWeight: 700,
  color: '#334155',
  marginBottom: '3px',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '7px 9px',
  borderRadius: '7px',
  border: '1px solid #cbd5e1',
  fontSize: '0.82rem',
  boxSizing: 'border-box',
  background: '#ffffff',
  color: '#0f172a',
};

const tbBtn: React.CSSProperties = {
  width: '28px',
  height: '28px',
  borderRadius: '6px',
  border: '1px solid #e2e8f0',
  background: '#ffffff',
  color: '#334155',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: '0.74rem',
};

const secondaryBtnStyle: React.CSSProperties = {
  padding: '7px 11px',
  borderRadius: '8px',
  border: '1px solid #cbd5e1',
  background: '#ffffff',
  color: '#334155',
  fontWeight: 600,
  fontSize: '0.78rem',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
};

const primaryBtnStyle: React.CSSProperties = {
  padding: '7px 13px',
  borderRadius: '8px',
  border: 'none',
  background: '#b71c1c',
  color: '#ffffff',
  fontWeight: 700,
  fontSize: '0.78rem',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '5px',
};
