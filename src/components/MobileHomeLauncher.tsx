import React, { useState, useMemo } from 'react';
import {
  Home,
  UserCircle,
  Bell,
  Search,
  X,
  ChevronDown,
  ChevronUp,
  Bot,
  ShieldCheck,
  Settings,
  LogOut,
  Check,
  CloudSun,
  Megaphone
} from 'lucide-react';
import './MobileHomeLauncher.css';

export const PUBLIC_SERVICE_PORTAL_URL = 'https://dichvucong.gov.vn/?fbclid=IwAR0vgIlv0nSEK_cMKpLW9eHJ2QLyNSsr1ZvqpIHnqdknHr4N5JTrS5YQp_Y';

export interface MobileMenuItem {
  id: string;
  icon: React.ElementType;
  label: string;
  group: string;
  badge?: number;
  badgeColor?: string;
}

export interface MobileNotifItem {
  id: string;
  text: string;
  time: string;
  type: string;
}

interface MobileHomeLauncherProps {
  tdpName: string;
  wardName: string;
  logoUrl?: string;
  displayUserName: string;
  weatherTemp: number;
  currentDateTime: Date;
  menuItems: MobileMenuItem[];
  notifList: MobileNotifItem[];
  householdCount: number;
  residentCount: number;
  onSelectItem: (itemId: string) => void;
}

const formatShortBadge = (n: number) =>
  n >= 1000 ? new Intl.NumberFormat('vi-VN').format(n) : String(n);

const DAY_NAMES = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

export const MobileHomeLauncher: React.FC<MobileHomeLauncherProps> = ({
  tdpName,
  wardName,
  logoUrl,
  displayUserName,
  weatherTemp,
  currentDateTime,
  menuItems,
  notifList,
  householdCount,
  residentCount,
  onSelectItem
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSlide, setActiveSlide] = useState(0);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [logoFailed, setLogoFailed] = useState(false);

  const shortDateText = `${DAY_NAMES[currentDateTime.getDay()]}, ${currentDateTime.getDate()}/${currentDateTime.getMonth() + 1}`;

  // Danh sách tin thông báo hiển thị trên thẻ "Thông báo, cảnh báo"
  const bannerSlides = useMemo(() => {
    if (notifList && notifList.length > 0) {
      return notifList.slice(0, 4).map(n => ({
        id: n.id,
        headline: n.text,
        sub: n.time || `Tổ dân phố ${tdpName} – ${wardName}`,
        targetTab: n.type || 'documents'
      }));
    }
    return [
      {
        id: 'default-1',
        headline: `CỔNG SỐ HÓA TỔ DÂN PHỐ ${tdpName.toUpperCase()}`,
        sub: `Hiện có ${new Intl.NumberFormat('vi-VN').format(householdCount)} hộ gia đình • ${new Intl.NumberFormat('vi-VN').format(residentCount)} nhân khẩu đang quản lý.`,
        targetTab: 'Bảng điều khiển'
      },
      {
        id: 'default-2',
        headline: 'CỔNG DỊCH VỤ CÔNG QUỐC GIA TRỰC TUYẾN',
        sub: 'Tra cứu thủ tục hành chính và nộp hồ sơ trực tuyến nhanh chóng cho công dân.',
        targetTab: 'public-service'
      }
    ];
  }, [notifList, tdpName, wardName, householdCount, residentCount]);

  const currentSlide = bannerSlides[activeSlide % bannerSlides.length] || bannerSlides[0];

  // Sắp xếp các phân nhóm kiểu ThanhHoa-S dựa trên đúng danh sách menuItems theo phân quyền hiện tại
  const groupedSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? menuItems.filter(i => i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q))
      : menuItems;

    // Đưa Dịch vụ công, Phản ánh kiến nghị, Bảng điều khiển, Hộ gia đình... lên nhóm đầu "Công dân & Dân cư" cho giống ứng dụng ThanhHoa-S
    const sectionDefs: { key: string; title: string; matchIds?: string[]; matchGroups?: string[] }[] = [
      {
        key: 'cong_dan',
        title: 'Công dân & Dân cư',
        matchIds: ['Bảng điều khiển', 'public-service', 'complaints', 'households', 'residents', 'map', 'residents-temp', 'residents-changes', 'policy', 'security', 'healthcare']
      },
      {
        key: 'dieu_hanh',
        title: 'Điều hành & Lịch họp',
        matchGroups: ['Điều hành', 'Biên bản & Lịch họp']
      },
      {
        key: 'doan_the',
        title: 'Tổ chức - Đoàn thể',
        matchGroups: ['Tổ chức - Đoàn thể']
      },
      {
        key: 'tai_chinh_tien_ich',
        title: 'Tài chính & Tiện ích',
        matchGroups: ['Tài chính', 'Tiện ích']
      }
    ];

    const usedIds = new Set<string>();
    const sections: { key: string; title: string; items: MobileMenuItem[] }[] = [];

    for (const def of sectionDefs) {
      let items: MobileMenuItem[] = [];
      if (def.matchIds) {
        // Giữ thứ tự ưu tiên theo matchIds
        for (const id of def.matchIds) {
          const found = filtered.find(it => it.id === id && !usedIds.has(it.id));
          if (found) {
            items.push(found);
            usedIds.add(found.id);
          }
        }
      }
      if (def.matchGroups) {
        for (const it of filtered) {
          if (!usedIds.has(it.id) && def.matchGroups.includes(it.group)) {
            items.push(it);
            usedIds.add(it.id);
          }
        }
      }
      if (items.length > 0) {
        sections.push({ key: def.key, title: def.title, items });
      }
    }

    // Phòng trường hợp còn mục nào chưa khớp nhóm
    const remaining = filtered.filter(it => !usedIds.has(it.id));
    if (remaining.length > 0) {
      sections.push({ key: 'other', title: 'Danh mục khác', items: remaining });
    }

    return sections;
  }, [menuItems, searchQuery]);

  const toggleGroup = (key: string) => {
    setExpandedGroups(prev => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="ths-mobile-launcher">
      {/* 1. Banner xanh phía trên giống ThanhHoa-S */}
      <div className="ths-banner">
        <svg className="ths-banner-bg-art" viewBox="0 0 400 140" preserveAspectRatio="none">
          <path d="M0 95 Q100 55 210 90 T400 75 L400 140 L0 140 Z" fill="#ffffff" />
          <path d="M20 95 L90 40 L160 95 M90 40 L90 95 M55 68 L125 68" stroke="#ffffff" strokeWidth="2.5" fill="none" />
          <circle cx="330" cy="36" r="26" fill="#fde047" opacity="0.45" />
        </svg>

        <div className="ths-banner-top">
          <div className="ths-brand">
            <div className="ths-logo-circle">
              {logoUrl && !logoFailed ? (
                <img
                  src={logoUrl}
                  alt="Logo"
                  style={{ width: '34px', height: '34px', objectFit: 'contain' }}
                  onError={() => setLogoFailed(true)}
                />
              ) : (
                <svg width="30" height="30" viewBox="0 0 32 32" fill="none">
                  <circle cx="16" cy="16" r="14" fill="#dc2626" />
                  <polygon points="16,7 18.6,13.2 25.3,13.7 20.1,18.1 21.7,24.7 16,21.1 10.3,24.7 11.9,18.1 6.7,13.7 13.4,13.2" fill="#facc15" />
                </svg>
              )}
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="ths-brand-title">TDP {tdpName}</div>
              <div className="ths-brand-sub">{wardName}</div>
            </div>
          </div>

          <div className="ths-top-right">
            <div className="ths-weather-pill">
              <CloudSun size={15} />
              <span>{weatherTemp}°C</span>
            </div>
            <button
              type="button"
              className="ths-search-btn"
              onClick={() => {
                setSearchOpen(v => !v);
                if (searchOpen) setSearchQuery('');
              }}
              title="Tìm nhanh chức năng"
            >
              {searchOpen ? <X size={17} /> : <Search size={17} />}
            </button>
          </div>
        </div>

        <div className="ths-banner-bottom">
          <div className="ths-greeting">
            Xin chào, <strong>{displayUserName}</strong>
          </div>
          <div className="ths-date-pill">{shortDateText}</div>
        </div>

        {searchOpen && (
          <div className="ths-search-box-wrap">
            <Search size={16} color="#64748b" />
            <input
              type="text"
              placeholder="Tìm nhanh mục chức năng..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                style={{ background: 'none', border: 'none', padding: 0, color: '#94a3b8', cursor: 'pointer' }}
              >
                <X size={15} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* 2. Nội dung các thẻ */}
      <div className="ths-body">
        {/* Thẻ Thông báo, cảnh báo */}
        {!searchQuery && (
          <div className="ths-notif-card">
            <div className="ths-notif-header">
              <div className="ths-notif-title">
                <span className="ths-notif-bar" />
                <span>Thông báo, cảnh báo</span>
              </div>
              <button
                type="button"
                className="ths-notif-more"
                onClick={() => onSelectItem('ward-documents')}
              >
                Xem thêm
              </button>
            </div>

            <div
              className="ths-notif-item"
              onClick={() => onSelectItem(currentSlide.targetTab)}
            >
              <div className="ths-notif-badge">
                <Megaphone size={18} color="#dc2626" style={{ marginBottom: '2px' }} />
                <span>Thông Báo</span>
              </div>
              <div className="ths-notif-content">
                <div className="ths-notif-headline">{currentSlide.headline}</div>
                <div className="ths-notif-sub">{currentSlide.sub}</div>
              </div>
            </div>

            {bannerSlides.length > 1 && (
              <div className="ths-dots">
                {bannerSlides.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`ths-dot ${idx === activeSlide % bannerSlides.length ? 'active' : ''}`}
                    onClick={() => setActiveSlide(idx)}
                    aria-label={`Tin ${idx + 1}`}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Các nhóm Icon kiểu ThanhHoa-S */}
        {groupedSections.map(sec => {
          const isExpanded = !!expandedGroups[sec.key] || !!searchQuery.trim();
          const hasMore = sec.items.length > 6;
          const visibleItems = isExpanded ? sec.items : sec.items.slice(0, 6);

          return (
            <div key={sec.key} className="ths-section">
              <div className="ths-ribbon-row">
                <div className="ths-ribbon">{sec.title}</div>
                <div className="ths-ribbon-stripes">
                  <span />
                  <span />
                </div>
              </div>

              <div className="ths-grid-card">
                <div className="ths-icon-grid">
                  {visibleItems.map((item, index) => {
                    const IconComp = item.icon;
                    const isPublicService = item.id === 'public-service';
                    const displayLabel = item.id === 'meetings-party' ? 'Lịch họp và biên bản chi bộ' : item.label;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className="ths-icon-item"
                        onClick={() => onSelectItem(item.id)}
                      >
                        <div className="ths-icon-circle-wrap">
                          <div className={`ths-icon-circle ${isPublicService ? 'is-dvc' : ''}`}>
                            {isPublicService ? (
                              /* Biểu tượng Dịch vụ công Quốc gia kiểu pin + quốc huy giống ThanhHoa-S */
                              <svg width="28" height="28" viewBox="0 0 32 32" fill="none">
                                <path
                                  d="M16 3C10.48 3 6 7.48 6 13c0 7.25 10 16 10 16s10-8.75 10-16c0-5.52-4.48-10-10-10z"
                                  fill="#0284c7"
                                />
                                <circle cx="16" cy="13" r="6" fill="#dc2626" stroke="#fde047" strokeWidth="1.3" />
                                <polygon
                                  points="16,8.8 17.2,11.5 20.1,11.8 17.9,13.7 18.6,16.5 16,14.9 13.4,16.5 14.1,13.7 11.9,11.8 14.8,11.5"
                                  fill="#facc15"
                                />
                              </svg>
                            ) : (
                              <IconComp size={25} strokeWidth={2} />
                            )}
                          </div>
                          {item.badge !== undefined && item.badge > 0 && (
                            <span
                              className="ths-icon-badge"
                              style={{ background: item.badgeColor || '#22c55e' }}
                            >
                              {formatShortBadge(item.badge)}
                            </span>
                          )}
                        </div>
                        <span className="ths-icon-label">
                          {index + 1}. {displayLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {hasMore && !searchQuery.trim() && (
                  <div style={{ textAlign: 'center' }}>
                    <button
                      type="button"
                      className="ths-expand-btn"
                      onClick={() => toggleGroup(sec.key)}
                    >
                      {isExpanded ? (
                        <>
                          Thu gọn <ChevronUp size={15} />
                        </>
                      ) : (
                        <>
                          Xem thêm <ChevronDown size={15} />
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {groupedSections.length === 0 && (
          <div style={{
            background: '#fff',
            borderRadius: '16px',
            padding: '28px 16px',
            textAlign: 'center',
            color: '#64748b',
            fontSize: '0.88rem'
          }}>
            Không tìm thấy mục nào phù hợp với "{searchQuery}".
          </div>
        )}
      </div>
    </div>
  );
};

interface MobileBottomNavProps {
  isHomeLauncherActive: boolean;
  userRole: string;
  isPublicGuest: boolean;
  displayUserName: string;
  roleDisplayLabel: string;
  notifList: MobileNotifItem[];
  canOpenSettings: boolean;
  onGoHomeLauncher: () => void;
  onChangeRole: (role: string) => void;
  onOpenAiChat: () => void;
  onSelectNotifTab: (tabId: string) => void;
  onOpenSettings: () => void;
  onLogout: () => void;
}

const ROLE_OPTIONS = [
  { value: 'demo', label: '👁️ Trang chủ (Chỉ xem)' },
  { value: 'admin', label: 'Quản trị hệ thống (Admin)' },
  { value: 'to_truong', label: 'Tổ trưởng dân phố' },
  { value: 'bi_thu', label: 'Bí thư Chi bộ' },
  { value: 'mat_tran', label: 'Trưởng ban Mặt trận' },
  { value: 'chi_hoi_phu_nu', label: 'Chi hội Phụ nữ' },
  { value: 'ke_toan', label: 'Kế toán' },
  { value: 'thu_quy', label: 'Thủ quỹ' },
  { value: 'chung', label: 'Cán bộ Chung' },
  { value: 'an_ninh', label: 'Dân quân / An ninh' }
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  isHomeLauncherActive,
  userRole,
  isPublicGuest,
  displayUserName,
  roleDisplayLabel,
  notifList,
  canOpenSettings,
  onGoHomeLauncher,
  onChangeRole,
  onOpenAiChat,
  onSelectNotifTab,
  onOpenSettings,
  onLogout
}) => {
  const [openSheet, setOpenSheet] = useState<'role' | 'notif' | 'account' | null>(null);

  return (
    <>
      <nav className="ths-bottom-nav" aria-label="Điều hướng di động">
        <button
          type="button"
          className={`ths-bottom-item ${isHomeLauncherActive && !openSheet ? 'active' : ''}`}
          onClick={() => {
            setOpenSheet(null);
            onGoHomeLauncher();
          }}
        >
          <Home size={20} />
          <span>Trang chủ</span>
        </button>

        <button
          type="button"
          className={`ths-bottom-item ${openSheet === 'role' ? 'active' : ''}`}
          onClick={() => setOpenSheet(prev => (prev === 'role' ? null : 'role'))}
        >
          <ShieldCheck size={20} />
          <span>Vai trò</span>
        </button>

        <div className="ths-bottom-center-wrap">
          <button
            type="button"
            className="ths-bottom-center-btn"
            onClick={() => {
              setOpenSheet(null);
              onOpenAiChat();
            }}
            title="Trợ lý AI thông minh"
          >
            <Bot size={25} />
          </button>
        </div>

        <button
          type="button"
          className={`ths-bottom-item ${openSheet === 'notif' ? 'active' : ''}`}
          onClick={() => setOpenSheet(prev => (prev === 'notif' ? null : 'notif'))}
        >
          <Bell size={20} />
          {notifList.length > 0 && (
            <span className="ths-bottom-notif-badge">
              {notifList.length > 99 ? '99+' : notifList.length}
            </span>
          )}
          <span>Thông báo</span>
        </button>

        <button
          type="button"
          className={`ths-bottom-item ${openSheet === 'account' ? 'active' : ''}`}
          onClick={() => setOpenSheet(prev => (prev === 'account' ? null : 'account'))}
        >
          <UserCircle size={20} />
          <span>Tài khoản</span>
        </button>
      </nav>

      {/* Sheet chọn Vai trò thao tác */}
      {openSheet === 'role' && (
        <div className="ths-sheet-overlay" onClick={() => setOpenSheet(null)}>
          <div className="ths-sheet" onClick={e => e.stopPropagation()}>
            <div className="ths-sheet-header">
              <h3>Chọn vai trò thao tác</h3>
              <button
                type="button"
                onClick={() => setOpenSheet(null)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>
            {isPublicGuest ? (
              <div style={{ padding: '14px', background: '#f8fafc', borderRadius: '12px', color: '#475569', fontSize: '0.88rem' }}>
                Bạn đang ở chế độ <strong>Xem công khai</strong>. Vui lòng đăng nhập tài khoản cán bộ để chuyển đổi vai trò thao tác.
              </div>
            ) : (
              ROLE_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  className={`ths-role-option ${userRole === opt.value ? 'active' : ''}`}
                  onClick={() => {
                    setOpenSheet(null);
                    onChangeRole(opt.value);
                  }}
                >
                  <span>{opt.label}</span>
                  {userRole === opt.value && <Check size={17} color="#0284c7" />}
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Sheet Thông báo */}
      {openSheet === 'notif' && (
        <div className="ths-sheet-overlay" onClick={() => setOpenSheet(null)}>
          <div className="ths-sheet" onClick={e => e.stopPropagation()}>
            <div className="ths-sheet-header">
              <h3>Thông báo & Cảnh báo ({notifList.length})</h3>
              <button
                type="button"
                onClick={() => setOpenSheet(null)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>
            {notifList.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '24px 12px', color: '#64748b', fontSize: '0.88rem' }}>
                Hiện không có cảnh báo hoặc kiến nghị mới.
              </div>
            ) : (
              notifList.map(n => (
                <div
                  key={n.id}
                  onClick={() => {
                    setOpenSheet(null);
                    onSelectNotifTab(n.type);
                  }}
                  style={{
                    padding: '11px 12px',
                    borderRadius: '12px',
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    marginBottom: '8px',
                    cursor: 'pointer'
                  }}
                >
                  <div style={{ fontSize: '0.86rem', fontWeight: 600, color: '#1e293b' }}>{n.text}</div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '4px' }}>{n.time}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Sheet Tài khoản */}
      {openSheet === 'account' && (
        <div className="ths-sheet-overlay" onClick={() => setOpenSheet(null)}>
          <div className="ths-sheet" onClick={e => e.stopPropagation()}>
            <div className="ths-sheet-header">
              <h3>Thông tin tài khoản</h3>
              <button
                type="button"
                onClick={() => setOpenSheet(null)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{
              padding: '14px',
              borderRadius: '14px',
              background: '#eff6ff',
              border: '1px solid #bfdbfe',
              marginBottom: '14px'
            }}>
              <div style={{ fontSize: '0.96rem', fontWeight: 800, color: '#1e3a8a' }}>{displayUserName}</div>
              <div style={{ fontSize: '0.8rem', color: '#0369a1', marginTop: '3px', fontWeight: 600 }}>
                Vai trò hiện tại: {roleDisplayLabel}
              </div>
            </div>

            <button
              type="button"
              className="ths-role-option"
              onClick={() => {
                setOpenSheet(null);
                window.open(PUBLIC_SERVICE_PORTAL_URL, '_blank', 'noopener,noreferrer');
              }}
            >
              <span>🌐 Mở Cổng Dịch vụ công Quốc gia</span>
            </button>

            {canOpenSettings && (
              <button
                type="button"
                className="ths-role-option"
                onClick={() => {
                  setOpenSheet(null);
                  onOpenSettings();
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <Settings size={17} color="#0284c7" /> Cấu hình hệ thống
                </span>
              </button>
            )}

            <button
              type="button"
              className="ths-role-option"
              style={{ borderColor: '#fecaca', background: '#fef2f2', color: '#dc2626', marginTop: '6px' }}
              onClick={() => {
                setOpenSheet(null);
                onLogout();
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <LogOut size={17} /> Đăng xuất tài khoản
              </span>
            </button>
          </div>
        </div>
      )}
    </>
  );
};
