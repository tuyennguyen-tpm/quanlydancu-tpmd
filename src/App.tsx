import { useState, useEffect } from 'react';
import { db, refreshSupabaseClient, supabase, getSqlPatchForMissingTables, partyDb, checkAndSeedUser, isOfflineOnlyBuild, isOfflineLocalMode, setOfflineLocalMode } from './services/db';
import { appCache } from './services/cache';
import { askSmartChatAI, setGeminiApiKey, testGeminiApiKey, generateLocalAssistantFallback } from './services/ai';
import { exportTextToWordDocx } from './utils/wordExport';
import { classifyAITask, exportTextToExcelXlsx, type AITaskExportType } from './utils/aiExport';
import { APP_VERSION } from './config/version';
import type { Session } from '@supabase/supabase-js';
import Dashboard from './pages/Dashboard';
import AIAssistant from './pages/AIAssistant';
import { AdminDocEditorPage } from './pages/AdminDocEditor/AdminDocEditorPage';
import CitizenMap from './pages/CitizenMap';
import Finance from './pages/Finance';
import Sponsors from './pages/Sponsors';
import WardFunds from './pages/WardFunds';
import Treasurer from './pages/Treasurer';
import Households from './pages/Households';
import Residents from './pages/Residents';
import Policies from './pages/Policies';
import Security from './pages/Security';
import Environment from './pages/Environment';
import Meetings from './pages/Meetings';
import MeetingMinutes from './pages/MeetingMinutes';
import Documents from './pages/Documents';
import Complaints from './pages/Complaints';
import PartyCell from './pages/PartyCell';
import Regulations from './pages/Regulations';
import Login from './pages/Login';
import WomenAssociation from './pages/WomenAssociation';
import CCBElderly from './pages/CCBElderly';
import FarmersAssociation from './pages/FarmersAssociation';
import YouthUnion from './pages/YouthUnion';
import WardDocuments from './pages/WardDocuments';
import InvitationTemplates from './pages/InvitationTemplates';
import HealthCare from './pages/HealthCare';
import { VirtualAssistant } from './components/VirtualAssistant';
import { CadastralMapUploader } from './components/CadastralMapUploader';
import { HouseholdCodeStandardizer } from './components/HouseholdCodeStandardizer';
import { HouseholdAddressImporter } from './components/HouseholdAddressImporter';
import { MobileHomeLauncher, MobileBottomNav, PUBLIC_SERVICE_PORTAL_URL } from './components/MobileHomeLauncher';
import { speakVietnamese, getTingChimeDataUrl } from './utils/tts';
import { 
  Activity,
  Users, 

  Home, 
  UserCircle, 
  ShieldCheck, 
  Shield,
  UserPlus,
  MapPin,
  MessageSquare, 
  Leaf, 
  Wallet, 
  Calendar, 
  FileText, 
  PieChart, 
  Map as MapIcon, 
  Menu,
  Landmark, 
  X, 
  LogOut,
  Bell,
  Search,
  Settings,
  BrainCircuit,
  Star,
  BookOpen,
  Upload,
  MessageCircle,
  Send,
  Bot,
  Plus,
  Trash2,
  ArrowRight,
  KeyRound,
  Check,
  Heart,
  TrendingUp,
  Award,
  UsersRound,
  FolderOpen,
  Sprout,
  Zap,
  HeartHandshake,
  Mail,
  QrCode,
  Download,
  Copy,
  FileSpreadsheet,
  Globe,
  ChevronLeft
} from 'lucide-react';
import { POPULAR_VIETNAMESE_BANKS, type PaymentQrConfig } from './utils/vietQrHelper';
import './App.css';

interface NavItemProps {
  icon: React.ElementType;
  label: string;
  active?: boolean;
  onClick: () => void;
  badge?: number;
  badgeColor?: string;
}

const formatBadgeNum = (n: number) =>
  n >= 1000 ? new Intl.NumberFormat('vi-VN').format(n) : String(n);

const NavItem = ({ icon: Icon, label, active, onClick, badge, badgeColor }: NavItemProps) => (
  <button
    className={`nav-item ${active ? 'active' : ''}`}
    onClick={onClick}
  >
    <Icon size={18} style={{ flexShrink: 0, opacity: active ? 1 : 0.85 }} />
    <span style={{ flex: 1, textAlign: 'left' }}>{label}</span>
    {badge !== undefined && badge > 0 && (
      <span className="badge" style={{
        background: badgeColor || '#22c55e',
        color: 'white',
        fontSize: '12px',
        fontWeight: 800,
        padding: '2px 8px',
        borderRadius: '20px',
        minWidth: '18px',
        textAlign: 'center',
        lineHeight: '16px',
        flexShrink: 0
      }}>{formatBadgeNum(badge)}</span>
    )}
  </button>
);

const formatInputNumber = (val: string) => {
  const clean = val.replace(/\D/g, '');
  if (!clean) return '';
  return new Intl.NumberFormat('vi-VN').format(parseInt(clean));
};

const mapWeatherCode = (code: number): { text: string; icon: string } => {
  if (code === 0) return { text: 'Nắng', icon: 'sun' };
  if (code === 1) return { text: 'Ít mây', icon: 'cloud-sun' };
  if (code === 2) return { text: 'Nửa mây', icon: 'cloud-sun' };
  if (code === 3) return { text: 'Nhiều mây', icon: 'cloud' };
  if (code >= 45 && code <= 48) return { text: 'Sương mù', icon: 'cloud-fog' };
  if (code >= 51 && code <= 55) return { text: 'Mưa phùn', icon: 'cloud-drizzle' };
  if (code >= 61 && code <= 65) return { text: 'Mưa', icon: 'cloud-rain' };
  if (code >= 80 && code <= 82) return { text: 'Mưa rào', icon: 'cloud-rain' };
  if (code >= 95 && code <= 99) return { text: 'Giông bão', icon: 'cloud-lightning' };
  return { text: 'Nắng', icon: 'sun' };
};

const App = () => {
  const [session, setSession] = useState<Session | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [isOfflineMode, setOfflineMode] = useState<boolean>(() => {
    if (isOfflineOnlyBuild) {
      localStorage.setItem('offline_mode', 'true');
      if (!localStorage.getItem('current_role') || localStorage.getItem('current_role') === 'demo' || localStorage.getItem('current_role') === 'trang_chu') {
        localStorage.setItem('current_role', 'to_truong');
      }
      return true;
    }
    return isOfflineLocalMode();
  });
  const [isGuestMode, setGuestMode] = useState<boolean>(localStorage.getItem('guest_mode') === 'true');
  const [isLicenseExpired, setIsLicenseExpired] = useState<boolean>(false);

  const isHighestAdmin = localStorage.getItem('user_role') === 'super_admin' || 
                         (localStorage.getItem('user_role') === 'ward_admin' && localStorage.getItem('user_full_name') === 'Nguyễn Kim Tuyến');

  const [currentDateTime, setCurrentDateTime] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setCurrentDateTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const [weatherTemp, setWeatherTemp] = useState<number>(32);
  const [weatherDesc, setWeatherDesc] = useState<string>('Nắng');
  const [weatherIcon, setWeatherIcon] = useState<string>('sun');

  useEffect(() => {
    const fetchWeather = async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);
        const response = await fetch(
          'https://api.open-meteo.com/v1/forecast?latitude=19.7420&longitude=105.9230&current=temperature_2m,weather_code',
          { signal: controller.signal }
        );
        clearTimeout(timeoutId);
        if (response.ok) {
          const data = await response.json();
          if (data && data.current) {
            const temp = Math.round(data.current.temperature_2m);
            const code = data.current.weather_code;
            const weather = mapWeatherCode(code);
            setWeatherTemp(temp);
            setWeatherDesc(weather.text);
            setWeatherIcon(weather.icon);
          }
        }
      } catch (err) {
        // Im lặng fallback thời tiết mặc định khi timeout
      }
    };

    fetchWeather();
    const interval = setInterval(fetchWeather, 15 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  const [docNotification, setDocNotification] = useState<{ title: string, message: string, id: string } | null>(null);

  // Tự động đóng thông báo tự động sau 30 giây nếu người dùng không tác động
  useEffect(() => {
    if (!docNotification) return;
    const timer = setTimeout(() => {
      setDocNotification(null);
    }, 30000);
    return () => clearTimeout(timer);
  }, [docNotification]);

  const handleMuteDocNotification = async (notif: { id: string; title: string; message: string } | null) => {
    if (!notif) return;

    // 1. Tắt âm thanh & giọng đọc ngay lập tức
    try {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      if ((window as any)._ttsAudio) {
        (window as any)._ttsAudio.pause();
        (window as any)._ttsAudio.currentTime = 0;
      }
    } catch {}

    setDocNotification(null);

    if (!notif.id) return;

    // 2. Đánh dấu đã đọc & tắt âm vĩnh viễn cho ID này để KHÔNG BAO GIỜ thông báo lại nữa
    const isPhuongMode = localStorage.getItem('is_phuong_mode') === 'true';
    const userRole = localStorage.getItem('user_role') || '';
    const isPhuongUser = userRole === 'ward_admin' || userRole === 'super_admin' || (isPhuongMode && userRole !== 'tdp_leader' && userRole !== 'guest');

    if (!isPhuongUser) {
      // TDP mode: Lưu vĩnh viễn vào read_doc_ids
      const localReads = localStorage.getItem('read_doc_ids');
      let myReads: { doc_id: string; read_at: string }[] = localReads ? JSON.parse(localReads) : [];
      if (!myReads.some(r => r.doc_id === notif.id)) {
        myReads.push({ doc_id: notif.id, read_at: new Date().toISOString() });
        localStorage.setItem('read_doc_ids', JSON.stringify(myReads));
      }

      const currentUserId = localStorage.getItem('supabase_user_id');
      if (supabase && currentUserId) {
        try {
          await supabase.from('app_config').upsert({
            user_id: currentUserId,
            key: 'read_doc_ids',
            value: JSON.stringify(myReads),
            updated_at: new Date().toISOString()
          }, { onConflict: 'user_id,key' });
        } catch (e) {
          console.error(e);
        }
      }
      window.dispatchEvent(new CustomEvent('ward-docs-synced'));
    } else {
      // Phường mode: Lưu vĩnh viễn vào read_report_ids
      const localReadRep = localStorage.getItem('read_report_ids');
      let readReportIds: string[] = localReadRep ? JSON.parse(localReadRep) : [];
      if (!readReportIds.includes(notif.id)) {
        readReportIds.push(notif.id);
        localStorage.setItem('read_report_ids', JSON.stringify(readReportIds));
      }

      const currentUserId = localStorage.getItem('supabase_user_id');
      if (supabase && currentUserId) {
        try {
          await supabase.from('app_config').upsert({
            user_id: currentUserId,
            key: 'read_report_ids',
            value: JSON.stringify(readReportIds),
            updated_at: new Date().toISOString()
          }, { onConflict: 'user_id,key' });
        } catch (e) {
          console.error(e);
        }
      }
      window.dispatchEvent(new CustomEvent('tdp-reports-synced'));
    }
  };

  // Speech Synthesis Unlocker (Mở khóa âm thanh trình duyệt khi người dùng click bất cứ đâu)
  const [speechUnlocked, setSpeechUnlocked] = useState(false);

  useEffect(() => {
    const unlockSpeech = () => {
      if (!speechUnlocked) {
        try {
          const u = new SpeechSynthesisUtterance('');
          window.speechSynthesis.speak(u);
          setSpeechUnlocked(true);
          console.log('[TTS] Mở khóa âm thanh thành công qua tương tác người dùng.');
        } catch (e) {
          console.warn('Không thể mở khóa TTS:', e);
        }
      }
      try {
        const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioContext) {
          if (!(window as any)._globalAudioCtx) {
            (window as any)._globalAudioCtx = new AudioContext();
          }
          if ((window as any)._globalAudioCtx.state === 'suspended') {
            (window as any)._globalAudioCtx.resume();
          }
        }
      } catch {}

      try {
        if (!(window as any)._globalChimeAudio) {
          (window as any)._globalChimeAudio = new Audio();
        }
        const chimePlayer: HTMLAudioElement = (window as any)._globalChimeAudio;
        // Dùng file im lặng để trình duyệt mở khóa quyền âm thanh mà KHÔNG KÊU TIẾNG KHI BẤM NÚT
        if (!chimePlayer.src || chimePlayer.src === '' || chimePlayer.src.includes('data:audio/wav;base64,UklGRigAA')) {
          chimePlayer.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
          chimePlayer.play().then(() => {
            chimePlayer.pause();
          }).catch(() => {});
        }
      } catch {}
    };

    window.addEventListener('click', unlockSpeech);
    window.addEventListener('keydown', unlockSpeech);
    window.addEventListener('touchstart', unlockSpeech);
    
    return () => {
      window.removeEventListener('click', unlockSpeech);
      window.removeEventListener('keydown', unlockSpeech);
      window.removeEventListener('touchstart', unlockSpeech);
    };
  }, [speechUnlocked]);

  // Global TTS Notification cho công văn phường (Đồng bộ thời gian thực từ Supabase)
  useEffect(() => {
    (window as any)._globalUtterances = (window as any)._globalUtterances || [];
    let lastSpokenTime = 0;

    const getWardAdminId = async (wardId: string): Promise<string | null> => {
      if (!supabase) return null;
      try {
        const { data } = await supabase
          .from('profiles')
          .select('id')
          .eq('role', 'ward_admin')
          .eq('ward_id', wardId)
          .limit(1);
        if (data && data.length > 0) return data[0].id;
      } catch (e) {
        console.error(e);
      }
      return null;
    };

    const playChimeAndSpeak = async (textToSpeak: string) => {
      // Phát âm thanh tiếng Chuông Ting-Ting bổng và giọng đọc Chị Google Nữ Tiếng Việt
      speakVietnamese(textToSpeak);
    };

    const checkGlobalUnreadAndSpeak = async () => {
      if (!supabase) return;

      const userRole = localStorage.getItem('user_role') || '';
      const isPhuongMode = localStorage.getItem('is_phuong_mode') === 'true';
      // Phân định chính xác: Cán bộ Phường mới nhận báo cáo TDP gửi lên; Cán bộ Tổ dân phố chỉ nhận công văn Phường gửi xuống
      const isPhuongUser = userRole === 'ward_admin' || userRole === 'super_admin' || (isPhuongMode && userRole !== 'tdp_leader' && userRole !== 'guest');

      const myWardId = localStorage.getItem('user_ward_id') || localStorage.getItem('guest_ward_id');
      if (!myWardId) return;

      try {
        if (!isPhuongUser) {
          // --- CHẾ ĐỘ TỔ DÂN PHỐ: Chỉ nhận công văn của Phường gửi xuống ---
          const wardAdminUid = await getWardAdminId(myWardId);
          if (!wardAdminUid) return;

          // Tải danh sách công văn Phường
          const { data: wardConfig } = await supabase
            .from('app_config')
            .select('value')
            .eq('user_id', wardAdminUid)
            .eq('key', 'ward_documents')
            .maybeSingle();

          if (!wardConfig || !wardConfig.value) return;
          const docs: any[] = JSON.parse(wardConfig.value);

          // Tải danh sách đã xem của chính Tổ
          const currentUserId = localStorage.getItem('supabase_user_id');
          let myReads: { doc_id: string; read_at: string }[] = [];

          if (currentUserId) {
            const { data: myReadsConfig } = await supabase
              .from('app_config')
              .select('value')
              .eq('user_id', currentUserId)
              .eq('key', 'read_doc_ids')
              .maybeSingle();

            if (myReadsConfig && myReadsConfig.value) {
              try {
                myReads = JSON.parse(myReadsConfig.value);
              } catch (e) {
                console.error(e);
              }
            }
          } else {
            const localReads = localStorage.getItem('read_doc_ids');
            if (localReads) {
              try {
                myReads = JSON.parse(localReads);
              } catch (e) {
                console.error(e);
              }
            }
          }

          // Đồng bộ về localStorage cho UI các trang
          const syncedDocs = docs.map(doc => ({
            ...doc,
            is_read: myReads.some(r => r.doc_id === doc.id)
          }));
          localStorage.setItem('ward_documents', JSON.stringify(syncedDocs));
          window.dispatchEvent(new CustomEvent('ward-docs-synced'));

          // Kiểm tra xem có văn bản chưa đọc nào thuộc vai trò hiện tại không
          const currentRole = localStorage.getItem('current_role') || '';
          const userRole = localStorage.getItem('user_role') || '';
          const activeRole = currentRole && currentRole !== 'demo' ? currentRole : (userRole === 'tdp_leader' ? 'to_truong' : 'demo');

          const unread = syncedDocs.find(d => {
            if (d.is_read) return false;
            if (activeRole === 'bi_thu') return d.category === 'party';
            if (activeRole === 'to_truong' || activeRole === 'admin') return d.category === 'leader';
            if (activeRole === 'mat_tran') return d.category === 'front';
            return true;
          });

          if (unread) {
            // Throttling: giới hạn phát âm thanh tối đa 1 lần mỗi 55 giây
            const now = Date.now();
            if (now - lastSpokenTime < 55000) return;
            lastSpokenTime = now;

            let prefix = '';
            if (unread.category === 'party') prefix = 'Thông báo. Khối Đảng Chi bộ có công văn nghị quyết mới.';
            else if (unread.category === 'front') prefix = 'Thông báo. Khối Mặt trận Tổ quốc có công văn mới.';
            else prefix = 'Thông báo. Khối Chính quyền có công văn mới.';

            const textToSpeak = `${prefix} Trích yếu: ${unread.title}. Vui lòng kiểm tra và xử lý.`;
            
            setDocNotification({
              title: 'Tin nhắn tự động',
              message: textToSpeak,
              id: unread.id
            });

            playChimeAndSpeak(textToSpeak);
          }
        } else {
          // --- CHẾ ĐỘ PHƯỜNG ADMIN: Nhận báo cáo của các Tổ dân phố ---
          const currentUserId = localStorage.getItem('supabase_user_id');
          if (!currentUserId) return;

          // Lấy danh sách Tổ dân phố để lấy user_ids
          const tdpProfiles = await db.getTDPList(myWardId);
          const tdpUserIds = tdpProfiles.map(t => t.id);
          if (tdpUserIds.length === 0) return;

          // Tải báo cáo của tất cả các TDP
          const { data: allTdpConfig } = await supabase
            .from('app_config')
            .select('user_id, value')
            .in('user_id', tdpUserIds)
            .eq('key', 'tdp_reports');

          if (!allTdpConfig || allTdpConfig.length === 0) return;

          const combinedReports: any[] = [];
          allTdpConfig.forEach(row => {
            const tdp = tdpProfiles.find(t => t.id === row.user_id);
            if (tdp && row.value) {
              try {
                const reports = JSON.parse(row.value);
                reports.forEach((rep: any) => {
                  combinedReports.push({
                    ...rep,
                    sender_name: tdp.tdp_name
                  });
                });
              } catch (e) {}
            }
          });

          // Tải danh sách báo cáo đã xem của Phường
          let readReportIds: string[] = [];
          const { data: readConfig } = await supabase
            .from('app_config')
            .select('value')
            .eq('user_id', currentUserId)
            .eq('key', 'read_report_ids')
            .maybeSingle();

          if (readConfig && readConfig.value) {
            try {
              readReportIds = JSON.parse(readConfig.value);
            } catch (e) {}
          } else {
            const localReadRep = localStorage.getItem('read_report_ids');
            if (localReadRep) {
              try {
                readReportIds = JSON.parse(localReadRep);
              } catch (e) {}
            }
          }

          // Đồng bộ về localStorage cho UI
          const syncedReports = combinedReports.map(rep => ({
            ...rep,
            is_read: readReportIds.includes(rep.id)
          }));
          localStorage.setItem('tdp_reports', JSON.stringify(syncedReports));
          window.dispatchEvent(new CustomEvent('tdp-reports-synced'));

          // Tìm báo cáo chưa xem của TDP gửi lên Phường
          const unreadReport = syncedReports.find(r => !r.is_read);
          if (unreadReport) {
            const now = Date.now();
            if (now - lastSpokenTime < 55000) return;
            lastSpokenTime = now;

            const textToSpeak = `Thông báo. Có báo cáo mới gửi lên Phường từ ${unreadReport.sender_name || 'Tổ dân phố'}. Trích yếu: ${unreadReport.title}. Vui lòng kiểm tra và xử lý.`;
            
            setDocNotification({
              title: 'Tin nhắn tự động',
              message: textToSpeak,
              id: unreadReport.id
            });

            playChimeAndSpeak(textToSpeak);
          }
        }
      } catch (e) {
        console.error('Lỗi kiểm tra thông báo ngầm:', e);
      }
    };

    // Chạy đồng bộ & thông báo định kỳ mỗi 60 giây (1 phút)
    const ttsInterval = setInterval(checkGlobalUnreadAndSpeak, 60000);
    // Chạy kiểm tra lần đầu sau 6 giây
    const firstCheckId = setTimeout(checkGlobalUnreadAndSpeak, 6000);

    return () => {
      clearInterval(ttsInterval);
      clearTimeout(firstCheckId);
    };
  }, []);

  const formatVietnameseDateTime = (date: Date) => {
    const days = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
    const dayName = days[date.getDay()];
    const dateStr = `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
    const timeStr = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
    return { dayName, dateStr, timeStr };
  };

  // Floating widgets state
  const [zaloOpen, setZaloOpen] = useState(false);
  const [aiChatOpen, setAiChatOpen] = useState(false);
  const [miniChatMessages, setMiniChatMessages] = useState<{
    role: 'user' | 'ai';
    content: string;
    taskType?: AITaskExportType;
    suggestedTitle?: string;
  }[]>([]);
  const [miniChatInput, setMiniChatInput] = useState('');
  const [miniChatLoading, setMiniChatLoading] = useState(false);

  const handleMiniChatSend = () => {
    const text = miniChatInput.trim();
    if (!text || miniChatLoading) return;

    const currentHistory = [...miniChatMessages];
    const isHomeReadOnlyChat = userRole === 'demo' || userRole === 'trang_chu' || isGuestMode;

    // Thêm tin nhắn của người dùng
    setMiniChatMessages(prev => [...prev, { role: 'user', content: text }]);
    setMiniChatInput('');
    setMiniChatLoading(true);

    const lower = text.toLowerCase();
    const scrollToBottom = () => {
      setTimeout(() => {
        const el = document.getElementById('ai-chat-messages');
        if (el) el.scrollTop = el.scrollHeight;
      }, 50);
    };

    // 1. Lệnh xuất nhanh nội dung AI vừa trả lời trước đó (VD: "xuất word", "xuất excel", "tải file excel")
    const isPureExportFollowUp =
      /(xuất|tải|lưu)\s*(file|phai|tệp|bản)?\s*(word|docx|excel|exel|xlsx|ra word|ra excel|ra exel)/i.test(lower) &&
      !/(viết|soạn|làm|tạo|lập)\s+(văn bản|báo cáo|thông báo|biên bản|giấy mời|tờ trình|kế hoạch|nghị quyết|bảng|danh sách|dự toán|lịch)/i.test(lower);

    if (isPureExportFollowUp) {
      setTimeout(async () => {
        if (isHomeReadOnlyChat) {
          setMiniChatMessages(prev => [
            ...prev,
            { role: 'ai', content: '🔒 Vai trò **Trang chủ** chỉ được hỏi đáp và xem nội dung, không được phép xuất file.' }
          ]);
          setMiniChatLoading(false);
          scrollToBottom();
          return;
        }

        const lastAiMsg = [...currentHistory].reverse().find(m => m.role === 'ai' && m.content.length > 30 && !m.content.startsWith('⚠️') && !m.content.startsWith('🔒'));
        const contentToExport = lastAiMsg ? lastAiMsg.content : generateLocalAssistantFallback(text);
        const titleToUse = lastAiMsg?.suggestedTitle || 'Tai_lieu_cong_viec';
        const wantsExcel = /\b(excel|exel|xlsx)\b/i.test(lower);

        if (wantsExcel) {
          await exportTextToExcelXlsx(contentToExport, titleToUse, text);
          setMiniChatMessages(prev => [
            ...prev,
            {
              role: 'ai',
              content: `📊 Đã xuất bảng dữ liệu **${titleToUse}** ra tệp **Excel (.xlsx)** thành công! Bạn cũng có thể bấm nút bên dưới để tải lại bất cứ lúc nào.`,
              taskType: 'excel',
              suggestedTitle: titleToUse
            }
          ]);
        } else {
          await exportTextToWordDocx(contentToExport, titleToUse);
          setMiniChatMessages(prev => [
            ...prev,
            {
              role: 'ai',
              content: `📄 Đã xuất văn bản **${titleToUse}** ra tệp **Word (.docx)** thành công! Bạn cũng có thể bấm nút bên dưới để tải lại bất cứ lúc nào.`,
              taskType: 'word',
              suggestedTitle: titleToUse
            }
          ]);
        }
        setMiniChatLoading(false);
        scrollToBottom();
      }, 250);
      return;
    }

    // 2. THỰC HIỆN NGAY: Yêu cầu chuyển màn hình / mở phân hệ quản lý
    const tabMappings: { keywords: string[]; tabId: string; name: string }[] = [
      { keywords: ['hộ dân', 'hộ gia đình', 'sổ hộ'], tabId: 'households', name: 'Hộ gia đình' },
      { keywords: ['nhân khẩu', 'dân cư', 'người dân', 'công dân'], tabId: 'residents', name: 'Nhân khẩu' },
      { keywords: ['thu chi', 'sổ quỹ', 'tài chính', 'tiền nong'], tabId: 'finance', name: 'Sổ quỹ Thu - Chi TDP' },
      { keywords: ['quỹ nộp phường', 'nộp phường'], tabId: 'ward-funds', name: 'Quỹ nộp Phường' },
      { keywords: ['đảng viên', 'chi bộ', 'họp đảng'], tabId: 'party-cell', name: 'Chi bộ Đảng (Đảng viên)' },
      { keywords: ['bản đồ', 'bản đồ số'], tabId: 'map', name: 'Bản đồ số dân cư' },
      { keywords: ['khiếu nại', 'phản ánh', 'kiến nghị'], tabId: 'complaints', name: 'Khiếu nại - Phản ánh' },
      { keywords: ['văn bản', 'nghị quyết', 'công văn'], tabId: 'documents', name: 'Văn bản - Nghị quyết' },
      { keywords: ['tài trợ', 'mạnh thường quân', 'ủng hộ'], tabId: 'sponsors', name: 'Người dân & Mạnh thường quân' },
      { keywords: ['người cao tuổi', 'chúc thọ', 'mừng thọ'], tabId: 'elderly', name: 'Hội Người cao tuổi' },
      { keywords: ['cựu chiến binh', 'ccb'], tabId: 'ccb', name: 'Hội Cựu chiến binh' },
      { keywords: ['nông dân', 'hội nông dân'], tabId: 'farmers-association', name: 'Hội Nông dân' },
      { keywords: ['phụ nữ', 'hội phụ nữ'], tabId: 'women-association', name: 'Hội Phụ nữ' },
      { keywords: ['thanh niên', 'đoàn thanh niên'], tabId: 'youth-union', name: 'Đoàn Thanh niên' },
      { keywords: ['y tế', 'sức khỏe'], tabId: 'healthcare', name: 'Y tế & Sức khỏe' },
      { keywords: ['giấy mời', 'mẫu giấy mời'], tabId: 'invitation-templates', name: 'Mẫu giấy mời' },
      { keywords: ['họp tổ', 'họp dân'], tabId: 'meetings', name: 'Họp Tổ dân phố' },
      { keywords: ['biên bản', 'biên bản họp'], tabId: 'meeting-minutes', name: 'Biên bản cuộc họp' }
    ];

    if (lower.startsWith('mở ') || lower.startsWith('vào ') || lower.startsWith('chuyển sang ') || lower.startsWith('xem ') || lower.includes('chuyển đến')) {
      for (const m of tabMappings) {
        if (m.keywords.some(k => lower.includes(k))) {
          setTimeout(() => {
            setActiveTab(m.tabId);
            setMobileShowLauncher(false);
            setMiniChatMessages(prev => [
              ...prev,
              { role: 'ai', content: `✅ Đã mở màn hình **${m.name}** cho bạn!` }
            ]);
            setMiniChatLoading(false);
            scrollToBottom();
          }, 200);
          return;
        }
      }
    }

    // 3. Hỏi đáp mọi lĩnh vực HOẶC soạn văn bản / báo cáo / bảng biểu rồi xuất Word / Excel theo từng công việc
    setTimeout(async () => {
      try {
        const liveStatsSummary = `Tổng số hộ: ${householdCount}, Tổng nhân khẩu: ${residentCount}, Tạm trú/tạm vắng: ${temporaryResidentCount}, Đảng viên: ${partyMemberCount}.`;
        const reply = await askSmartChatAI(text, currentHistory, {
          tdpName,
          wardName,
          leaderName,
          liveStatsSummary
        });

        const classified = classifyAITask(text, reply);
        let finalContent = reply;

        // Nếu người dùng yêu cầu viết XONG xuất luôn file Word hoặc Excel (và không ở chế độ Trang chủ)
        if (classified.autoExportFormat && !isHomeReadOnlyChat) {
          if (classified.autoExportFormat === 'excel') {
            await exportTextToExcelXlsx(reply, classified.suggestedTitle, text);
            finalContent += `\n\n---\n✅ Đã tự động xuất tệp Excel (.xlsx): ${classified.suggestedTitle}`;
          } else {
            await exportTextToWordDocx(reply, classified.suggestedTitle);
            finalContent += `\n\n---\n✅ Đã tự động xuất tệp Word (.docx): ${classified.suggestedTitle}`;
          }
        }

        setMiniChatMessages(prev => [
          ...prev,
          {
            role: 'ai',
            content: finalContent,
            taskType: classified.taskType,
            suggestedTitle: classified.suggestedTitle
          }
        ]);
      } catch (err) {
        console.warn('[AI MiniChat Fallback]', err);
        const fallback = generateLocalAssistantFallback(text);
        const classified = classifyAITask(text, fallback);
        setMiniChatMessages(prev => [
          ...prev,
          {
            role: 'ai',
            content: fallback,
            taskType: classified.taskType,
            suggestedTitle: classified.suggestedTitle
          }
        ]);
      }
      setMiniChatLoading(false);
      scrollToBottom();
    }, 50);
  };


  const [isSidebarOpen, setSidebarOpen] = useState(window.innerWidth > 768);
  const [isMobileViewport, setIsMobileViewport] = useState(() => window.innerWidth <= 768);
  const [mobileShowLauncher, setMobileShowLauncher] = useState(true);
  const [activeTab, setActiveTab] = useState(() => localStorage.getItem('active_tab') || 'Bảng điều khiển');
  const [userRole, setUserRole] = useState<string>(localStorage.getItem('current_role') || 'demo');
  const [tdpList, setTdpList] = useState<any[]>([]);
  const [selectedTdpUserId, setSelectedTdpUserId] = useState<string>(localStorage.getItem('selected_tdp_user_id') || 'all');

  // Quyền truy cập Khóa & Điều chuyển Phường: Chỉ dành cho Quản trị Phường / Admin hệ thống
  // Tuyệt đối KHÔNG hiển thị hoặc cho phép vai trò Tổ trưởng dân phố (to_truong / tdp_leader) truy cập
  const canAccessKeysAndTransfer = 
    userRole !== 'to_truong' && 
    localStorage.getItem('current_role') !== 'to_truong' && 
    localStorage.getItem('user_role') !== 'tdp_leader' && 
    (localStorage.getItem('user_role') === 'super_admin' || localStorage.getItem('user_role') === 'ward_admin');

  useEffect(() => {
    if (activeTab) {
      localStorage.setItem('active_tab', activeTab);
    }
  }, [activeTab]);

  useEffect(() => {
    const userRoleVal = localStorage.getItem('user_role');
    const wardId = localStorage.getItem('user_ward_id');
    if ((userRoleVal === 'ward_admin' || userRoleVal === 'super_admin' || (userRoleVal === 'ward_admin' && localStorage.getItem('user_full_name') === 'Nguyễn Kim Tuyến')) && wardId) {
      db.getTDPList(wardId).then(list => {
        setTdpList(list);
      });
    }
  }, [session, userRole]);

  useEffect(() => {
    if (userRole === 'an_ninh') {
      setActiveTab('security');
    }
  }, [userRole]);

  const handleTdpSelect = (userId: string) => {
    setSelectedTdpUserId(userId);
    if (userId === 'all') {
      localStorage.removeItem('selected_tdp_user_id');
    } else {
      localStorage.setItem('selected_tdp_user_id', userId);
    }
    loadSystemConfig();
    window.dispatchEvent(new CustomEvent('db-changed'));
  };

  useEffect(() => {
    // Migration: ensure clean start for individual role verification if migrating from old auto-grant code
    if (!localStorage.getItem('role_pin_reset_done_v2')) {
      // Clear legacy bulk auto-verified flags once so every role strictly requires its 1-time PIN
      ['admin', 'to_truong', 'bi_thu', 'mat_tran', 'chung', 'chi_hoi_phu_nu', 'ke_toan', 'an_ninh', 'thu_quy'].forEach(r => {
        localStorage.removeItem(`role_verified_${r}`);
      });
      localStorage.setItem('role_pin_reset_done_v2', 'true');
    }

    // Check if the current role is verified on this device
    const initRole = localStorage.getItem('current_role') || 'demo';
    const isVerified = localStorage.getItem(`role_verified_${initRole}`) === 'true';

    // Only allow verified roles to remain active on reload. If not verified (and not demo), fall back to 'demo'
    if (initRole !== 'demo') {
      if (isVerified) {
        setUserRole(initRole);
      } else {
        localStorage.setItem('current_role', 'demo');
        setUserRole('demo');
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('role-changed', { detail: 'demo' }));
        }, 0);
      }
    }

    const syncRolePins = async () => {
      try {
        const pAdmin = await (db as any).getRolePin('admin');
        const pToTruong = await (db as any).getRolePin('to_truong');
        const pBiThu = await (db as any).getRolePin('bi_thu');
        const pMatTran = await (db as any).getRolePin('mat_tran');
        const pChung = await (db as any).getRolePin('chung');
        const pPhuNu = await (db as any).getRolePin('chi_hoi_phu_nu');
        const pKeToan = await (db as any).getRolePin('ke_toan');
        const pAnNinh = await (db as any).getRolePin('an_ninh');
        const pThuQuy = await (db as any).getRolePin('thu_quy');
        localStorage.setItem('role_pin_admin', pAdmin);
        localStorage.setItem('role_pin_to_truong', pToTruong);
        localStorage.setItem('role_pin_bi_thu', pBiThu);
        localStorage.setItem('role_pin_mat_tran', pMatTran);
        localStorage.setItem('role_pin_chung', pChung);
        localStorage.setItem('role_pin_chi_hoi_phu_nu', pPhuNu);
        localStorage.setItem('role_pin_ke_toan', pKeToan);
        localStorage.setItem('role_pin_an_ninh', pAnNinh);
        localStorage.setItem('role_pin_thu_quy', pThuQuy);
      } catch (e) {
        console.error('Failed to sync role PINs on mount', e);
      }
    };
    syncRolePins();
  }, []);

  const [pinPrompt, setPinPrompt] = useState<{ role: string; label: string } | null>(null);

  const handleRoleChange = (role: string) => {
    const roleLabels: Record<string, string> = {
      demo: 'Trang chủ',
      admin: 'Quản trị hệ thống',
      to_truong: 'Tổ trưởng dân phố',
      bi_thu: 'Bí thư Chi bộ',
      mat_tran: 'Trưởng ban Mặt trận',
      chi_hoi_phu_nu: 'Chi hội Phụ nữ',
      ke_toan: 'Kế toán',
      thu_quy: 'Thủ quỹ',
      chung: 'Cán bộ Chung',
      an_ninh: 'Dân quân / An ninh'
    };

    // Demo mode does not require PIN
    if (role === 'demo') {
      executeRoleChange(role);
      return;
    }

    // Check if device already verified this role
    const isVerified = localStorage.getItem(`role_verified_${role}`) === 'true';
    if (!isVerified) {
      setPinPrompt({ role, label: roleLabels[role] });
      return;
    }

    executeRoleChange(role);
  };

  const executeRoleChange = (role: string) => {
    const roleLabels: Record<string, string> = {
      demo: ' Trang chủ',
      admin: 'Quản trị hệ thống',
      to_truong: 'Tổ trưởng dân phố',
      bi_thu: 'Bí thư Chi bộ',
      mat_tran: 'Trưởng ban Mặt trận',
      chi_hoi_phu_nu: 'Chi hội Phụ nữ',
      ke_toan: 'Kế toán',
      thu_quy: 'Thủ quỹ',
      chung: 'Cán bộ Chung',
      an_ninh: 'Dân quân / An ninh'
    };
    
    localStorage.setItem('current_role', role);
    setUserRole(role);
    
    if (role === 'demo') {
      localStorage.setItem('guest_mode', 'true');
      setGuestMode(true);
    } else {
      localStorage.removeItem('guest_mode');
      setGuestMode(false);
    }
    
    window.dispatchEvent(new CustomEvent('role-changed', { detail: role }));
    
    // Auto redirect if active tab is restricted in new role
    if (role === 'an_ninh') {
      setActiveTab('security');
    } else if ((role === 'mat_tran' || role === 'demo' || role === 'chung' || role === 'chi_hoi_phu_nu' || role === 'ke_toan' || role === 'thu_quy') && ['party-cell', 'meetings-party'].includes(activeTab)) {
      setActiveTab('Bảng điều khiển');
    }
    
    const toastMsg = role === 'demo'
      ? `👁️ Trang chủ – chỉ đọc, không thể chỉnh sửa dữ liệu.`
      : `✅ Đã chuyển sang vai trò: ${roleLabels[role]}`;
    const ev = new CustomEvent('show-toast', { 
      detail: { message: toastMsg, type: role === 'demo' ? 'info' : 'success' } 
    });
    window.dispatchEvent(ev);
  };

  const [toast, setToast] = useState<{message: string, type: 'success' | 'danger' | 'warning' | 'info'} | null>(null);
  const [pendingCount, setPendingCount] = useState(0);

  // Tên  (có thể sửa)
  const [tdpName, setTdpName] = useState(() => {
    return localStorage.getItem('tdp_name') || 'Quảng Giao';
  });
  const [wardName, setWardName] = useState(localStorage.getItem('ward_name') || 'Phường Quảng Đại');
  const [leaderName, setLeaderName] = useState(localStorage.getItem('leader_name') || 'Nguyễn Kim Tuyến');
  const [leaderPhone, setLeaderPhone] = useState(localStorage.getItem('leader_phone') || '0912 083 018 - 0899 661 982');
  const [groupId, setGroupId] = useState(localStorage.getItem('group_id') || 'NAM_SAM_SON_01');
  const [logoUrl, setLogoUrl] = useState(localStorage.getItem('logo_url') || '');
  const [logoError, setLogoError] = useState(false);
  const [supportName, setSupportName] = useState(localStorage.getItem('support_name') || 'Lê Thị Dung');
  const [supportPhone, setSupportPhone] = useState(localStorage.getItem('support_phone') || '0912 083 018 - 0899 661 982');

  // Settings modal states
  const [isSettingsOpen, setSettingsOpen] = useState(false);
  const [isDeleteAllModalOpen, setIsDeleteAllModalOpen] = useState(false);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [settingsTab, setSettingsTab] = useState<'general' | 'backup' | 'keys'>('general');
  // Gemini API Key dùng chung cho mọi chức năng AI (đồng bộ theo tài khoản qua Supabase)
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [geminiKeyStatus, setGeminiKeyStatus] = useState('');
  const [isTestingGeminiKey, setIsTestingGeminiKey] = useState(false);
  useEffect(() => {
    if (isSettingsOpen) {
      setGeminiKeyInput(localStorage.getItem('gemini_api_key') || '');
      setGeminiKeyStatus('');
    }
  }, [isSettingsOpen]);
  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const [isImportingBackup, setIsImportingBackup] = useState(false);
  const [backupFileInfo, setBackupFileInfo] = useState<any | null>(null);
  const [backupFileRaw, setBackupFileRaw] = useState<any | null>(null);
  const [backupStats, setBackupStats] = useState<{ households: number; residents: number; financial: number; funds: number; wardFunds: number } | null>(null);
  const [allTdpProfiles, setAllTdpProfiles] = useState<any[]>([]);
  const [transferTargetWards, setTransferTargetWards] = useState<Record<string, string>>({});
  const [transferLoading, setTransferLoading] = useState<string | null>(null);
  const [newKeyRole, setNewKeyRole] = useState<'tdp_leader' | 'ward_admin'>('tdp_leader');
  const [newKeyTdpName, setNewKeyTdpName] = useState('');
  const [generatedKeysList, setGeneratedKeysList] = useState<any[]>([]);
  const [generatedKeyResult, setGeneratedKeyResult] = useState('');
  const [wardsList, setWardsList] = useState<any[]>([]);
  const [selectedKeyWardId, setSelectedKeyWardId] = useState('');
  const [newWardNameInput, setNewWardNameInput] = useState('');
  const [showNewWardInput, setShowNewWardInput] = useState(false);
  const [editingKey, setEditingKey] = useState<any | null>(null);
  const [newKeyExpiration, setNewKeyExpiration] = useState<string>('permanent');
  const [newKeyCustomExpirationDate, setNewKeyCustomExpirationDate] = useState<string>('');
  const [showLeaderFundStats, setShowLeaderFundStats] = useState<boolean>(() => localStorage.getItem('show_leader_fund_stats') !== 'false');

  const currentKeyWardId = selectedKeyWardId || localStorage.getItem('user_ward_id') || '';

  const existingTdps = Array.from(
    new Set([
      ...allTdpProfiles
        .filter(p => p.ward_id === currentKeyWardId && p.tdp_name)
        .map(p => p.tdp_name.trim()),
      ...generatedKeysList
        .filter(k => k.ward_id === currentKeyWardId && k.tdp_name && k.tdp_name !== 'Ban quản trị Phường')
        .map(k => k.tdp_name.trim())
    ])
  ).sort();

  const isExistingTdp = existingTdps.includes(newKeyTdpName.trim());

  const filteredGeneratedKeys = generatedKeysList.filter(k => {
    if (!currentKeyWardId) return true;
    return k.ward_id === currentKeyWardId;
  });

  const loadGeneratedKeys = async () => {
    if (!supabase) return;
    try {
      const role = localStorage.getItem('user_role');
      const wardId = localStorage.getItem('user_ward_id');
      let query = supabase.from('registration_keys').select('*, wards(name)');
      
      const isSuper = role === 'super_admin' || (role === 'ward_admin' && localStorage.getItem('user_full_name') === 'Nguyễn Kim Tuyến');
      if (!isSuper && wardId) {
        query = query.eq('ward_id', wardId);
      }
      
      const { data } = await query.order('created_at', { ascending: false });
      if (data) {
        setGeneratedKeysList(data);
      }
    } catch (e) {
      console.error('Failed to load generated keys:', e);
    }
  };

  const loadWardsList = async () => {
    if (!supabase) return;
    try {
      const { data } = await supabase.from('wards').select('*').order('name');
      if (data) {
        setWardsList(data);
        if (data.length > 0 && !selectedKeyWardId) {
          setSelectedKeyWardId(data[0].id);
        }
      }
    } catch (e) {
      console.error('Failed to load wards list:', e);
    }
  };

  useEffect(() => {
    if (isSettingsOpen && canAccessKeysAndTransfer) {
      loadGeneratedKeys();
      loadWardsList();
      setGeneratedKeyResult('');
      setShowNewWardInput(false);
      setNewWardNameInput('');
      db.getAllTDPProfiles().then((profiles) => {
        setAllTdpProfiles(profiles);
      }).catch(console.error);
    }
  }, [isSettingsOpen, canAccessKeysAndTransfer]);

  useEffect(() => {
    if (settingsTab === 'keys' && !canAccessKeysAndTransfer) {
      setSettingsTab('general');
    }
  }, [settingsTab, canAccessKeysAndTransfer]);

  useEffect(() => {
    if (isSettingsOpen && settingsTab === 'backup') {
      Promise.all([
        db.getHouseholds(),
        db.getResidents(),
        db.getFinancialRecords(),
        db.getHouseholdFunds(),
        db.getWardFunds(new Date().getFullYear())
      ]).then(([h, r, f, hf, wf]) => {
        setBackupStats({
          households: h.length,
          residents: r.length,
          financial: f.length,
          funds: hf.length,
          wardFunds: wf.length
        });
      }).catch(console.error);
    }
  }, [isSettingsOpen, settingsTab]);

  const handleExportBackup = async () => {
    try {
      setIsExportingBackup(true);
      const data = await (db as any).exportFullBackup();
      const jsonStr = JSON.stringify(data, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const now = new Date();
      const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}h${String(now.getMinutes()).padStart(2, '0')}`;
      const cleanTdpName = (tdpName || 'TDP').replace(/[^a-zA-Z0-9_\u00C0-\u024F\u1E00-\u1EFF]/g, '_');
      const filename = `SaoLuu_CSDL_${cleanTdpName}_${dateStr}.json`;

      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      const ev = new CustomEvent('show-toast', {
        detail: {
          message: `✅ Đã xuất tệp sao lưu thành công! (${data.counts.households} hộ, ${data.counts.residents} nhân khẩu, ${data.counts.financial_records} thu chi)`,
          type: 'success'
        }
      });
      window.dispatchEvent(ev);
    } catch (err: any) {
      console.error('Export backup error:', err);
      const ev = new CustomEvent('show-toast', {
        detail: { message: `❌ Lỗi khi xuất file sao lưu: ${err.message || err}`, type: 'danger' }
      });
      window.dispatchEvent(ev);
    } finally {
      setIsExportingBackup(false);
    }
  };

  const handleSelectBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (!parsed || !parsed.data) {
          throw new Error('Tệp không đúng định dạng sao lưu CSDL chuẩn của phần mềm.');
        }
        setBackupFileRaw(parsed);
        setBackupFileInfo({
          name: file.name,
          size: (file.size / 1024).toFixed(1) + ' KB',
          exported_at: parsed.exported_at ? new Date(parsed.exported_at).toLocaleString('vi-VN') : 'Không rõ',
          tdp_name: parsed.tdp_name || 'Không rõ',
          counts: parsed.counts || {
            households: parsed.data.households?.length || 0,
            residents: parsed.data.residents?.length || 0,
            financial_records: parsed.data.financial_records?.length || 0,
            household_funds: parsed.data.household_funds?.length || 0,
            ward_funds: parsed.data.ward_funds?.length || 0
          }
        });
      } catch (err: any) {
        alert(`❌ Lỗi đọc tệp sao lưu: ${err.message || err}`);
        setBackupFileInfo(null);
        setBackupFileRaw(null);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExecuteRestore = async () => {
    if (!backupFileRaw) return;
    const confirm = window.confirm(
      `⚠️ XÁC NHẬN PHỤC HỒI DỮ LIỆU TỪ TỆP SAO LƯU?\n\n` +
      `• Tệp sao lưu: ${backupFileInfo?.name}\n` +
      `• Tạo lúc: ${backupFileInfo?.exported_at}\n` +
      `• Số hộ dân: ${backupFileInfo?.counts?.households || 0}\n` +
      `• Số nhân khẩu: ${backupFileInfo?.counts?.residents || 0}\n` +
      `• Sổ thu chi: ${backupFileInfo?.counts?.financial_records || 0} bản ghi\n\n` +
      `Hệ thống sẽ đồng bộ và cập nhật lại toàn bộ cơ sở dữ liệu từ tệp này. Bấm OK để tiếp tục.`
    );
    if (!confirm) return;

    try {
      setIsImportingBackup(true);
      const res = await (db as any).restoreFullBackup(backupFileRaw);
      const ev = new CustomEvent('show-toast', {
        detail: { message: `✅ ${res.message}`, type: 'success' }
      });
      window.dispatchEvent(ev);
      setBackupFileInfo(null);
      setBackupFileRaw(null);
      setSettingsOpen(false);
    } catch (err: any) {
      console.error('Restore error:', err);
      const ev = new CustomEvent('show-toast', {
        detail: { message: `❌ Lỗi khôi phục: ${err.message || err}`, type: 'danger' }
      });
      window.dispatchEvent(ev);
    } finally {
      setIsImportingBackup(false);
    }
  };

  const handleGenerateKey = async () => {
    if (!supabase) return;
    if (!canAccessKeysAndTransfer) {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Vai trò Tổ trưởng không có quyền tạo mã kích hoạt!', type: 'danger' } }));
      return;
    }
    let targetWardId = '';
    const role = localStorage.getItem('user_role');
    const isSuperAdmin = role === 'super_admin' || (role === 'ward_admin' && localStorage.getItem('user_full_name') === 'Nguyễn Kim Tuyến');
    const finalRole = isSuperAdmin ? newKeyRole : 'tdp_leader';
    
    if (isSuperAdmin) {
      if (showNewWardInput && newWardNameInput.trim()) {
        try {
          const { data: newWard, error } = await supabase
            .from('wards')
            .insert({ name: newWardNameInput.trim() })
            .select()
            .single();
          if (error) throw error;
          if (newWard) {
            targetWardId = newWard.id;
            await loadWardsList();
            setSelectedKeyWardId(newWard.id);
            setShowNewWardInput(false);
            setNewWardNameInput('');
          }
        } catch (err: any) {
          const ev = new CustomEvent('show-toast', { 
            detail: { message: `Lỗi tạo Phường mới: ${err.message}`, type: 'danger' } 
          });
          window.dispatchEvent(ev);
          return;
        }
      } else {
        targetWardId = selectedKeyWardId;
      }
    } else {
      targetWardId = localStorage.getItem('user_ward_id') || '';
    }

    if (!targetWardId) {
      const ev = new CustomEvent('show-toast', { 
        detail: { message: 'Vui lòng chọn hoặc nhập tên Phường!', type: 'warning' } 
      });
      window.dispatchEvent(ev);
      return;
    }

    let expiresAt: string | null = null;
    if (newKeyExpiration !== 'permanent') {
      const d = new Date();
      if (newKeyExpiration === '3days') {
        d.setDate(d.getDate() + 3);
        expiresAt = d.toISOString();
      } else if (newKeyExpiration === '7days') {
        d.setDate(d.getDate() + 7);
        expiresAt = d.toISOString();
      } else if (newKeyExpiration === '30days') {
        d.setDate(d.getDate() + 30);
        expiresAt = d.toISOString();
      } else if (newKeyExpiration === 'custom' && newKeyCustomExpirationDate) {
        expiresAt = new Date(newKeyCustomExpirationDate).toISOString();
      }
    }

    const key = await db.generateRegistrationKey(
      targetWardId, 
      finalRole, 
      finalRole === 'ward_admin' ? 'Ban quản trị Phường' : newKeyTdpName,
      expiresAt
    );
    if (key) {
      setGeneratedKeyResult(key);
      const ev = new CustomEvent('show-toast', { 
        detail: { message: 'Đã sinh mã kích hoạt thành công!', type: 'success' } 
      });
      window.dispatchEvent(ev);
      loadGeneratedKeys();
      setNewKeyTdpName('');
      setNewKeyExpiration('permanent');
      setNewKeyCustomExpirationDate('');
    } else {
      const ev = new CustomEvent('show-toast', { 
        detail: { message: 'Lỗi khi tạo mã kích hoạt.', type: 'danger' } 
      });
      window.dispatchEvent(ev);
    }
  };

  const handleDeleteKey = async (keyText: string) => {
    if (!isHighestAdmin) {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Bạn không có quyền thực hiện hành động này!', type: 'danger' } }));
      return;
    }
    if (!window.confirm(`Bạn có chắc chắn muốn xóa mã kích hoạt "${keyText}"? Hành động này không thể hoàn tác.`)) {
      return;
    }
    const success = await db.deleteRegistrationKey(keyText);
    if (success) {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Đã xóa mã kích hoạt thành công!', type: 'success' } }));
      loadGeneratedKeys();
      if (editingKey?.key === keyText) {
        handleCancelEditKey();
      }
    } else {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Lỗi khi xóa mã kích hoạt.', type: 'danger' } }));
    }
  };

  const handleResetKey = async (keyText: string) => {
    if (!isHighestAdmin) {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Bạn không có quyền thực hiện hành động này!', type: 'danger' } }));
      return;
    }
    if (!window.confirm(`Bạn có muốn gia hạn/khôi phục mã "${keyText}" về trạng thái Chưa sử dụng? Mã này sẽ có thể được dùng lại để đăng ký.`)) {
      return;
    }
    const success = await db.resetRegistrationKey(keyText);
    if (success) {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Đã gia hạn/khôi phục mã kích hoạt thành công!', type: 'success' } }));
      loadGeneratedKeys();
    } else {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Lỗi khi gia hạn/khôi phục mã.', type: 'danger' } }));
    }
  };

  const handleStartEditKey = (k: any) => {
    if (!isHighestAdmin) return;
    setEditingKey(k);
    setNewKeyRole(k.role);
    setSelectedKeyWardId(k.ward_id);
    setNewKeyTdpName(k.tdp_name === 'Ban quản trị Phường' ? '' : k.tdp_name || '');
    setShowNewWardInput(false);
    if (k.expires_at) {
      setNewKeyExpiration('custom');
      setNewKeyCustomExpirationDate(new Date(k.expires_at).toISOString().slice(0, 10));
    } else {
      setNewKeyExpiration('permanent');
      setNewKeyCustomExpirationDate('');
    }
  };

  const handleCancelEditKey = () => {
    setEditingKey(null);
    setNewKeyRole('tdp_leader');
    setNewKeyTdpName('');
    setGeneratedKeyResult('');
    setNewKeyExpiration('permanent');
    setNewKeyCustomExpirationDate('');
  };

  const handleSaveKeyEdit = async () => {
    if (!supabase || !editingKey || !isHighestAdmin) return;
    try {
      let targetWardId = '';
      if (showNewWardInput && newWardNameInput.trim()) {
        const { data: newWard, error } = await supabase
          .from('wards')
          .insert({ name: newWardNameInput.trim() })
          .select()
          .single();
        if (error) throw error;
        if (newWard) {
          targetWardId = newWard.id;
          await loadWardsList();
          setSelectedKeyWardId(newWard.id);
          setShowNewWardInput(false);
          setNewWardNameInput('');
        }
      } else {
        targetWardId = selectedKeyWardId;
      }

      if (!targetWardId) {
        window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Vui lòng chọn hoặc nhập tên Phường!', type: 'warning' } }));
        return;
      }

      let expiresAt: string | null = null;
      if (newKeyExpiration !== 'permanent') {
        const d = new Date();
        if (newKeyExpiration === '3days') {
          d.setDate(d.getDate() + 3);
          expiresAt = d.toISOString();
        } else if (newKeyExpiration === '7days') {
          d.setDate(d.getDate() + 7);
          expiresAt = d.toISOString();
        } else if (newKeyExpiration === '30days') {
          d.setDate(d.getDate() + 30);
          expiresAt = d.toISOString();
        } else if (newKeyExpiration === 'custom' && newKeyCustomExpirationDate) {
          expiresAt = new Date(newKeyCustomExpirationDate).toISOString();
        }
      }

      const updates = {
        role: newKeyRole,
        tdp_name: newKeyRole === 'ward_admin' ? 'Ban quản trị Phường' : newKeyTdpName,
        ward_id: targetWardId,
        expires_at: expiresAt
      };

      const success = await db.updateRegistrationKey(editingKey.key, updates);
      if (success) {
        window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Đã cập nhật mã kích hoạt thành công!', type: 'success' } }));
        handleCancelEditKey();
        loadGeneratedKeys();
      } else {
        window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Lỗi khi cập nhật mã.', type: 'danger' } }));
      }
    } catch (err: any) {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: `Lỗi: ${err.message}`, type: 'danger' } }));
    }
  };

  const handleTransferTDP = async (tdpUserId: string) => {
    if (!canAccessKeysAndTransfer) {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Vai trò Tổ trưởng không có quyền điều chuyển phường!', type: 'danger' } }));
      return;
    }
    const targetWardId = transferTargetWards[tdpUserId];
    if (!targetWardId) {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Vui lòng chọn Phường muốn chuyển tới!', type: 'warning' } }));
      return;
    }
    const tdp = allTdpProfiles.find(p => p.id === tdpUserId);
    if (!tdp) return;
    
    if (window.confirm(`Bạn có chắc chắn muốn chuyển Tổ dân phố "${tdp.tdp_name}" sang Phường mới? Toàn bộ dữ liệu hộ dân/nhân khẩu của tổ này sẽ được điều chuyển sang Phường mới.`)) {
      setTransferLoading(tdpUserId);
      const success = await db.transferTDP(tdpUserId, targetWardId);
      setTransferLoading(null);
      if (success) {
        window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: `Đã điều chuyển Tổ dân phố "${tdp.tdp_name}" thành công!`, type: 'success' } }));
        // Reload list
        const profiles = await db.getAllTDPProfiles();
        setAllTdpProfiles(profiles);
        const initialTargets: Record<string, string> = {};
        profiles.forEach((p) => {
          initialTargets[p.id] = p.ward_id || '';
        });
        setTransferTargetWards(initialTargets);
        // Refresh local dashboard data
        window.dispatchEvent(new CustomEvent('db-changed'));
      } else {
        window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Gặp lỗi trong quá trình điều chuyển dữ liệu.', type: 'danger' } }));
      }
    }
  };

  const [sbUrl, setSbUrl] = useState(localStorage.getItem('supabase_url') || '');
  const [rolePinAdminInput, setRolePinAdminInput] = useState('9999');
  const [rolePinToTruongInput, setRolePinToTruongInput] = useState('0000');
  const [rolePinBiThuInput, setRolePinBiThuInput] = useState('1111');
  const [rolePinMatTranInput, setRolePinMatTranInput] = useState('2222');
  const [rolePinChungInput, setRolePinChungInput] = useState('3333');
  const [rolePinPhuNuInput, setRolePinPhuNuInput] = useState('4444');
  const [rolePinKeToanInput, setRolePinKeToanInput] = useState('5555');
  const [rolePinAnNinhInput, setRolePinAnNinhInput] = useState('6666');
  const [rolePinThuQuyInput, setRolePinThuQuyInput] = useState('7777');
  const [sbKey, setSbKey] = useState(localStorage.getItem('supabase_anon_key') || '');
  const [tdpNameInput, setTdpNameInput] = useState(tdpName);
  const [wardNameInput, setWardNameInput] = useState(wardName);
  const [wardFundPrefixInput, setWardFundPrefixInput] = useState(localStorage.getItem('ward_fund_prefix') ?? '');
  const [leaderNameInput, setLeaderNameInput] = useState(leaderName);
  const [leaderPhoneInput, setLeaderPhoneInput] = useState(leaderPhone);
  const [groupIdInput, setGroupIdInput] = useState(groupId);
  const [logoUrlInput, setLogoUrlInput] = useState(logoUrl);
  const [supportNameInput, setSupportNameInput] = useState(supportName);
  const [supportPhoneInput, setSupportPhoneInput] = useState(supportPhone);
  const [groupsConfig, setGroupsConfig] = useState<string[]>(() => {
    const saved = localStorage.getItem('tdp_groups_config');
    return saved ? JSON.parse(saved) : ['Tổ Việt Trung', 'Tổ 4', 'Tổ 5', 'Tổ 6', 'Tổ 7', 'Tổ 8', 'Tổ 9'];
  });

  // State cho chữ ký cán bộ
  const DEFAULT_OFFICIALS = [
    { id: 'bi_thu',   title: 'Bí thư Chi bộ',       name: '', signatureUrl: '' },
    { id: 'to_truong', title: 'Tổ trưởng dân phố', name: '', signatureUrl: '' },
    { id: 'to_pho',   title: 'Tổ phó dân phố',   name: '', signatureUrl: '' },
    { id: 'mat_tran', title: 'Trưởng ban Mặt trận', name: '', signatureUrl: '' },
    { id: 'ke_toan',  title: 'Kế toán trưởng',       name: '', signatureUrl: '' },
    { id: 'thu_quy',  title: 'Thủ quỹ',               name: '', signatureUrl: '' },
    { id: 'nguoi_lap_phieu', title: 'Người lập phiếu', name: '', signatureUrl: '' },
    { id: 'thu_ky',   title: 'Thư ký',               name: '', signatureUrl: '' },
    { id: 'thu_ky2',  title: 'Thư ký (2)',           name: '', signatureUrl: '' },
    { id: 'women',    title: 'Chi hội trưởng Phụ nữ', name: '', signatureUrl: '' },
    { id: 'veterans', title: 'Chi hội trưởng Cựu chiến binh', name: '', signatureUrl: '' },
    { id: 'seniors',  title: 'Chi hội trưởng Người cao tuổi', name: '', signatureUrl: '' },
    { id: 'youth',    title: 'Bí thư Chi đoàn',       name: '', signatureUrl: '' },
  ];
  const [officialSignatures, setOfficialSignatures] = useState<{ id: string; title: string; name: string; signatureUrl: string }[]>(() => {
    const saved = localStorage.getItem('official_signatures');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        // Merge with defaults to ensure all entries exist
        return DEFAULT_OFFICIALS.map(def => {
          const found = parsed.find((p: any) => p.id === def.id);
          return found ? { ...def, ...found } : def;
        });
      } catch { return DEFAULT_OFFICIALS; }
    }
    return DEFAULT_OFFICIALS;
  });

  useEffect(() => {
    const handleSigChange = () => {
      const saved = localStorage.getItem('official_signatures');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          setOfficialSignatures(DEFAULT_OFFICIALS.map(def => {
            const found = parsed.find((p: any) => p.id === def.id);
            return found ? { ...def, ...found } : def;
          }));
        } catch {}
      }
    };
    window.addEventListener('official-signatures-changed', handleSigChange);
    return () => window.removeEventListener('official-signatures-changed', handleSigChange);
  }, []);

  // Payment QR Config State
  const [qrBankBin, setQrBankBin] = useState('');
  const [qrBankName, setQrBankName] = useState('');
  const [qrAccountNumber, setQrAccountNumber] = useState('');
  const [qrAccountHolder, setQrAccountHolder] = useState('');
  const [qrTransferPrefix, setQrTransferPrefix] = useState('NOP QUY');
  const [qrCustomUrl, setQrCustomUrl] = useState('');

  useEffect(() => {
    const loadQrCfg = () => {
      try {
        const raw = localStorage.getItem('payment_qr_config');
        if (raw) {
          const cfg: PaymentQrConfig = JSON.parse(raw);
          setQrBankBin(cfg.bankBin || '');
          setQrBankName(cfg.bankName || '');
          setQrAccountNumber(cfg.accountNumber || '');
          setQrAccountHolder(cfg.accountHolder || '');
          setQrTransferPrefix(cfg.transferContent || 'NOP QUY');
          setQrCustomUrl(cfg.customQrUrl || '');
        }
      } catch {}
    };
    loadQrCfg();
    window.addEventListener('payment-qr-config-changed', loadQrCfg);
    return () => window.removeEventListener('payment-qr-config-changed', loadQrCfg);
  }, []);

  // Password change states
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);

  // Activation Key States
  const [showKeyActivation, setShowKeyActivation] = useState(false);
  const [activationKey, setActivationKey] = useState('');
  const [activationName, setActivationName] = useState('');
  const [activationTdpName, setActivationTdpName] = useState('');
  const [activationLoading, setActivationLoading] = useState(false);


  // Targets states for TDP Funds (Dynamic)
  const [fundsConfig, setFundsConfig] = useState<{ name: string; target: string }[]>([]);
  const [wardFundsConfig, setWardFundsConfig] = useState<{ name: string; target: string; scope?: 'person' | 'household'; age_range?: string }[]>([]);
  const [guestPinInput, setGuestPinInput] = useState(localStorage.getItem('guest_access_pin') || '1234');
  const [latestAppVersionInput, setLatestAppVersionInput] = useState(localStorage.getItem('latest_app_version') || APP_VERSION);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [latestAppVersion, setLatestAppVersion] = useState(localStorage.getItem('latest_app_version') || APP_VERSION);

  const [missingTables, setMissingTables] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('detected_missing_tables') || '[]');
    } catch {
      return [];
    }
  });
  const [showSqlPatchModal, setShowSqlPatchModal] = useState(false);

  // Notifications states
  const [isNotifOpen, setNotifOpen] = useState(false);
  const [notifList, setNotifList] = useState<any[]>([]);
  const [householdCount, setHouseholdCount] = useState(0);
  const [residentCount, setResidentCount] = useState(0);
  const [temporaryResidentCount, setTemporaryResidentCount] = useState(0);
  const [partyMemberCount, setPartyMemberCount] = useState(0);

  // Search states
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearchFocused, setSearchFocused] = useState(false);

  // Cập nhật tiêu đề trình duyệt theo tên TDP
  useEffect(() => {
    document.title = `QL TDP – ${tdpName}`;
  }, [tdpName]);

  const resetToDefaultConfig = () => {
    const defaults: Record<string, string> = {
      tdp_name: 'Quảng Giao',
      ward_name: 'Phường Nam Sầm Sơn',
      leader_name: 'Nguyễn Kim Tuyến',
      leader_phone: '0912 083 018 - 0899 661 982',
      group_id: 'NAM_SAM_SON_01',
      logo_url: '',
      support_name: 'Lê Thị Dung',
      support_phone: '0912 083 018 - 0899 661 982',
      welcome_setup_completed: 'true',
      user_ward_id: '00000000-0000-0000-0000-000000000000'
    };
    
    Object.keys(defaults).forEach(key => {
      localStorage.setItem(key, defaults[key]);
    });
    
    // Keep role_verified keys in localStorage so that once a role PIN is entered, it is remembered permanently on this device!
    localStorage.setItem('current_role', 'demo');
    
    // Update states
    setTdpName(defaults.tdp_name);
    setWardName(defaults.ward_name);
    setLeaderName(defaults.leader_name);
    setLeaderPhone(defaults.leader_phone);
    setGroupId(defaults.group_id);
    setLogoUrl(defaults.logo_url);
    setSupportName(defaults.support_name);
    setSupportPhone(defaults.support_phone);
    setUserRole('demo');
    
    // Sync inputs in Settings modal
    setTdpNameInput(defaults.tdp_name);
    setWardNameInput(defaults.ward_name);
    setLeaderNameInput(defaults.leader_name);
    setLeaderPhoneInput(defaults.leader_phone);
    setGroupIdInput(defaults.group_id);
    setLogoUrlInput(defaults.logo_url);
    setSupportNameInput(defaults.support_name);
    setSupportPhoneInput(defaults.support_phone);
  };

  const loadSystemConfig = async () => {
    if (!supabase) return;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const adminUid = session?.user?.id;
      // Dùng tham số ?t= trên URL hoặc guest_tenant_id làm targetUid nếu là khách vãng lai
      const urlParams = new URLSearchParams(window.location.search);
      const urlTenant = urlParams.get('t');
      const guestUid = urlTenant || localStorage.getItem('guest_tenant_id');
      
      const selectedTdpId = localStorage.getItem('selected_tdp_user_id');
      const targetUid = (selectedTdpId && selectedTdpId !== 'all') 
        ? selectedTdpId 
        : (adminUid || guestUid);
      
      let query = supabase.from('app_config').select('key, value');
      if (targetUid) {
        query = query.eq('user_id', targetUid);
      }
      
      const { data, error } = await query;
        
      if (!error && data && data.length > 0) {
        data.forEach(item => {
          localStorage.setItem(item.key, item.value);
        });
        
        // Nếu đã có cấu hình trong CSDL, đánh dấu đã thiết lập
        localStorage.setItem('welcome_setup_completed', 'true');
        
        // Update states from synchronized local storage values
        const newTdp = localStorage.getItem('tdp_name') || 'Quảng Giao';
        const newWard = localStorage.getItem('ward_name') || 'Phường Quảng Đại';
        const newLeader = localStorage.getItem('leader_name') || 'Nguyễn Kim Tuyến';
        const newPhone = localStorage.getItem('leader_phone') || '0912 083 018 - 0899 661 982';
        const newGroup = localStorage.getItem('group_id') || 'NAM_SAM_SON_01';
        const newLogoUrl = localStorage.getItem('logo_url') || '';
        const newSupportName = localStorage.getItem('support_name') || 'Lê Thị Dung';
        const newSupportPhone = localStorage.getItem('support_phone') || '0912 083 018 - 0899 661 982';
        const newLatestVersion = localStorage.getItem('latest_app_version') || APP_VERSION;
        
        setTdpName(newTdp);
        setWardName(newWard);
        setLeaderName(newLeader);
        setLeaderPhone(newPhone);
        setGroupId(newGroup);
        setLogoUrl(newLogoUrl);
        setLogoError(false);
        setSupportName(newSupportName);
        setSupportPhone(newSupportPhone);
        setLatestAppVersion(newLatestVersion);
        
        // Check for updates
        if (newLatestVersion !== APP_VERSION && newLatestVersion > APP_VERSION) {
          setShowUpdateModal(true);
        }
        
        // Dispatch events for child tabs to pick up the updated names
        window.dispatchEvent(new CustomEvent('tdp-name-changed'));
        window.dispatchEvent(new CustomEvent('leader-name-changed'));
        window.dispatchEvent(new CustomEvent('leader-phone-changed'));
        window.dispatchEvent(new CustomEvent('group-id-changed'));
        window.dispatchEvent(new CustomEvent('fund-targets-changed'));
      } else if (!error && (!data || data.length === 0)) {
        if (!adminUid) {
          resetToDefaultConfig();
        } else {
          // Keep welcome_setup_completed as 'true' so onboarding doesn't pop up
          localStorage.setItem('welcome_setup_completed', 'true');
          
          // Clear TDP configuration keys in localStorage
          localStorage.removeItem('tdp_name');
          localStorage.removeItem('leader_name');
          localStorage.removeItem('leader_phone');
          localStorage.removeItem('group_id');
          localStorage.removeItem('logo_url');
          localStorage.removeItem('support_name');
          localStorage.removeItem('support_phone');
          
          // Set UI states to blank/default
          setTdpName('Tổ dân phố mới');
          setLeaderName('Chưa thiết lập');
          setLeaderPhone('');
          setGroupId('');
          setLogoUrl('');
          setSupportName('');
          setSupportPhone('');
          
          // Sync settings form inputs
          setTdpNameInput('');
          setWardNameInput(localStorage.getItem('ward_name') || 'Phường');
          setLeaderNameInput('');
          setLeaderPhoneInput('');
          setGroupIdInput('');
          setLogoUrlInput('');
          setSupportNameInput('');
          setSupportPhoneInput('');
          
          window.dispatchEvent(new CustomEvent('tdp-name-changed'));
          window.dispatchEvent(new CustomEvent('leader-name-changed'));
          window.dispatchEvent(new CustomEvent('leader-phone-changed'));
          window.dispatchEvent(new CustomEvent('group-id-changed'));
          window.dispatchEvent(new CustomEvent('fund-targets-changed'));
        }
      }

      // Đồng bộ toàn bộ cấu hình từ Supabase (quỹ, chữ ký, tổ tự quản)
      await (db as any).syncAppConfigsFromSupabase();
    } catch (e) {
      console.error('Failed to load system config from Supabase:', e);
    }
  };

  const loadUserProfile = async (userId: string) => {
    try {
      const profile = await db.getUserProfile(userId);
      if (profile) {
        // Auto-demote Nguyễn Kim Tuyến to ward_admin to satisfy database RLS query policies, but front-end will treat as super_admin
        if (profile.full_name === 'Nguyễn Kim Tuyến' && profile.role !== 'ward_admin' && supabase) {
          try {
            const { data, error } = await supabase.from('profiles').update({ role: 'ward_admin' }).eq('id', userId).select();
            if (!error && data && data.length > 0) {
              profile.role = 'ward_admin';
              console.log('[Auth] Nguyễn Kim Tuyến database role reset to ward_admin for RLS compatibility');
            }
          } catch (e) {
            console.error('[Auth] Failed to update profile role:', e);
          }
        }

        localStorage.setItem('supabase_user_id', userId);
        localStorage.setItem('user_role', profile.role);
        localStorage.setItem('user_ward_id', profile.ward_id || '');
        localStorage.setItem('user_tdp_name', profile.tdp_name || '');
        localStorage.setItem('user_full_name', profile.full_name || '');
        
        // Reset selected TDP on user profile load/switch
        localStorage.removeItem('selected_tdp_user_id');
        setSelectedTdpUserId('all');
        
        // Auto check profile structure and clean up seed data from Supabase
        await checkAndSeedUser(userId);

        if (profile.role === 'ward_admin' || profile.role === 'super_admin') {
          const currentRoleSaved = localStorage.getItem('current_role') || 'admin';
          if (localStorage.getItem(`role_verified_${currentRoleSaved}`) === 'true') {
            setUserRole(currentRoleSaved);
          } else {
            const isCurrentVerified = localStorage.getItem(`role_verified_${userRole}`) === 'true';
            if (!isCurrentVerified && userRole !== 'demo') {
              localStorage.setItem('current_role', 'demo');
              setUserRole('demo');
            }
          }
        } else if (profile.role === 'tdp_leader') {
          localStorage.setItem('tdp_name', profile.tdp_name || 'Tổ dân phố');
          const currentRoleSaved = localStorage.getItem('current_role') || 'to_truong';
          if (localStorage.getItem(`role_verified_${currentRoleSaved}`) === 'true') {
            setUserRole(currentRoleSaved);
          } else {
            const isCurrentVerified = localStorage.getItem(`role_verified_${userRole}`) === 'true';
            if (!isCurrentVerified && userRole !== 'demo') {
              localStorage.setItem('current_role', 'demo');
              setUserRole('demo');
            }
          }
        }

        // Check key expiration for non-highest admins
        if (supabase) {
          const isHighest = profile.role === 'super_admin' || (profile.role === 'ward_admin' && profile.full_name === 'Nguyễn Kim Tuyến');
          if (isHighest) {
            setIsLicenseExpired(false);
          } else {
            try {
              const { data: keyData, error: keyErr } = await supabase
                .from('registration_keys')
                .select('expires_at')
                .eq('used_by', userId)
                .maybeSingle();
              if (!keyErr && keyData && keyData.expires_at) {
                const isExpired = new Date(keyData.expires_at).getTime() < Date.now();
                setIsLicenseExpired(isExpired);
              } else {
                setIsLicenseExpired(false);
              }
            } catch (err) {
              console.error('Failed to check key expiration:', err);
              setIsLicenseExpired(false);
            }
          }
        }

        setShowKeyActivation(false);
      } else {
        setShowKeyActivation(true);
      }
    } catch (e) {
      console.error('Failed to load user profile:', e);
    }
  };

  const handleVerifyActivationKey = async () => {
    const cleanKey = activationKey.replace(/\s+/g, '').toUpperCase();
    if (!cleanKey) {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Vui lòng nhập mã kích hoạt.', type: 'warning' } }));
      return;
    }
    if (!activationName.trim()) {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Vui lòng nhập họ và tên của bạn.', type: 'warning' } }));
      return;
    }
    setActivationLoading(true);
    if (!supabase) {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Cơ sở dữ liệu chưa kết nối.', type: 'danger' } }));
      setActivationLoading(false);
      return;
    }
    try {
      const res = await db.validateRegistrationKey(cleanKey);
      if (!res.valid) {
        window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: res.message, type: 'danger' } }));
        setActivationLoading(false);
        return;
      }
      
      if (res.role === 'tdp_leader' && !activationTdpName.trim()) {
        window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Vui lòng nhập tên Tổ dân phố của bạn.', type: 'warning' } }));
        setActivationLoading(false);
        return;
      }
      
      const userId = session?.user?.id;
      if (!userId) throw new Error('Không tìm thấy ID người dùng.');
      
      // Check if profile exists already
      const { data: existingProfile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (existingProfile) {
        const { error } = await supabase
          .from('profiles')
          .update({
            ward_id: res.ward_id,
            role: res.role,
            tdp_name: res.role === 'tdp_leader' ? activationTdpName.trim() : 'Quản trị Phường',
            full_name: activationName.trim()
          })
          .eq('id', userId);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('profiles')
          .insert({
            id: userId,
            ward_id: res.ward_id,
            role: res.role,
            tdp_name: res.role === 'tdp_leader' ? activationTdpName.trim() : 'Quản trị Phường',
            full_name: activationName.trim()
          });
        if (error) throw error;
      }
      
      const { error: keyError } = await supabase
        .from('registration_keys')
        .update({ is_used: true, used_by: userId })
        .eq('key', cleanKey);
      if (keyError) throw keyError;
        
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Kích hoạt tài khoản thành công!', type: 'success' } }));
      setShowKeyActivation(false);
      await loadUserProfile(userId);
    } catch (err: any) {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: `Lỗi kích hoạt: ${err.message || err}`, type: 'danger' } }));
    } finally {
      setActivationLoading(false);
    }
  };

  const handleActivationCancel = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setShowKeyActivation(false);
    setIsLicenseExpired(false);
    setSession(null);
    localStorage.clear();
    resetToDefaultConfig();
  };

  // Cập nhật session và lắng nghe sự thay đổi Auth
  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      loadSystemConfig();
      if (session?.user) {
        loadUserProfile(session.user.id);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      if (session) {
        localStorage.removeItem('offline_mode');
        setOfflineMode(false);
        loadSystemConfig();
        loadUserProfile(session.user.id);
      }
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveryMode(true);
        setSettingsOpen(true);
        const ev = new CustomEvent('show-toast', { 
          detail: { message: 'Vui lòng thiết lập mật khẩu mới trong phần cấu hình!', type: 'info' } 
        });
        window.dispatchEvent(ev);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Lắng nghe thay đổi dữ liệu thời gian thực (Realtime Sync & Broadcast 0ms) giữa tất cả các máy tính ở mọi nơi
  useEffect(() => {
    if (!supabase) return;

    let toastTimer: ReturnType<typeof setTimeout> | null = null;
    let syncTimer: ReturnType<typeof setTimeout> | null = null;
    let lastPayload: any = null;

    const realtimeChannel = supabase.channel('global-db-realtime-sync', {
      config: { broadcast: { self: false } }
    });

    const triggerSyncToUI = (_sourceText: string, payload?: any) => {
      lastPayload = payload;
      // Dọn sạch cache cục bộ để thiết bị bắt buộc lấy dữ liệu mới nhất từ Supabase
      appCache.invalidatePrefixes(['ward_funds', 'household_funds', 'financial_records', 'households', 'residents']).catch(() => {});
      if (syncTimer) clearTimeout(syncTimer);
      syncTimer = setTimeout(() => {
        window.dispatchEvent(new CustomEvent('db-changed', { detail: { payload: lastPayload, fromRemote: true, force: true } }));
      }, 350);

      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        const actionText = payload?.eventType === 'INSERT' ? 'thêm mới' : payload?.eventType === 'DELETE' ? 'xóa' : 'cập nhật';
        window.dispatchEvent(new CustomEvent('show-toast', {
          detail: { message: `⚡ Dữ liệu vừa được ${actionText} từ máy khác! Đã tự động đồng bộ.`, type: 'info' }
        }));
      }, 600);
    };

    realtimeChannel
      .on(
        'postgres_changes',
        { event: '*', schema: 'public' },
        (payload) => {
          triggerSyncToUI('Postgres CDC', payload);
        }
      )
      .on(
        'broadcast',
        { event: 'app-db-changed' },
        (payload) => {
          triggerSyncToUI('Websocket Broadcast', payload?.payload || payload);
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log('[Realtime & Broadcast] Đã kết nối kênh đồng bộ 0ms giữa tất cả các máy thành công!');
        }
      });

    // Lắng nghe sự kiện sửa đổi từ máy hiện tại để lập tức phát sóng Websocket cho các máy khác ở mọi nơi
    const handleLocalDbChanged = (e: Event) => {
      const customEvt = e as CustomEvent;
      if (customEvt.detail?.fromRemote) return; // Bỏ qua nếu là sự kiện nhận từ máy khác để tránh lặp vô tận

      if (realtimeChannel) {
        realtimeChannel.send({
          type: 'broadcast',
          event: 'app-db-changed',
          payload: customEvt.detail || { timestamp: Date.now() }
        }).catch(() => {});
      }
    };

    window.addEventListener('db-changed', handleLocalDbChanged);

    // Tự động kiểm tra và đồng bộ dữ liệu mới nhất ngay khi người dùng quay lại cửa sổ/tab trình duyệt hoặc mở khóa điện thoại
    const handleWindowFocus = () => {
      appCache.invalidatePrefixes(['ward_funds', 'household_funds']).catch(() => {});
      window.dispatchEvent(new CustomEvent('db-changed', { detail: { fromRemote: true, force: true } }));
    };
    window.addEventListener('focus', handleWindowFocus);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleWindowFocus();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (syncTimer) clearTimeout(syncTimer);
      if (toastTimer) clearTimeout(toastTimer);
      window.removeEventListener('db-changed', handleLocalDbChanged);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (supabase) {
        supabase.removeChannel(realtimeChannel);
      }
    };
  }, []);

  // Lắng nghe trạng thái đăng nhập để tự động kích hoạt bộ thiết lập Onboarding
  useEffect(() => {
    if (session && localStorage.getItem('welcome_setup_completed') !== 'true') {
      const timer = setTimeout(() => {
        // Kiểm tra lại localStorage khi hết thời gian chờ để tránh xung đột với tiến trình loadSystemConfig bất đồng bộ
        if (localStorage.getItem('welcome_setup_completed') !== 'true') {
          setShowOnboarding(true);
        }
      }, 1500);
      return () => clearTimeout(timer);
    } else {
      setShowOnboarding(false);
    }
  }, [session]);

  // Lắng nghe tham số URL để chuyển sang chế độ Bà con (Guest Mode) của tổ cụ thể
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tenant = params.get('t');
    if (tenant) {
      localStorage.setItem('guest_tenant_id', tenant);
      localStorage.setItem('guest_mode', 'true');
      localStorage.removeItem('offline_mode');
      setGuestMode(true);
      setOfflineMode(false);
      
      // Tự động truy vấn ward_id của Tổ này để đồng bộ công văn Phường
      db.getUserProfile(tenant).then(profile => {
        if (profile && profile.ward_id) {
          localStorage.setItem('guest_ward_id', profile.ward_id);
          localStorage.setItem('guest_tdp_name', profile.tdp_name || '');
          window.dispatchEvent(new CustomEvent('db-changed'));
        }
      });
    }
  }, []);

  useEffect(() => {
    const handleToast = (e: Event) => {
      const customEvent = e as CustomEvent;
      setToast({
        message: customEvent.detail.message,
        type: customEvent.detail.type || 'info'
      });
    };
    window.addEventListener('show-toast', handleToast);
    return () => window.removeEventListener('show-toast', handleToast);
  }, []);

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => {
        setToast(null);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const loadNotifications = async () => {
    try {
      const complaints = await db.getComplaints();
      const security = await db.getSecurityLogs();
      const env = await db.getEnvironmentLogs();

      const list: any[] = [];
      complaints.filter(c => c.status === 'pending').forEach(c => {
        list.push({
          id: `c-${c.id}`,
          type: 'complaints',
          text: `Kiến nghị chưa xử lý: "${c.content.slice(0, 30)}..." từ ${c.resident_name}`,
          time: new Date(c.created_at || c.date).toLocaleDateString('vi-VN')
        });
      });

      security.filter(s => s.type === 'alert').forEach(s => {
        list.push({
          id: `s-${s.id}`,
          type: 'security',
          text: `An ninh: ${s.title}`,
          time: new Date(s.date).toLocaleDateString('vi-VN')
        });
      });

      env.filter(e => e.status !== 'ok').forEach(e => {
        list.push({
          id: `e-${e.id}`,
          type: 'environment',
          text: `Môi trường: ${e.area} cần dọn dẹp vệ sinh`,
          time: new Date(e.last_cleaned).toLocaleDateString('vi-VN')
        });
      });

      setNotifList(list);
    } catch (e) {
      console.error(e);
    }
  };

  const loadPendingCountAndAlerts = async () => {
    try {
      const list = await db.getComplaints();
      setPendingCount(list.filter(c => c.status === 'pending').length);
      
      const [resList, hhList, pmList] = await Promise.all([
        db.getResidents(),
        db.getHouseholds(),
        partyDb.getPartyMembers()
      ]);
      setResidentCount(resList.filter((r: any) => r.status !== 'deceased' && r.status !== 'moved_out' && (r.relationship_with_head || '').trim().toLowerCase() !== 'thành viên chuyển đi').length);
      setHouseholdCount(hhList.filter((h: any) => h.status !== 'moved_out').length);
      setTemporaryResidentCount(resList.filter((r: any) => r.status === 'temporary_resident' || r.status === 'temporary_absent').length);
      setPartyMemberCount(pmList.length);
      
      await loadNotifications();
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    let debounceTimer: any = null;
    const handleDbChanged = () => {
      if (session || isOfflineMode || isGuestMode) {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          loadPendingCountAndAlerts();
        }, 400);
      }
    };

    if (session || isOfflineMode || isGuestMode) {
      loadPendingCountAndAlerts();
    }

    window.addEventListener('db-changed', handleDbChanged);
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      window.removeEventListener('db-changed', handleDbChanged);
    };
  }, [session, isOfflineMode, isGuestMode]);

  useEffect(() => {
    const handleMissingTables = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail) {
        setMissingTables(customEvent.detail);
      } else {
        try {
          const list = JSON.parse(localStorage.getItem('detected_missing_tables') || '[]');
          setMissingTables(list);
        } catch {
          setMissingTables([]);
        }
      }
    };
    window.addEventListener('missing-tables-updated', handleMissingTables);
    return () => window.removeEventListener('missing-tables-updated', handleMissingTables);
  }, []);

  useEffect(() => {
    const handleDbChanged = () => {
      loadSystemConfig();
    };
    window.dispatchEvent(new CustomEvent('storage')); // trigger update
    window.addEventListener('db-changed', handleDbChanged);
    return () => window.removeEventListener('db-changed', handleDbChanged);
  }, []);

  useEffect(() => {
    const handleChangeTab = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail) {
        setActiveTab(customEvent.detail);
        setMobileShowLauncher(false);
      }
    };
    window.addEventListener('change-tab', handleChangeTab);
    return () => window.removeEventListener('change-tab', handleChangeTab);
  }, []);

  // Lắng nghe thay đổi kích thước cửa sổ để tự động đóng/mở sidebar
  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth <= 768;
      setIsMobileViewport(mobile);
      if (!mobile) {
        setSidebarOpen(true);
      } else {
        setSidebarOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Search effect
  useEffect(() => {
    const performSearch = async () => {
      if (!globalQuery.trim()) {
        setSearchResults([]);
        return;
      }
      try {
        const query = globalQuery.toLowerCase();
        const [residents, households] = await Promise.all([
          db.getResidents(),
          db.getHouseholds()
        ]);

        const results: any[] = [];

        residents.forEach(r => {
          if (
            r.full_name.toLowerCase().includes(query) ||
            (r.cccd && r.cccd.includes(query)) ||
            (r.phone && r.phone.includes(query))
          ) {
            const hh = households.find(h => h.id === r.household_id);
            let hhInfo = '';
            if (hh) {
              const head = residents.find(res => res.id === hh.head_of_household_id);
              const headName = head ? head.full_name : 'Chưa rõ chủ hộ';
              hhInfo = ` | Hộ: ${headName} (${hh.address})`;
            }
            results.push({
              id: r.id,
              type: 'resident',
              name: r.full_name,
              detail: `Nhân khẩu${hhInfo} - CCCD: ${r.cccd || 'Chưa cấp'} - SĐT: ${r.phone || 'Không có'}`
            });
          }
        });

        households.forEach(h => {
          const head = residents.find(r => r.id === h.head_of_household_id);
          const headName = head ? head.full_name : 'Chưa rõ chủ hộ';
          if (
            h.address.toLowerCase().includes(query) ||
            h.household_number.toLowerCase().includes(query) ||
            headName.toLowerCase().includes(query)
          ) {
            results.push({
              id: h.id,
              type: 'household',
              name: `Hộ ông/bà ${headName}`,
              detail: `Hộ khẩu: ${h.household_number} - Đ/C: ${h.address}`
            });
          }
        });

        setSearchResults(results.slice(0, 8));
      } catch (e) {
        console.error('Search error:', e);
      }
    };

    const timer = setTimeout(performSearch, 200);
    return () => clearTimeout(timer);
  }, [globalQuery]);

  const handleSearchResultClick = (result: any) => {
    setGlobalQuery('');
    setSearchResults([]);
    setSearchFocused(false);
    if (result.type === 'resident') {
      setActiveTab('residents');
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('highlight-resident', { detail: result.id }));
      }, 100);
    } else if (result.type === 'household') {
      setActiveTab('households');
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('highlight-household', { detail: result.id }));
      }, 100);
    }
  };

  const handleCopyShareLink = () => {
    const link = `${window.location.origin}/?t=${session?.user?.id || ''}`;
    navigator.clipboard.writeText(link);
    const ev = new CustomEvent('show-toast', { 
      detail: { message: 'Đã sao chép đường dẫn chia sẻ cho Bà con!', type: 'success' } 
    });
    window.dispatchEvent(ev);
  };

  const handleCloseSqlModal = () => {
    setShowSqlPatchModal(false);
    try {
      const list = JSON.parse(localStorage.getItem('detected_missing_tables') || '[]');
      setMissingTables(list);
    } catch {
      setMissingTables([]);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      window.dispatchEvent(new CustomEvent('show-toast', {
        detail: { message: '❌ Kích thước ảnh quá lớn. Vui lòng chọn ảnh < 2MB', type: 'danger' }
      }));
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      if (base64) {
        setLogoUrlInput(base64);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddFundConfig = () => {
    setFundsConfig([...fundsConfig, { name: '', target: '0' }]);
  };

  const handleRemoveFundConfig = (index: number) => {
    setFundsConfig(fundsConfig.filter((_, i) => i !== index));
  };

  const handleFundConfigChange = (index: number, field: 'name' | 'target', value: string) => {
    const updated = [...fundsConfig];
    if (field === 'target') {
      updated[index][field] = formatInputNumber(value);
    } else {
      updated[index][field] = value;
    }
    setFundsConfig(updated);
  };

  const handleAddWardFundConfig = () => {
    setWardFundsConfig([...wardFundsConfig, { name: '', target: '0', scope: 'person', age_range: '' }]);
  };

  const handleRemoveWardFundConfig = (index: number) => {
    setWardFundsConfig(wardFundsConfig.filter((_, i) => i !== index));
  };

  const handleWardFundConfigChange = (index: number, field: 'name' | 'target' | 'scope' | 'age_range', value: string) => {
    const updated = [...wardFundsConfig];
    if (field === 'target') {
      updated[index][field] = formatInputNumber(value);
    } else {
      updated[index][field] = value as any;
    }
    setWardFundsConfig(updated);
  };

  const handleAddGroupConfig = () => {
    setGroupsConfig([...groupsConfig, '']);
  };

  const handleRemoveGroupConfig = (index: number) => {
    setGroupsConfig(groupsConfig.filter((_, i) => i !== index));
  };

  const handleGroupConfigChange = (index: number, value: string) => {
    const updated = [...groupsConfig];
    updated[index] = value;
    setGroupsConfig(updated);
  };

  const handleOpenSettings = () => {
    setSettingsTab('general');
    setTdpNameInput(tdpName);
    setWardNameInput(wardName);
    setWardFundPrefixInput(localStorage.getItem('ward_fund_prefix') ?? '');
    setLeaderNameInput(leaderName);
    setLeaderPhoneInput(leaderPhone);
    setGroupIdInput(groupId);
    setLogoUrlInput(logoUrl);
    setSupportNameInput(supportName);
    setSupportPhoneInput(supportPhone);
    const currentFunds = db.getFundList();
    setFundsConfig(currentFunds.map(f => ({
      name: f.name,
      target: formatInputNumber(f.target.toString())
    })));
    const currentWardFunds = (db as any).getWardFundList();
    setWardFundsConfig(currentWardFunds.map((f: any) => ({
      name: f.name,
      target: formatInputNumber(f.target.toString()),
      scope: f.scope || (f.name.toLowerCase().includes('hộ gia đình') || f.name.toLowerCase().includes('chủ hộ') || f.name.toLowerCase().includes('người cao tuổi') || f.name.toLowerCase().includes('cao tuổi') ? 'household' : 'person'),
      age_range: f.age_range || ''
    })));
    setSbUrl(localStorage.getItem('supabase_url') || '');
    setSbKey(localStorage.getItem('supabase_anon_key') || '');
    setGuestPinInput(localStorage.getItem('guest_access_pin') || '1234');
    setRolePinAdminInput(localStorage.getItem('role_pin_admin') || '9999');
    setRolePinToTruongInput(localStorage.getItem('role_pin_to_truong') || '0000');
    setRolePinBiThuInput(localStorage.getItem('role_pin_bi_thu') || '1111');
    setRolePinMatTranInput(localStorage.getItem('role_pin_mat_tran') || '2222');
    setRolePinChungInput(localStorage.getItem('role_pin_chung') || '3333');
    setRolePinPhuNuInput(localStorage.getItem('role_pin_chi_hoi_phu_nu') || '4444');
    setRolePinKeToanInput(localStorage.getItem('role_pin_ke_toan') || '5555');
    setRolePinAnNinhInput(localStorage.getItem('role_pin_an_ninh') || '6666');
    setRolePinThuQuyInput(localStorage.getItem('role_pin_thu_quy') || '7777');
    setLatestAppVersionInput(localStorage.getItem('latest_app_version') || APP_VERSION);
    setShowLeaderFundStats(localStorage.getItem('show_leader_fund_stats') !== 'false');
    setGeminiKeyInput(localStorage.getItem('gemini_api_key') || '');
    setGeminiKeyStatus('');
    
    // Load groups configuration
    const savedGroups = localStorage.getItem('tdp_groups_config');
    setGroupsConfig(savedGroups ? JSON.parse(savedGroups) : ['Tổ Việt Trung', 'Tổ 4', 'Tổ 5', 'Tổ 6', 'Tổ 7', 'Tổ 8', 'Tổ 9']);

    // Load official signatures
    const savedSigs = localStorage.getItem('official_signatures');
    if (savedSigs) {
      try {
        const parsed = JSON.parse(savedSigs);
        setOfficialSignatures(prev => prev.map(def => {
          const found = parsed.find((p: any) => p.id === def.id);
          return found ? { ...def, ...found } : def;
        }));
      } catch {}
    }

    // Load payment QR configuration
    try {
      const savedQr = localStorage.getItem('payment_qr_config');
      if (savedQr) {
        const parsed = JSON.parse(savedQr);
        setQrBankBin(parsed.bankBin || '');
        setQrBankName(parsed.bankName || '');
        setQrAccountNumber(parsed.accountNumber || '');
        setQrAccountHolder(parsed.accountHolder || '');
        setQrTransferPrefix(parsed.transferContent || 'NOP QUY');
        setQrCustomUrl(parsed.customQrUrl || '');
      } else {
        setQrBankBin('');
        setQrBankName('');
        setQrAccountNumber('');
        setQrAccountHolder('');
        setQrTransferPrefix('NOP QUY');
        setQrCustomUrl('');
      }
    } catch {}

    const isSuper = localStorage.getItem('user_role') === 'super_admin' || (localStorage.getItem('user_role') === 'ward_admin' && localStorage.getItem('user_full_name') === 'Nguyễn Kim Tuyến');
    const isWardOrSuper = localStorage.getItem('user_role') === 'super_admin' || localStorage.getItem('user_role') === 'ward_admin';
    if (isWardOrSuper) {
      db.getAllTDPProfiles().then((profiles) => {
        setAllTdpProfiles(profiles);
        const initialTargets: Record<string, string> = {};
        profiles.forEach((p) => {
          initialTargets[p.id] = p.ward_id || '';
        });
        setTransferTargetWards(initialTargets);
      });
      loadWardsList();
    }

    setSettingsOpen(true);
  };

  // Handler upload chữ ký cho từng chức danh
  const handleSignatureUpload = (id: string, file: File) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Chữ ký tối đa 2MB!', type: 'warning' } }));
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const url = ev.target?.result as string;
      setOfficialSignatures(prev => prev.map(o => o.id === id ? { ...o, signatureUrl: url } : o));
    };
    reader.readAsDataURL(file);
  };

  // Handler cập nhật tên cán bộ
  const handleOfficialNameChange = (id: string, name: string) => {
    setOfficialSignatures(prev => prev.map(o => o.id === id ? { ...o, name } : o));
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    // Lưu tên TDP
    const newName = tdpNameInput.trim() || 'Tiến Quảng Giao';
    localStorage.setItem('tdp_name', newName);
    setTdpName(newName);
    // Thông báo cho các trang khác (Bảng điều khiển...) cập nhật tên ngay lập tức
    window.dispatchEvent(new CustomEvent('tdp-name-changed'));
    
    // Lưu tên Phường
    const newWardName = wardNameInput.trim() || 'Phường Nam Sầm Sơn';
    localStorage.setItem('ward_name', newWardName);
    setWardName(newWardName);

    // Lưu tiền tố hiển thị Quỹ Phường
    const newWardFundPrefix = wardFundPrefixInput.trim();
    localStorage.setItem('ward_fund_prefix', newWardFundPrefix);
    window.dispatchEvent(new CustomEvent('ward-fund-prefix-changed'));

    // Lưu tên Tổ trưởng
    const newLeaderName = leaderNameInput.trim() || 'Kim Tuyến';
    localStorage.setItem('leader_name', newLeaderName);
    setLeaderName(newLeaderName);
    window.dispatchEvent(new CustomEvent('leader-name-changed'));

    // Lưu số điện thoại Tổ trưởng
    const newLeaderPhone = leaderPhoneInput.trim() || '0912 083 018 - 0899 661 982';
    localStorage.setItem('leader_phone', newLeaderPhone);
    setLeaderPhone(newLeaderPhone);
    window.dispatchEvent(new CustomEvent('leader-phone-changed'));

    // Lưu group_id
    const newGroupId = groupIdInput.trim() || 'NAM_SAM_SON_01';
    localStorage.setItem('group_id', newGroupId);
    setGroupId(newGroupId);
    window.dispatchEvent(new CustomEvent('group-id-changed'));

    // Lưu người hỗ trợ (Sidebar)
    const newSupportName = supportNameInput.trim() || 'Kim Tuyến';
    const newSupportPhone = supportPhoneInput.trim() || '0912 083 018 - 0899661982';
    localStorage.setItem('support_name', newSupportName);
    localStorage.setItem('support_phone', newSupportPhone);
    setSupportName(newSupportName);
    setSupportPhone(newSupportPhone);

    // Lưu logo
    const newLogo = logoUrlInput.trim();
    localStorage.setItem('logo_url', newLogo);
    setLogoUrl(newLogo);
    setLogoError(false);

    // Kiểm tra tính hợp lệ của các loại quỹ
    const hasEmptyName = fundsConfig.some(f => !f.name.trim());
    if (hasEmptyName) {
      window.dispatchEvent(new CustomEvent('show-toast', { 
        detail: { message: `Tên các loại quỹ không được bỏ trống!`, type: 'warning' } 
      }));
      return;
    }
    const mappedFunds = fundsConfig.map(f => ({
      name: f.name.trim(),
      target: parseInt(f.target.replace(/\./g, '')) || 0
    }));
    await db.saveFundList(mappedFunds);
    window.dispatchEvent(new CustomEvent('fund-targets-changed'));

    // Kiểm tra tính hợp lệ của các loại quỹ nộp Phường
    const hasEmptyWardFundName = wardFundsConfig.some(f => !f.name.trim());
    if (hasEmptyWardFundName) {
      window.dispatchEvent(new CustomEvent('show-toast', { 
        detail: { message: `Tên các loại quỹ nộp Phường không được bỏ trống!`, type: 'warning' } 
      }));
      return;
    }
    const mappedWardFunds = wardFundsConfig.map(f => ({
      name: f.name.trim(),
      target: parseInt(f.target.replace(/\./g, '')) || 0,
      scope: f.scope || (f.name.toLowerCase().includes('hộ gia đình') || f.name.toLowerCase().includes('chủ hộ') || f.name.toLowerCase().includes('người cao tuổi') || f.name.toLowerCase().includes('cao tuổi') ? 'household' : 'person'),
      age_range: f.age_range ? f.age_range.trim() : ''
    }));
    await (db as any).saveWardFundList(mappedWardFunds);
    window.dispatchEvent(new CustomEvent('ward-fund-targets-changed'));

    // Xóa bộ nhớ đệm phiếu thu cũ để mọi phiếu thu tự động nhảy 100% theo Cài đặt mới
    Object.keys(localStorage).forEach(key => {
      if (key.startsWith('receipt_html_')) {
        localStorage.removeItem(key);
      }
    });

    // Save groups configuration
    const cleanedGroups = groupsConfig.map(g => g.trim()).filter(Boolean);
    if (cleanedGroups.length === 0) {
      window.dispatchEvent(new CustomEvent('show-toast', { 
        detail: { message: `Danh sách Cụm/Tổ không được bỏ trống!`, type: 'warning' } 
      }));
      return;
    }
    await (db as any).saveTdpGroupsConfig(cleanedGroups);
    window.dispatchEvent(new CustomEvent('tdp-groups-changed'));

    // Lưu chữ ký & tên cán bộ
    await (db as any).saveOfficialSignatures(officialSignatures);
    window.dispatchEvent(new CustomEvent('official-signatures-changed'));

    // Lưu cấu hình Tài khoản / Mã QR ngân hàng
    const qrConfigToSave: PaymentQrConfig = {
      bankBin: qrBankBin.trim(),
      bankName: qrBankName.trim(),
      accountNumber: qrAccountNumber.trim(),
      accountHolder: qrAccountHolder.trim().toUpperCase(),
      transferContent: qrTransferPrefix.trim() || 'NOP QUY',
      customQrUrl: qrCustomUrl.trim()
    };
    await (db as any).savePaymentQrConfig(qrConfigToSave);
    window.dispatchEvent(new CustomEvent('payment-qr-config-changed'));
    
    // Lưu phiên bản mới nhất
    const newVersion = latestAppVersionInput.trim() || APP_VERSION;
    localStorage.setItem('latest_app_version', newVersion);
    setLatestAppVersion(newVersion);

    // Lưu mã PIN truy cập cho Bà con
    const pinToSave = guestPinInput.trim() || '1234';
    const pinAdminToSave = rolePinAdminInput.trim() || '9999';
    const pinToTruongToSave = rolePinToTruongInput.trim() || '0000';
    const pinBiThuToSave = rolePinBiThuInput.trim() || '1111';
    const pinMatTranToSave = rolePinMatTranInput.trim() || '2222';
    const pinChungToSave = rolePinChungInput.trim() || '3333';
    const pinPhuNuToSave = rolePinPhuNuInput.trim() || '4444';
    const pinKeToanToSave = rolePinKeToanInput.trim() || '5555';
    const pinAnNinhToSave = rolePinAnNinhInput.trim() || '6666';
    const pinThuQuyToSave = rolePinThuQuyInput.trim() || '7777';
    try {
      await db.saveGuestPin(pinToSave);
      await (db as any).saveRolePin('admin', pinAdminToSave);
      await (db as any).saveRolePin('to_truong', pinToTruongToSave);
      await (db as any).saveRolePin('bi_thu', pinBiThuToSave);
      await (db as any).saveRolePin('mat_tran', pinMatTranToSave);
      await (db as any).saveRolePin('chung', pinChungToSave);
      await (db as any).saveRolePin('chi_hoi_phu_nu', pinPhuNuToSave);
      await (db as any).saveRolePin('ke_toan', pinKeToanToSave);
      await (db as any).saveRolePin('an_ninh', pinAnNinhToSave);
      await (db as any).saveRolePin('thu_quy', pinThuQuyToSave);


      window.dispatchEvent(new CustomEvent('show-toast', {
        detail: { message: `✅ Cấu hình và mã PIN phân quyền đã đồng bộ lên Database!`, type: 'success' }
      }));
    } catch (err: any) {
      window.dispatchEvent(new CustomEvent('show-toast', {
        detail: { message: `❌ Lỗi lưu PIN: ${(err as Error).message || err}`, type: 'danger' }
      }));
    }


    // Lưu cấu hình hiển thị thống kê Quỹ cho Tổ trưởng
    const newShowLeaderStats = showLeaderFundStats ? 'true' : 'false';
    localStorage.setItem('show_leader_fund_stats', newShowLeaderStats);
    window.dispatchEvent(new CustomEvent('leader-stats-visibility-changed', { detail: showLeaderFundStats }));

    // Tự động lưu và đồng bộ Google Gemini API Key
    const cleanGeminiKey = geminiKeyInput.trim();
    setGeminiApiKey(cleanGeminiKey);

    // Đồng bộ các cấu hình khác lên bảng app_config của Supabase
    if (supabase) {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const uId = session?.user?.id || (await (db as any).getSessionUserId());
        if (uId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uId)) {
          const configItems: { user_id: string; key: string; value: string }[] = [
            { user_id: uId, key: 'tdp_name', value: newName },
            { user_id: uId, key: 'ward_name', value: newWardName },
            { user_id: uId, key: 'leader_name', value: newLeaderName },
            { user_id: uId, key: 'leader_phone', value: newLeaderPhone },
            { user_id: uId, key: 'group_id', value: newGroupId },
            { user_id: uId, key: 'support_name', value: newSupportName },
            { user_id: uId, key: 'support_phone', value: newSupportPhone },
            { user_id: uId, key: 'logo_url', value: newLogo },
            { user_id: uId, key: 'fund_list', value: JSON.stringify(mappedFunds) },
            { user_id: uId, key: 'ward_fund_list', value: JSON.stringify(mappedWardFunds) },
            { user_id: uId, key: 'latest_app_version', value: newVersion },
            { user_id: uId, key: 'show_leader_fund_stats', value: newShowLeaderStats }
          ];
          await supabase.from('app_config').upsert(configItems);

          // Cập nhật trường tdp_name trong bảng profiles nếu là Tổ trưởng để tránh bị ghi đè khi reload
          const currentUserRole = localStorage.getItem('user_role');
          if (currentUserRole === 'tdp_leader') {
            await supabase.from('profiles').update({ tdp_name: newName }).eq('id', uId);
            localStorage.setItem('user_tdp_name', newName);
          }
        }
      } catch (err) {
        console.error('Failed to sync config settings to Supabase:', err);
      }
    }

    // Lưu Supabase config
    localStorage.setItem('supabase_url', sbUrl.trim());
    localStorage.setItem('supabase_anon_key', sbKey.trim());
    refreshSupabaseClient();
    setSettingsOpen(false);
    
    const ev = new CustomEvent('show-toast', { 
      detail: { message: `Đã lưu cấu hình địa bàn!`, type: 'success' } 
    });
    window.dispatchEvent(ev);
    // Chỉ reload nếu có thay đổi Supabase
    if (sbUrl.trim() || sbKey.trim()) {
      setTimeout(() => {
        window.location.reload();
      }, 1500);
    }
  };

  const handleOnboardingComplete = async (tdpNameVal: string, adminPinVal: string) => {
    try {
      // 1. Lưu tên TDP
      localStorage.setItem('tdp_name', tdpNameVal);
      setTdpName(tdpNameVal);
      setTdpNameInput(tdpNameVal);
      
      if (supabase && session) {
        const uId = session.user.id;
        const configItems = [
          { user_id: uId, key: 'tdp_name', value: tdpNameVal },
          { user_id: uId, key: 'welcome_setup_completed', value: 'true' }
        ];
        await supabase.from('app_config').upsert(configItems);
      }
      
      // 2. Lưu mã PIN Quản trị mới
      localStorage.setItem('role_pin_admin', adminPinVal);
      setRolePinAdminInput(adminPinVal);
      if (supabase && session) {
        await (db as any).saveRolePin('admin', adminPinVal);
      }

      // 3. Tự động chuyển vai trò sang admin (được xác thực trực tiếp trên thiết bị này)
      localStorage.setItem('current_role', 'admin');
      localStorage.setItem('role_verified_admin', 'true');
      setUserRole('admin');
      
      // Phát tín hiệu sự kiện cập nhật trên toàn hệ thống
      window.dispatchEvent(new CustomEvent('tdp-name-changed'));
      window.dispatchEvent(new CustomEvent('role-changed', { detail: 'admin' }));

      // 4. Đánh dấu đã hoàn thành onboarding
      localStorage.setItem('welcome_setup_completed', 'true');
      setShowOnboarding(false);
      
      const ev = new CustomEvent('show-toast', { 
        detail: { message: `🎉 Chào mừng! Thiết lập  ${tdpNameVal} và mật khẩu Quản trị thành công!`, type: 'success' } 
      });
      window.dispatchEvent(ev);
    } catch (e: any) {
      console.error(e);
      const ev = new CustomEvent('show-toast', { 
        detail: { message: `❌ Lỗi thiết lập: ${e.message || e}`, type: 'danger' } 
      });
      window.dispatchEvent(ev);
    }
  };

  const handleOnboardingSkip = async () => {
    localStorage.setItem('welcome_setup_completed', 'true');
    setShowOnboarding(false);
    if (supabase && session) {
      try {
        const uId = session.user.id;
        await supabase.from('app_config').upsert([
          { user_id: uId, key: 'welcome_setup_completed', value: 'true' }
        ]);
      } catch (err) {
        console.error('Failed to save onboarding skip to Supabase:', err);
      }
    }
    const ev = new CustomEvent('show-toast', { 
      detail: { message: `ℹ️ Bỏ qua thiết lập. Bạn có thể thay đổi các mục này trong phần Cài đặt sau.`, type: 'info' } 
    });
    window.dispatchEvent(ev);
  };

  const handleChangePassword = async () => {
    if (!newPassword.trim()) {
      const ev = new CustomEvent('show-toast', { 
        detail: { message: 'Vui lòng nhập mật khẩu mới!', type: 'warning' } 
      });
      window.dispatchEvent(ev);
      return;
    }
    if (newPassword.length < 6) {
      const ev = new CustomEvent('show-toast', { 
        detail: { message: 'Mật khẩu phải chứa ít nhất 6 ký tự!', type: 'warning' } 
      });
      window.dispatchEvent(ev);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      const ev = new CustomEvent('show-toast', { 
        detail: { message: 'Mật khẩu xác nhận không khớp!', type: 'warning' } 
      });
      window.dispatchEvent(ev);
      return;
    }

    setPasswordLoading(true);
    try {
      if (!supabase) throw new Error('Supabase client chưa được cấu hình.');
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      
      const ev = new CustomEvent('show-toast', { 
        detail: { message: 'Đổi mật khẩu tài khoản thành công!', type: 'success' } 
      });
      window.dispatchEvent(ev);
      setNewPassword('');
      setConfirmNewPassword('');
      setIsRecoveryMode(false);
      
      // Clear hash recovery tokens if any
      if (window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    } catch (err: any) {
      const ev = new CustomEvent('show-toast', { 
        detail: { message: `Lỗi đổi mật khẩu: ${err.message || err}`, type: 'danger' } 
      });
      window.dispatchEvent(ev);
    } finally {
      setPasswordLoading(false);
    }
  };


  const handleClearDatabase = () => {
    if (window.confirm('Bạn có chắc chắn muốn xóa tất cả cấu hình địa bàn trong LocalStorage và đặt lại dữ liệu mẫu ban đầu không?')) {
      const confirmText = window.prompt('Vui lòng gõ chữ XOA (viết hoa, không dấu) vào ô bên dưới để xác nhận khôi phục dữ liệu mẫu:');
      if (confirmText === 'XOA') {
        localStorage.clear();
        const ev = new CustomEvent('show-toast', { 
          detail: { message: 'Đã khôi phục dữ liệu mẫu! Đang tải lại...', type: 'info' } 
        });
        window.dispatchEvent(ev);
        setTimeout(() => {
          window.location.reload();
        }, 1500);
      } else {
        const ev = new CustomEvent('show-toast', { 
          detail: { message: 'Đã hủy thao tác khôi phục dữ liệu mẫu.', type: 'info' } 
        });
        window.dispatchEvent(ev);
      }
    }
  };

  const handleDeleteAllTrigger = () => {
    if (localStorage.getItem('guest_mode') === 'true') {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Tài khoản của bạn không có quyền xóa toàn bộ dữ liệu!', type: 'warning' } }));
      return;
    }
    setDeleteConfirmInput('');
    setIsDeleteAllModalOpen(true);
  };

  const handleLogout = async () => {
    if (window.confirm('Bạn muốn đăng xuất và đặt lại phiên làm việc? Cấu hình Supabase sẽ được giữ nguyên.')) {
      const ev = new CustomEvent('show-toast', { detail: { message: 'Đang đăng xuất...', type: 'info' } });
      window.dispatchEvent(ev);
      
      resetToDefaultConfig();
      setIsLicenseExpired(false);
      
      localStorage.removeItem('offline_mode');
      localStorage.removeItem('guest_mode');
      localStorage.removeItem('guest_tenant_id');
      localStorage.removeItem('is_public_guest');
      localStorage.removeItem('selected_tdp_user_id');
      localStorage.removeItem('supabase_user_id');
      localStorage.removeItem('user_role');
      localStorage.removeItem('user_ward_id');
      localStorage.removeItem('user_tdp_name');
      localStorage.removeItem('user_full_name');
      setOfflineMode(false);
      setGuestMode(false);
      setSelectedTdpUserId('all');
      
      if (supabase) {
        try {
          await supabase.auth.signOut();
        } catch (err) {
          console.error('Lỗi khi đăng xuất Supabase:', err);
        }
      }
      setSession(null);
      
      setTimeout(() => {
        window.location.href = window.location.origin;
      }, 1000);
    }
  };

  const renderContent = () => {

    switch (activeTab) {
      case 'Bảng điều khiển':
        return <Dashboard />;
      case 'households':
        return <Households />;
      case 'residents':
        return <Residents viewMode="all" />;
      case 'residents-temp':
        return <Residents viewMode="temp" />;
      case 'residents-changes':
        return <Residents viewMode="changes" />;
      case 'policy':
        return <Policies />;
      case 'security':
        return <Security />;
      case 'healthcare':
        return <HealthCare />;
      case 'complaints':
        return <Complaints />;

      case 'environment':
        return <Environment />;
      case 'finance': {
        const currentActionRole = localStorage.getItem('current_role') || userRole;
        const HIDE_FINANCE_FOR_TO_TRUONG = false;
        if (HIDE_FINANCE_FOR_TO_TRUONG && (currentActionRole === 'to_truong' || userRole === 'to_truong')) {
          return (
            <div className="card" style={{ padding: '32px', textAlign: 'center', marginTop: '20px' }}>
              <div style={{ fontSize: '3rem', marginBottom: '12px' }}>🔒</div>
              <h3 style={{ color: '#ef4444', marginBottom: '8px' }}>Quyền truy cập bị hạn chế</h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', lineHeight: '1.6' }}>
                Tính năng <strong>Thu chi TDP</strong> đang tạm ẩn đối với vai trò Tổ trưởng dân phố.
              </p>
            </div>
          );
        }
        const isAdminOrToTruong = currentActionRole === 'to_truong' || currentActionRole === 'admin' || userRole === 'to_truong' || userRole === 'admin' || userRole === 'super_admin' || userRole === 'ward_admin';
        if (!isAdminOrToTruong) {
          return (
            <div className="card" style={{ padding: '32px', textAlign: 'center', marginTop: '20px' }}>
              <div style={{ fontSize: '3rem', marginBottom: '12px' }}>🔒</div>
              <h3 style={{ color: '#ef4444', marginBottom: '8px' }}>Quyền truy cập bị hạn chế</h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', lineHeight: '1.6' }}>
                Chỉ có <strong>Tổ trưởng dân phố</strong> và <strong>Quản trị hệ thống (Admin)</strong> mới được phép truy cập Thu chi TDP.<br />
                Tất cả các vai trò khác không có quyền truy cập phần này.
              </p>
            </div>
          );
        }
        return <Finance />;
      }
      case 'sponsors': {
        const currentActionRole = localStorage.getItem('current_role') || userRole;
        const HIDE_FINANCE_FOR_TO_TRUONG = false;
        if (HIDE_FINANCE_FOR_TO_TRUONG && (currentActionRole === 'to_truong' || userRole === 'to_truong')) {
          return (
            <div className="card" style={{ padding: '32px', textAlign: 'center', marginTop: '20px' }}>
              <div style={{ fontSize: '3rem', marginBottom: '12px' }}>🔒</div>
              <h3 style={{ color: '#ef4444', marginBottom: '8px' }}>Quyền truy cập bị hạn chế</h3>
              <p style={{ color: 'var(--text-muted)' }}>
                Tính năng đang tạm ẩn đối với vai trò Tổ trưởng dân phố.
              </p>
            </div>
          );
        }
        const isAdminOrToTruong = currentActionRole === 'to_truong' || currentActionRole === 'admin' || userRole === 'to_truong' || userRole === 'admin' || userRole === 'super_admin' || userRole === 'ward_admin';
        if (!isAdminOrToTruong) {
          return (
            <div className="card" style={{ padding: '32px', textAlign: 'center', marginTop: '20px' }}>
              <div style={{ fontSize: '3rem', marginBottom: '12px' }}>🔒</div>
              <h3 style={{ color: '#ef4444', marginBottom: '8px' }}>Quyền truy cập bị hạn chế</h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', lineHeight: '1.6' }}>
                Chỉ có <strong>Tổ trưởng dân phố</strong> và <strong>Quản trị hệ thống (Admin)</strong> mới được phép truy cập.<br />
                Tất cả các vai trò khác không có quyền truy cập phần này.
              </p>
            </div>
          );
        }
        return <Sponsors />;
      }
      case 'ward-funds':
        if (userRole === 'demo' || userRole === 'trang_chu') {
          return (
            <div className="card" style={{ padding: '32px', textAlign: 'center', marginTop: '20px' }}>
              <div style={{ fontSize: '3rem', marginBottom: '12px' }}>🔒</div>
              <h3 style={{ color: '#ef4444', marginBottom: '8px' }}>Quyền truy cập bị hạn chế</h3>
              <p style={{ color: 'var(--text-muted)' }}>
                Vai trò <strong>Trang chủ</strong> không được phép xem thông tin Quản lý Quỹ Phường. Vui lòng chuyển sang vai trò thao tác phù hợp để xem.
              </p>
            </div>
          );
        }
        return <WardFunds />;
      case 'treasurer': {
        const currentActionRole = localStorage.getItem('current_role') || userRole;
        const isAuthorizedForTreasurer = currentActionRole === 'to_truong' || currentActionRole === 'admin' || currentActionRole === 'thu_quy' || userRole === 'to_truong' || userRole === 'admin' || userRole === 'super_admin' || userRole === 'ward_admin';
        if (!isAuthorizedForTreasurer) {
          return (
            <div className="card" style={{ padding: '32px', textAlign: 'center', marginTop: '20px' }}>
              <div style={{ fontSize: '3rem', marginBottom: '12px' }}>🔒</div>
              <h3 style={{ color: '#ef4444', marginBottom: '8px' }}>Quyền truy cập bị hạn chế</h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', lineHeight: '1.6' }}>
                Chỉ có <strong>Thủ quỹ</strong>, <strong>Tổ trưởng dân phố</strong> và <strong>Quản trị hệ thống (Admin)</strong> mới được phép truy cập.<br />
                Tất cả các Chi hội đoàn thể không có quyền truy cập phần này.
              </p>
            </div>
          );
        }
        return <Treasurer />;
      }
      case 'party-cell':
        return <PartyCell />;
      case 'meetings':
        return <Meetings type="general" />;
      case 'meetings-party':
        return <Meetings type="party" />;
      case 'meetings-front':
        return <Meetings type="front" />;
      case 'meetings-minutes':
        return <MeetingMinutes />;
      case 'documents':
        return <Documents />;
      case 'ward-documents':
        return <WardDocuments />;
      case 'invitation-templates':
        return <InvitationTemplates />;
      case 'map':
        return <CitizenMap />;
      case 'ai-assistant':
        return <AIAssistant />;
      case 'admin-doc-editor':
        return <AdminDocEditorPage />;
      case 'regulations':
        return <Regulations />;
      case 'women-association':
        return <WomenAssociation />;
      case 'elderly':
        return <CCBElderly type="seniors" />;
      case 'ccb':
        return <CCBElderly type="veterans" />;
      case 'farmers-association':
        return <FarmersAssociation />;
      case 'youth-union':
        return <YouthUnion />;
      default:
        return (
          <div className="content-card">
            <div className="placeholder">
               <BrainCircuit size={48} className="pulse" />
               <h3>Tính năng đang phát triển</h3>
               <p>Chức năng {menuItems.find((i: any) => i.id === activeTab)?.label} sẽ sớm được hoàn thiện.</p>
            </div>
          </div>
        );
    }
  };

  const menuItems = [
    { id: 'Bảng điều khiển', icon: PieChart, label: 'Bảng điều khiển', group: 'Tổng quan' },
    { id: 'households', icon: Home, label: 'Hộ gia đình', group: 'Quản lý dân cư', badge: householdCount, badgeColor: '#22c55e' },
    { id: 'residents', icon: Users, label: 'Nhân khẩu', group: 'Quản lý dân cư', badge: residentCount, badgeColor: '#22c55e' },
    { id: 'map', icon: MapIcon, label: 'Bản đồ số dân cư', group: 'Quản lý dân cư' },
    { id: 'residents-temp', icon: MapPin, label: 'Tạm trú – Tạm vắng', group: 'Quản lý dân cư', badge: temporaryResidentCount, badgeColor: '#f97316' },
    { id: 'residents-changes', icon: TrendingUp, label: 'Biến động dân cư', group: 'Quản lý dân cư' },
    { id: 'policy', icon: Shield, label: 'Gia đình chính sách', group: 'Quản lý dân cư' },
    { id: 'security', icon: ShieldCheck, label: 'An ninh trật tự', group: 'Quản lý dân cư' },
    { id: 'healthcare', icon: Activity, label: 'Y tế & Sức khỏe', group: 'Quản lý dân cư' },

    { id: 'meetings', icon: Calendar, label: 'Tổ dân phố', group: 'Biên bản & Lịch họp' },
    { id: 'meetings-party', icon: Star, label: 'Chi bộ Đảng', group: 'Biên bản & Lịch họp' },
    { id: 'meetings-front', icon: Users, label: 'Ban CT Mặt trận', group: 'Biên bản & Lịch họp' },

    { id: 'party-cell', icon: Star, label: 'Chi bộ Đảng (Đảng viên)', group: 'Tổ chức - Đoàn thể', badge: partyMemberCount, badgeColor: '#ef4444' },
    { id: 'elderly', icon: UserCircle, label: 'Hội Người cao tuổi', group: 'Tổ chức - Đoàn thể' },
    { id: 'ccb', icon: Award, label: 'Hội Cựu chiến binh', group: 'Tổ chức - Đoàn thể' },
    { id: 'farmers-association', icon: Sprout, label: 'Hội Nông dân', group: 'Tổ chức - Đoàn thể' },
    { id: 'women-association', icon: Heart, label: 'Hội Phụ nữ', group: 'Tổ chức - Đoàn thể' },
    { id: 'youth-union', icon: Zap, label: 'Đoàn Thanh niên', group: 'Tổ chức - Đoàn thể' },
    { id: 'admin-doc-editor', icon: FileText, label: 'Soạn thảo VB (kimtuyenAI)', group: 'Điều hành' },
    { id: 'documents', icon: FileText, label: 'Văn bản - Nghị quyết', group: 'Điều hành' },
    { id: 'ward-documents', icon: FileText, label: 'Công văn của Phường', group: 'Điều hành' },
    { id: 'invitation-templates', icon: Mail, label: 'Mẫu giấy mời', group: 'Điều hành' },
    { id: 'regulations', icon: Check, label: 'Quy định & Nhiệm vụ', group: 'Điều hành' },
    { id: 'finance', icon: Wallet, label: 'Thu chi TDP', group: 'Tài chính' },
    { id: 'ward-funds', icon: Wallet, label: 'Quỹ nộp phường', group: 'Tài chính' },
    { id: 'sponsors', icon: HeartHandshake, label: 'Người dân / Mạnh thường quân', group: 'Tài chính' },
    { id: 'treasurer', icon: Landmark, label: 'Thủ quỹ', group: 'Tài chính' },
    { id: 'public-service', icon: Globe, label: 'Dịch vụ công', group: 'Tiện ích' },
    { id: 'complaints', icon: MessageSquare, label: 'Phản ánh kiến nghị', group: 'Tiện ích', badge: pendingCount, badgeColor: '#ef4444' },
    { id: 'ai-assistant', icon: BrainCircuit, label: 'Trợ lý AI', group: 'Tiện ích' },
    { id: 'settings', icon: Settings, label: 'Cài đặt', group: 'Tiện ích' },
  ].filter(item => {
    if (userRole === 'an_ninh') {
      return item.id === 'security' || item.id === 'public-service';
    }
    if (userRole === 'demo' || userRole === 'trang_chu') {
      if (item.id === 'finance' || item.id === 'ward-funds' || item.id === 'treasurer' || item.id === 'sponsors') {
        return false;
      }
    }
    if (isGuestMode) {
      return !['residents', 'residents-temp', 'residents-changes', 'meetings-party', 'meetings-front', 'party-cell', 'ai-assistant', 'ward-funds', 'treasurer', 'settings', 'sponsors'].includes(item.id);
    }
    if (item.id === 'finance' || item.id === 'sponsors') {
      const currentActionRole = localStorage.getItem('current_role') || userRole;
      const HIDE_FINANCE_FOR_TO_TRUONG = false;
      if (HIDE_FINANCE_FOR_TO_TRUONG && (currentActionRole === 'to_truong' || userRole === 'to_truong')) {
        return false;
      }
      const isAdminOrToTruong = currentActionRole === 'to_truong' || currentActionRole === 'admin' || userRole === 'to_truong' || userRole === 'admin' || userRole === 'super_admin' || userRole === 'ward_admin';
      return isAdminOrToTruong;
    }
    if (item.id === 'treasurer') {
      const currentActionRole = localStorage.getItem('current_role') || userRole;
      const isAuthorizedForTreasurer = currentActionRole === 'to_truong' || currentActionRole === 'admin' || currentActionRole === 'thu_quy' || userRole === 'to_truong' || userRole === 'admin' || userRole === 'super_admin' || userRole === 'ward_admin';
      return isAuthorizedForTreasurer;
    }
    if (item.id === 'settings') {
      return userRole === 'to_truong' || userRole === 'admin';
    }
    if (item.id === 'invitation-templates') {
      const isWardMode = (userRole === 'ward_admin' || userRole === 'super_admin') && selectedTdpUserId === 'all';
      return !isWardMode;
    }
    return true;
  });

  if (!session && !isOfflineMode && !isGuestMode) {
    return (
      <>
        {toast && (
          <div className={`toast-notification ${toast.type}`}>
            {toast.message}
          </div>
        )}
        <Login 
          onOfflineMode={() => {
            localStorage.setItem('offline_mode', 'true');
            if (!localStorage.getItem('user_role')) {
              localStorage.setItem('user_role', 'admin');
            }
            if (!localStorage.getItem('current_role')) {
              localStorage.setItem('current_role', 'admin');
            }
            setUserRole(localStorage.getItem('user_role') || 'admin');
            setOfflineMode(true);
            const ev = new CustomEvent('show-toast', { detail: { message: 'Đang chuyển sang chế độ ngoại tuyến...', type: 'info' } });
            window.dispatchEvent(ev);
          }} 
          onGuestMode={() => {
            localStorage.setItem('guest_mode', 'true');
            localStorage.setItem('is_public_guest', 'true');
            setGuestMode(true);
            const ev = new CustomEvent('show-toast', { detail: { message: 'Đang đăng nhập chế độ Đọc công khai...', type: 'info' } });
            window.dispatchEvent(ev);
          }}
        />
      </>
    );
  }

  if (showKeyActivation) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)',
        padding: '20px',
        fontFamily: 'system-ui, -apple-system, sans-serif'
      }}>
        {toast && (
          <div className={`toast-notification ${toast.type}`}>
            {toast.message}
          </div>
        )}
        <div style={{
          background: 'rgba(255, 255, 255, 0.95)',
          backdropFilter: 'blur(10px)',
          borderRadius: '24px',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.3), 0 10px 10px -5px rgba(0, 0, 0, 0.2)',
          padding: '40px',
          width: '100%',
          maxWidth: '460px',
          border: '1px solid rgba(255, 255, 255, 0.2)'
        }}>
          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <div style={{ 
              width: '60px', 
              height: '60px', 
              borderRadius: '16px', 
              backgroundColor: '#4f46e5', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              margin: '0 auto 16px auto',
              boxShadow: '0 8px 16px rgba(79, 70, 229, 0.3)'
            }}>
              <KeyRound size={28} color="white" />
            </div>
            <h2 style={{ fontSize: '1.5rem', fontWeight: '800', color: '#1e293b', margin: '0 0 8px 0' }}>Kích hoạt Bản quyền</h2>
            <p style={{ fontSize: '0.88rem', color: '#64748b', margin: 0, lineHeight: 1.5 }}>
              Chào mừng! Bạn đã đăng nhập lần đầu qua Google/OAuth. Vui lòng nhập mã kích hoạt được cấp từ Quản trị viên tối cao để kích hoạt tài khoản.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Mã kích hoạt */}
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '6px' }}>
                Mã kích hoạt bản quyền
              </label>
              <input
                type="text"
                placeholder="Ví dụ: REG-XXXX-XXXX-XXXX"
                value={activationKey}
                onChange={(e) => setActivationKey(e.target.value.toUpperCase())}
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  borderRadius: '12px',
                  border: '1.5px solid #cbd5e1',
                  fontSize: '0.9rem',
                  fontWeight: '600',
                  fontFamily: 'monospace',
                  transition: 'all 0.2s',
                  outline: 'none'
                }}
              />
            </div>

            {/* Họ và tên */}
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '6px' }}>
                Họ và tên người đăng ký
              </label>
              <input
                type="text"
                placeholder="Ví dụ: Nguyễn Kim Tuyến"
                value={activationName}
                onChange={(e) => setActivationName(e.target.value)}
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  borderRadius: '12px',
                  border: '1.5px solid #cbd5e1',
                  fontSize: '0.9rem',
                  transition: 'all 0.2s',
                  outline: 'none'
                }}
              />
            </div>

            {/* Tên Tổ dân phố */}
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '6px' }}>
                Tên Tổ dân phố quản lý (nếu có)
              </label>
              <input
                type="text"
                placeholder="Ví dụ: Tổ dân phố 1 (Bỏ trống nếu là Phường Admin)"
                value={activationTdpName}
                onChange={(e) => setActivationTdpName(e.target.value)}
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  borderRadius: '12px',
                  border: '1.5px solid #cbd5e1',
                  fontSize: '0.9rem',
                  transition: 'all 0.2s',
                  outline: 'none'
                }}
              />
            </div>

            {/* Nút hành động */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '12px' }}>
              <button
                type="button"
                onClick={handleVerifyActivationKey}
                disabled={activationLoading}
                style={{
                  width: '100%',
                  padding: '14px',
                  borderRadius: '12px',
                  backgroundColor: '#4f46e5',
                  color: 'white',
                  border: 'none',
                  fontSize: '0.95rem',
                  fontWeight: '600',
                  cursor: 'pointer',
                  boxShadow: '0 4px 6px -1px rgba(79, 70, 229, 0.2)',
                  transition: 'all 0.2s'
                }}
              >
                {activationLoading ? 'Đang kích hoạt...' : 'Kích hoạt tài khoản'}
              </button>

              <button
                type="button"
                onClick={handleActivationCancel}
                style={{
                  width: '100%',
                  padding: '14px',
                  borderRadius: '12px',
                  backgroundColor: 'transparent',
                  color: '#64748b',
                  border: '1.5px solid #e2e8f0',
                  fontSize: '0.95rem',
                  fontWeight: '600',
                  cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
              >
                Đăng xuất
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
  const isWardSettings = (localStorage.getItem('user_role') === 'ward_admin' || localStorage.getItem('user_role') === 'super_admin') && selectedTdpUserId === 'all';

  if (isLicenseExpired) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)',
        padding: '20px',
        fontFamily: 'system-ui, -apple-system, sans-serif'
      }}>
        <div style={{
          background: 'rgba(255, 255, 255, 0.95)',
          backdropFilter: 'blur(10px)',
          borderRadius: '24px',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.3), 0 10px 10px -5px rgba(0, 0, 0, 0.2)',
          padding: '40px',
          width: '100%',
          maxWidth: '500px',
          border: '1px solid rgba(255, 255, 255, 0.2)',
          textAlign: 'center'
        }}>
          <div style={{
            width: '70px',
            height: '70px',
            borderRadius: '50%',
            backgroundColor: '#fee2e2',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 24px auto',
            color: '#ef4444',
            boxShadow: '0 8px 20px rgba(239, 68, 68, 0.2)'
          }}>
            <svg width="36" height="36" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
            </svg>
          </div>
          <h2 style={{ color: '#1e293b', fontSize: '1.5rem', fontWeight: '800', marginBottom: '12px' }}>
            Tài khoản đã hết hạn sử dụng
          </h2>
          <p style={{ color: '#475569', fontSize: '0.95rem', lineHeight: '1.6', marginBottom: '28px' }}>
            Thời hạn sử dụng của mã kích hoạt liên kết với tài khoản này đã kết thúc. Vui lòng liên hệ với <strong>Quản trị viên tối cao (Ông Nguyễn Kim Tuyến)</strong> để gia hạn bản quyền và tiếp tục truy cập dữ liệu.
          </p>
          <div style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '16px',
            marginBottom: '28px',
            textAlign: 'left'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
              <span style={{ fontSize: '1.2rem' }}>📞</span>
              <span style={{ fontSize: '0.9rem', color: '#1e293b', fontWeight: '600' }}>Số điện thoại liên hệ:</span>
            </div>
            <div style={{ fontSize: '0.95rem', color: '#475569', paddingLeft: '28px', fontWeight: '700' }}>
              0912 083 018 – 0899 661 982
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            style={{
              width: '100%',
              padding: '12px',
              borderRadius: '12px',
              backgroundColor: '#3b82f6',
              color: 'white',
              border: 'none',
              fontSize: '0.95rem',
              fontWeight: '600',
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(59, 130, 246, 0.3)',
              transition: 'all 0.2s'
            }}
          >
            Đăng xuất tài khoản
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="layout-container">
      {toast && (
        <div className={`toast-notification ${toast.type}`}>
          {toast.message}
        </div>
      )}
      {docNotification && (
        <div style={{
          position: 'fixed',
          top: '20px',
          right: '20px',
          zIndex: 99999,
          background: 'white',
          borderLeft: '5px solid #3b82f6',
          boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1)',
          padding: '20px',
          borderRadius: '8px',
          width: '350px',
          animation: 'slideInRight 0.5s ease'
        }}>
          <h3 style={{ margin: '0 0 10px 0', color: '#1e293b', fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '1.2rem' }}>🔔</span> {docNotification.title}
          </h3>
          <p style={{ margin: 0, color: '#475569', fontSize: '0.95rem', lineHeight: '1.5' }}>
            {docNotification.message}
          </p>
          <button 
            onClick={() => handleMuteDocNotification(docNotification)}
            style={{ marginTop: '15px', background: '#f1f5f9', border: 'none', padding: '8px 15px', borderRadius: '5px', cursor: 'pointer', fontSize: '0.85rem', width: '100%', fontWeight: '600' }}
          >
            Đóng & Tắt âm
          </button>
        </div>
      )}
      {/* Sidebar Overlay for Mobile */}
      {isSidebarOpen && window.innerWidth <= 768 && (
        <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Sidebar */}
      <aside className={`sidebar ${isSidebarOpen ? 'open' : 'closed'}`}>
        <div className="sidebar-logo" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '20px 16px 16px', borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
          <div className="logo-icon" style={{ width: '44px', height: '44px', background: 'white', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 2px 8px rgba(0,0,0,0.2)' }}>
            {logoUrl && !logoError ? (
              <img 
                src={logoUrl} 
                alt="Logo" 
                style={{ width: '32px', height: '32px', objectFit: 'contain' }} 
                onError={() => setLogoError(true)}
              />
            ) : (
              <svg width="30" height="30" viewBox="0 0 30 30" fill="none">
                <rect width="30" height="30" rx="6" fill="#E3F2FD"/>
                <path d="M15 4L4 10v10l11 6 11-6V10L15 4z" fill="#1565C0" opacity="0.15"/>
                <path d="M15 4L4 10v10l11 6 11-6V10L15 4z" fill="none" stroke="#1565C0" stroke-width="1.5"/>
                <circle cx="15" cy="15" r="4" fill="#1565C0"/>
                <path d="M15 4v11M4 10l11 5M26 10l-11 5" stroke="#1565C0" stroke-width="1" opacity="0.5"/>
              </svg>
            )}
          </div>
          <div className="logo-text" style={{ color: 'white', display: 'flex', flexDirection: 'column' }}>
            <span className="app-name" style={{ fontSize: '13px', fontWeight: 700, letterSpacing: '0.3px', lineHeight: 1.2 }}>QL Thôn/Tổ dân phố</span>
            <span className="app-sub" style={{ fontSize: '10.5px', opacity: 0.75, marginTop: '2px' }}>{tdpName} – {wardName}</span>
          </div>
          {window.innerWidth <= 768 && (
            <button onClick={() => setSidebarOpen(false)} className="close-sidebar" style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '4px', marginLeft: 'auto' }}>
              <X size={24} />
            </button>
          )}
        </div>
        
        {/* Glassmorphic contact card for the software developer (Technical Support) */}
        <div className="sidebar-footer" style={{ padding: '8px 8px 0px 8px', borderTop: 'none' }}>
          <div className="support-box" style={{ background: 'rgba(255, 255, 255, 0.1)', borderRadius: '10px', padding: '10px 12px', display: 'flex', alignItems: 'center', gap: '10px', width: '100%' }}>
            <div className="s-icon" style={{ width: '30px', height: '30px', background: 'rgba(255, 255, 255, 0.2)', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg width="14" height="14" fill="none" stroke="white" viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 9.81 19.79 19.79 0 01.01 1.18 2 2 0 012 0h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.09 7.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 14.92z" stroke-width="2"/></svg>
            </div>
            <div className="s-text" style={{ color: 'white', textAlign: 'left' }}>
              <div className="s-label" style={{ fontSize: '9px', opacity: 0.7 }}>{supportName}</div>
              <div className="s-value" style={{ fontSize: '11px', fontWeight: 600, marginTop: '1px' }}>{supportPhone}</div>
            </div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {['Tổng quan', 'Quản lý dân cư', 'Biên bản & Lịch họp', 'Tổ chức - Đoàn thể', 'Điều hành', 'Tài chính', 'Tiện ích'].map(grpName => {
            const grpItems = menuItems.filter(item => item.group === grpName);
            if (grpItems.length === 0) return null;
            return (
              <div key={grpName} className="nav-group">
                <div className="nav-group-title">{grpName}</div>
                {grpItems.map(item => (
                  <NavItem 
                    key={item.id}
                    icon={item.icon}
                    label={item.label}
                    active={activeTab === item.id}
                    onClick={() => {
                      if (item.id === 'public-service') {
                        window.open(PUBLIC_SERVICE_PORTAL_URL, '_blank', 'noopener,noreferrer');
                        if (window.innerWidth <= 768) setSidebarOpen(false);
                      } else if (item.id === 'settings') {
                        handleOpenSettings();
                        if (window.innerWidth <= 768) setSidebarOpen(false);
                      } else {
                        setActiveTab(item.id);
                        setMobileShowLauncher(false);
                        if (window.innerWidth <= 768) setSidebarOpen(false);
                      }
                    }}
                    badge={item.badge}
                    badgeColor={item.badgeColor}
                  />
                ))}
              </div>
            );
          })}
        </nav>

        <div className="sidebar-footer" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {/* Role Switcher */}
          {!localStorage.getItem('is_public_guest') && (
            <div className="role-switcher-container" style={{
              padding: '0 0 10px 0',
              borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
              marginBottom: '4px',
              width: '100%'
            }}>
              <label style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: '700', textTransform: 'uppercase', display: 'block', marginBottom: '4px', letterSpacing: '0.5px' }}>Vai trò thao tác:</label>
              <select 
                value={userRole} 
                onChange={(e) => handleRoleChange(e.target.value)}
                style={{
                  width: '100%',
                  background: 'rgba(15, 23, 42, 0.6)',
                  border: '1px solid rgba(59, 130, 246, 0.3)',
                  color: '#f8fafc',
                  borderRadius: '6px',
                  padding: '6px 8px',
                  fontSize: '0.8rem',
                  fontWeight: '600',
                  outline: 'none',
                  cursor: 'pointer',
                  fontFamily: 'inherit'
                }}
              >
                <option value="demo">👁️ Trang chủ</option>
                <option value="admin">Quản trị hệ thống (Admin)</option>
                <option value="to_truong">Tổ trưởng dân phố</option>
                <option value="bi_thu">Bí thư Chi bộ</option>
                <option value="mat_tran">Trưởng ban Mặt trận</option>
                <option value="chi_hoi_phu_nu">Chi hội Phụ nữ</option>
                <option value="ke_toan">Kế toán</option>
                <option value="thu_quy">Thủ quỹ</option>
                <option value="chung">Cán bộ Chung</option>
                <option value="an_ninh">Dân quân / An ninh</option>
              </select>
            </div>
          )}

          <div className="user-profile" style={{ width: '100%', display: 'flex', alignItems: 'center' }}>
            {session?.user?.user_metadata?.avatar_url ? (
              <img 
                src={session.user.user_metadata.avatar_url} 
                alt="Avatar" 
                className="avatar-img" 
                style={{ width: '36px', height: '36px', borderRadius: '50%', objectFit: 'cover', border: '1.5px solid rgba(59, 130, 246, 0.5)', flexShrink: 0 }} 
              />
            ) : (
              <div className="avatar" style={{ flexShrink: 0 }}>
                {session?.user?.user_metadata?.full_name 
                  ? session.user.user_metadata.full_name.split(' ').pop()?.slice(0, 2).toUpperCase() 
                  : (session?.user?.email ? session.user.email.slice(0, 2).toUpperCase() : 'AD')}
              </div>
            )}
            <div className="user-info" style={{ overflow: 'hidden', flex: 1, marginLeft: '12px' }}>
              <span className="user-name" title={session?.user?.user_metadata?.full_name || session?.user?.email || 'Tổ trưởng'} style={{ textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap', display: 'block' }}>
                {session?.user?.user_metadata?.full_name || session?.user?.email?.split('@')[0] || 'Tổ trưởng'}
              </span>
              <span className="user-role" title={session?.user?.email || 'Ngoại tuyến'} style={{ textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap', display: 'block' }}>
                {isGuestMode ? 'Xem công khai' : userRole === 'demo' ? '👁️ Trang Chủ' : userRole === 'admin' ? 'Quản trị hệ thống' : userRole === 'to_truong' ? 'Tổ trưởng TDP' : userRole === 'bi_thu' ? 'Bí thư Chi bộ' : userRole === 'mat_tran' ? 'Trưởng ban Mặt trận' : userRole === 'chi_hoi_phu_nu' ? 'Chi hội Phụ nữ' : userRole === 'ke_toan' ? 'Kế toán' : userRole === 'thu_quy' ? 'Thủ quỹ' : userRole === 'an_ninh' ? 'Dân quân / An ninh' : 'Cán bộ Chung'}
              </span>
            </div>
            <button className="logout-btn" onClick={handleLogout} title="Đăng xuất" style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', padding: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-content">
        {isMobileViewport ? (
          <>
            {mobileShowLauncher ? (
              <MobileHomeLauncher
                tdpName={tdpName}
                wardName={wardName}
                logoUrl={logoUrl}
                displayUserName={
                  session?.user?.user_metadata?.full_name ||
                  localStorage.getItem('user_full_name') ||
                  leaderName ||
                  'Người dân'
                }
                weatherTemp={weatherTemp}
                currentDateTime={currentDateTime}
                menuItems={menuItems}
                notifList={notifList}
                householdCount={householdCount}
                residentCount={residentCount}
                onSelectItem={(itemId) => {
                  if (itemId === 'public-service') {
                    window.open(PUBLIC_SERVICE_PORTAL_URL, '_blank', 'noopener,noreferrer');
                  } else if (itemId === 'settings') {
                    handleOpenSettings();
                  } else {
                    setActiveTab(itemId);
                    setMobileShowLauncher(false);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                }}
              />
            ) : (
              <>
                <div className="ths-subpage-topbar">
                  <button
                    type="button"
                    className="ths-back-home-btn"
                    onClick={() => {
                      setMobileShowLauncher(true);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    <ChevronLeft size={17} />
                    <span>Trang chủ</span>
                  </button>
                  <div className="ths-subpage-title">
                    {activeTab === 'meetings-party'
                      ? 'Lịch họp và biên bản chi bộ'
                      : (menuItems.find(i => i.id === activeTab)?.label || activeTab)}
                  </div>
                  <button
                    type="button"
                    className="ths-subpage-menu-btn"
                    onClick={() => setSidebarOpen(true)}
                    title="Mở danh mục nhanh"
                  >
                    <Menu size={20} />
                  </button>
                </div>
                <section className="content-area ths-mobile-subpage-area" style={{ paddingBottom: '88px' }}>
                  {renderContent()}
                </section>
              </>
            )}

            <MobileBottomNav
              isHomeLauncherActive={mobileShowLauncher}
              userRole={userRole}
              isPublicGuest={!!localStorage.getItem('is_public_guest')}
              displayUserName={
                session?.user?.user_metadata?.full_name ||
                localStorage.getItem('user_full_name') ||
                session?.user?.email?.split('@')[0] ||
                leaderName ||
                'Tài khoản'
              }
              roleDisplayLabel={
                isGuestMode
                  ? 'Xem công khai'
                  : userRole === 'demo'
                    ? '👁️ Trang Chủ'
                    : userRole === 'admin'
                      ? 'Quản trị hệ thống'
                      : userRole === 'to_truong'
                        ? 'Tổ trưởng TDP'
                        : userRole === 'bi_thu'
                          ? 'Bí thư Chi bộ'
                          : userRole === 'mat_tran'
                            ? 'Trưởng ban Mặt trận'
                            : userRole === 'chi_hoi_phu_nu'
                              ? 'Chi hội Phụ nữ'
                              : userRole === 'ke_toan'
                                ? 'Kế toán'
                                : userRole === 'thu_quy'
                                  ? 'Thủ quỹ'
                                  : userRole === 'an_ninh'
                                    ? 'Dân quân / An ninh'
                                    : 'Cán bộ Chung'
              }
              notifList={notifList}
              canOpenSettings={(userRole === 'to_truong' || userRole === 'admin') && !isGuestMode}
              onGoHomeLauncher={() => {
                setMobileShowLauncher(true);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onChangeRole={(role) => handleRoleChange(role)}
              onOpenAiChat={() => {
                setZaloOpen(false);
                setAiChatOpen(v => !v);
              }}
              onSelectNotifTab={(tabId) => {
                setActiveTab(tabId);
                setMobileShowLauncher(false);
              }}
              onOpenSettings={handleOpenSettings}
              onLogout={handleLogout}
            />
          </>
        ) : (
        <>
        {/* Banner chạy chữ */}
        <div className="marquee-header">
          <div className="marquee-text">
            Ứng dụng được thiết kế và bảo trì bởi: Nguyễn Kim Tuyến TDP Quảng Giao - SĐT: 0912083018 / 0899661982.
          </div>
        </div>
        
        <header className="main-header">
          <div className="header-left">
            {!isSidebarOpen && (
              <button onClick={() => setSidebarOpen(true)} className="menu-toggle" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '4px', marginRight: '8px' }}>
                <Menu size={24} />
              </button>
            )}
            {activeTab === 'Bảng điều khiển' ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <h1 style={{ fontSize: '18px', fontWeight: '800', color: 'var(--text-primary)', margin: 0, whiteSpace: 'nowrap' }}>Bảng điều khiển</h1>
                {(localStorage.getItem('user_role') === 'ward_admin' || localStorage.getItem('user_role') === 'super_admin') && (
                  <select
                    value={selectedTdpUserId}
                    onChange={(e) => handleTdpSelect(e.target.value)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '12px',
                      border: '1.5px solid #bfdbfe',
                      background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
                      color: '#1e40af',
                      fontWeight: '600',
                      fontSize: '11.5px',
                      outline: 'none',
                      cursor: 'pointer',
                      marginLeft: '6px'
                    }}
                  >
                    <option value="all">🌐 Tất cả các Tổ (Tổng hợp Phường)</option>
                    {tdpList.map(t => (
                      <option key={t.id} value={t.id}>🏢 {t.tdp_name} ({t.full_name})</option>
                    ))}
                  </select>
                )}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  background: '#eff6ff',
                  border: '1.5px solid #bfdbfe',
                  borderRadius: '20px',
                  padding: '4px 12px',
                  fontSize: '11px',
                  fontWeight: '600',
                  color: '#1e40af',
                  whiteSpace: 'nowrap'
                }}>
                  📞 SĐT: Bí thư: Ông Tuấn: 0944597577 - TB CTMT: Ông Quyết: 1234567890
                </div>
              </div>
            ) : (
              <div className="breadcrumb-gov" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>Tổ dân phố</span>
                {(localStorage.getItem('user_role') === 'ward_admin' || localStorage.getItem('user_role') === 'super_admin') ? (
                  <select
                    value={selectedTdpUserId}
                    onChange={(e) => handleTdpSelect(e.target.value)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '12px',
                      border: '1.5px solid #bfdbfe',
                      background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
                      color: '#1e40af',
                      fontWeight: '600',
                      fontSize: '11.5px',
                      outline: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    <option value="all">🌐 Tất cả các Tổ (Tổng hợp Phường)</option>
                    {tdpList.map(t => (
                      <option key={t.id} value={t.id}>🏢 {t.tdp_name} ({t.full_name})</option>
                    ))}
                  </select>
                ) : (
                  <span className="current" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{tdpName}</span>
                )}
                <span className="sep">›</span>
                <span className="current" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{menuItems.find(i => i.id === activeTab)?.label}</span>
              </div>
            )}
          </div>

          <div className="header-right">
            {activeTab !== 'Bảng điều khiển' && (
              <>
                <div className="header-weather">
                  {weatherIcon === 'cloud' ? (
                    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" style={{ marginRight: '4px' }}><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/></svg>
                  ) : weatherIcon === 'cloud-sun' ? (
                    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" style={{ marginRight: '4px' }}><path d="M12 2v2M4.22 4.22l1.42 1.42M18.36 5.64l1.42-1.42M22 17a5 5 0 0 1-5 5H7a6 6 0 0 1-1.25-11.87A8 8 0 0 1 20 12c0 .34-.02.68-.07 1A5 5 0 0 1 22 17z"/></svg>
                  ) : weatherIcon === 'cloud-rain' || weatherIcon === 'cloud-drizzle' ? (
                    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" style={{ marginRight: '4px' }}><path d="M16 13a4 4 0 0 0-8 0a4 4 0 0 0-8 0v2a8 8 0 0 0 16 0zM8 19v3M12 19v3"/></svg>
                  ) : weatherIcon === 'cloud-lightning' ? (
                    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" style={{ marginRight: '4px' }}><path d="M19 16.9A5 5 0 0 0 18 7h-1.26a8 8 0 1 0-11.62 8.58M13 11l-4 6h6l-3 5"/></svg>
                  ) : (
                    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" style={{ marginRight: '4px' }}><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
                  )}
                  <span>{weatherTemp}°C – {weatherDesc}</span>
                </div>
                
                {(() => {
                  const { dayName, dateStr, timeStr } = formatVietnameseDateTime(currentDateTime);
                  return (
                    <div className="header-datetime">
                      <div className="date">{dayName}, {dateStr}</div>
                      <div className="time">{timeStr} ICT</div>
                    </div>
                  );
                })()}
              </>
            )}



            <div style={{ position: 'relative' }}>
              <button className="icon-btn" onClick={() => setNotifOpen(!isNotifOpen)} title="Cảnh báo">
                <Bell size={18} />
                {notifList.length > 0 && <span className="notif-dot"></span>}
              </button>
              {isNotifOpen && (
                <div className="notif-dropdown" style={{
                  position: 'absolute',
                  top: '100%',
                  right: 0,
                  width: '320px',
                  background: 'white',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  boxShadow: 'var(--shadow-md)',
                  zIndex: 1000,
                  padding: '12px'
                }}>
                  <div className="notif-dropdown-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', borderBottom: '1px solid var(--border)', paddingBottom: '6px' }}>
                    <h4 style={{ fontSize: '12px', margin: 0 }}>Cảnh báo & Kiến nghị ({notifList.length})</h4>
                    <button onClick={() => setNotifOpen(false)} style={{ color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}><X size={14} /></button>
                  </div>
                  <div className="notif-dropdown-body" style={{ maxHeight: '200px', overflowY: 'auto' }}>
                    {notifList.map(n => (
                      <div 
                        key={n.id} 
                        className="notif-dropdown-item" 
                        onClick={() => {
                          setActiveTab(n.type);
                          setNotifOpen(false);
                        }}
                        style={{
                          padding: '8px 0',
                          borderBottom: '1px solid var(--border)',
                          cursor: 'pointer',
                          textAlign: 'left'
                        }}
                      >
                        <div className="notif-text" style={{ fontSize: '11.5px', color: 'var(--text-primary)' }}>{n.text}</div>
                        <div className="notif-time" style={{ fontSize: '9px', color: 'var(--text-muted)', marginTop: '2px' }}>{n.time}</div>
                      </div>
                    ))}
                    {notifList.length === 0 && (
                      <div className="notif-empty" style={{ fontSize: '11px', color: 'var(--text-muted)', padding: '10px 0', textAlign: 'center' }}>Không có cảnh báo mới</div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {(userRole === 'to_truong' || userRole === 'admin') && !isGuestMode && (
              <button className="icon-btn" onClick={handleOpenSettings} title="Cấu hình hệ thống">
                <Settings size={18} />
              </button>
            )}
          </div>
        </header>

        <section className="content-area">
          {renderContent()}
        </section>
        </>
        )}
      </main>

      {/* Settings Modal */}
      {isSettingsOpen && (
        <div className="modal-overlay" style={{ zIndex: 1000 }}>
          <div className="modal-content medium">
            <div className="modal-header">
              <h2>⚙️ Cấu hình hệ thống</h2>
              <button className="close-btn" onClick={() => setSettingsOpen(false)}><X size={24} /></button>
            </div>
            <form onSubmit={handleSaveSettings} className="modal-form">

              {/* Navigation Tab Bar */}
              <div style={{ display: 'flex', borderBottom: '1px solid #e2e8f0', marginBottom: '16px', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setSettingsTab('general')}
                  style={{
                    padding: '8px 16px',
                    fontWeight: '600',
                    fontSize: '0.85rem',
                    border: 'none',
                    borderBottom: settingsTab === 'general' ? '3px solid var(--primary)' : '3px solid transparent',
                    background: 'none',
                    color: settingsTab === 'general' ? 'var(--primary)' : '#64748b',
                    cursor: 'pointer'
                  }}
                >
                  ⚙️ Cấu hình chung
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsTab('backup')}
                  style={{
                    padding: '8px 16px',
                    fontWeight: '600',
                    fontSize: '0.85rem',
                    border: 'none',
                    borderBottom: settingsTab === 'backup' ? '3px solid #059669' : '3px solid transparent',
                    background: 'none',
                    color: settingsTab === 'backup' ? '#059669' : '#64748b',
                    cursor: 'pointer'
                  }}
                >
                  💾 Sao lưu & Khôi phục
                </button>
                {canAccessKeysAndTransfer && (
                  <button
                    type="button"
                    onClick={() => setSettingsTab('keys')}
                    style={{
                      padding: '8px 16px',
                      fontWeight: '600',
                      fontSize: '0.85rem',
                      border: 'none',
                      borderBottom: settingsTab === 'keys' ? '3px solid #db2777' : '3px solid transparent',
                      background: 'none',
                      color: settingsTab === 'keys' ? '#db2777' : '#64748b',
                      cursor: 'pointer'
                    }}
                  >
                    {isHighestAdmin ? '🔑 Khóa & Điều chuyển Phường' : '🔑 Mã kích hoạt Tổ dân phố'}
                  </button>
                )}
              </div>

              {settingsTab === 'general' && (
                <>
                  {/* ─── Phần 1: Thông tin Tổ dân phố ─── */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(37,99,235,0.06), rgba(37,99,235,0.02))',
                border: '1.5px solid rgba(37,99,235,0.18)',
                borderRadius: '12px',
                padding: '16px 18px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px'
              }}>
                <div style={{ fontWeight: '700', fontSize: '0.8rem', color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '4px' }}>
                  🏘️ Thông tin địa bàn
                </div>
                <div className="form-group">
                  <label>{isWardSettings ? 'Tên Xã / Phường' : 'Tên Thôn / Tổ dân phố / Khu dân cư'}</label>
                  <input
                    type="text"
                    value={tdpNameInput}
                    onChange={(e) => setTdpNameInput(e.target.value)}
                    placeholder={isWardSettings ? 'Ví dụ: Phường Nam Sầm Sơn, Xã Quảng Giao...' : 'Ví dụ: Nam Sầm Sơn, Thôn 7...'}
                    maxLength={50}
                  />
                </div>
                <div className="form-group">
                  <label>{isWardSettings ? 'Tên Quận / Huyện / Thị xã' : 'Tên Phường / Xã'}</label>
                  <input
                    type="text"
                    value={wardNameInput}
                    onChange={(e) => setWardNameInput(e.target.value)}
                    placeholder={isWardSettings ? 'Ví dụ: Thành phố Sầm Sơn, Huyện Quảng Xương...' : 'Ví dụ: Phường Nam Sầm Sơn...'}
                    maxLength={50}
                  />
                </div>
                <div className="form-group">
                  <label>Tiền tố hiển thị Quỹ Phường (trên phiếu thu)</label>
                  <input
                    type="text"
                    value={wardFundPrefixInput}
                    onChange={(e) => setWardFundPrefixInput(e.target.value)}
                    placeholder="Ví dụ: [UBND Phường], [Phường], [UBND Xã]..."
                    maxLength={50}
                  />
                  <small style={{ color: '#64748b', display: 'block', marginTop: '2px', fontSize: '0.75rem' }}>
                    Tiền tố này sẽ đứng trước tên các khoản Quỹ Phường khi in phiếu (VD: {wardFundPrefixInput ? `${wardFundPrefixInput} ` : ''}Chăm sóc người cao tuổi). Để trống nếu không muốn hiển thị.
                  </small>
                </div>
                <div className="form-group">
                  <label>{isWardSettings ? 'Họ và tên Lãnh đạo / Cán bộ phụ trách' : 'Họ và tên Tổ trưởng'}</label>
                  <input
                    type="text"
                    value={leaderNameInput}
                    onChange={(e) => setLeaderNameInput(e.target.value)}
                    placeholder="Ví dụ: Nguyễn Kim Tuyến..."
                    maxLength={50}
                  />
                </div>
                <div className="form-group">
                  <label>{isWardSettings ? 'Số điện thoại liên hệ' : 'Số điện thoại Tổ trưởng'}</label>
                  <input
                    type="text"
                    value={leaderPhoneInput}
                    onChange={(e) => setLeaderPhoneInput(e.target.value)}
                    placeholder="Ví dụ: 0912 083 018..."
                    maxLength={150}
                  />
                </div>
                <div className="form-group">
                  <label>Mã định danh địa bàn (Group ID) *</label>
                  <input
                    type="text"
                    value={groupIdInput}
                    onChange={(e) => setGroupIdInput(e.target.value)}
                    placeholder="Ví dụ: NAM_SAM_SON_01..."
                    required
                    maxLength={30}
                  />
                </div>
                <div className="form-group">
                  <label>Tên người hỗ trợ (Sidebar)</label>
                  <input
                    type="text"
                    value={supportNameInput}
                    onChange={(e) => setSupportNameInput(e.target.value)}
                    placeholder="Ví dụ: Kim Tuyến"
                    maxLength={50}
                  />
                </div>
                <div className="form-group">
                  <label>SĐT người hỗ trợ (Sidebar)</label>
                  <input
                    type="text"
                    value={supportPhoneInput}
                    onChange={(e) => setSupportPhoneInput(e.target.value)}
                    placeholder="Ví dụ: 0912 083 018 - 0899661982"
                    maxLength={50}
                  />
                </div>
                <div className="form-group">
                  <label>Logo (URL hình ảnh hoặc Tải lên)</label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <input
                      type="text"
                      value={logoUrlInput.length > 200 ? "Ảnh đã được tải lên từ máy tính" : logoUrlInput}
                      onChange={(e) => setLogoUrlInput(e.target.value)}
                      placeholder="Nhập URL hoặc tải ảnh..."
                      style={{ flex: 1 }}
                      disabled={logoUrlInput.length > 200}
                    />
                    <label className="btn btn-primary" style={{ padding: '8px 16px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem' }}>
                      <Upload size={16} /> Tải ảnh
                      <input type="file" accept="image/png, image/jpeg, image/jpg, image/webp" onChange={handleLogoUpload} style={{ display: 'none' }} />
                    </label>
                    {logoUrlInput && (
                       <button type="button" className="btn btn-danger" onClick={() => setLogoUrlInput('')} style={{ padding: '8px 16px', fontSize: '0.85rem' }}>Xóa</button>
                    )}
                  </div>
                  <span style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '4px' }}>
                    * Tải ảnh lên (tối đa 2MB) hoặc để trống dùng biểu tượng mặc định.
                  </span>
                </div>
              </div>

              {/* ─── Phần 1b: Chỉ tiêu thu nộp các loại quỹ (Động) ─── */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(16,185,129,0.06), rgba(16,185,129,0.02))',
                border: '1.5px solid rgba(16,185,129,0.18)',
                borderRadius: '12px',
                padding: '16px 18px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                marginTop: '12px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <div style={{ fontWeight: '700', fontSize: '0.8rem', color: '#16a34a', textTransform: 'uppercase', letterSpacing: '0.8px' }}>
                    🎯 Danh mục Quỹ & Chỉ tiêu thu nộp (VNĐ/Hộ)
                  </div>
                  <button
                    type="button"
                    onClick={handleAddFundConfig}
                    className="btn btn-success"
                    style={{ padding: '4px 10px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '4px', height: 'fit-content' }}
                  >
                    <Plus size={14} /> Thêm Quỹ
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {fundsConfig.map((fund, idx) => (
                    <div key={idx} style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                      <input
                        type="text"
                        placeholder="Tên quỹ (Ví dụ: Quỹ Khuyến học)"
                        value={fund.name}
                        onChange={(e) => handleFundConfigChange(idx, 'name', e.target.value)}
                        style={{ flex: 3, padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.9rem' }}
                        required
                      />
                      <input
                        type="text"
                        placeholder="Chỉ tiêu (VND/Hộ)"
                        value={fund.target}
                        onChange={(e) => handleFundConfigChange(idx, 'target', e.target.value)}
                        style={{ flex: 1.5, minWidth: '110px', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border)', textAlign: 'right', fontSize: '0.9rem' }}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveFundConfig(idx)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#ef4444',
                          cursor: 'pointer',
                          padding: '6px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderRadius: '6px',
                          transition: 'all 0.2s'
                        }}
                        onMouseOver={(e) => { e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.1)'; }}
                        onMouseOut={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                        title="Xóa loại quỹ này"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                  {fundsConfig.length === 0 && (
                    <div style={{ textAlign: 'center', padding: '12px', color: 'var(--text-muted)', fontSize: '0.85rem', fontStyle: 'italic' }}>
                      Chưa cấu hình loại quỹ nào. Hãy bấm "Thêm Quỹ" để tạo mới.
                    </div>
                  )}
                </div>
              </div>

              {/* ─── Phần 1ba: Chỉ tiêu thu nộp các loại quỹ Ủy thác từ Phường (Động) ─── */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(59,130,246,0.06), rgba(59,130,246,0.02))',
                border: '1.5px solid rgba(59,130,246,0.18)',
                borderRadius: '12px',
                padding: '16px 18px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                marginTop: '12px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <div style={{ fontWeight: '700', fontSize: '0.8rem', color: '#2563eb', textTransform: 'uppercase', letterSpacing: '0.8px' }}>
                    🎯 Danh mục Quỹ nộp Phường giao & Chỉ tiêu (VNĐ/Người)
                  </div>
                  <button
                    type="button"
                    onClick={handleAddWardFundConfig}
                    className="btn btn-primary"
                    style={{ padding: '4px 10px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '4px', height: 'fit-content', backgroundColor: '#3b82f6', borderColor: '#3b82f6' }}
                  >
                    <Plus size={14} /> Thêm Quỹ nộp Phường
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {wardFundsConfig.map((fund, idx) => (
                    <div key={idx} style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                      <input
                        type="text"
                        placeholder="Tên quỹ nộp Phường (Ví dụ: Quỹ phòng chống thiên tai)"
                        value={fund.name}
                        onChange={(e) => handleWardFundConfigChange(idx, 'name', e.target.value)}
                        style={{ flex: 2, minWidth: '180px', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.9rem' }}
                        required
                      />
                      <input
                        type="text"
                        placeholder="Chỉ tiêu (VND)"
                        value={fund.target}
                        onChange={(e) => handleWardFundConfigChange(idx, 'target', e.target.value)}
                        style={{ flex: 1, minWidth: '90px', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border)', textAlign: 'right', fontSize: '0.9rem' }}
                        required
                      />
                      <select
                        value={fund.scope || (fund.name.toLowerCase().includes('hộ gia đình') || fund.name.toLowerCase().includes('chủ hộ') || fund.name.toLowerCase().includes('người cao tuổi') || fund.name.toLowerCase().includes('cao tuổi') ? 'household' : 'person')}
                        onChange={(e) => handleWardFundConfigChange(idx, 'scope', e.target.value)}
                        style={{ flex: 1, minWidth: '120px', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.85rem', backgroundColor: '#fff', cursor: 'pointer' }}
                      >
                        <option value="person">👤 Thu theo Người</option>
                        <option value="household">🏡 Thu theo Hộ (Chủ hộ)</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Độ tuổi (VD: Nam 18-61, Nữ 18-58)"
                        value={fund.age_range || ''}
                        onChange={(e) => handleWardFundConfigChange(idx, 'age_range', e.target.value)}
                        style={{ flex: 1.5, minWidth: '140px', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.85rem' }}
                        title="Độ tuổi quy định thu quỹ"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveWardFundConfig(idx)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#ef4444',
                          cursor: 'pointer',
                          padding: '6px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderRadius: '6px',
                          transition: 'all 0.2s'
                        }}
                        onMouseOver={(e) => { e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.1)'; }}
                        onMouseOut={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                        title="Xóa loại quỹ này"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                  {wardFundsConfig.length === 0 && (
                    <div style={{ textAlign: 'center', padding: '12px', color: 'var(--text-muted)', fontSize: '0.85rem', fontStyle: 'italic' }}>
                      Chưa cấu hình loại quỹ nộp Phường nào. Hãy bấm "Thêm Quỹ nộp Phường" để tạo mới.
                    </div>
                  )}
                </div>
              </div>

              {/* ─── Phần 1bb: Danh sách Cụm/Tổ tự quản (Động) ─── */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(59,130,246,0.06), rgba(59,130,246,0.02))',
                border: '1.5px solid rgba(59,130,246,0.18)',
                borderRadius: '12px',
                padding: '16px 18px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                marginTop: '12px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <div style={{ fontWeight: '700', fontSize: '0.8rem', color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.8px' }}>
                    🏬 Danh sách Cụm / Tổ tự quản
                  </div>
                  <button
                    type="button"
                    onClick={handleAddGroupConfig}
                    className="btn btn-primary"
                    style={{ padding: '4px 10px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '4px', height: 'fit-content' }}
                  >
                    <Plus size={14} /> Thêm Cụm/Tổ
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {groupsConfig.map((group, idx) => (
                    <div key={idx} style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                      <input
                        type="text"
                        placeholder="Tên Cụm/Tổ (Ví dụ: Tổ 4, Tổ Việt Trung)"
                        value={group}
                        onChange={(e) => handleGroupConfigChange(idx, e.target.value)}
                        style={{ flex: 1, padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.9rem' }}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveGroupConfig(idx)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#ef4444',
                          cursor: 'pointer',
                          padding: '6px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderRadius: '6px',
                          transition: 'all 0.2s'
                        }}
                        onMouseOver={(e) => { e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.1)'; }}
                        onMouseOut={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
                        title="Xóa Tổ này"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                  {groupsConfig.length === 0 && (
                    <div style={{ textAlign: 'center', padding: '12px', color: 'var(--text-muted)', fontSize: '0.85rem', fontStyle: 'italic' }}>
                      Chưa cấu hình Cụm/Tổ nào. Hãy bấm "Thêm Cụm/Tổ" để tạo mới.
                    </div>
                  )}
                </div>
              </div>

              {/* ─── Phần 1bc: Chữ ký & Thông tin cán bộ ký văn bản ─── */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(139,92,246,0.06), rgba(139,92,246,0.02))',
                border: '1.5px solid rgba(139,92,246,0.22)',
                borderRadius: '12px',
                padding: '16px 18px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                marginTop: '12px'
              }}>
                <div style={{ fontWeight: '700', fontSize: '0.8rem', color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '2px' }}>
                  ✍️ Chữ ký & Họ tên cán bộ ký văn bản
                </div>
                <div style={{ fontSize: '0.78rem', color: '#64748b', marginBottom: '4px', lineHeight: '1.5' }}>
                  Nhập họ tên và tải chữ ký của từng chức danh. Khi in văn bản, hệ thống sẽ tự động điền tên và chữ ký tương ứng.
                </div>

                {/* Bảng chữ ký */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  {officialSignatures.map((official) => (
                    <div key={official.id} style={{
                      display: 'grid',
                      gridTemplateColumns: '130px 1fr auto',
                      gap: '10px',
                      alignItems: 'center',
                      background: 'rgba(255,255,255,0.6)',
                      borderRadius: '10px',
                      padding: '10px 12px',
                      border: '1px solid rgba(139,92,246,0.12)'
                    }}>
                      {/* Chức danh */}
                      <div style={{
                        fontWeight: '600',
                        fontSize: '0.82rem',
                        color: '#4c1d95',
                        lineHeight: '1.3'
                      }}>
                        {official.title}
                      </div>

                      {/* Họ tên */}
                      <input
                        type="text"
                        placeholder={`Họ và tên ${official.title}...`}
                        value={official.name}
                        onChange={(e) => handleOfficialNameChange(official.id, e.target.value)}
                        maxLength={60}
                        style={{
                          padding: '7px 10px',
                          borderRadius: '7px',
                          border: '1px solid rgba(139,92,246,0.25)',
                          fontSize: '0.88rem',
                          background: 'white',
                          outline: 'none',
                          width: '100%'
                        }}
                      />

                      {/* Chữ ký upload & preview */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                        {official.signatureUrl ? (
                          <div style={{ position: 'relative', display: 'inline-flex' }}>
                            <img
                              src={official.signatureUrl}
                              alt={`Chữ ký ${official.title}`}
                              style={{
                                height: '44px',
                                maxWidth: '100px',
                                objectFit: 'contain',
                                border: '1px solid rgba(139,92,246,0.2)',
                                borderRadius: '6px',
                                background: 'white',
                                padding: '2px'
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => setOfficialSignatures(prev => prev.map(o => o.id === official.id ? { ...o, signatureUrl: '' } : o))}
                              style={{
                                position: 'absolute',
                                top: '-6px',
                                right: '-6px',
                                background: '#ef4444',
                                border: 'none',
                                borderRadius: '50%',
                                width: '18px',
                                height: '18px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                                color: 'white',
                                fontSize: '10px',
                                fontWeight: 'bold',
                                lineHeight: 1
                              }}
                              title="Xóa chữ ký"
                            >✕</button>
                          </div>
                        ) : (
                          <label style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '5px',
                            padding: '6px 12px',
                            background: 'rgba(139,92,246,0.08)',
                            border: '1.5px dashed rgba(139,92,246,0.35)',
                            borderRadius: '7px',
                            cursor: 'pointer',
                            fontSize: '0.78rem',
                            color: '#7c3aed',
                            fontWeight: '600',
                            whiteSpace: 'nowrap',
                            transition: 'all 0.2s'
                          }}>
                            <Upload size={13} />
                            Tải chữ ký
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/jpg,image/webp"
                              style={{ display: 'none' }}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleSignatureUpload(official.id, file);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <div style={{ fontSize: '0.72rem', color: '#94a3b8', fontStyle: 'italic' }}>
                  * Tải ảnh chữ ký nền trong suốt (PNG) để hiển thị đẹp hơn. Tối đa 2MB mỗi ảnh.
                </div>
              </div>

              {/* ─── Phần 1c: Cấu hình Tài khoản Ngân hàng / Mã VietQR In Biên lai ─── */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(2,132,199,0.06), rgba(2,132,199,0.02))',
                border: '1.5px solid rgba(2,132,199,0.22)',
                borderRadius: '12px',
                padding: '16px 18px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                marginTop: '12px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontWeight: '700', fontSize: '0.82rem', color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <QrCode size={18} /> 💳 Tài khoản Ngân hàng & Mã VietQR (In Biên lai gộp)
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#0369a1', background: '#e0f2fe', padding: '2px 8px', borderRadius: '12px', fontWeight: '600' }}>
                    Tự động tạo số tiền chuẩn
                  </span>
                </div>
                <div style={{ fontSize: '0.78rem', color: '#64748b', lineHeight: '1.5' }}>
                  Cấu hình tài khoản nhận tiền thu nộp quỹ. Khi in <strong>Biên lai gộp</strong> (hoặc phiếu thu quỹ), mã QR sẽ tự động sinh ra kèm chính xác số tiền thực thu và nội dung nộp tiền để người dân quét chuyển khoản nhanh.
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
                  {/* Chọn ngân hàng */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: '600', color: '#334155', marginBottom: '4px', display: 'block' }}>
                      Ngân hàng nhận tiền
                    </label>
                    <select
                      value={qrBankBin}
                      onChange={(e) => {
                        const val = e.target.value;
                        setQrBankBin(val);
                        const found = POPULAR_VIETNAMESE_BANKS.find(b => b.bin === val || b.code === val);
                        if (found) {
                          setQrBankName(found.shortName);
                        } else if (!val) {
                          setQrBankName('');
                        }
                      }}
                      style={{
                        width: '100%',
                        padding: '8px 12px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.85rem',
                        background: 'white',
                        outline: 'none'
                      }}
                    >
                      <option value="">-- Chọn ngân hàng --</option>
                      {POPULAR_VIETNAMESE_BANKS.map(b => (
                        <option key={b.bin} value={b.bin}>
                          {b.shortName} - {b.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Số tài khoản */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: '600', color: '#334155', marginBottom: '4px', display: 'block' }}>
                      Số tài khoản ngân hàng
                    </label>
                    <input
                      type="text"
                      placeholder="Ví dụ: 10287388484"
                      value={qrAccountNumber}
                      onChange={(e) => setQrAccountNumber(e.target.value.replace(/\s+/g, ''))}
                      style={{
                        width: '100%',
                        padding: '8px 12px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.85rem',
                        fontFamily: 'monospace',
                        fontWeight: 'bold',
                        outline: 'none'
                      }}
                    />
                  </div>

                  {/* Tên chủ tài khoản */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: '600', color: '#334155', marginBottom: '4px', display: 'block' }}>
                      Tên chủ tài khoản (In hoa không dấu)
                    </label>
                    <input
                      type="text"
                      placeholder="Ví dụ: NGUYEN VAN A"
                      value={qrAccountHolder}
                      onChange={(e) => setQrAccountHolder(e.target.value.toUpperCase())}
                      style={{
                        width: '100%',
                        padding: '8px 12px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.85rem',
                        fontWeight: '600',
                        textTransform: 'uppercase',
                        outline: 'none'
                      }}
                    />
                  </div>

                  {/* Nội dung chuyển khoản bổ sung */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: '600', color: '#334155', marginBottom: '4px', display: 'block' }}>
                      Nội dung chuyển khoản thêm (Tên người nộp luôn tự động đi kèm)
                    </label>
                    <input
                      type="text"
                      placeholder="Ví dụ: NOP QUY hoặc NOP TIEN TDP..."
                      value={qrTransferPrefix}
                      onChange={(e) => setQrTransferPrefix(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '8px 12px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.85rem',
                        fontWeight: '600',
                        outline: 'none'
                      }}
                    />
                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '3px' }}>
                      * Tên người nộp bắt buộc luôn có trong nội dung. Cú pháp: <strong>"{qrTransferPrefix.trim() || 'NOP QUY'} H01 NGUYEN VAN A"</strong>
                    </div>
                  </div>

                  {/* Tuỳ chọn: Tải ảnh QR tĩnh riêng */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: '600', color: '#334155', marginBottom: '4px', display: 'block' }}>
                      (Tùy chọn) Hoặc tải file ảnh QR tĩnh
                    </label>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <label style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '7px 12px',
                        background: '#f1f5f9',
                        border: '1px dashed #94a3b8',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        fontSize: '0.8rem',
                        color: '#475569',
                        fontWeight: '600',
                        whiteSpace: 'nowrap'
                      }}>
                        <Upload size={14} /> Tải ảnh QR
                        <input
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              if (file.size > 2 * 1024 * 1024) {
                                window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Ảnh QR tối đa 2MB!', type: 'warning' } }));
                                return;
                              }
                              const reader = new FileReader();
                              reader.onload = (ev) => {
                                setQrCustomUrl(ev.target?.result as string);
                              };
                              reader.readAsDataURL(file);
                            }
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {qrCustomUrl && (
                        <button
                          type="button"
                          onClick={() => setQrCustomUrl('')}
                          style={{
                            padding: '6px 10px',
                            background: '#fee2e2',
                            color: '#dc2626',
                            border: 'none',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            fontSize: '0.78rem',
                            fontWeight: 'bold'
                          }}
                        >
                          Xóa ảnh tĩnh
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Preview VietQR demo */}
                {(qrBankBin && qrAccountNumber) ? (
                  <div style={{
                    marginTop: '8px',
                    padding: '10px 14px',
                    background: '#ffffff',
                    border: '1px solid #bae6fd',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '14px'
                  }}>
                    <div style={{ flexShrink: 0, background: '#ffffff', padding: '4px', border: '1px solid #bae6fd', borderRadius: '8px', boxShadow: '0 2px 6px rgba(0,0,0,0.06)' }}>
                      <img
                        src={`https://img.vietqr.io/image/${encodeURIComponent(qrBankBin)}-${encodeURIComponent(qrAccountNumber)}-compact2.png?amount=100000&addInfo=${encodeURIComponent(((qrTransferPrefix.trim() || 'NOP QUY') + ' H01 NGUYEN VAN A').substring(0, 35))}&accountName=${encodeURIComponent(qrAccountHolder)}`}
                        alt="Demo VietQR"
                        style={{ width: '120px', height: '120px', objectFit: 'contain', display: 'block' }}
                      />
                    </div>
                    <div style={{ fontSize: '0.8rem', color: '#1e293b', lineHeight: '1.45' }}>
                      <div style={{ fontWeight: 'bold', color: '#0369a1', fontSize: '0.9rem' }}>✅ Cấu hình VietQR hợp lệ!</div>
                      <div>Ngân hàng: <strong>{qrBankName || qrBankBin}</strong> — STK: <strong style={{ color: '#1e40af', fontFamily: 'monospace' }}>{qrAccountNumber}</strong></div>
                      <div>Chủ tài khoản: <strong>{qrAccountHolder || 'CHƯA ĐIỀN'}</strong></div>
                      <div>Nội dung CK mẫu: <strong style={{ color: '#0369a1', fontFamily: 'monospace' }}>{(qrTransferPrefix.trim() || 'NOP QUY')} H01 NGUYEN VAN A</strong></div>
                      <div style={{ color: '#059669', fontSize: '0.75rem', marginTop: '4px' }}>
                        * Tên người nộp sẽ tự động thay đổi theo từng người nộp khi in biên lai!
                      </div>
                    </div>
                  </div>
                ) : qrCustomUrl ? (
                  <div style={{
                    marginTop: '8px',
                    padding: '10px 14px',
                    background: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '14px'
                  }}>
                    <img
                      src={qrCustomUrl}
                      alt="Ảnh QR Tĩnh"
                      style={{ width: '64px', height: '64px', objectFit: 'contain', border: '1px solid #e2e8f0', borderRadius: '4px' }}
                    />
                    <div style={{ fontSize: '0.78rem', color: '#475569' }}>
                      <div>✅ Đang sử dụng file ảnh QR tải lên.</div>
                      <div style={{ fontSize: '0.72rem', color: '#eab308' }}>
                        * Lưu ý: Ảnh QR tĩnh không thể tự động đổi số tiền theo biên lai.
                      </div>
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: '0.75rem', color: '#94a3b8', fontStyle: 'italic', marginTop: '4px' }}>
                    💡 Điền Ngân hàng và Số tài khoản ở trên để kích hoạt tính năng in mã VietQR kèm số tiền chuẩn.
                  </div>
                )}
              </div>

              {/* ─── Phần 1d: Đổi mật khẩu tài khoản (Chỉ hiển thị khi đã đăng nhập Supabase) ─── */}
              {session && !isOfflineMode && !isGuestMode && (
                <div style={{
                  background: 'linear-gradient(135deg, rgba(99,102,241,0.06), rgba(99,102,241,0.02))',
                  border: '1.5px solid rgba(99,102,241,0.18)',
                  borderRadius: '12px',
                  padding: '16px 18px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  marginTop: '12px'
                }}>
                  <div style={{ fontWeight: '700', fontSize: '0.8rem', color: '#6366f1', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '4px' }}>
                    🔒 Đổi mật khẩu tài khoản
                  </div>
                  
                  {isRecoveryMode && (
                    <div style={{
                      background: 'rgba(245,158,11,0.1)',
                      border: '1px solid rgba(245,158,11,0.3)',
                      borderRadius: '6px',
                      padding: '8px 10px',
                      fontSize: '0.78rem',
                      color: '#d97706',
                      lineHeight: '1.4'
                    }}>
                      ⚠️ Bạn đang trong phiên khôi phục mật khẩu. Vui lòng cập nhật mật khẩu mới ngay dưới đây.
                    </div>
                  )}

                  <div className="form-group">
                    <label>Mật khẩu mới</label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Nhập mật khẩu mới (tối thiểu 6 ký tự)..."
                    />
                  </div>
                  
                  <div className="form-group">
                    <label>Xác nhận mật khẩu mới</label>
                    <input
                      type="password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Xác nhận mật khẩu mới..."
                    />
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleChangePassword}
                    disabled={passwordLoading}
                    style={{
                      marginTop: '4px',
                      background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
                      borderColor: '#4f46e5',
                      justifyContent: 'center',
                      display: 'flex',
                      alignItems: 'center'
                    }}
                  >
                    {passwordLoading ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
                  </button>
                </div>
              )}

              {/* ─── Phần Cấu hình hiển thị thống kê Quỹ cho Tổ trưởng ─── */}
              {userRole === 'admin' && (
                <div style={{
                  background: 'linear-gradient(135deg, rgba(16,185,129,0.08), rgba(5,150,105,0.03))',
                  border: '1.5px solid rgba(16,185,129,0.25)',
                  borderRadius: '12px',
                  padding: '16px 18px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '16px',
                  marginTop: '12px'
                }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: '700', fontSize: '0.85rem', color: '#047857', textTransform: 'uppercase', letterSpacing: '0.6px', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                      📊 Hiển thị thống kê quỹ cho Tổ trưởng TDP
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#475569', lineHeight: '1.45' }}>
                      Khi <strong>bật (xanh)</strong>: Tổ trưởng được xem bảng thống kê tổng tiền, số dư quỹ, tiến độ thu và thu theo ngày.<br />
                      Khi <strong>tắt</strong>: Vai trò Tổ trưởng TDP sẽ bị ẩn các mục thống kê này.
                    </div>
                  </div>
                  <label style={{
                    position: 'relative',
                    display: 'inline-block',
                    width: '52px',
                    height: '28px',
                    flexShrink: 0,
                    cursor: 'pointer'
                  }}>
                    <input
                      type="checkbox"
                      checked={showLeaderFundStats}
                      onChange={(e) => setShowLeaderFundStats(e.target.checked)}
                      style={{ opacity: 0, width: 0, height: 0 }}
                    />
                    <span style={{
                      position: 'absolute',
                      cursor: 'pointer',
                      top: 0, left: 0, right: 0, bottom: 0,
                      backgroundColor: showLeaderFundStats ? '#10b981' : '#cbd5e1',
                      transition: '0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                      borderRadius: '28px',
                      boxShadow: showLeaderFundStats ? '0 0 10px rgba(16,185,129,0.45)' : 'none'
                    }}>
                      <span style={{
                        position: 'absolute',
                        content: '""',
                        height: '22px',
                        width: '22px',
                        left: showLeaderFundStats ? '26px' : '3px',
                        bottom: '3px',
                        backgroundColor: 'white',
                        transition: '0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                        borderRadius: '50%',
                        boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                      }} />
                    </span>
                  </label>
                </div>
              )}

                  {/* ─── Phần 1c: Bảo mật truy cập công cộng ─── */}
                  {userRole === 'admin' && (
                    <div style={{
                      background: 'linear-gradient(135deg, rgba(245,158,11,0.06), rgba(245,158,11,0.02))',
                      border: '1.5px solid rgba(245,158,11,0.18)',
                      borderRadius: '12px',
                      padding: '16px 18px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px',
                      marginTop: '12px'
                    }}>
                      <div style={{ fontWeight: '700', fontSize: '0.8rem', color: '#d97706', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '4px' }}>
                        🔒 Bảo mật truy cập công cộng
                      </div>
                      <div className="form-group">
                        <label>Mã PIN truy cập cho Bà con</label>
                        <input
                          type="text"
                          value={guestPinInput}
                          onChange={(e) => setGuestPinInput(e.target.value)}
                          placeholder="Mặc định: 1234"
                          maxLength={10}
                        />
                      </div>
                      {userRole === 'admin' && (
                        <div className="form-row" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '12px', marginTop: '4px' }}>
                          <div className="form-group">
                            <label>PIN Admin</label>
                            <input
                              type="text"
                              value={rolePinAdminInput}
                              onChange={(e) => setRolePinAdminInput(e.target.value)}
                              placeholder="Mặc định: 9999"
                              maxLength={10}
                            />
                          </div>
                          <div className="form-group">
                            <label>PIN Tổ trưởng</label>
                            <input
                              type="text"
                              value={rolePinToTruongInput}
                              onChange={(e) => setRolePinToTruongInput(e.target.value)}
                              placeholder="Mặc định: 0000"
                              maxLength={10}
                            />
                          </div>
                          <div className="form-group">
                            <label>PIN Bí thư</label>
                            <input
                              type="text"
                              value={rolePinBiThuInput}
                              onChange={(e) => setRolePinBiThuInput(e.target.value)}
                              placeholder="Mặc định: 1111"
                              maxLength={10}
                            />
                          </div>
                          <div className="form-group">
                            <label>PIN Mặt trận</label>
                            <input
                              type="text"
                              value={rolePinMatTranInput}
                              onChange={(e) => setRolePinMatTranInput(e.target.value)}
                              placeholder="Mặc định: 2222"
                              maxLength={10}
                            />
                          </div>
                          <div className="form-group">
                            <label>PIN Chung</label>
                            <input
                              type="text"
                              value={rolePinChungInput}
                              onChange={(e) => setRolePinChungInput(e.target.value)}
                              placeholder="Mặc định: 3333"
                              maxLength={10}
                            />
                          </div>
                          <div className="form-group">
                            <label>PIN Phụ nữ</label>
                            <input
                              type="text"
                              value={rolePinPhuNuInput}
                              onChange={(e) => setRolePinPhuNuInput(e.target.value)}
                              placeholder="Mặc định: 4444"
                              maxLength={10}
                            />
                          </div>
                          <div className="form-group">
                            <label>PIN Kế toán</label>
                            <input
                              type="text"
                              value={rolePinKeToanInput}
                              onChange={(e) => setRolePinKeToanInput(e.target.value)}
                              placeholder="Mặc định: 5555"
                              maxLength={10}
                            />
                          </div>
                          <div className="form-group">
                            <label>PIN An ninh</label>
                            <input
                              type="text"
                              value={rolePinAnNinhInput}
                              onChange={(e) => setRolePinAnNinhInput(e.target.value)}
                              placeholder="Mặc định: 6666"
                              maxLength={10}
                            />
                          </div>
                          <div className="form-group">
                            <label>PIN Thủ quỹ</label>
                            <input
                              type="text"
                              value={rolePinThuQuyInput}
                              onChange={(e) => setRolePinThuQuyInput(e.target.value)}
                              placeholder="Mặc định: 7777"
                              maxLength={10}
                            />
                          </div>
                        </div>
                      )}
                      <div className="form-group">
                        <label>Phiên bản phần mềm mới nhất (Admin)</label>
                        <input
                          type="text"
                          value={latestAppVersionInput}
                          onChange={(e) => setLatestAppVersionInput(e.target.value)}
                          placeholder="Ví dụ: 1.0.2"
                          maxLength={20}
                        />
                        <span style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '4px' }}>
                          * Phiên bản hiện tại của file chạy này là: <strong>{APP_VERSION}</strong>. Đổi số này cao hơn để ép người khác cập nhật!
                        </span>
                      </div>
                      {session?.user?.id && (
                        <div className="form-group" style={{ marginTop: '4px' }}>
                          <label>Đường dẫn chia sẻ cho Bà con</label>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <input
                              type="text"
                              readOnly
                              value={`${window.location.origin}/?t=${session?.user?.id}`}
                              style={{ background: 'rgba(0,0,0,0.05)', color: '#64748b', fontSize: '0.82rem', flex: 1, padding: '8px 10px', borderRadius: '6px', border: '1px solid var(--border)' }}
                              onClick={(e) => (e.target as HTMLInputElement).select()}
                            />
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={handleCopyShareLink}
                              style={{ fontSize: '0.8rem', padding: '0 12px', height: 'auto', minHeight: '34px', borderRadius: '6px', flexShrink: 0 }}
                            >
                              Sao chép
                            </button>
                          </div>
                          <span style={{ fontSize: '0.72rem', color: '#64748b', lineHeight: '1.4', marginTop: '2px', display: 'block' }}>
                            * Gửi link này cho Bà con để họ truy cập và xem công khai bằng mã PIN của tổ.
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {settingsTab === 'keys' && canAccessKeysAndTransfer && (
                <>
                  {/* ─── Phần 1d: Quản lý Mã kích hoạt bản quyền (Hiển thị cho Ward Admin và Super Admin) ─── */}
              {canAccessKeysAndTransfer && (
                <div style={{
                  background: 'linear-gradient(135deg, rgba(236,72,153,0.06), rgba(236,72,153,0.02))',
                  border: '1.5px solid rgba(236,72,153,0.18)',
                  borderRadius: '12px',
                  padding: '16px 18px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  marginTop: '12px'
                }}>
                  <div style={{ fontWeight: '700', fontSize: '0.8rem', color: '#db2777', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '4px' }}>
                    🔑 {editingKey ? `✏️ Chỉnh sửa Mã kích hoạt: ${editingKey.key}` : 'Sinh Mã kích hoạt (License Key) Hệ thống'}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#64748b', borderLeft: '3px solid #db2777', paddingLeft: '8px', margin: '4px 0 8px 0', lineHeight: '1.4' }}>
                    📌 <strong>Hướng dẫn nhanh:</strong><br />
                    • <strong>Tạo Phường mới hoàn toàn:</strong> Chọn "Chọn Phường" ở dưới → chọn <strong>"➕ Tạo Phường mới..."</strong>, gõ tên Phường mới (ví dụ: Quảng Đại), chọn chức vụ <strong>"Quản trị viên Phường"</strong> và sinh mã.<br />
                    • <strong>Thêm Tổ trưởng mới vào Phường:</strong> Chọn đúng Phường trực thuộc, chọn chức vụ <strong>"Tổ trưởng (TDP)"</strong>, gõ tên Tổ dân phố (ví dụ: Tổ 5) và sinh mã.
                  </div>

                  {(localStorage.getItem('user_role') === 'super_admin' || (localStorage.getItem('user_role') === 'ward_admin' && localStorage.getItem('user_full_name') === 'Nguyễn Kim Tuyến')) && (
                    <div style={{ 
                      display: 'flex', 
                      gap: '10px', 
                      flexDirection: 'column', 
                      background: 'rgba(255,255,255,0.7)', 
                      padding: '12px', 
                      borderRadius: '8px', 
                      border: '1px solid rgba(236,72,153,0.15)',
                      marginBottom: '4px'
                    }}>
                      <div style={{ fontWeight: '700', fontSize: '0.78rem', color: '#db2777', letterSpacing: '0.5px' }}>🏛️ CẤU HÌNH PHƯỜNG & KHÓA BẢN QUYỀN:</div>
                      <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                        <label style={{ fontSize: '0.78rem', color: '#475569', minWidth: '90px', fontWeight: '600' }}>Chọn Phường:</label>
                        {!showNewWardInput ? (
                          <select
                            value={selectedKeyWardId}
                            onChange={(e) => {
                              if (e.target.value === 'new') {
                                setShowNewWardInput(true);
                              } else {
                                setSelectedKeyWardId(e.target.value);
                              }
                            }}
                            style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid var(--border)', flex: 1, background: 'white', outline: 'none' }}
                          >
                            {wardsList.map(w => (
                              <option key={w.id} value={w.id}>{w.name}</option>
                            ))}
                            <option value="new">➕ Tạo Phường mới...</option>
                          </select>
                        ) : (
                          <div style={{ display: 'flex', gap: '6px', flex: 1 }}>
                            <input
                              type="text"
                              placeholder="Nhập tên Phường mới (ví dụ: Quảng Hải)..."
                              value={newWardNameInput}
                              onChange={(e) => setNewWardNameInput(e.target.value)}
                              style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid var(--border)', flex: 1 }}
                            />
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => setShowNewWardInput(false)}
                              style={{ padding: '4px 10px', fontSize: '0.75rem', height: 'auto', minHeight: '30px' }}
                            >
                              Hủy
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                    {(localStorage.getItem('user_role') === 'super_admin' || (localStorage.getItem('user_role') === 'ward_admin' && localStorage.getItem('user_full_name') === 'Nguyễn Kim Tuyến')) ? (
                      <div className="form-group" style={{ flex: 1, minWidth: '150px' }}>
                        <label>Chức vụ cấp phép</label>
                        <select
                          value={newKeyRole}
                          onChange={(e) => setNewKeyRole(e.target.value as any)}
                          style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border)', width: '100%', background: 'white' }}
                        >
                          <option value="tdp_leader">🏢 Tổ trưởng (TDP)</option>
                          <option value="ward_admin">🏛️ Quản trị viên Phường (Ward Admin)</option>
                        </select>
                      </div>
                    ) : null}

                    {isHighestAdmin && (
                      <div className="form-group" style={{ flex: 1, minWidth: '150px' }}>
                        <label>Hạn sử dụng</label>
                        <select
                          value={newKeyExpiration}
                          onChange={(e) => setNewKeyExpiration(e.target.value)}
                          style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border)', width: '100%', background: 'white' }}
                        >
                          <option value="permanent">♾️ Không giới hạn</option>
                          <option value="3days">🕒 3 ngày</option>
                          <option value="7days">📅 7 ngày</option>
                          <option value="30days">🗓️ 30 ngày</option>
                          <option value="custom">📅 Chọn ngày...</option>
                        </select>
                      </div>
                    )}

                    {isHighestAdmin && newKeyExpiration === 'custom' && (
                      <div className="form-group" style={{ flex: 1, minWidth: '150px' }}>
                        <label>Ngày hết hạn</label>
                        <input
                          type="date"
                          value={newKeyCustomExpirationDate}
                          onChange={(e) => setNewKeyCustomExpirationDate(e.target.value)}
                          min={new Date().toISOString().slice(0, 10)}
                          style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.9rem' }}
                        />
                      </div>
                    )}

                    {((localStorage.getItem('user_role') === 'super_admin' || (localStorage.getItem('user_role') === 'ward_admin' && localStorage.getItem('user_full_name') === 'Nguyễn Kim Tuyến')) ? newKeyRole === 'tdp_leader' : true) ? (
                      <div className="form-group" style={{ flex: 1.5, minWidth: '200px' }}>
                        <label>Tên Tổ dân phố</label>
                        {existingTdps.length > 0 ? (
                          <>
                            <select
                              value={isExistingTdp ? newKeyTdpName : 'new'}
                              onChange={(e) => {
                                if (e.target.value === 'new') {
                                  setNewKeyTdpName('');
                                } else {
                                  setNewKeyTdpName(e.target.value);
                                }
                              }}
                              style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border)', width: '100%', background: 'white', fontSize: '0.9rem' }}
                            >
                              <option value="">-- Chọn Tổ dân phố --</option>
                              {existingTdps.map(name => (
                                <option key={name} value={name}>🏢 {name}</option>
                              ))}
                              <option value="new">➕ Nhập Tổ mới...</option>
                            </select>
                            {(!isExistingTdp || newKeyTdpName === '') && (
                              <div style={{ marginTop: '6px' }}>
                                <input
                                  type="text"
                                  placeholder="Nhập tên Tổ dân phố mới..."
                                  value={newKeyTdpName}
                                  onChange={(e) => setNewKeyTdpName(e.target.value)}
                                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.9rem' }}
                                />
                              </div>
                            )}
                          </>
                        ) : (
                          <input
                            type="text"
                            placeholder="Ví dụ: Tổ dân phố Quảng Giao..."
                            value={newKeyTdpName}
                            onChange={(e) => setNewKeyTdpName(e.target.value)}
                            style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.9rem' }}
                          />
                        )}
                      </div>
                    ) : (
                      <div className="form-group" style={{ flex: 1.5, minWidth: '200px', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', paddingBottom: '8px' }}>
                        <div style={{ fontSize: '0.78rem', color: '#64748b', fontStyle: 'italic', margin: 0, lineHeight: '1.4' }}>
                          💡 Quản trị viên Phường quản lý tất cả các Tổ dân phố thuộc Phường được chọn.
                        </div>
                      </div>
                    )}

                    {editingKey ? (
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={handleSaveKeyEdit}
                          style={{
                            background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                            borderColor: '#059669',
                            padding: '10px 16px',
                            height: '38px',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          Lưu thay đổi
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={handleCancelEditKey}
                          style={{
                            padding: '10px 16px',
                            height: '38px',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          Hủy
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={handleGenerateKey}
                        style={{
                          background: 'linear-gradient(135deg, #ec4899 0%, #be185d 100%)',
                          borderColor: '#be185d',
                          padding: '10px 16px',
                          height: '38px',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        Sinh mã Key
                      </button>
                    )}
                  </div>

                  {generatedKeyResult && (
                    <div style={{
                      background: 'rgba(236,72,153,0.1)',
                      border: '1px dashed #ec4899',
                      borderRadius: '8px',
                      padding: '12px',
                      textAlign: 'center',
                      marginTop: '8px'
                    }}>
                      <div style={{ fontSize: '0.75rem', color: '#db2777', fontWeight: 'bold' }}>MÃ KHÓA VỪA TẠO (HÃY SAO CHÉP GỬI ĐI):</div>
                      <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', alignItems: 'center', marginTop: '6px' }}>
                        <code style={{ fontSize: '1.05rem', color: '#db2777', fontFamily: 'monospace', fontWeight: 'bold' }}>{generatedKeyResult}</code>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            navigator.clipboard.writeText(generatedKeyResult);
                            const ev = new CustomEvent('show-toast', { 
                              detail: { message: 'Đã sao chép mã khóa kích hoạt!', type: 'success' } 
                            });
                            window.dispatchEvent(ev);
                          }}
                          style={{ padding: '2px 8px', fontSize: '0.75rem', height: 'auto', minHeight: '26px' }}
                        >
                          Sao chép
                        </button>
                      </div>
                    </div>
                  )}

                  <div style={{ marginTop: '8px' }}>
                    <div style={{ fontWeight: '600', fontSize: '0.78rem', color: '#475569', marginBottom: '6px' }}>Danh sách mã đã tạo:</div>
                    <div style={{
                      maxHeight: '150px',
                      overflowY: 'auto',
                      border: '1px solid #e2e8f0',
                      borderRadius: '8px',
                      background: 'white'
                    }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', textAlign: 'left' }}>
                        <thead>
                          <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                            <th style={{ padding: '6px 10px', color: '#475569' }}>Mã kích hoạt</th>
                            <th style={{ padding: '6px 10px', color: '#475569' }}>Phường</th>
                            <th style={{ padding: '6px 10px', color: '#475569' }}>Đối tượng</th>
                            <th style={{ padding: '6px 10px', color: '#475569' }}>Tên địa bàn</th>
                            <th style={{ padding: '6px 10px', color: '#475569' }}>Trạng thái</th>
                            <th style={{ padding: '6px 10px', color: '#475569' }}>Hạn dùng</th>
                            {isHighestAdmin && <th style={{ padding: '6px 10px', color: '#475569', textAlign: 'right' }}>Thao tác</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {filteredGeneratedKeys.map((k) => (
                            <tr key={k.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                              <td style={{ padding: '6px 10px', fontFamily: 'monospace', fontWeight: 'bold', whiteSpace: 'nowrap' }}>{k.key}</td>
                              <td style={{ padding: '6px 10px' }}>{k.wards?.name || '—'}</td>
                              <td style={{ padding: '6px 10px' }}>{k.role === 'ward_admin' ? '🏛️ Phường Admin' : '🏢 Tổ trưởng'}</td>
                              <td style={{ padding: '6px 10px' }}>{k.tdp_name || '—'}</td>
                              <td style={{ padding: '6px 10px' }}>
                                {k.is_used ? (
                                  <span style={{ color: '#ef4444', fontWeight: '600' }}>🔴 Đã dùng</span>
                                ) : (
                                  k.expires_at && new Date(k.expires_at).getTime() < Date.now() ? (
                                    <span style={{ color: '#ef4444', fontWeight: '600' }}>🔴 Hết hạn</span>
                                  ) : (
                                    <span style={{ color: '#22c55e', fontWeight: '600' }}>🟢 Chưa dùng</span>
                                  )
                                )}
                              </td>
                              <td style={{ padding: '6px 10px' }}>
                                {k.expires_at ? (
                                  new Date(k.expires_at).getTime() < Date.now() ? (
                                    <span style={{ color: '#ef4444', fontWeight: 'bold' }}>Hết hạn ({new Date(k.expires_at).toLocaleDateString('vi-VN')})</span>
                                  ) : (
                                    <span style={{ color: '#475569' }}>Hạn: {new Date(k.expires_at).toLocaleDateString('vi-VN')}</span>
                                  )
                                ) : (
                                  <span style={{ color: '#64748b' }}>Không giới hạn</span>
                                )}
                              </td>
                              {isHighestAdmin && (
                                <td style={{ padding: '6px 10px', textAlign: 'right' }}>
                                  <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                                    {(k.is_used || (k.expires_at && new Date(k.expires_at).getTime() < Date.now())) && (
                                      <button
                                        type="button"
                                        onClick={() => handleResetKey(k.key)}
                                        style={{
                                          padding: '2px 6px',
                                          fontSize: '0.7rem',
                                          background: '#f0fdf4',
                                          color: '#16a34a',
                                          border: '1px solid #bbf7d0',
                                          borderRadius: '4px',
                                          cursor: 'pointer',
                                          fontWeight: '600',
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: '2px'
                                        }}
                                        title="Khôi phục mã về trạng thái Chưa dùng và gia hạn lại"
                                      >
                                        🔄 Gia hạn
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleStartEditKey(k)}
                                      style={{
                                        padding: '2px 6px',
                                        fontSize: '0.7rem',
                                        background: '#eff6ff',
                                        color: '#2563eb',
                                        border: '1px solid #bfdbfe',
                                        borderRadius: '4px',
                                        cursor: 'pointer',
                                        fontWeight: '600',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '2px'
                                      }}
                                      title="Sửa thông tin mã hoặc gia hạn ngày"
                                    >
                                      ✏️ Sửa
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteKey(k.key)}
                                      style={{
                                        padding: '2px 6px',
                                        fontSize: '0.7rem',
                                        background: '#fef2f2',
                                        color: '#dc2626',
                                        border: '1px solid #fecaca',
                                        borderRadius: '4px',
                                        cursor: 'pointer',
                                        fontWeight: '600',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '2px'
                                      }}
                                      title="Xóa mã kích hoạt"
                                    >
                                      🗑️ Xóa
                                    </button>
                                  </div>
                                </td>
                              )}
                            </tr>
                          ))}
                          {filteredGeneratedKeys.length === 0 && (
                            <tr>
                              <td colSpan={isHighestAdmin ? 7 : 6} style={{ padding: '12px', textAlign: 'center', color: '#94a3b8', fontStyle: 'italic' }}>Chưa sinh mã kích hoạt nào.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* ─── Phần 1e: Điều chuyển Tổ dân phố (Chuyển Phường) - Chỉ dành cho Super Admin ─── */}
              {canAccessKeysAndTransfer && (localStorage.getItem('user_role') === 'super_admin' || (localStorage.getItem('user_role') === 'ward_admin' && localStorage.getItem('user_full_name') === 'Nguyễn Kim Tuyến')) && (
                <div style={{
                  background: 'linear-gradient(135deg, rgba(16,185,129,0.06), rgba(16,185,129,0.02))',
                  border: '1.5px solid rgba(16,185,129,0.18)',
                  borderRadius: '12px',
                  padding: '16px 18px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  marginTop: '12px'
                }}>
                  <div style={{ fontWeight: '700', fontSize: '0.8rem', color: '#059669', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '4px' }}>
                    🔄 Điều chuyển Tổ dân phố (Chuyển Phường)
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#64748b', borderLeft: '3px solid #10b981', paddingLeft: '8px', margin: '4px 0 8px 0', lineHeight: '1.4' }}>
                    💡 <strong>Mô tả tính năng:</strong> Tại đây hiển thị tất cả các Tổ trưởng đã đăng ký. Bạn có thể thay đổi Phường trực thuộc cho một Tổ dân phố bất kỳ. Hệ thống sẽ tự động cập nhật toàn bộ nhân khẩu và hộ tịch của tổ đó sang Phường mới mà không mất mát hay chồng chéo dữ liệu.
                  </div>

                  <div style={{ maxHeight: '250px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '8px', background: 'white' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', textAlign: 'left' }}>
                      <thead>
                        <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                          <th style={{ padding: '8px 10px', fontWeight: 'bold' }}>Tên Tổ dân phố</th>
                          <th style={{ padding: '8px 10px', fontWeight: 'bold' }}>Tổ trưởng</th>
                          <th style={{ padding: '8px 10px', fontWeight: 'bold' }}>Phường hiện tại</th>
                          <th style={{ padding: '8px 10px', fontWeight: 'bold' }}>Chuyển sang Phường</th>
                          <th style={{ padding: '8px 10px', fontWeight: 'bold', textAlign: 'center' }}>Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allTdpProfiles.map((p) => (
                          <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '8px 10px', fontWeight: '600' }}>{p.tdp_name}</td>
                            <td style={{ padding: '8px 10px' }}>{p.full_name}</td>
                            <td style={{ padding: '8px 10px', color: '#4f46e5', fontWeight: '600' }}>{p.wards?.name || 'Chưa rõ'}</td>
                            <td style={{ padding: '8px 10px' }}>
                              <select
                                value={transferTargetWards[p.id] || ''}
                                onChange={(e) => setTransferTargetWards(prev => ({ ...prev, [p.id]: e.target.value }))}
                                style={{ padding: '4px 6px', borderRadius: '6px', border: '1px solid var(--border)', fontSize: '0.75rem', background: 'white' }}
                              >
                                <option value="">-- Chọn Phường --</option>
                                {wardsList.map(w => (
                                  <option key={w.id} value={w.id}>{w.name}</option>
                                ))}
                              </select>
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => handleTransferTDP(p.id)}
                                disabled={transferLoading === p.id || transferTargetWards[p.id] === p.ward_id}
                                style={{
                                  padding: '4px 10px',
                                  fontSize: '0.75rem',
                                  height: 'auto',
                                  minHeight: '26px',
                                  background: transferTargetWards[p.id] === p.ward_id ? '#f1f5f9' : '#10b981',
                                  color: transferTargetWards[p.id] === p.ward_id ? '#94a3b8' : 'white',
                                  border: 'none',
                                  cursor: transferTargetWards[p.id] === p.ward_id ? 'not-allowed' : 'pointer'
                                }}
                              >
                                {transferLoading === p.id ? 'Đang chuyển...' : 'Xác nhận'}
                              </button>
                            </td>
                          </tr>
                        ))}
                        {allTdpProfiles.length === 0 && (
                          <tr>
                            <td colSpan={5} style={{ padding: '12px', textAlign: 'center', color: '#94a3b8', fontStyle: 'italic' }}>Chưa có Tổ dân phố nào đăng ký trên hệ thống.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
                </>
              )}

              {settingsTab === 'general' && (
                <>
                  {/* ─── Phần 2: Kết nối Supabase ─── */}
              <div style={{
                background: '#f8fafc',
                border: '1.5px solid var(--border)',
                borderRadius: '12px',
                padding: '16px 18px'
              }}>
                <div style={{ fontWeight: '700', fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '12px' }}>
                  🗄️ Kết nối cơ sở dữ liệu (Supabase)
                </div>
                <div className="form-group" style={{ marginBottom: '12px' }}>
                  <label>Supabase Project URL</label>
                  <input
                    type="text"
                    value={sbUrl}
                    onChange={(e) => setSbUrl(e.target.value)}
                    placeholder="Ví dụ: https://xxxx.supabase.co"
                  />
                </div>
                <div className="form-group">
                  <label>Supabase Anon Key</label>
                  <input
                    type="password"
                    value={sbKey}
                    onChange={(e) => setSbKey(e.target.value)}
                    placeholder="Nhập mã Anon Key của bạn..."
                  />
                </div>
                <div style={{ marginTop: '10px', fontSize: '0.78rem', color: '#64748b', lineHeight: '1.5', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <span><strong>Lưu ý CSDL:</strong> Nếu để trống, hệ thống dùng bộ nhớ cục bộ (LocalStorage).</span>
                  <span><strong>Lưu ý Google Auth:</strong> Vui lòng cấu hình URL Redirect trong Supabase Bảng điều khiển là <code>{window.location.origin}</code> để đăng nhập Google OAuth hoạt động chính xác.</span>
                </div>
              </div>

              {/* ─── Phần 2.2: Gemini API Key dùng chung cho mọi chức năng AI ─── */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(124,58,237,0.06), rgba(124,58,237,0.02))',
                border: '1.5px solid rgba(124,58,237,0.2)',
                borderRadius: '12px',
                padding: '16px 18px',
                marginTop: '12px'
              }}>
                <div style={{ fontWeight: '700', fontSize: '0.8rem', color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '12px' }}>
                  🤖 Mã Google Gemini API Key (dùng chung cho mọi chức năng AI)
                </div>
                <div className="form-group">
                  <label>Gemini API Key</label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <input
                      type={showGeminiKey ? 'text' : 'password'}
                      value={geminiKeyInput}
                      onChange={(e) => { setGeminiKeyInput(e.target.value); setGeminiKeyStatus(''); }}
                      placeholder="Dán mã API Key (bắt đầu bằng AIza...)"
                      autoComplete="off"
                      style={{ flex: 1 }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setShowGeminiKey(v => !v)}
                      style={{ padding: '6px 12px', fontSize: '0.78rem' }}
                    >
                      {showGeminiKey ? 'Ẩn' : 'Hiện'}
                    </button>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ fontSize: '0.8rem', padding: '7px 14px' }}
                    onClick={() => {
                      setGeminiApiKey(geminiKeyInput);
                      setGeminiKeyStatus(geminiKeyInput.trim() ? '✓ Đã lưu và đồng bộ API Key cho tài khoản.' : '✓ Đã xóa API Key.');
                    }}
                  >
                    💾 Lưu API Key
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.8rem', padding: '7px 14px' }}
                    disabled={isTestingGeminiKey || !geminiKeyInput.trim()}
                    onClick={async () => {
                      setIsTestingGeminiKey(true);
                      setGeminiKeyStatus('Đang kiểm tra kết nối với Google Gemini...');
                      try {
                        const result = await testGeminiApiKey(geminiKeyInput);
                        setGeminiKeyStatus(result.message);
                        if (result.success) {
                          setGeminiApiKey(geminiKeyInput.trim());
                        }
                      } catch (err: any) {
                        setGeminiKeyStatus(`⚠️ Lỗi kiểm tra: ${err?.message || err}`);
                      } finally {
                        setIsTestingGeminiKey(false);
                      }
                    }}
                  >
                    {isTestingGeminiKey ? 'Đang kiểm tra...' : '🔌 Kiểm tra Key'}
                  </button>
                </div>
                {geminiKeyStatus && (
                  <div style={{ marginTop: '8px', fontSize: '0.8rem', color: geminiKeyStatus.startsWith('✓') ? '#059669' : geminiKeyStatus.startsWith('⚠️') ? '#dc2626' : '#64748b' }}>
                    {geminiKeyStatus}
                  </div>
                )}
                <div style={{ marginTop: '10px', fontSize: '0.78rem', color: '#64748b', lineHeight: '1.5' }}>
                  Lấy mã miễn phí tại <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener noreferrer" style={{ color: '#7c3aed', fontWeight: 600 }}>Google AI Studio</a>. Mã được dùng cho khung chat Trợ lý AI, trợ lý ảo, soạn văn bản... và tự đồng bộ sang các máy khác khi đăng nhập cùng tài khoản.
                </div>
              </div>

              {/* ─── Phần 2.5: Cảnh báo nâng cấp CSDL (Chỉ hiển thị khi phát hiện thiếu bảng) ─── */}
              {missingTables.length > 0 && (
                <div style={{
                  background: 'linear-gradient(135deg, rgba(239,68,68,0.08), rgba(239,68,68,0.02))',
                  border: '1.5px solid rgba(239,68,68,0.3)',
                  borderRadius: '12px',
                  padding: '16px 18px',
                  marginTop: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px'
                }}>
                  <div style={{ fontWeight: '700', fontSize: '0.8rem', color: '#ef4444', textTransform: 'uppercase', letterSpacing: '0.8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    ⚠️ LỖI KẾT NỐI & ĐỒNG BỘ CƠ SỞ DỮ LIỆU SUPABASE
                  </div>
                  <p style={{ margin: 0, fontSize: '0.82rem', color: '#fca5a5', lineHeight: '1.5', textAlign: 'left' }}>
                    <strong>Cảnh báo dữ liệu:</strong> Do CSDL của bạn thiếu các bảng (như: <strong>{missingTables.filter(t => t !== 'all').join(', ')}</strong>), ứng dụng phải chuyển sang chế độ lưu trữ cục bộ tạm thời (LocalStorage).
                  </p>
                  <p style={{ margin: 0, fontSize: '0.82rem', color: '#fca5a5', lineHeight: '1.5', textAlign: 'left' }}>
                    ❌ <strong>Hệ quả:</strong> Dữ liệu bạn nhập trên thiết bị này sẽ <strong>không được đồng bộ</strong> sang các máy tính/điện thoại khác. Để dữ liệu đồng bộ đồng nhất, bạn phải khởi tạo đầy đủ bảng trong Supabase.
                  </p>
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '4px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setShowSqlPatchModal(true)}
                      style={{
                        background: 'rgba(239,68,68,0.15)',
                        color: '#fca5a5',
                        borderColor: 'rgba(239,68,68,0.35)',
                        fontSize: '0.78rem',
                        padding: '6px 12px',
                        boxShadow: 'none'
                      }}
                    >
                      Xem SQL sửa lỗi bảng thiếu
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setMissingTables(['all']);
                        setShowSqlPatchModal(true);
                      }}
                      style={{
                        background: 'rgba(59,130,246,0.15)',
                        color: '#93c5fd',
                        borderColor: 'rgba(59,130,246,0.35)',
                        fontSize: '0.78rem',
                        padding: '6px 12px',
                        boxShadow: 'none'
                      }}
                    >
                      Lấy SQL khởi tạo toàn bộ CSDL (10 bảng)
                    </button>
                  </div>
                </div>
              )}

              {/* ─── Chế độ Offline (Lưu dữ liệu trực tiếp trên thiết bị) ─── */}
              <div style={{
                marginTop: '16px',
                padding: '14px 16px',
                borderRadius: '12px',
                background: isOfflineMode ? '#ecfdf5' : '#f8fafc',
                border: isOfflineMode ? '1.5px solid #6ee7b7' : '1.5px solid #cbd5e1',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontWeight: '700', fontSize: '0.88rem', color: isOfflineMode ? '#047857' : '#1e293b' }}>
                      {isOfflineMode ? '📴 Đang chạy Chế độ Offline (Lưu trực tiếp trên thiết bị)' : '☁️ Chế độ lưu trữ (Online đám mây / Offline trên máy)'}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: '2px', lineHeight: 1.45 }}>
                      {isOfflineOnlyBuild
                        ? 'Bản cài đặt Offline độc lập (.EXE): không cần mạng Internet, toàn bộ dữ liệu lưu trực tiếp trên máy tính này. Dùng tab Sao lưu để xuất/nhập file .json khi cần.'
                        : isOfflineMode
                          ? 'Toàn bộ dữ liệu đang được lưu trực tiếp trên thiết bị này, dùng được ngay cả khi tắt Wifi/4G. Bấm chuyển lại Online nếu muốn đồng bộ Supabase.'
                          : 'Bật chế độ Offline nếu bạn muốn dùng không cần mạng và lưu toàn bộ dữ liệu trực tiếp trên máy tính hoặc điện thoại này.'}
                    </div>
                  </div>
                  {!isOfflineOnlyBuild && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = !isOfflineMode;
                        const msg = next
                          ? 'Chuyển sang Chế độ Offline? Ứng dụng sẽ tải lại và lưu toàn bộ dữ liệu trực tiếp trên thiết bị này (không cần Internet).'
                          : 'Chuyển lại Chế độ Online (Đồng bộ đám mây Supabase)? Ứng dụng sẽ tải lại.';
                        if (window.confirm(msg)) {
                          setOfflineLocalMode(next);
                        }
                      }}
                      style={{
                        padding: '7px 14px',
                        borderRadius: '8px',
                        border: 'none',
                        background: isOfflineMode ? '#0284c7' : '#059669',
                        color: '#ffffff',
                        fontWeight: '700',
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {isOfflineMode ? '☁️ Chuyển về Online' : '📴 Bật chế độ Offline'}
                    </button>
                  )}
                </div>
              </div>

              {/* ─── Chuẩn hóa số hộ khẩu sang HK-6 số cuối CCCD ─── */}
              <HouseholdCodeStandardizer />

              {/* ─── Tích hợp địa chỉ (Số nhà, Ngách, Ngõ, Đường) từ Excel ─── */}
              <HouseholdAddressImporter />

              {/* ─── Bản đồ địa chính / Quy hoạch (.dwg / .pdf / ảnh) ─── */}
              <CadastralMapUploader
                onOpenViewer={() => {
                  setSettingsOpen(false);
                  sessionStorage.setItem('open_cadastral_map_tab', 'true');
                  setActiveTab('map');
                  window.dispatchEvent(new CustomEvent('open-cadastral-map-tab'));
                }}
              />

              {/* ─── Phần 3: Nguy hiểm ─── */}
              <div style={{ display: 'flex', gap: '10px', marginTop: '16px', flexDirection: 'column' }}>
                <div style={{ fontWeight: '700', fontSize: '0.8rem', color: 'var(--danger)', textTransform: 'uppercase', letterSpacing: '0.8px' }}>
                  ⚠️ Vùng nguy hiểm
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ flex: 1, justifyContent: 'center', borderColor: 'var(--danger)', color: 'var(--danger)' }}
                    onClick={handleClearDatabase}
                  >
                    🔄 Khôi phục dữ liệu mẫu (Reset App)
                  </button>
                  {(userRole === 'admin' || userRole === 'super_admin') && (
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ flex: 1, justifyContent: 'center', backgroundColor: '#fef2f2', color: '#ef4444', border: '1px solid #fca5a5' }}
                      onClick={handleDeleteAllTrigger}
                    >
                      🗑️ Xóa toàn bộ dữ liệu CSDL
                    </button>
                  )}
                </div>
              </div>
                </>
              )}

              {settingsTab === 'backup' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  {/* Card 1: Xuất tệp sao lưu */}
                  <div style={{
                    background: 'linear-gradient(135deg, rgba(16,185,129,0.06), rgba(16,185,129,0.02))',
                    border: '1.5px solid rgba(16,185,129,0.25)',
                    borderRadius: '14px',
                    padding: '18px 20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '1.4rem' }}>💾</span>
                      <div>
                        <div style={{ fontWeight: '750', fontSize: '0.95rem', color: '#065f46' }}>
                          1. Sao lưu Cơ sở Dữ liệu (Tải về máy tính)
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '2px' }}>
                          Đóng gói toàn bộ dữ liệu hiện tại của {tdpName || 'Tổ dân phố'} thành 1 tệp JSON dự phòng an toàn.
                        </div>
                      </div>
                    </div>

                    {/* Quick Stats of Current Data */}
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                      gap: '8px',
                      background: 'white',
                      padding: '12px',
                      borderRadius: '10px',
                      border: '1px solid #d1fae5'
                    }}>
                      <div style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Hộ gia đình</div>
                        <div style={{ fontSize: '1.05rem', fontWeight: '800', color: '#059669' }}>
                          {backupStats?.households !== undefined ? `${backupStats.households.toLocaleString('vi-VN')} hộ` : '...'}
                        </div>
                      </div>
                      <div style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Nhân khẩu</div>
                        <div style={{ fontSize: '1.05rem', fontWeight: '800', color: '#059669' }}>
                          {backupStats?.residents !== undefined ? `${backupStats.residents.toLocaleString('vi-VN')} người` : '...'}
                        </div>
                      </div>
                      <div style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Bản ghi thu chi</div>
                        <div style={{ fontSize: '1.05rem', fontWeight: '800', color: '#059669' }}>
                          {backupStats?.financial !== undefined ? `${backupStats.financial.toLocaleString('vi-VN')} phiếu` : '...'}
                        </div>
                      </div>
                      <div style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Biên lai quỹ hộ</div>
                        <div style={{ fontSize: '1.05rem', fontWeight: '800', color: '#059669' }}>
                          {backupStats?.funds !== undefined ? `${backupStats.funds.toLocaleString('vi-VN')} lượt` : '...'}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleExportBackup}
                      disabled={isExportingBackup}
                      style={{
                        padding: '12px 18px',
                        borderRadius: '10px',
                        border: 'none',
                        backgroundColor: '#059669',
                        color: 'white',
                        fontWeight: '700',
                        fontSize: '0.9rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        boxShadow: '0 4px 6px -1px rgba(5,150,105,0.25)',
                        transition: 'all 0.2s ease'
                      }}
                      onMouseOver={(e) => e.currentTarget.style.backgroundColor = '#047857'}
                      onMouseOut={(e) => e.currentTarget.style.backgroundColor = '#059669'}
                    >
                      {isExportingBackup ? '⏳ Đang kết xuất tệp sao lưu...' : '💾 Tải tệp sao lưu CSDL (.json) về máy ngay'}
                    </button>
                  </div>

                  {/* Card 2: Phục hồi tệp sao lưu */}
                  <div style={{
                    background: 'linear-gradient(135deg, rgba(59,130,246,0.06), rgba(59,130,246,0.02))',
                    border: '1.5px solid rgba(59,130,246,0.25)',
                    borderRadius: '14px',
                    padding: '18px 20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '1.4rem' }}>📥</span>
                      <div>
                        <div style={{ fontWeight: '750', fontSize: '0.95rem', color: '#1e40af' }}>
                          2. Phục hồi Cơ sở Dữ liệu từ tệp sao lưu (.json)
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '2px' }}>
                          Chọn tệp JSON đã lưu trước đây để phục hồi lại dữ liệu vào phần mềm.
                        </div>
                      </div>
                    </div>

                    {/* File Picker button */}
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                      <input
                        type="file"
                        id="backup-file-input"
                        accept=".json"
                        onChange={handleSelectBackupFile}
                        style={{ display: 'none' }}
                      />
                      <label
                        htmlFor="backup-file-input"
                        style={{
                          padding: '10px 16px',
                          borderRadius: '8px',
                          border: '1.5px dashed #3b82f6',
                          backgroundColor: '#eff6ff',
                          color: '#2563eb',
                          fontWeight: '750',
                          fontSize: '0.85rem',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          transition: 'all 0.2s'
                        }}
                      >
                        📂 Chọn tệp sao lưu (.json) từ máy tính...
                      </label>
                      {backupFileInfo && (
                        <span style={{ fontSize: '0.8rem', color: '#475569', fontWeight: '600' }}>
                          Đã chọn: <code style={{ color: '#2563eb' }}>{backupFileInfo.name}</code> ({backupFileInfo.size})
                        </span>
                      )}
                    </div>

                    {/* File Preview Card if selected */}
                    {backupFileInfo && (
                      <div style={{
                        background: 'white',
                        border: '1.5px solid #93c5fd',
                        borderRadius: '10px',
                        padding: '14px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px'
                      }}>
                        <div style={{ fontSize: '0.82rem', color: '#1e3a8a', fontWeight: '700' }}>
                          📋 Thông tin bản sao lưu chuẩn bị khôi phục:
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#334155', lineHeight: '1.6' }}>
                          • Địa bàn: <strong>{backupFileInfo.tdp_name}</strong><br />
                          • Thời điểm sao lưu: <strong>{backupFileInfo.exported_at}</strong><br />
                          • Dữ liệu bao gồm: <strong>{backupFileInfo.counts.households}</strong> hộ dân, <strong>{backupFileInfo.counts.residents}</strong> nhân khẩu, <strong>{backupFileInfo.counts.financial_records}</strong> bản ghi thu chi, <strong>{backupFileInfo.counts.household_funds}</strong> biên lai quỹ.
                        </div>
                        <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                          <button
                            type="button"
                            onClick={handleExecuteRestore}
                            disabled={isImportingBackup}
                            style={{
                              flex: 1,
                              padding: '10px 16px',
                              borderRadius: '8px',
                              border: 'none',
                              backgroundColor: '#2563eb',
                              color: 'white',
                              fontWeight: '750',
                              fontSize: '0.85rem',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px'
                            }}
                          >
                            {isImportingBackup ? '⏳ Đang khôi phục dữ liệu...' : '🚀 Bắt đầu khôi phục dữ liệu ngay'}
                          </button>
                          <button
                            type="button"
                            onClick={() => { setBackupFileInfo(null); setBackupFileRaw(null); }}
                            style={{
                              padding: '10px 14px',
                              borderRadius: '8px',
                              border: '1px solid #cbd5e1',
                              backgroundColor: 'white',
                              color: '#64748b',
                              fontWeight: '600',
                              fontSize: '0.82rem',
                              cursor: 'pointer'
                            }}
                          >
                            Hủy chọn
                          </button>
                        </div>
                      </div>
                    )}

                    <div style={{ fontSize: '0.74rem', color: '#64748b', fontStyle: 'italic', lineHeight: '1.4' }}>
                      💡 <strong>Mẹo an toàn:</strong> Bạn nên sao lưu tệp CSDL về máy định kỳ (hàng tuần hoặc hàng tháng). Trong mọi trường hợp nếu có máy khác hoặc người dùng thao tác nhầm, bạn luôn có thể phục hồi lại chuẩn xác 100%.
                    </div>
                  </div>
                </div>
              )}

              <div className="form-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setSettingsOpen(false)}>
                  {settingsTab === 'backup' ? 'Đóng' : 'Hủy bỏ'}
                </button>
                {settingsTab === 'general' && (
                  <button type="submit" className="btn btn-primary">💾 Lưu cấu hình</button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Custom Delete All Data Confirmation Modal */}
      {isDeleteAllModalOpen && (
        <div className="modal-overlay" style={{ zIndex: 11000, background: 'rgba(15, 23, 42, 0.7)' }}>
          <div className="modal-content" style={{ maxWidth: '450px', border: '2px solid #ef4444', borderRadius: '16px', boxShadow: '0 20px 25px -5px rgba(239, 68, 68, 0.2)' }}>
            <div className="modal-header" style={{ backgroundColor: '#fef2f2', borderBottom: '1px solid #fee2e2', padding: '16px 24px', borderTopLeftRadius: '14px', borderTopRightRadius: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ color: '#dc2626', margin: 0, fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                ⚠️ CẢNH BÁO NGUY HIỂM
              </h2>
              <button className="close-btn" style={{ color: '#dc2626', background: 'none', border: 'none', cursor: 'pointer' }} onClick={() => setIsDeleteAllModalOpen(false)}><X size={24} /></button>
            </div>
            <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <p style={{ margin: 0, fontSize: '0.92rem', color: '#475569', lineHeight: '1.6', textAlign: 'left' }}>
                Bạn đang thực hiện thao tác <strong>XÓA SẠCH TOÀN BỘ DỮ LIỆU</strong> nhân khẩu và hộ gia đình khỏi cơ sở dữ liệu hệ thống.
                <br />
                <span style={{ color: '#dc2626', fontWeight: 'bold' }}>Hành động này KHÔNG THỂ PHỤC HỒI!</span>
              </p>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', textAlign: 'left' }}>
                <label style={{ fontSize: '0.8rem', fontWeight: '700', color: '#475569' }}>
                  Nhập chữ <strong>XOA</strong> để xác nhận:
                </label>
                <input
                  type="text"
                  placeholder="Gõ chữ XOA viết hoa..."
                  value={deleteConfirmInput}
                  onChange={(e) => setDeleteConfirmInput(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1.5px solid #cbd5e1',
                    fontSize: '1rem',
                    fontWeight: 'bold',
                    textAlign: 'center',
                    textTransform: 'uppercase',
                    letterSpacing: '1px',
                    outline: 'none',
                    transition: 'all 0.2s'
                  }}
                  autoFocus
                />
              </div>

              <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsDeleteAllModalOpen(false)}
                  style={{ flex: 1, height: '40px', fontWeight: '600' }}
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={deleteConfirmInput !== 'XOA'}
                  onClick={async () => {
                    try {
                      setIsDeleteAllModalOpen(false);
                      setSettingsOpen(false);
                      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Đang tiến hành xóa toàn bộ dữ liệu...', type: 'warning' } }));
                      await db.deleteAllData();
                      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Đã xóa sạch toàn bộ dữ liệu thành công!', type: 'success' } }));
                      window.dispatchEvent(new CustomEvent('db-changed'));
                    } catch (e) {
                      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Lỗi khi xóa dữ liệu!', type: 'danger' } }));
                    }
                  }}
                  style={{
                    flex: 1,
                    height: '40px',
                    backgroundColor: deleteConfirmInput === 'XOA' ? '#dc2626' : '#fca5a5',
                    borderColor: deleteConfirmInput === 'XOA' ? '#dc2626' : '#fca5a5',
                    color: 'white',
                    fontWeight: '600',
                    cursor: deleteConfirmInput === 'XOA' ? 'pointer' : 'not-allowed'
                  }}
                >
                  Xác nhận Xóa
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showSqlPatchModal && (
        <div className="modal-overlay" style={{ zIndex: 10001, background: 'rgba(15, 23, 42, 0.85)' }}>
          <div className="modal-content medium" style={{ background: '#1e293b', border: '1px solid rgba(239, 68, 68, 0.3)', maxWidth: '600px' }}>
            <div className="modal-header">
              <h2 style={{ margin: 0, color: 'white', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.25rem' }}>
                🛠️ {missingTables.includes('all') ? 'SQL Cấu trúc toàn bộ Cơ sở dữ liệu' : 'SQL Cập nhật Bảng bị thiếu'}
              </h2>
              <button className="close-btn" onClick={handleCloseSqlModal}><X size={24} /></button>
            </div>
            <div style={{ padding: '16px 0', display: 'flex', flexDirection: 'column', gap: '12px', textAlign: 'left' }}>
              <p style={{ fontSize: '0.88rem', color: '#94a3b8', margin: 0, lineHeight: '1.5' }}>
                Vui lòng làm theo các bước dưới đây để bổ sung cấu trúc bảng vào cơ sở dữ liệu Supabase của bạn:
              </p>
              <ol style={{ fontSize: '0.85rem', color: '#cbd5e1', paddingLeft: '20px', margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <li>Truy cập vào trang quản trị <strong><a href="https://supabase.com/Bảng điều khiển" target="_blank" rel="noreferrer" style={{ color: '#3b82f6', textDecoration: 'underline' }}>Supabase Bảng điều khiển</a></strong>.</li>
                <li>Mở dự án của bạn, chọn mục <strong>SQL Editor</strong> ở thanh menu bên trái.</li>
                <li>Nhấn <strong>New Query</strong>, dán toàn bộ đoạn mã SQL dưới đây vào khung soạn thảo.</li>
                <li>Nhấn nút <strong>Run</strong> để chạy lệnh tạo bảng. Sau đó quay lại ứng dụng này và tải lại trang.</li>
              </ol>

              <div style={{ position: 'relative', marginTop: '12px' }}>
                <textarea
                  readOnly
                  value={getSqlPatchForMissingTables(missingTables)}
                  style={{
                    width: '100%',
                    height: '240px',
                    background: '#0f172a',
                    color: '#38bdf8',
                    fontFamily: 'Consolas, Monaco, monospace',
                    fontSize: '0.8rem',
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    boxSizing: 'border-box',
                    resize: 'none',
                    outline: 'none'
                  }}
                  onClick={(e) => (e.target as HTMLTextAreaElement).select()}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    navigator.clipboard.writeText(getSqlPatchForMissingTables(missingTables));
                    const ev = new CustomEvent('show-toast', { 
                      detail: { message: 'Đã sao chép đoạn mã SQL cập nhật!', type: 'success' } 
                    });
                    window.dispatchEvent(ev);
                  }}
                  style={{
                    position: 'absolute',
                    right: '12px',
                    bottom: '16px',
                    fontSize: '0.78rem',
                    padding: '4px 10px',
                    height: 'auto',
                    minHeight: '28px',
                    borderRadius: '6px'
                  }}
                >
                  Sao chép SQL
                </button>
              </div>
            </div>
            <div className="form-actions" style={{ marginTop: '12px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleCloseSqlModal}
                style={{ width: '100%', justifyContent: 'center' }}
              >
                Đóng cửa sổ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Thông báo cập nhật phiên bản */}
      {showUpdateModal && (
        <div className="modal-overlay" style={{ zIndex: 99999, background: 'rgba(15, 23, 42, 0.95)' }}>
          <div className="modal-content" style={{ background: 'white', border: '2px solid #ef4444', maxWidth: '450px', textAlign: 'center', padding: '30px' }}>
            <div style={{ background: '#fef2f2', width: '64px', height: '64px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <ShieldCheck size={32} color="#ef4444" />
            </div>
            <h2 style={{ margin: '0 0 12px 0', color: '#1e293b', fontSize: '1.4rem' }}>Đã có phiên bản mới!</h2>
            <p style={{ margin: '0 0 24px 0', color: '#475569', fontSize: '1rem', lineHeight: '1.6' }}>
              Phiên bản hiện tại ({APP_VERSION}) đã cũ. Hệ thống đã nâng cấp lên phiên bản <strong>{latestAppVersion}</strong> với nhiều tính năng mới và sửa lỗi.
              <br /><br />
              Vui lòng liên hệ với Quản trị viên (Admin) hoặc kiểm tra nhóm Zalo để nhận file cài đặt <strong>.exe</strong> mới nhất nhé!
            </p>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', justifyContent: 'center', padding: '12px', fontSize: '1rem', background: '#ef4444', borderColor: '#dc2626' }}
              onClick={() => {
                // Có thể cho phép họ tiếp tục bằng cách ẩn đi, nhưng để ép buộc thì chỉ ẩn nếu họ quyết định "Đã hiểu" (nếu không chặn cứng).
                // Ở đây mình cho phép đóng tạm để đề phòng lỗi, nhưng mỗi lần load lại đều báo.
                setShowUpdateModal(false);
              }}
            >
              Tôi đã hiểu
            </button>
          </div>
        </div>
      )}

      {/* Custom Role PIN Prompt Modal - 2D Light Blue */}
      {pinPrompt && (
        <RolePinModal
          roleLabel={pinPrompt.label}
          role={pinPrompt.role}
          onConfirm={(pin) => {
            const defaultPins: Record<string, string> = {
              admin: '9999',
              to_truong: '0000',
              bi_thu: '1111',
              mat_tran: '2222',
              chung: '3333',
              chi_hoi_phu_nu: '4444',
              ke_toan: '5555',
              an_ninh: '6666',
              thu_quy: '7777'
            };
            const correctPin = localStorage.getItem(`role_pin_${pinPrompt.role}`) || defaultPins[pinPrompt.role];
            
            if (pin !== correctPin) {
              // Reset dropdown selection visually
              const selectElement = document.querySelector('.role-switcher-container select') as HTMLSelectElement;
              if (selectElement) selectElement.value = userRole;
              
              const ev = new CustomEvent('show-toast', { 
                detail: { message: '❌ Mã PIN xác nhận vai trò không chính xác!', type: 'danger' } 
              });
              window.dispatchEvent(ev);
              setPinPrompt(null);
              return;
            }
            
            // Mark as verified on this device
            localStorage.setItem(`role_verified_${pinPrompt.role}`, 'true');
            executeRoleChange(pinPrompt.role);
            setPinPrompt(null);
          }}
          onCancel={() => {
            // Reset dropdown selection visually
            const selectElement = document.querySelector('.role-switcher-container select') as HTMLSelectElement;
            if (selectElement) selectElement.value = userRole;
            setPinPrompt(null);
          }}
        />
      )}
      {showOnboarding && (
        <OnboardingModal
          onComplete={handleOnboardingComplete}
          onSkip={handleOnboardingSkip}
        />
      )}

      {/* ═══ FLOATING BUTTONS: Zalo + AI Chat (always visible) ═══ */}
      <>
          {/* Floating Button Group — Zalo trên / AI dưới (trên mobile ẩn nút AI nổi vì đã có nút AI giữa thanh dưới) */}
          <div style={{
            position: 'fixed',
            bottom: isMobileViewport ? '78px' : '20px',
            right: isMobileViewport ? '10px' : '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            zIndex: 1200,
            alignItems: 'center'
          }}>
            {/* Zalo Button */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
              <button
                onClick={() => { setZaloOpen(v => !v); setAiChatOpen(false); }}
                title="Nhóm Zalo hỗ trợ"
                style={{
                  width: isMobileViewport ? '42px' : '52px',
                  height: isMobileViewport ? '42px' : '52px',
                  borderRadius: isMobileViewport ? '13px' : '16px',
                  background: zaloOpen ? '#0068ff' : '#fff',
                  border: `2px solid ${zaloOpen ? '#0068ff' : '#dbeafe'}`,
                  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: zaloOpen ? '0 6px 18px rgba(0,104,255,0.35)' : '0 4px 14px rgba(0,104,255,0.18)',
                  transition: 'all 0.2s ease', padding: 0, overflow: 'hidden'
                }}
              >
                <svg viewBox="0 0 48 48" width={isMobileViewport ? '30' : '38'} height={isMobileViewport ? '30' : '38'} xmlns="http://www.w3.org/2000/svg">
                  <rect width="48" height="48" rx="12" fill={zaloOpen ? '#0068ff' : '#fff'}/>
                  <text x="6" y="29" fontFamily="Arial, sans-serif" fontWeight="900" fontSize="16" fill={zaloOpen ? '#fff' : '#0068ff'} letterSpacing="-0.5">Zalo</text>
                  <path d="M8 36 Q14 44 22 40" stroke={zaloOpen ? '#fff' : '#0068ff'} strokeWidth="3" fill="none" strokeLinecap="round"/>
                </svg>
              </button>
              {!isMobileViewport && (
                <span style={{ fontSize: '0.65rem', fontWeight: '600', color: '#64748b', letterSpacing: '0.2px' }}>Zalo</span>
              )}
            </div>

            {/* AI Chat Button (chỉ hiện ở desktop; mobile dùng nút Bot ở giữa thanh đáy) */}
            {!isMobileViewport && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                <button
                  onClick={() => { setAiChatOpen(v => !v); setZaloOpen(false); }}
                  title="Chat với Trợ lý AI"
                  style={{
                    width: '52px', height: '52px', borderRadius: '16px',
                    background: aiChatOpen ? '#2563eb' : '#fff',
                    border: `2px solid ${aiChatOpen ? '#2563eb' : '#bfdbfe'}`,
                    color: aiChatOpen ? '#fff' : '#2563eb',
                    cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    boxShadow: aiChatOpen ? '0 6px 18px rgba(37,99,235,0.35)' : '0 4px 14px rgba(37,99,235,0.18)',
                    transition: 'all 0.2s ease', flexShrink: 0
                  }}
                >
                  <Bot size={26} />
                </button>
                <span style={{ fontSize: '0.65rem', fontWeight: '600', color: '#64748b', letterSpacing: '0.2px' }}>Trợ lý AI</span>
              </div>
            )}
          </div>


          {/* Zalo Popup — hiển thị bên trái nút Zalo */}
          {zaloOpen && (
            <div style={{
              position: 'fixed',
              bottom: isMobileViewport ? '128px' : '100px',
              right: isMobileViewport ? '12px' : '90px',
              zIndex: 1300,
              background: '#fff', border: '2px solid #dbeafe',
              borderRadius: '16px', padding: '20px',
              boxShadow: '0 8px 32px rgba(0,104,255,0.14)',
              width: '260px',
              animation: 'fadeIn 0.2s ease-out'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <span style={{ fontWeight: '700', fontSize: '0.95rem', color: '#1e40af' }}>Nhóm Zalo Hỗ trợ</span>
                <button onClick={() => setZaloOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', padding: '2px' }}><X size={18} /></button>
              </div>
              <div style={{ textAlign: 'center', marginBottom: '12px' }}>
                <div style={{ fontSize: '0.78rem', color: '#64748b', marginBottom: '10px' }}>Trang Hỗ Trợ Ứng Dụng · Nhóm Zalo</div>
                {/* Zalo QR — dùng iframe Zalo */}
                <div style={{
                  width: '180px', height: '180px', margin: '0 auto', borderRadius: '10px',
                  overflow: 'hidden', border: '1.5px solid #e2e8f0',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: '#f8fafc'
                }}>
                  <img
                    src="https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=https://zalo.me/g/llmncb888&color=000000&bgcolor=ffffff&margin=10"
                    alt="Zalo QR"
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  />
                </div>
                <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '8px' }}>Quét mã QR bằng Zalo để tham gia</div>
              </div>
              <a
                href="https://zalo.me/g/llmncb888"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                  background: '#0068ff', color: '#fff', borderRadius: '10px',
                  padding: '9px 0', fontWeight: '700', fontSize: '0.88rem',
                  textDecoration: 'none', width: '100%', transition: 'opacity 0.15s'
                }}
              >
                Tham gia nhóm Zalo
              </a>
            </div>
          )}

          {/* AI Chat Widget — hiển thị bên trái nút Bot */}
          {aiChatOpen && (
            <div style={{
              position: 'fixed',
              bottom: isMobileViewport ? '76px' : '20px',
              right: isMobileViewport ? '12px' : '90px',
              zIndex: 1300,
              background: '#fff', border: '2px solid #bfdbfe',
              borderRadius: '16px',
              boxShadow: '0 8px 32px rgba(37,99,235,0.14)',
              width: '390px', maxWidth: isMobileViewport ? 'calc(100vw - 24px)' : 'calc(100vw - 104px)', height: '520px', maxHeight: isMobileViewport ? 'calc(100vh - 100px)' : 'calc(100vh - 48px)',
              display: 'flex', flexDirection: 'column',
              animation: 'fadeIn 0.2s ease-out',
              overflow: 'hidden'
            }}>
              {/* Header */}
              <div style={{
                background: '#eff6ff', borderBottom: '1.5px solid #bfdbfe',
                padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '10px'
              }}>
                <div style={{
                  width: '32px', height: '32px', background: '#2563eb', borderRadius: '8px',
                  display: 'flex', alignItems: 'center', justifyContent: 'center'
                }}>
                  <Bot size={18} color="#fff" />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: '700', fontSize: '0.9rem', color: '#1e40af' }}>Trợ lý AI đa năng</div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Hỏi đáp mọi thứ • Xuất Word & Excel</div>
                </div>
                {miniChatMessages.length > 0 && (
                  <button
                    onClick={() => setMiniChatMessages([])}
                    title="Xóa cuộc trò chuyện"
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', padding: '2px 6px', fontSize: '0.72rem' }}
                  >
                    Làm mới
                  </button>
                )}
                <button onClick={() => setAiChatOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', padding: '2px' }}><X size={18} /></button>
              </div>

              {/* Messages */}
              <div id="ai-chat-messages" style={{
                flex: 1, overflowY: 'auto', padding: '14px 14px 8px 14px',
                display: 'flex', flexDirection: 'column', gap: '10px'
              }}>
                {miniChatMessages.length === 0 && (
                  <div style={{
                    textAlign: 'center', padding: '20px 14px',
                    color: '#64748b', fontSize: '0.82rem', lineHeight: '1.55'
                  }}>
                    <Bot size={32} color="#3b82f6" style={{ marginBottom: '8px' }} />
                    <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: '4px' }}>Xin chào! Tôi là Trợ lý AI đa năng.</div>
                    <div>Bạn có thể hỏi bất kỳ điều gì (kiến thức, pháp luật, đời sống, công việc...) hoặc yêu cầu soạn <strong>văn bản, báo cáo, bảng biểu</strong> để xuất ngay ra file <strong>Word / Excel</strong>!</div>
                  </div>
                )}
                {miniChatMessages.map((msg, idx) => {
                  const isHomeReadOnlyChat = userRole === 'demo' || userRole === 'trang_chu' || isGuestMode;
                  const cleanExportText = msg.content.replace(/\n\n---\n✅ Đã tự động xuất tệp.*$/s, '').trim();
                  const fileTitle = msg.suggestedTitle || 'Tai_lieu_AI';
                  const showWordPrimary = msg.taskType === 'word' || msg.taskType === 'both';
                  const showExcelPrimary = msg.taskType === 'excel' || msg.taskType === 'both';
                  return (
                  <div key={idx} style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start'
                  }}>
                    <div style={{
                      maxWidth: '90%',
                      background: msg.role === 'user' ? '#2563eb' : '#f1f5f9',
                      color: msg.role === 'user' ? '#fff' : '#1e293b',
                      borderRadius: msg.role === 'user' ? '12px 12px 2px 12px' : '12px 12px 12px 2px',
                      padding: '8px 12px',
                      fontSize: '0.83rem',
                      lineHeight: '1.45',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word'
                    }}>
                      {msg.content}
                    </div>
                    {msg.role === 'ai' && msg.content && msg.content.length > 20 && !msg.content.startsWith('⚠️') && !msg.content.startsWith('🔒') && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px', marginLeft: '2px' }}>
                        {!isHomeReadOnlyChat && (showWordPrimary || msg.taskType === 'excel' || msg.content.length > 100) && (
                          <button
                            onClick={() => exportTextToWordDocx(cleanExportText, fileTitle)}
                            style={{
                              background: showWordPrimary ? '#2563eb' : '#eff6ff',
                              border: '1px solid #bfdbfe',
                              borderRadius: '6px',
                              padding: '3px 8px',
                              fontSize: '0.72rem',
                              fontWeight: showWordPrimary ? 600 : 500,
                              color: showWordPrimary ? '#fff' : '#1d4ed8',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                            title={`Xuất ra tệp Word (.docx): ${fileTitle}`}
                          >
                            <Download size={12} /> Xuất Word
                          </button>
                        )}
                        {!isHomeReadOnlyChat && (showExcelPrimary || msg.taskType === 'word' || msg.content.length > 100) && (
                          <button
                            onClick={() => exportTextToExcelXlsx(cleanExportText, fileTitle)}
                            style={{
                              background: showExcelPrimary ? '#16a34a' : '#f0fdf4',
                              border: '1px solid #bbf7d0',
                              borderRadius: '6px',
                              padding: '3px 8px',
                              fontSize: '0.72rem',
                              fontWeight: showExcelPrimary ? 600 : 500,
                              color: showExcelPrimary ? '#fff' : '#15803d',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                            title={`Xuất ra tệp Excel (.xlsx): ${fileTitle}`}
                          >
                            <FileSpreadsheet size={12} /> Xuất Excel
                          </button>
                        )}
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(cleanExportText);
                            window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: 'Đã sao chép nội dung!', type: 'success' } }));
                          }}
                          style={{
                            background: '#f8fafc',
                            border: '1px solid #cbd5e1',
                            borderRadius: '6px',
                            padding: '3px 8px',
                            fontSize: '0.72rem',
                            color: '#475569',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                          title="Sao chép toàn bộ nội dung"
                        >
                          <Copy size={12} /> Sao chép
                        </button>
                      </div>
                    )}
                  </div>
                  );
                })}
                {miniChatLoading && (
                  <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                    <div style={{
                      background: '#f1f5f9', borderRadius: '12px 12px 12px 2px',
                      padding: '10px 14px', display: 'flex', gap: '4px', alignItems: 'center'
                    }}>
                      <span style={{ width: '6px', height: '6px', background: '#94a3b8', borderRadius: '50%', animation: 'bounce 1s infinite' }}></span>
                      <span style={{ width: '6px', height: '6px', background: '#94a3b8', borderRadius: '50%', animation: 'bounce 1s 0.2s infinite' }}></span>
                      <span style={{ width: '6px', height: '6px', background: '#94a3b8', borderRadius: '50%', animation: 'bounce 1s 0.4s infinite' }}></span>
                    </div>
                  </div>
                )}
              </div>

              {/* Input */}
              <div style={{
                borderTop: '1.5px solid #e2e8f0', padding: '10px 12px',
                display: 'flex', gap: '8px', alignItems: 'flex-end', background: '#fff'
              }}>
                <textarea
                  value={miniChatInput}
                  onChange={(e) => setMiniChatInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleMiniChatSend(); } }}
                  placeholder="Nhập yêu cầu... (Enter để gửi)"
                  rows={2}
                  style={{
                    flex: 1, border: '1.5px solid #e2e8f0', borderRadius: '10px',
                    padding: '8px 10px', fontSize: '0.83rem', resize: 'none',
                    outline: 'none', fontFamily: 'inherit', lineHeight: '1.4'
                  }}
                />
                <button
                  onClick={handleMiniChatSend}
                  disabled={!miniChatInput.trim() || miniChatLoading}
                  style={{
                    width: '38px', height: '38px', borderRadius: '10px',
                    background: miniChatInput.trim() && !miniChatLoading ? '#2563eb' : '#e2e8f0',
                    border: 'none', cursor: miniChatInput.trim() ? 'pointer' : 'default',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    flexShrink: 0, transition: 'background 0.2s'
                  }}
                >
                  <Send size={16} color={miniChatInput.trim() && !miniChatLoading ? '#fff' : '#94a3b8'} />
                </button>
              </div>
            </div>
          )}

          {/* Trợ lý ảo Nữ người Việt Nam ở góc dưới bên trái */}
          <VirtualAssistant 
            isSidebarOpen={isSidebarOpen}
            currentTab={activeTab}
            onNavigate={(tab) => {
              let targetTab = tab;
              if (tab === 'dashboard') targetTab = 'Bảng điều khiển';
              if (tab === 'party') targetTab = 'party-cell';
              if (tab === 'policies') targetTab = 'policy';
              if (tab === 'health') targetTab = 'healthcare';
              if (tab === 'veterans-elderly') targetTab = 'elderly';

              if (targetTab === 'settings') {
                handleOpenSettings();
              } else {
                setActiveTab(targetTab);
                setMobileShowLauncher(false);
                localStorage.setItem('active_tab', targetTab);
              }
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            userRole={userRole}
            householdCount={householdCount}
            residentCount={residentCount}
            temporaryResidentCount={temporaryResidentCount}
            partyMemberCount={partyMemberCount}
          />

          <style>{`
            @keyframes bounce { 0%,80%,100%{transform:translateY(0)} 40%{transform:translateY(-6px)} }
            @keyframes fadeInUp { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
          `}</style>
        </>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════
// HỢP THOẠI XÁC THỰC MÃ PIN VAI TRÒ (2D Light Blue Theme)
// ═══════════════════════════════════════════════════════════
const RolePinModal = ({ 
  roleLabel, 
  role,
  onConfirm, 
  onCancel 
}: { 
  roleLabel: string; 
  role: string;
  onConfirm: (pin: string) => void; 
  onCancel: () => void; 
}) => {
  const [pin, setPin] = useState('');
  const defaultPins: Record<string, string> = {
    admin: '9999',
    to_truong: '0000',
    bi_thu: '1111',
    mat_tran: '2222',
    chung: '3333',
    chi_hoi_phu_nu: '4444',
    ke_toan: '5555',
    an_ninh: '6666',
    thu_quy: '7777'
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      onConfirm(pin);
    }
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: 'rgba(15, 23, 42, 0.4)',
      backdropFilter: 'blur(4px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 99999,
      padding: '20px'
    }}>
      <div style={{
        background: '#f0f9ff', // Light blue background
        border: '1.5px solid #bae6fd',
        borderRadius: '16px',
        boxShadow: '0 20px 25px -5px rgba(3, 105, 161, 0.12), 0 10px 10px -5px rgba(3, 105, 161, 0.06)',
        width: '100%',
        maxWidth: '400px',
        overflow: 'hidden',
        animation: 'modalFadeIn 0.25s cubic-bezier(0.16, 1, 0.3, 1)'
      }}>
        {/* Header */}
        <div style={{
          background: 'linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%)',
          padding: '18px 20px',
          borderBottom: '1px solid #bae6fd',
          display: 'flex',
          alignItems: 'center',
          gap: '10px'
        }}>
          <span style={{ fontSize: '1.4rem' }}>🔑</span>
          <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#0369a1', fontWeight: '800' }}>Xác thực vai trò</h3>
        </div>

        {/* Body */}
        <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <p style={{ margin: 0, fontSize: '0.9rem', color: '#334155', lineHeight: '1.5' }}>
            Nhập mã PIN để chuyển sang vai trò <strong>{roleLabel}</strong>:
          </p>


          <input
            type="password"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Nhập mã PIN..."
            maxLength={10}
            style={{
              width: '100%',
              padding: '10px 12px',
              border: '1.5px solid #bae6fd',
              borderRadius: '8px',
              fontSize: '1rem',
              outline: 'none',
              textAlign: 'center',
              letterSpacing: '4px',
              fontWeight: 'bold',
              color: '#0369a1',
              backgroundColor: 'white',
              boxSizing: 'border-box'
            }}
          />
          <div style={{ fontSize: '0.78rem', color: '#64748b', fontStyle: 'italic', textAlign: 'center', marginTop: '2px' }}>
            💡 Nhập mã PIN 1 lần duy nhất trên máy này. Hệ thống sẽ tự động ghi nhớ vai trò này cho những lần sau.
          </div>
        </div>

        {/* Footer */}
        <div style={{
          padding: '12px 20px 18px',
          backgroundColor: '#f8fafc',
          borderTop: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'flex-end',
          gap: '10px'
        }}>
          <button
            onClick={onCancel}
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              backgroundColor: 'white',
              color: '#475569',
              fontSize: '0.85rem',
              fontWeight: '600',
              cursor: 'pointer',
              transition: 'all 0.15s ease'
            }}
            onMouseOver={(e) => e.currentTarget.style.backgroundColor = '#f1f5f9'}
            onMouseOut={(e) => e.currentTarget.style.backgroundColor = 'white'}
          >
            Hủy bỏ
          </button>
          <button
            onClick={() => onConfirm(pin)}
            style={{
              padding: '8px 20px',
              borderRadius: '8px',
              border: 'none',
              backgroundColor: '#0284c7',
              color: 'white',
              fontSize: '0.85rem',
              fontWeight: '600',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              boxShadow: '0 4px 6px -1px rgba(2, 132, 199, 0.3)'
            }}
            onMouseOver={(e) => e.currentTarget.style.backgroundColor = '#0369a1'}
            onMouseOut={(e) => e.currentTarget.style.backgroundColor = '#0284c7'}
          >
            Xác nhận
          </button>
        </div>
      </div>
      <style>{`
        @keyframes modalFadeIn {
          from { opacity: 0; transform: scale(0.96); }
          to { opacity: 1; transform: scale(1); }
        }
      `}</style>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════
// HỢP THOẠI HƯỚNG DẪN THIẾT LẬP NHANH (Onboarding Wizard)
// ═══════════════════════════════════════════════════════════
const OnboardingModal = ({
  onComplete,
  onSkip
}: {
  onComplete: (tdpName: string, adminPin: string) => Promise<void>;
  onSkip: () => void;
}) => {
  const [step, setStep] = useState(1);
  const [tdpInput, setTdpInput] = useState('');
  const [pinInput, setPinInput] = useState('9999');
  const [loading, setLoading] = useState(false);

  const handleNext = () => {
    if (step === 1 && !tdpInput.trim()) {
      const ev = new CustomEvent('show-toast', { 
        detail: { message: '⚠️ Vui lòng nhập tên  của bạn!', type: 'warning' } 
      });
      window.dispatchEvent(ev);
      return;
    }
    if (step === 2 && (!pinInput.trim() || pinInput.length < 4)) {
      const ev = new CustomEvent('show-toast', { 
        detail: { message: '⚠️ Mã PIN quản trị phải có ít nhất 4 chữ số!', type: 'warning' } 
      });
      window.dispatchEvent(ev);
      return;
    }
    setStep(step + 1);
  };

  const handleBack = () => {
    setStep(step - 1);
  };

  const handleFinish = async () => {
    setLoading(true);
    try {
      await onComplete(tdpInput.trim(), pinInput.trim());
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: 'rgba(15, 23, 42, 0.45)',
      backdropFilter: 'blur(6px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 99999,
      padding: '20px'
    }}>
      <div style={{
        background: 'rgba(255, 255, 255, 0.95)',
        border: '1px solid rgba(255, 255, 255, 0.3)',
        borderRadius: '24px',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.15)',
        width: '100%',
        maxWidth: '500px',
        overflow: 'hidden',
        animation: 'modalFadeIn 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
        display: 'flex',
        flexDirection: 'column'
      }}>
        {/* Progress Bar */}
        <div style={{ display: 'flex', height: '6px', width: '100%', backgroundColor: '#f1f5f9' }}>
          <div style={{ width: `${(step / 3) * 100}%`, backgroundColor: '#10b981', transition: 'width 0.3s ease' }}></div>
        </div>

        {/* Modal content */}
        <div style={{ padding: '30px', flex: 1 }}>
          {step === 1 && (
            <div style={{ animation: 'fadeIn 0.2s ease', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ fontSize: '3rem', textAlign: 'center' }}>👋</div>
              <h2 style={{ fontSize: '1.4rem', fontWeight: '800', textAlign: 'center', color: '#0f172a', margin: 0 }}>Chào mừng bạn!</h2>
              <p style={{ fontSize: '0.9rem', color: '#64748b', textAlign: 'center', margin: '0 0 10px 0', lineHeight: '1.5' }}>
                Hệ thống Quản lý Dân cư TDP đã khởi tạo không gian làm việc riêng cho bạn. Hãy đặt tên  của bạn để bắt đầu.
              </p>
              
              <div className="form-group" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <label style={{ fontWeight: '700', fontSize: '0.85rem', color: '#334155' }}>
                  Tên  của bạn <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <Home size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                  <input
                    type="text"
                    placeholder="Ví dụ:  7 Phường Sầm Sơn"
                    value={tdpInput}
                    onChange={(e) => setTdpInput(e.target.value)}
                    style={{ padding: '12px 12px 12px 38px', width: '100%', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.95rem' }}
                    autoFocus
                  />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div style={{ animation: 'fadeIn 0.2s ease', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ fontSize: '3rem', textAlign: 'center' }}>🔑</div>
              <h2 style={{ fontSize: '1.4rem', fontWeight: '800', textAlign: 'center', color: '#0f172a', margin: 0 }}>Mã PIN Quản trị</h2>
              <p style={{ fontSize: '0.9rem', color: '#64748b', textAlign: 'center', margin: '0 0 10px 0', lineHeight: '1.5' }}>
                Quyền chỉnh sửa dữ liệu, quản lý tài chính và cài đặt hệ thống được bảo vệ bởi mã PIN Quản trị. Hãy đổi mã PIN này theo ý bạn.
              </p>
              
              <div className="form-group" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <label style={{ fontWeight: '700', fontSize: '0.85rem', color: '#334155' }}>
                  Mã PIN Quản trị mới của bạn (Số) <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <KeyRound size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                  <input
                    type="text"
                    placeholder="Nhập 4-10 chữ số (Ví dụ: 9999)"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                    style={{ padding: '12px 12px 12px 38px', width: '100%', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '0.95rem', letterSpacing: '4px', textAlign: 'center', fontWeight: 'bold' }}
                    maxLength={10}
                    autoFocus
                  />
                </div>
                <span style={{ fontSize: '0.75rem', color: '#94a3b8', fontStyle: 'italic' }}>
                  * Nhớ kỹ mã này để truy cập các tính năng quản lý. Mã mặc định là 9999.
                </span>
              </div>
            </div>
          )}

          {step === 3 && (
            <div style={{ animation: 'fadeIn 0.2s ease', display: 'flex', flexDirection: 'column', gap: '16px', alignItems: 'center' }}>
              <div style={{ width: '60px', height: '60px', borderRadius: '50%', backgroundColor: '#d1fae5', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#10b981', fontSize: '1.8rem' }}>
                <Check size={28} />
              </div>
              <h2 style={{ fontSize: '1.4rem', fontWeight: '800', textAlign: 'center', color: '#0f172a', margin: 0 }}>Đã sẵn sàng!</h2>
              <p style={{ fontSize: '0.9rem', color: '#64748b', textAlign: 'center', margin: '0 0 10px 0', lineHeight: '1.5' }}>
                Thông tin thiết lập ban đầu của bạn:
              </p>

              <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '12px', width: '100%', display: 'flex', flexDirection: 'column', gap: '10px', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
                  <span style={{ color: '#64748b' }}>Tên địa bàn:</span>
                  <strong style={{ color: '#0f172a' }}>{tdpInput}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
                  <span style={{ color: '#64748b' }}>Mã PIN Quản trị:</span>
                  <strong style={{ color: '#0f172a', letterSpacing: '2px' }}>{pinInput}</strong>
                </div>
              </div>
              
              <p style={{ fontSize: '0.8rem', color: '#94a3b8', textAlign: 'center', margin: '10px 0 0 0' }}>
                Hệ thống sẽ tự động đăng nhập quyền Quản trị ngay sau khi bạn bấm Bắt đầu.
              </p>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div style={{ padding: '16px 30px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #f1f5f9', background: '#f8fafc', borderBottomLeftRadius: '24px', borderBottomRightRadius: '24px' }}>
          <div>
            {step === 1 && (
              <button 
                type="button" 
                onClick={onSkip}
                style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: '0.9rem', cursor: 'pointer', fontWeight: '500' }}
              >
                Bỏ qua
              </button>
            )}
            {step > 1 && (
              <button 
                type="button" 
                onClick={handleBack}
                disabled={loading}
                style={{ background: 'none', border: 'none', color: '#64748b', fontSize: '0.9rem', cursor: 'pointer', fontWeight: '500' }}
              >
                Quay lại
              </button>
            )}
          </div>

          <div style={{ display: 'flex', gap: '12px' }}>
            {step < 3 ? (
              <button
                type="button"
                onClick={handleNext}
                style={{
                  padding: '10px 20px',
                  borderRadius: '10px',
                  backgroundColor: '#10b981',
                  color: 'white',
                  border: 'none',
                  fontSize: '0.9rem',
                  fontWeight: '600',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 4px 6px -1px rgba(16, 185, 129, 0.2)'
                }}
              >
                Tiếp tục <ArrowRight size={16} />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                disabled={loading}
                style={{
                  padding: '10px 24px',
                  borderRadius: '10px',
                  backgroundColor: '#10b981',
                  color: 'white',
                  border: 'none',
                  fontSize: '0.9rem',
                  fontWeight: '600',
                  cursor: 'pointer',
                  boxShadow: '0 4px 6px -1px rgba(16, 185, 129, 0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                {loading ? 'Đang thiết lập...' : 'Bắt đầu sử dụng'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default App;
