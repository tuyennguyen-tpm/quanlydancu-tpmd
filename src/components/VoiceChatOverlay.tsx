import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, X, MessageSquare, Volume2, PhoneOff, RefreshCw, Key, Minimize2, Maximize2 } from 'lucide-react';
import {
  getGeminiApiKey,
  getAssistantMemories,
} from '../services/ai';
import {
  GeminiLiveClient,
  type LiveConnectionState,
  type LiveVoiceName,
} from '../services/geminiLive';
import {
  FULL_ASSISTANT_LIVE_TOOLS,
  executeLiveDbTool,
  canAiReadSensitivePII,
  prewarmLiveDbCache,
} from '../services/liveDbTools';
import { db } from '../services/db';
import type { Household, Resident } from '../types';

export type VoiceModeOption = 'namminh' | 'hoaimy' | 'google';
type VoiceState = 'connecting' | 'listening' | 'speaking' | 'paused' | 'error';

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

interface VoiceChatOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  currentTab?: string;
  onNavigate?: (tabId: string) => void;
  initialVoice?: VoiceModeOption;
  onVoiceChange?: (v: VoiceModeOption) => void;
  onOpenApiKeyModal?: () => void;
  householdCount?: number;
  residentCount?: number;
  temporaryResidentCount?: number;
  partyMemberCount?: number;
}

const mapVoiceToGeminiLive = (v: VoiceModeOption): LiveVoiceName => {
  if (v === 'hoaimy') return 'Aoede';
  if (v === 'namminh') return 'Puck';
  return 'Charon';
};

const getVoiceLabel = (v: VoiceModeOption): string => {
  if (v === 'hoaimy') return '👩 Nữ (Aoede)';
  if (v === 'namminh') return '👨 Nam (Puck)';
  return '🎙️ Trầm (Charon)';
};

export const VoiceChatOverlay: React.FC<VoiceChatOverlayProps> = ({
  isOpen,
  onClose,
  currentTab = 'dashboard',
  onNavigate,
  initialVoice = 'hoaimy',
  onVoiceChange,
  onOpenApiKeyModal,
  householdCount,
  residentCount,
  temporaryResidentCount,
  partyMemberCount,
}) => {
  const [voiceState, setVoiceState] = useState<VoiceState>('connecting');
  const [voiceType, setVoiceType] = useState<VoiceModeOption>(initialVoice);
  const [isMuted, setIsMuted] = useState(false);
  const [liveUserText, setLiveUserText] = useState('');
  const [currentSubtitle, setCurrentSubtitle] = useState(
    'Đang kết nối đường truyền giọng nói trực tiếp Gemini Live...'
  );
  const [showTranscript, setShowTranscript] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [micLevel, setMicLevel] = useState(0);
  const [errorHint, setErrorHint] = useState('');
  const [activeModel, setActiveModel] = useState('');
  const [viewMode, setViewMode] = useState<'compact' | 'mini' | 'fullscreen'>('compact');

  const liveClientRef = useRef<GeminiLiveClient | null>(null);
  const isMutedRef = useRef(false);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const dbSnapshotRef = useRef<{
    households: Household[];
    residents: Resident[];
    activeHouseholds: number;
    activeResidents: number;
    tempCount: number;
    partyCount: number;
  }>({
    households: [],
    residents: [],
    activeHouseholds: householdCount || 1252,
    activeResidents: residentCount || 5622,
    tempCount: temporaryResidentCount || 0,
    partyCount: partyMemberCount || 0,
  });

  isMutedRef.current = isMuted;

  useEffect(() => {
    setVoiceType(initialVoice);
  }, [initialVoice]);

  useEffect(() => {
    if (showTranscript && transcriptEndRef.current) {
      transcriptEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [turns, showTranscript]);

  // Tải snapshot dữ liệu CSDL TDP Quảng Giao để tra cứu tức thì khi gọi thoại
  const refreshDbSnapshot = useCallback(async () => {
    try {
      const [hhList, resList] = await Promise.all([
        db.getHouseholds().catch(() => []),
        db.getResidents().catch(() => []),
      ]);
      const activeH = hhList.filter((h: any) => h.status !== 'moved_out').length || hhList.length;
      const activeR =
        resList.filter(
          (r: any) =>
            r.status !== 'deceased' &&
            r.status !== 'moved_out' &&
            (r.relationship_with_head || '').trim().toLowerCase() !== 'thành viên chuyển đi'
        ).length || resList.length;
      const tempR = resList.filter(
        (r: any) => r.status === 'temporary_resident' || r.status === 'temporary_absent'
      ).length;

      dbSnapshotRef.current = {
        households: hhList,
        residents: resList,
        activeHouseholds: activeH || householdCount || 1252,
        activeResidents: activeR || residentCount || 5622,
        tempCount: tempR,
        partyCount: partyMemberCount || 0,
      };
    } catch {
      // ignore
    }
  }, [householdCount, residentCount, partyMemberCount]);

  // Xây dựng System Instruction tự nhiên như người thật cho phiên Gemini Live
  const buildSystemInstruction = useCallback(() => {
    const snap = dbSnapshotRef.current;
    const allowPII = canAiReadSensitivePII();
    const memories = getAssistantMemories();
    const memoryText =
      memories.length > 0
        ? memories.map((m) => `- ${m.content}`).join('\n')
        : '- Người dùng là anh Nguyễn Kim Tuyến - Tổ trưởng Tổ dân phố Quảng Giao.';

    const piiSecurityRule = allowPII
      ? `\n\nQUYỀN TRA CỨU DỮ LIỆU (ADMIN / TỔ TRƯỞNG TDP):
- Người dùng hiện tại là Admin hoặc Tổ trưởng Tổ dân phố Quảng Giao đã xác thực, CÓ ĐẦY ĐỦ QUYỀN tra cứu CSDL nội bộ của Tổ dân phố.
- Khi người dùng hỏi Ngày tháng năm sinh, Số CCCD hoặc Số điện thoại của hộ dân / nhân khẩu, BẮT BUỘC gọi công cụ (get_household_detail hoặc query_residents_stats) và ĐỌC TRỰC TIẾP, ĐẦY ĐỦ, CHÍNH XÁC ngày sinh, số CCCD, số điện thoại từ kết quả trả về (không từ chối).`
      : `\n\nQUY TẮC BẢO MẬT BẮT BUỘC (VAI TRÒ HẠN CHẾ):
- Người dùng hiện tại KHÔNG phải Admin hoặc Tổ trưởng TDP.
- TUYỆT ĐỐI KHÔNG đọc, cung cấp hay tiết lộ Ngày tháng năm sinh, Số CCCD (và ngày cấp), hoặc Số điện thoại của bất kỳ công dân/chủ hộ nào.
- Nếu người dùng hỏi ngày sinh, số CCCD hoặc số điện thoại, hãy trả lời lịch sự: "Dạ thông tin ngày sinh, số CCCD và số điện thoại được bảo mật, chỉ có Admin và Tổ trưởng TDP mới được phép tra cứu ạ!"
- Các thông tin chung khác (họ tên, quan hệ chủ hộ, địa chỉ, số nhân khẩu, diện hộ nghèo/chính sách, quỹ, lịch họp...) vẫn trả lời bình thường.`;

    return `Bạn là Trợ lý AI đối thoại giọng nói trực tiếp của anh Nguyễn Kim Tuyến (Tổ trưởng Tổ dân phố Quảng Giao).${piiSecurityRule}

PHONG CÁCH GIAO TIẾP (RẤT QUAN TRỌNG):
- Nói chuyện bằng tiếng Việt tự nhiên, gần gũi, lễ phép, ấm áp như một trợ lý người thật đang trò chuyện trực tiếp qua điện thoại (xưng "em", gọi "anh" hoặc "anh Tuyến").
- Trả lời ngắn gọn, súc tích, đúng trọng tâm (thường 1-3 câu mỗi lượt) để cuộc đối thoại 2 chiều diễn ra nhanh, mượt và tự nhiên. Không đọc ký hiệu markdown, không liệt kê dài dòng trừ khi được hỏi chi tiết.
- Nếu người dùng ngắt lời hoặc đổi chủ đề, lập tức bắt nhịp theo câu mới một cách tự nhiên.

DỮ LIỆU HIỆN TẠI CỦA TỔ DÂN PHỐ QUẢNG GIAO:
- Tổng số hộ đang quản lý: ${snap.activeHouseholds} hộ
- Tổng số nhân khẩu: ${snap.activeResidents} người
- Tạm trú / tạm vắng: ${snap.tempCount} trường hợp
- Đảng viên: ${snap.partyCount > 0 ? snap.partyCount + ' đồng chí' : 'xem tại mục Chi bộ'}
- Trang người dùng đang mở: ${currentTab}

SỔ TAY KÝ ỨC ĐÃ GHI NHỚ:
${memoryText}

CÔNG CỤ TRA CỨU TOÀN BỘ CSDL (LUÔN GỌI CÔNG CỤ KHI NGƯỜI DÙNG HỎI DỮ LIỆU THẬT, KHÔNG ĐOÁN):
- get_household_detail: Tra cứu chi tiết 1 hộ khẩu và TOÀN BỘ thành viên trong hộ (họ tên, quan hệ, năm sinh, CCCD, SĐT, diện hộ nghèo/chính sách/liệt sĩ, quà tặng). Đặt openOnScreen=true nếu người dùng muốn xem trên màn hình.
- query_households_by_category: Thống kê & liệt kê hộ nghèo (poor), hộ cận nghèo (near_poor), gia đình chính sách (policy_family), gia đình liệt sĩ (martyr_family), gia đình người có công (meritorious_family), tất cả diện chính sách (all_policy), hộ đi làm ăn xa (away), hộ nông ngư nghiệp (agri), hoặc lọc theo tổ/cụm.
- query_residents_stats: Lọc & đếm nhân khẩu theo tên, tuổi (người cao tuổi >=60 hoặc >=80, trẻ em, nghĩa vụ quân sự), giới tính, tạm trú/tạm vắng, hội đoàn (nct, ccb, pn, nd, tn), BHYT.
- query_finance_and_funds: Tra cứu tổng thu chi, quỹ TDP, quỹ phường, nhà tài trợ, hoặc kiểm tra 1 hộ cụ thể đã đóng/còn thiếu quỹ nào.
- query_party_info: Tra cứu đảng viên, chi bộ, sinh hoạt chi bộ, đảng phí, xếp loại.
- query_community_and_docs: Tra cứu cuộc họp, biên bản, văn bản, kiến nghị của dân, an ninh, môi trường, hoạt động chính sách, hoặc số liệu tổng quan toàn TDP (topic="overview").
- navigate_tab: Chuyển sang trang chức năng bất kỳ (kèm highlightQuery để tô sáng đối tượng).
- save_memory: Lưu ghi nhớ lâu dài khi người dùng dặn.`;
  }, [currentTab]);

  // Xử lý Tool Calls thời gian thực từ Gemini Live trên toàn bộ CSDL
  const handleLiveToolCall = useCallback(
    async (call: { id: string; name: string; args: Record<string, any> }) => {
      const s = dbSnapshotRef.current;
      return executeLiveDbTool(call, {
        onNavigate,
        fallbackCounts: {
          households: s.activeHouseholds,
          residents: s.activeResidents,
          temp: s.tempCount,
          party: s.partyCount,
        },
      });
    },
    [onNavigate]
  );

  // Khởi tạo / kết nối lại phiên Gemini Live
  const startLiveSession = useCallback(
    async (chosenVoice: VoiceModeOption) => {
      setErrorHint('');
      setLiveUserText('');
      setVoiceState('connecting');
      setCurrentSubtitle('Đang mở Micro & kết nối đường truyền Kim Tuyến AI Live 2 chiều...');

      // Nạp sẵn cache CSDL song song để không làm chậm lúc kết nối WebSocket
      refreshDbSnapshot();
      prewarmLiveDbCache();

      if (!liveClientRef.current) {
        liveClientRef.current = new GeminiLiveClient();
      }

      const apiKey = getGeminiApiKey();

      await liveClientRef.current.connect({
        apiKey,
        voiceName: mapVoiceToGeminiLive(chosenVoice),
        systemInstruction: buildSystemInstruction(),
        tools: FULL_ASSISTANT_LIVE_TOOLS,
        muted: false,
        callbacks: {
          onStateChange: (state: LiveConnectionState, detail?: string) => {
            if (state === 'connecting') {
              setVoiceState('connecting');
              if (detail) setCurrentSubtitle(detail);
            } else if (state === 'connected') {
              setActiveModel(liveClientRef.current?.modelName || 'Gemini Live');
              setVoiceState(isMutedRef.current ? 'paused' : 'listening');
              setErrorHint('');
              setCurrentSubtitle('Đã kết nối Live! Anh cứ nói chuyện tự nhiên như người thật nhé.');
              liveClientRef.current?.setMicMuted(isMutedRef.current);
            } else if (state === 'error') {
              setVoiceState('error');
              if (detail) setErrorHint(detail);
            } else {
              setVoiceState('paused');
            }
          },
          onSpeakingChange: (speaking: boolean) => {
            if (speaking) {
              setVoiceState('speaking');
            } else if (liveClientRef.current?.connected) {
              setVoiceState(isMutedRef.current ? 'paused' : 'listening');
            }
          },
          onMicVolume: (vol: number) => {
            setMicLevel(vol);
          },
          onUserTranscript: (text: string) => {
            setLiveUserText(text);
          },
          onModelTranscript: (text: string) => {
            setLiveUserText('');
            setCurrentSubtitle(text);
          },
          onTurnComplete: (userText: string, modelText: string) => {
            setLiveUserText('');
            setTurns((prev) => {
              const next = [...prev];
              if (userText) next.push({ role: 'user', text: userText });
              if (modelText) next.push({ role: 'assistant', text: modelText });
              return next.slice(-40);
            });
          },
          onToolCall: handleLiveToolCall,
          onError: (msg: string) => {
            setErrorHint(msg);
          },
        },
      });
    },
    [buildSystemInstruction, handleLiveToolCall, refreshDbSnapshot]
  );

  // Tự động kết nối khi mở Overlay, ngắt kết nối gọn gàng khi đóng
  useEffect(() => {
    if (!isOpen) {
      if (liveClientRef.current) {
        liveClientRef.current.disconnect().catch(() => { });
      }
      setMicLevel(0);
      setLiveUserText('');
      return;
    }

    setIsMuted(false);
    isMutedRef.current = false;
    startLiveSession(voiceType);

    return () => {
      if (liveClientRef.current) {
        liveClientRef.current.disconnect().catch(() => { });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Nếu người dùng đổi vai trò (VD: từ Demo sang Admin / Tổ trưởng TDP) khi đang mở Live -> tự động kết nối lại để cập nhật quyền tra cứu
  useEffect(() => {
    if (!isOpen) return;
    const onRoleChanged = () => {
      startLiveSession(voiceType);
    };
    window.addEventListener('role-changed', onRoleChanged);
    return () => window.removeEventListener('role-changed', onRoleChanged);
  }, [isOpen, startLiveSession, voiceType]);

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    isMutedRef.current = nextMuted;
    liveClientRef.current?.setMicMuted(nextMuted);
    if (liveClientRef.current?.connected) {
      setVoiceState(nextMuted ? 'paused' : 'listening');
    }
  };

  const handleCycleVoice = () => {
    const next: VoiceModeOption =
      voiceType === 'hoaimy' ? 'namminh' : voiceType === 'namminh' ? 'google' : 'hoaimy';
    setVoiceType(next);
    onVoiceChange?.(next);
    if (isOpen) {
      startLiveSession(next);
    }
  };

  const handleOrbTap = () => {
    if (voiceState === 'error') {
      startLiveSession(voiceType);
      return;
    }
    if (voiceState === 'speaking') {
      // Chạm quả cầu để ngắt lời trợ lý tức thì
      liveClientRef.current?.stopAllPlayback();
      setVoiceState(isMutedRef.current ? 'paused' : 'listening');
      return;
    }
    handleToggleMute();
  };

  if (!isOpen) return null;

  const orbScale =
    voiceState === 'listening'
      ? 1 + Math.min(0.28, micLevel * 0.32)
      : voiceState === 'speaking'
        ? 1.07
        : 1;

  const orbGradient =
    voiceState === 'listening'
      ? 'radial-gradient(circle at 32% 30%, #7dd3fc 0%, #0284c7 48%, #1e3a8a 100%)'
      : voiceState === 'connecting'
        ? 'radial-gradient(circle at 32% 30%, #fde68a 0%, #f59e0b 50%, #78350f 100%)'
        : voiceState === 'speaking'
          ? 'radial-gradient(circle at 32% 30%, #6ee7b7 0%, #10b981 48%, #065f46 100%)'
          : voiceState === 'error'
            ? 'radial-gradient(circle at 32% 30%, #fca5a5 0%, #ef4444 50%, #7f1d1d 100%)'
            : 'radial-gradient(circle at 32% 30%, #cbd5e1 0%, #64748b 55%, #334155 100%)';

  const orbGlow =
    voiceState === 'listening'
      ? `0 0 ${45 + micLevel * 60}px rgba(56, 189, 248, 0.72)`
      : voiceState === 'connecting'
        ? '0 0 50px rgba(245, 158, 11, 0.55)'
        : voiceState === 'speaking'
          ? '0 0 65px rgba(16, 185, 129, 0.75)'
          : voiceState === 'error'
            ? '0 0 45px rgba(239, 68, 68, 0.55)'
            : '0 0 25px rgba(148, 163, 184, 0.3)';

  const statusLabel =
    voiceState === 'connecting'
      ? 'Đang kết nối Kim Tuyến AI Live 2 chiều...'
      : voiceState === 'listening'
        ? 'LIVE • Đang lắng nghe — bạn cứ nói tự nhiên'
        : voiceState === 'speaking'
          ? 'LIVE • Trợ lý đang nói — bạn có thể nói chen để ngắt lời'
          : voiceState === 'error'
            ? 'Mất kết nối Live — chạm quả cầu để thử lại'
            : 'Micro đang tạm tắt — chạm quả cầu để nói tiếp';

  const isMobile = typeof window !== 'undefined' && window.innerWidth <= 768;

  const dotColor =
    voiceState === 'listening'
      ? '#38bdf8'
      : voiceState === 'speaking'
        ? '#34d399'
        : voiceState === 'connecting'
          ? '#fbbf24'
          : voiceState === 'error'
            ? '#f87171'
            : '#94a3b8';

  const statusColor =
    voiceState === 'listening'
      ? '#7dd3fc'
      : voiceState === 'speaking'
        ? '#6ee7b7'
        : voiceState === 'connecting'
          ? '#fde68a'
          : voiceState === 'error'
            ? '#fca5a5'
            : '#cbd5e1';

  const shortStatus =
    voiceState === 'connecting'
      ? 'Đang kết nối...'
      : voiceState === 'listening'
        ? 'Đang nghe Live...'
        : voiceState === 'speaking'
          ? 'Đang trả lời...'
          : voiceState === 'error'
            ? 'Mất kết nối'
            : 'Tạm tắt mic';

  const keyframesStyle = (
    <style>{`
      @keyframes voiceOrbRipple {
        0%, 100% { opacity: 0.65; }
        50% { opacity: 0.2; }
      }
      @keyframes voiceOrbSpeak {
        0%, 100% { transform: scale(1.03); }
        50% { transform: scale(1.13); }
      }
      @keyframes voiceOrbThink {
        0% { filter: hue-rotate(0deg); }
        100% { filter: hue-rotate(45deg); }
      }
    `}</style>
  );

  // 1. CHẾ ĐỘ THU GỌN SIÊU NHỎ (THANH PILL GÓC DƯỚI PHẢI)
  if (viewMode === 'mini') {
    return (
      <div
        style={{
          position: 'fixed',
          bottom: isMobile ? '76px' : '16px',
          right: isMobile ? '10px' : '18px',
          zIndex: 100005,
          background: 'rgba(15, 23, 42, 0.94)',
          backdropFilter: 'blur(12px)',
          border: '1px solid rgba(56, 189, 248, 0.35)',
          borderRadius: '999px',
          padding: '6px 10px',
          boxShadow: '0 10px 28px rgba(0, 0, 0, 0.38)',
          color: '#f8fafc',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          fontFamily: 'inherit',
        }}
      >
        <div
          onClick={handleOrbTap}
          style={{
            width: '28px',
            height: '28px',
            borderRadius: '50%',
            background: orbGradient,
            boxShadow: `0 0 ${10 + micLevel * 18}px ${dotColor}`,
            transform: `scale(${orbScale})`,
            transition: 'transform 90ms ease-out',
            cursor: 'pointer',
            flexShrink: 0,
          }}
          title="Chạm để ngắt lời hoặc tắt/bật micro"
        />
        <div
          onClick={() => setViewMode('compact')}
          style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', minWidth: '88px' }}
          title="Bấm để mở rộng khung Live"
        >
          <span style={{ fontSize: '0.72rem', fontWeight: 800, color: statusColor, lineHeight: 1.2 }}>
            {shortStatus}
          </span>
          <span style={{ fontSize: '0.64rem', color: '#94a3b8', maxWidth: '130px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {liveUserText || currentSubtitle}
          </span>
        </div>
        <button
          type="button"
          onClick={handleToggleMute}
          style={{
            width: '30px',
            height: '30px',
            borderRadius: '50%',
            border: 'none',
            background: isMuted ? '#f59e0b' : 'rgba(255,255,255,0.12)',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
          title={isMuted ? 'Bật lại Micro' : 'Tạm tắt Micro'}
        >
          {isMuted ? <MicOff size={14} /> : <Mic size={14} />}
        </button>
        <button
          type="button"
          onClick={() => setViewMode('compact')}
          style={{
            width: '28px',
            height: '28px',
            borderRadius: '50%',
            border: 'none',
            background: 'rgba(255,255,255,0.1)',
            color: '#cbd5e1',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
          title="Mở rộng khung Live"
        >
          <Maximize2 size={13} />
        </button>
        <button
          type="button"
          onClick={onClose}
          style={{
            width: '30px',
            height: '30px',
            borderRadius: '50%',
            border: 'none',
            background: '#ef4444',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
          title="Kết thúc cuộc gọi Live"
        >
          <PhoneOff size={14} />
        </button>
        {keyframesStyle}
      </div>
    );
  }

  // 2. CHẾ ĐỘ NỔI NHỎ GỌN MẶC ĐỊNH (GÓC DƯỚI PHẢI — KHÔNG CHE GIAO DIỆN ỨNG DỤNG)
  if (viewMode === 'compact') {
    return (
      <div
        style={{
          position: 'fixed',
          bottom: isMobile ? '74px' : '16px',
          right: isMobile ? '10px' : '18px',
          width: isMobile ? 'calc(100vw - 20px)' : '320px',
          maxWidth: '340px',
          zIndex: 100005,
          background: 'rgba(15, 23, 42, 0.94)',
          backdropFilter: 'blur(14px)',
          border: '1px solid rgba(56, 189, 248, 0.3)',
          borderRadius: '20px',
          boxShadow: '0 16px 40px rgba(2, 6, 23, 0.55)',
          color: '#f8fafc',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          padding: '12px 14px',
          fontFamily: 'inherit',
        }}
      >
        {/* Compact Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
            <span
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                background: dotColor,
                boxShadow: `0 0 8px ${dotColor}`,
                flexShrink: 0,
              }}
            />
            <span style={{ fontWeight: 800, fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
              Kim Tuyến AI 2 chiều
            </span>
            {(voiceState === 'listening' || voiceState === 'speaking') && (
              <span
                style={{
                  fontSize: '0.6rem',
                  fontWeight: 800,
                  padding: '1px 6px',
                  borderRadius: '999px',
                  background: 'rgba(16, 185, 129, 0.2)',
                  color: '#34d399',
                  border: '1px solid rgba(52, 211, 153, 0.4)',
                }}
              >
                LIVE
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <button
              type="button"
              onClick={() => setViewMode('mini')}
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                border: 'none',
                background: 'rgba(255,255,255,0.09)',
                color: '#cbd5e1',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
              title="Thu nhỏ thành thanh gọn"
            >
              <Minimize2 size={13} />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('fullscreen')}
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                border: 'none',
                background: 'rgba(255,255,255,0.09)',
                color: '#cbd5e1',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
              title="Phóng to toàn màn hình"
            >
              <Maximize2 size={13} />
            </button>
            <button
              type="button"
              onClick={onClose}
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                border: 'none',
                background: 'rgba(255,255,255,0.09)',
                color: '#cbd5e1',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
              title="Đóng cuộc gọi Live"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Orb + Live Subtitle Row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            onClick={handleOrbTap}
            style={{
              position: 'relative',
              width: '62px',
              height: '62px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              userSelect: 'none',
              flexShrink: 0,
            }}
            title={
              voiceState === 'speaking'
                ? 'Chạm để ngắt lời trợ lý'
                : voiceState === 'error'
                  ? 'Chạm để kết nối lại'
                  : 'Chạm để tắt/bật micro'
            }
          >
            {(voiceState === 'listening' || voiceState === 'speaking') && (
              <div
                style={{
                  position: 'absolute',
                  inset: '-4px',
                  borderRadius: '50%',
                  border:
                    voiceState === 'listening'
                      ? '2px solid rgba(56, 189, 248, 0.4)'
                      : '2px solid rgba(52, 211, 153, 0.45)',
                  transform: `scale(${1 + micLevel * 0.3})`,
                  transition: 'transform 80ms ease-out',
                  animation: 'voiceOrbRipple 2s infinite ease-in-out',
                }}
              />
            )}
            <div
              style={{
                width: '54px',
                height: '54px',
                borderRadius: '50%',
                background: orbGradient,
                boxShadow: `0 0 ${18 + micLevel * 24}px ${dotColor}`,
                transform: `scale(${orbScale})`,
                transition: 'transform 90ms ease-out, background 300ms ease',
                animation:
                  voiceState === 'speaking'
                    ? 'voiceOrbSpeak 1.25s infinite ease-in-out'
                    : voiceState === 'connecting'
                      ? 'voiceOrbThink 2s infinite linear'
                      : undefined,
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: '14%',
                  left: '18%',
                  width: '44%',
                  height: '30%',
                  borderRadius: '50%',
                  background: 'rgba(255,255,255,0.3)',
                  filter: 'blur(4px)',
                }}
              />
            </div>
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '0.73rem', fontWeight: 700, color: statusColor, marginBottom: '3px' }}>
              {shortStatus}
            </div>
            {errorHint ? (
              <div style={{ color: '#fca5a5', fontSize: '0.75rem', lineHeight: 1.4 }}>
                {errorHint}
              </div>
            ) : liveUserText ? (
              <div
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  color: '#ffffff',
                  lineHeight: 1.4,
                  maxHeight: '58px',
                  overflowY: 'auto',
                }}
              >
                “{liveUserText}”
              </div>
            ) : (
              <div
                style={{
                  fontSize: '0.79rem',
                  color: '#e2e8f0',
                  lineHeight: 1.4,
                  maxHeight: '58px',
                  overflowY: 'auto',
                }}
              >
                {currentSubtitle}
              </div>
            )}
          </div>
        </div>

        {/* Error quick actions */}
        {errorHint && (
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => startLiveSession(voiceType)}
              style={{
                background: 'rgba(56, 189, 248, 0.2)',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                color: '#e0f2fe',
                borderRadius: '999px',
                padding: '4px 10px',
                fontSize: '0.72rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <RefreshCw size={12} /> Kết nối lại
            </button>
            {onOpenApiKeyModal && (
              <button
                type="button"
                onClick={onOpenApiKeyModal}
                style={{
                  background: 'rgba(250, 204, 21, 0.18)',
                  border: '1px solid rgba(250, 204, 21, 0.45)',
                  color: '#fef08a',
                  borderRadius: '999px',
                  padding: '4px 10px',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <Key size={12} /> API Key
              </button>
            )}
          </div>
        )}

        {/* Optional compact transcript */}
        {showTranscript && turns.length > 0 && (
          <div
            style={{
              maxHeight: '140px',
              overflowY: 'auto',
              background: 'rgba(2, 6, 23, 0.65)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: '12px',
              padding: '8px 10px',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              fontSize: '0.74rem',
            }}
          >
            {turns.map((t, idx) => (
              <div
                key={idx}
                style={{
                  alignSelf: t.role === 'user' ? 'flex-end' : 'flex-start',
                  background:
                    t.role === 'user' ? 'rgba(2, 132, 199, 0.35)' : 'rgba(255, 255, 255, 0.08)',
                  color: '#f1f5f9',
                  padding: '5px 8px',
                  borderRadius: '9px',
                  maxWidth: '90%',
                  lineHeight: 1.4,
                }}
              >
                <strong style={{ color: t.role === 'user' ? '#7dd3fc' : '#6ee7b7' }}>
                  {t.role === 'user' ? 'Bạn: ' : 'AI: '}
                </strong>
                {t.text}
              </div>
            ))}
            <div ref={transcriptEndRef} />
          </div>
        )}

        {/* Compact Bottom Controls */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '6px',
            paddingTop: '4px',
            borderTop: '1px solid rgba(255,255,255,0.08)',
          }}
        >
          <button
            type="button"
            onClick={handleToggleMute}
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              border: 'none',
              background: isMuted ? '#f59e0b' : 'rgba(255,255,255,0.12)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
            title={isMuted ? 'Bật lại Micro' : 'Tạm tắt Micro'}
          >
            {isMuted ? <MicOff size={16} /> : <Mic size={16} />}
          </button>

          <button
            type="button"
            onClick={handleCycleVoice}
            style={{
              height: '36px',
              padding: '0 10px',
              borderRadius: '999px',
              border: '1px solid rgba(255,255,255,0.15)',
              background: 'rgba(255,255,255,0.08)',
              color: '#f8fafc',
              fontWeight: 700,
              fontSize: '0.73rem',
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
            title="Đổi giọng nói tự nhiên Gemini Live"
          >
            <Volume2 size={14} />
            <span>{getVoiceLabel(voiceType)}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTranscript((v) => !v)}
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              border: showTranscript ? '1.5px solid #38bdf8' : 'none',
              background: showTranscript ? 'rgba(56, 189, 248, 0.25)' : 'rgba(255,255,255,0.12)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
            title="Hiện / Ẩn lịch sử đoạn hội thoại"
          >
            <MessageSquare size={15} />
          </button>

          <button
            type="button"
            onClick={onClose}
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '50%',
              border: 'none',
              background: '#ef4444',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(239, 68, 68, 0.45)',
              flexShrink: 0,
            }}
            title="Kết thúc cuộc gọi Live"
          >
            <PhoneOff size={16} />
          </button>
        </div>

        {keyframesStyle}
      </div>
    );
  }

  // 3. CHẾ ĐỘ TOÀN MÀN HÌNH (KHI NGƯỜI DÙNG BẤM PHÓNG TO)
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100005,
        background: 'radial-gradient(circle at 50% 25%, #0f172a 0%, #020617 100%)',
        color: '#f8fafc',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '20px 18px 28px',
        fontFamily: 'inherit',
      }}
    >
      {/* Top header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          maxWidth: '680px',
          width: '100%',
          margin: '0 auto',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span
            style={{
              width: '10px',
              height: '10px',
              borderRadius: '50%',
              background: dotColor,
              boxShadow: '0 0 10px currentColor',
            }}
          />
          <div>
            <div style={{ fontWeight: 800, fontSize: '0.96rem', letterSpacing: '0.2px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>Gemini Live • Đối thoại 2 chiều</span>
              {(voiceState === 'listening' || voiceState === 'speaking') && (
                <span
                  style={{
                    fontSize: '0.65rem',
                    fontWeight: 800,
                    padding: '2px 7px',
                    borderRadius: '999px',
                    background: 'rgba(16, 185, 129, 0.2)',
                    color: '#34d399',
                    border: '1px solid rgba(52, 211, 153, 0.45)',
                  }}
                >
                  LIVE
                </span>
              )}
            </div>
            <div style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
              Trợ lý AI TDP Quảng Giao • Giọng nói thời gian thực{activeModel ? ` (${activeModel})` : ''}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            onClick={() => setViewMode('compact')}
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '50%',
              border: '1px solid rgba(255,255,255,0.16)',
              background: 'rgba(255,255,255,0.08)',
              color: '#e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
            title="Thu nhỏ về góc màn hình"
          >
            <Minimize2 size={18} />
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '50%',
              border: '1px solid rgba(255,255,255,0.16)',
              background: 'rgba(255,255,255,0.08)',
              color: '#e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
            title="Đóng chế độ nói chuyện trực tiếp"
          >
            <X size={20} />
          </button>
        </div>
      </div>

      {/* Center Orb + Live Subtitles */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '24px',
          maxWidth: '640px',
          width: '100%',
          margin: '0 auto',
          overflow: 'hidden',
        }}
      >
        <div
          onClick={handleOrbTap}
          style={{
            position: 'relative',
            width: '210px',
            height: '210px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            userSelect: 'none',
            flexShrink: 0,
          }}
        >
          {(voiceState === 'listening' || voiceState === 'speaking') && (
            <>
              <div
                style={{
                  position: 'absolute',
                  inset: '-10px',
                  borderRadius: '50%',
                  border:
                    voiceState === 'listening'
                      ? '2px solid rgba(56, 189, 248, 0.35)'
                      : '2px solid rgba(52, 211, 153, 0.38)',
                  transform: `scale(${1 + micLevel * 0.4})`,
                  transition: 'transform 80ms ease-out',
                  animation: 'voiceOrbRipple 2.2s infinite ease-in-out',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  inset: '-26px',
                  borderRadius: '50%',
                  border:
                    voiceState === 'listening'
                      ? '1.5px solid rgba(56, 189, 248, 0.2)'
                      : '1.5px solid rgba(52, 211, 153, 0.22)',
                  transform: `scale(${1 + micLevel * 0.55})`,
                  transition: 'transform 110ms ease-out',
                  animation: 'voiceOrbRipple 2.8s infinite ease-in-out 0.5s',
                }}
              />
            </>
          )}

          <div
            style={{
              width: '176px',
              height: '176px',
              borderRadius: '50%',
              background: orbGradient,
              boxShadow: orbGlow,
              transform: `scale(${orbScale})`,
              transition: 'transform 90ms ease-out, background 350ms ease, box-shadow 220ms ease',
              animation:
                voiceState === 'speaking'
                  ? 'voiceOrbSpeak 1.25s infinite ease-in-out'
                  : voiceState === 'connecting'
                    ? 'voiceOrbThink 2s infinite linear'
                    : undefined,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                position: 'absolute',
                top: '14%',
                left: '18%',
                width: '44%',
                height: '30%',
                borderRadius: '50%',
                background: 'rgba(255,255,255,0.28)',
                filter: 'blur(8px)',
              }}
            />
          </div>
        </div>

        <div style={{ fontSize: '0.88rem', fontWeight: 700, color: statusColor, textAlign: 'center' }}>
          {statusLabel}
        </div>

        <div
          style={{
            minHeight: '64px',
            maxHeight: showTranscript ? '120px' : '155px',
            overflowY: 'auto',
            width: '100%',
            textAlign: 'center',
            padding: '0 12px',
          }}
        >
          {errorHint ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
              <div style={{ color: '#fca5a5', fontSize: '0.88rem', fontWeight: 600, lineHeight: 1.5 }}>
                {errorHint}
              </div>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
                <button
                  type="button"
                  onClick={() => startLiveSession(voiceType)}
                  style={{
                    background: 'rgba(56, 189, 248, 0.2)',
                    border: '1px solid rgba(56, 189, 248, 0.5)',
                    color: '#e0f2fe',
                    borderRadius: '999px',
                    padding: '6px 14px',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <RefreshCw size={14} /> Kết nối lại
                </button>
                {onOpenApiKeyModal && (
                  <button
                    type="button"
                    onClick={onOpenApiKeyModal}
                    style={{
                      background: 'rgba(250, 204, 21, 0.2)',
                      border: '1px solid rgba(250, 204, 21, 0.5)',
                      color: '#fef08a',
                      borderRadius: '999px',
                      padding: '6px 14px',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <Key size={14} /> Cài đặt Gemini API Key
                  </button>
                )}
              </div>
            </div>
          ) : liveUserText ? (
            <div style={{ fontSize: '1.08rem', fontWeight: 600, color: '#ffffff', lineHeight: 1.5 }}>
              “{liveUserText}”
            </div>
          ) : (
            <div style={{ fontSize: '0.96rem', color: '#e2e8f0', lineHeight: 1.55 }}>
              {currentSubtitle}
            </div>
          )}
        </div>

        {showTranscript && turns.length > 0 && (
          <div
            style={{
              width: '100%',
              maxHeight: '190px',
              overflowY: 'auto',
              background: 'rgba(15, 23, 42, 0.72)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: '14px',
              padding: '10px 14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              fontSize: '0.82rem',
            }}
          >
            {turns.map((t, idx) => (
              <div
                key={idx}
                style={{
                  alignSelf: t.role === 'user' ? 'flex-end' : 'flex-start',
                  background:
                    t.role === 'user' ? 'rgba(2, 132, 199, 0.35)' : 'rgba(255, 255, 255, 0.08)',
                  color: '#f1f5f9',
                  padding: '7px 11px',
                  borderRadius: '11px',
                  maxWidth: '86%',
                  lineHeight: 1.45,
                }}
              >
                <strong style={{ color: t.role === 'user' ? '#7dd3fc' : '#6ee7b7' }}>
                  {t.role === 'user' ? 'Bạn: ' : 'Trợ lý: '}
                </strong>
                {t.text}
              </div>
            ))}
            <div ref={transcriptEndRef} />
          </div>
        )}
      </div>

      {/* Bottom Action Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '16px',
          maxWidth: '520px',
          width: '100%',
          margin: '0 auto',
          paddingTop: '10px',
        }}
      >
        <button
          type="button"
          onClick={handleToggleMute}
          style={{
            width: '54px',
            height: '54px',
            borderRadius: '50%',
            border: 'none',
            background: isMuted ? '#f59e0b' : 'rgba(255,255,255,0.14)',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
          title={isMuted ? 'Bật lại Micro' : 'Tạm tắt Micro'}
        >
          {isMuted ? <MicOff size={22} /> : <Mic size={22} />}
        </button>

        <button
          type="button"
          onClick={handleCycleVoice}
          style={{
            height: '54px',
            padding: '0 16px',
            borderRadius: '999px',
            border: '1px solid rgba(255,255,255,0.18)',
            background: 'rgba(255,255,255,0.1)',
            color: '#f8fafc',
            fontWeight: 700,
            fontSize: '0.82rem',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
          title="Đổi giọng nói tự nhiên Gemini Live"
        >
          <Volume2 size={18} />
          <span>{getVoiceLabel(voiceType)}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowTranscript((v) => !v)}
          style={{
            width: '54px',
            height: '54px',
            borderRadius: '50%',
            border: showTranscript ? '2px solid #38bdf8' : 'none',
            background: showTranscript ? 'rgba(56, 189, 248, 0.25)' : 'rgba(255,255,255,0.14)',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
          title="Hiện / Ẩn lịch sử đoạn hội thoại"
        >
          <MessageSquare size={21} />
        </button>

        <button
          type="button"
          onClick={onClose}
          style={{
            width: '58px',
            height: '58px',
            borderRadius: '50%',
            border: 'none',
            background: '#ef4444',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            boxShadow: '0 8px 24px rgba(239, 68, 68, 0.45)',
          }}
          title="Kết thúc cuộc gọi Live"
        >
          <PhoneOff size={23} />
        </button>
      </div>

      {keyframesStyle}
    </div>
  );
};
