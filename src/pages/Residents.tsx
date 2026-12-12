import { useState, useEffect, useRef, useMemo, useDeferredValue } from 'react';
import React from 'react';
import { 
  Search, 
  Filter, 
  UserPlus, 
  MoreHorizontal, 
  Edit2, 
  Trash2, 
  FileDown,
  FileUp,
  UserCheck,
  Baby,
  Users2,
  X,
  Printer,
  Eye,
  ShieldAlert
} from 'lucide-react';
import { db, generateUUID, mapToUUID } from '../services/db';
import { showToast } from '../utils/toast';
import { calculateExactAge, formatDateVN, autoFormatDateInput } from '../utils/dateUtils';
import type { Resident, Household } from '../types';
import ExcelJS from 'exceljs';
import { VoiceInputButton } from '../components/VoiceInputButton';
import { formatHouseholdCodeFromCccd, resolveUniqueHouseholdCodeFromCccd } from '../utils/householdCodeUtils';
import { FilterToggleButton, FilterDropdownPanel, ExportDropdownButton } from '../components/ToolbarDropdowns';


const MILESTONE_AGES = [70, 75, 80, 85, 90, 95, 100, 105, 110, 115, 120, 125, 130, 135, 140, 145, 150];

const getLongevityAge = (dobStr: string, targetYear: number) => {
  if (!dobStr) return -1;
  const parts = dobStr.split(/[-/]/);
  // Đối với định dạng YYYY-MM-DD, phần tử đầu tiên là năm. 
  // Đối với định dạng DD/MM/YYYY, phần tử cuối cùng là năm.
  let yearStr = parts[0];
  if (parts.length === 3 && parts[2].length === 4) {
    yearStr = parts[2];
  }
  const birthYear = parseInt(yearStr, 10);
  if (isNaN(birthYear) || birthYear <= 0) return -1;
  return targetYear - birthYear;
};

const parseCSV = (text: string) => {
  const lines: string[][] = [];
  
  const firstLine = text.split('\n')[0] || '';
  let delimiter = ',';
  if (firstLine.split(';').length > firstLine.split(',').length) delimiter = ';';
  if (firstLine.split('\t').length > firstLine.split(delimiter).length) delimiter = '\t';
  
  const rawLines = text.split(/\r\n|\n|\r/);
  
  for (let l = 0; l < rawLines.length; l++) {
    const line = rawLines[l];
    if (!line.trim()) continue;

    let row: string[] = [];
    let inQuotes = false;
    let entry = '';

    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      const next = line[i+1];
      
      if (c === '"') {
        if (!inQuotes && entry.trim() === '') {
          inQuotes = true;
        } else if (inQuotes) {
          if (next === '"') {
            entry += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          entry += '"';
        }
      } else if (c === delimiter && !inQuotes) {
        row.push(entry.trim());
        entry = '';
      } else {
        entry += c;
      }
    }
    
    row.push(entry.trim());
    if (row.some(cell => cell !== '')) {
      lines.push(row);
    }
  }
  
  return lines;
};

const formatToDisplayDate = (dateStr: string) => {
  return formatDateVN(dateStr);
};

const formatToDbDate = (dateStr: string) => {
  if (!dateStr) return '';
  if (dateStr.includes('/')) {
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      const day = parts[0].padStart(2, '0');
      const month = parts[1].padStart(2, '0');
      const year = parts[2];
      return `${year}-${month}-${day}`;
    }
  }
  return dateStr;
};

const isValidDate = (dateStr: string) => {
  const dateRegex = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
  if (!dateRegex.test(dateStr.trim())) {
    return false;
  }
  const match = dateStr.trim().match(dateRegex);
  if (match) {
    const day = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    const year = parseInt(match[3], 10);
    if (day < 1 || day > 31 || month < 1 || month > 12 || year < 1850 || year > new Date().getFullYear()) {
      return false;
    }
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
      return false;
    }
  }
  return true;
};

const formatNumber = (num: number) => {
  if (num === undefined || num === null || isNaN(num)) return '0';
  return new Intl.NumberFormat('vi-VN').format(num);
};

const SearchableHouseholdSelect = ({ households, residents, value, onChange }: { households: Household[], residents: Resident[], value: string, onChange: (val: string) => void }) => {
  const [search, setSearch] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedHousehold = households.find(h => h.id === value);
  let displayValue = '-- Chọn hộ dân cư trú --';
  if (selectedHousehold) {
    const headRes = residents.find(r => r.id === selectedHousehold.head_of_household_id);
    displayValue = `${selectedHousehold.address} (Chủ hộ: ${headRes ? headRes.full_name : selectedHousehold.household_number})`;
  }

  const filtered = households.filter(h => {
    if (!search) return true;
    const headRes = residents.find(r => r.id === h.head_of_household_id);
    const text = `${h.address} ${headRes ? headRes.full_name : h.household_number}`.toLowerCase();
    return text.includes(search.toLowerCase());
  }).slice(0, 50);

  return (
    <div ref={wrapperRef} style={{ position: 'relative', width: '100%' }}>
      <div 
        onClick={() => setIsOpen(!isOpen)}
        style={{ 
          padding: '10px', 
          border: '1px solid var(--border)', 
          borderRadius: '8px', 
          backgroundColor: 'white', 
          cursor: 'pointer',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayValue}</span>
        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>▼</span>
      </div>

      {isOpen && (
        <div style={{
          position: 'absolute',
          top: '100%',
          left: 0,
          right: 0,
          marginTop: '4px',
          backgroundColor: 'white',
          border: '1px solid var(--border)',
          borderRadius: '8px',
          boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)',
          zIndex: 50,
          maxHeight: '280px',
          display: 'flex',
          flexDirection: 'column'
        }}>
          <input
            type="text"
            placeholder="Tìm theo tên chủ hộ, địa chỉ..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ margin: '8px', padding: '8px', border: '1px solid var(--border)', borderRadius: '6px', outline: 'none' }}
            autoFocus
          />
          <div style={{ overflowY: 'auto', flex: 1, paddingBottom: '8px' }}>
            <div 
              onClick={() => { onChange(''); setIsOpen(false); setSearch(''); }}
              style={{ padding: '10px 12px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9', color: 'var(--text-muted)' }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f1f5f9')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'white')}
            >
              -- Không chọn hộ dân --
            </div>
            {filtered.map(h => {
              const headRes = residents.find(r => r.id === h.head_of_household_id);
              return (
                <div 
                  key={h.id}
                  onClick={() => { onChange(h.id); setIsOpen(false); setSearch(''); }}
                  style={{ padding: '10px 12px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9' }}
                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f1f5f9')}
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'white')}
                >
                  {h.address} (Chủ hộ: <strong>{headRes ? headRes.full_name : h.household_number}</strong>)
                </div>
              );
            })}
            {filtered.length === 0 && (
              <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)' }}>Không tìm thấy hộ dân nào khớp!</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface ResidentsProps {
  viewMode?: 'all' | 'temp' | 'changes';
}

const Residents = ({ viewMode = 'all' }: ResidentsProps) => {
  const [residents, setResidents] = useState<Resident[]>([]);
  const [households, setHouseholds] = useState<Household[]>([]);
  const [tdpMap, setTdpMap] = useState<Record<string, string>>({});
  const isAllView = !localStorage.getItem('selected_tdp_user_id') || localStorage.getItem('selected_tdp_user_id') === 'all';
  const showTdpCol = isAllView && (localStorage.getItem('user_role') === 'ward_admin' || localStorage.getItem('user_role') === 'super_admin');
  const [searchInput, setSearchInput] = useState('');
  const searchTerm = useDeferredValue(searchInput);
  
  // 1. Tối ưu hóa hiệu năng: Map tra cứu hộ gia đình nhanh
  const householdLookupMap = useMemo(() => {
    const map = new Map<string, Household>();
    households.forEach(h => {
      map.set(h.id, h);
    });
    return map;
  }, [households]);

  // 2. Tối ưu hóa hiệu năng: Map tra cứu nhân khẩu nhanh theo ID
  const residentsLookupMap = useMemo(() => {
    const map = new Map<string, Resident>();
    residents.forEach(r => {
      map.set(r.id, r);
    });
    return map;
  }, [residents]);


  const [categoryFilter, setCategoryFilter] = useState<'all' | 'senior' | 'senior70' | 'senior75' | 'child' | 'military' | 'longevity'>('all');
  const [householdFilter, setHouseholdFilter] = useState<string>('all');
  const [showFilterPanel, setShowFilterPanel] = useState<boolean>(false);
  const [showDeceased, setShowDeceased] = useState(false);
  const [showMovedOut, setShowMovedOut] = useState(false);
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [longevityYear, setLongevityYear] = useState<number>(new Date().getFullYear());
  const [groups, setGroups] = useState<string[]>(() => {
    const saved = localStorage.getItem('tdp_groups_config');
    return saved ? JSON.parse(saved) : ['Tổ Việt Trung', 'Tổ 4', 'Tổ 5', 'Tổ 6', 'Tổ 7', 'Tổ 8', 'Tổ 9'];
  });
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 50;

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, categoryFilter, householdFilter, showDeceased, showMovedOut, groupFilter, longevityYear]);

  useEffect(() => {
    // Reset filters when switching tabs (viewMode changes)
    setSearchInput('');
    setCategoryFilter('all');
    setHouseholdFilter('all');
    setShowDeceased(false);
    setShowMovedOut(false);
    setGroupFilter('all');
    setCurrentPage(1);
  }, [viewMode]);

  useEffect(() => {
    const handleGroupsChange = () => {
      const saved = localStorage.getItem('tdp_groups_config');
      setGroups(saved ? JSON.parse(saved) : ['Tổ Việt Trung', 'Tổ 4', 'Tổ 5', 'Tổ 6', 'Tổ 7', 'Tổ 8', 'Tổ 9']);
    };
    window.addEventListener('tdp-groups-changed', handleGroupsChange);
    return () => window.removeEventListener('tdp-groups-changed', handleGroupsChange);
  }, []);

  const [currentRole, setCurrentRole] = useState(localStorage.getItem('current_role') || 'mat_tran');
  const isThuQuy = currentRole === 'thu_quy';
  const isGuest = localStorage.getItem('guest_mode') === 'true' || isThuQuy || (currentRole !== 'to_truong' && currentRole !== 'admin');
  // Chỉ Admin và Tổ trưởng TDP (không ở chế độ khách công khai) mới được xem Ngày sinh, CCCD, SĐT
  const canViewSensitivePII = localStorage.getItem('guest_mode') !== 'true' && (currentRole === 'admin' || currentRole === 'to_truong');
  const isDemoRole = currentRole === 'demo' || currentRole === 'trang_chu';
  const isCanBoChung = currentRole === 'chung' || currentRole === 'admin' || currentRole === 'to_truong' || currentRole === 'ke_toan' || currentRole === 'all' || currentRole === 'can_bo_chung';
  const canPrintExport = !isThuQuy && isCanBoChung && !isDemoRole && localStorage.getItem('guest_mode') !== 'true';
  
  useEffect(() => {
    const handleRoleChange = (e: Event) => {
      const customEvent = e as CustomEvent;
      setCurrentRole(customEvent.detail || 'mat_tran');
    };
    window.addEventListener('role-changed', handleRoleChange);
    return () => window.removeEventListener('role-changed', handleRoleChange);
  }, []);

  useEffect(() => {
    const checkAndExecuteResidentHighlight = (detail: any) => {
      if (!detail) return;
      const targetId = typeof detail === 'string' ? detail : detail?.id;
      const query = typeof detail === 'string' ? detail : detail?.query || detail?.name || '';
      const qClean = query.trim().toLowerCase();

      let matched = targetId ? residents.find(r => r.id === targetId) : undefined;
      if (!matched && qClean) {
        matched = residents.find(r => 
          r.full_name?.toLowerCase().includes(qClean) ||
          r.cccd?.includes(qClean) ||
          r.phone?.includes(qClean)
        );
      }

      if (matched) {
        setSearchInput(matched.full_name);
        setCategoryFilter('all');
        setHouseholdFilter('all');
        setGroupFilter('all');
        setCurrentPage(1);
        if (matched.status === 'deceased') setShowDeceased(true);
        if (matched.status === 'moved_out') setShowMovedOut(true);

        const tryScroll = (attempts = 0) => {
          const row = document.getElementById(`resident-row-${matched!.id}`);
          if (row) {
            row.scrollIntoView({ behavior: 'smooth', block: 'center' });
            row.style.backgroundColor = '#dbeafe';
            row.style.outline = '3px solid #2563eb';
            row.style.boxShadow = '0 0 15px rgba(37, 99, 235, 0.4)';
            row.style.transition = 'all 0.3s ease';
            setTimeout(() => {
              row.style.backgroundColor = '';
              row.style.outline = '';
              row.style.boxShadow = '';
            }, 4000);
          } else if (attempts < 6) {
            setTimeout(() => tryScroll(attempts + 1), 200);
          }
        };
        setTimeout(() => tryScroll(0), 300);
      } else if (query) {
        setSearchInput(query);
        setCategoryFilter('all');
        setHouseholdFilter('all');
        setGroupFilter('all');
        setCurrentPage(1);
      }
    };

    const handleHighlight = (e: Event) => {
      const customEvent = e as CustomEvent;
      checkAndExecuteResidentHighlight(customEvent.detail);
    };

    window.addEventListener('highlight-resident', handleHighlight);

    try {
      const pendingRaw = localStorage.getItem('assistant_pending_search');
      if (pendingRaw) {
        const pending = JSON.parse(pendingRaw);
        if ((pending.tab === 'residents' || pending.tab === 'residents-temp' || pending.tab === 'residents-changes') && Date.now() - pending.timestamp < 6000) {
          localStorage.removeItem('assistant_pending_search');
          checkAndExecuteResidentHighlight(pending);
        }
      }
    } catch {}

    return () => window.removeEventListener('highlight-resident', handleHighlight);
  }, [residents]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Modals state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingResident, setEditingResident] = useState<Resident | null>(null);
  const [importAlertData, setImportAlertData] = useState<{
    isOpen: boolean;
    addedCount: number;
    updatedCount: number;
    addedNames: string[];
  } | null>(null);

  // Form fields
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | 'other'>('male');
  const [dob, setDob] = useState('');
  const [cccd, setCccd] = useState('');
  const [phone, setPhone] = useState('');
  const [occupation, setOccupation] = useState('');
  const [permanentAddress, setPermanentAddress] = useState('');
  const [temporaryAddress, setTemporaryAddress] = useState('');
  const [relationshipWithHead, setRelationshipWithHead] = useState('Thành viên');
  const [isHead, setIsHead] = useState(false);
  const [status, setStatus] = useState<'resident' | 'temporary_absent' | 'temporary_resident' | 'deceased' | 'stay' | 'moved_out'>('resident');
  const [householdId, setHouseholdId] = useState('');
  const [pob, setPob] = useState('');
  const [notes, setNotes] = useState('');

  // Các trường thông tin hành chính Việt Nam mới bổ sung
  const [nativePlace, setNativePlace] = useState('');
  const [ethnicity, setEthnicity] = useState('Kinh');
  const [religion, setReligion] = useState('Không');
  const [nationality, setNationality] = useState('Việt Nam');
  const [educationLevel, setEducationLevel] = useState('12/12');
  const [militaryService, setMilitaryService] = useState<'in_age' | 'serving' | 'completed' | 'exempted' | 'none'>('none');
  const [healthInsuranceNumber, setHealthInsuranceNumber] = useState('');
  const [hasHealthInsurance, setHasHealthInsurance] = useState(true);
  const [temporaryResidenceExpiry, setTemporaryResidenceExpiry] = useState('');
  const [associationMembership, setAssociationMembership] = useState('');
  const [deathDate, setDeathDate] = useState('');
  const [cccdIssueDate, setCccdIssueDate] = useState('');

  const [selectedResident, setSelectedResident] = useState<Resident | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  const handleExpiryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value;
    value = value.replace(/[^\d/]/g, '');
    
    if (value.length === 2 && temporaryResidenceExpiry.length === 1) {
      value = value + '/';
    } else if (value.length === 5 && temporaryResidenceExpiry.length === 4) {
      value = value + '/';
    }
    
    if (value.length <= 10) {
      setTemporaryResidenceExpiry(value);
    }
  };

  const handleDeathDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value;
    value = value.replace(/[^\d/]/g, '');
    
    if (value.length === 2 && deathDate.length === 1) {
      value = value + '/';
    } else if (value.length === 5 && deathDate.length === 4) {
      value = value + '/';
    }
    
    if (value.length <= 10) {
      setDeathDate(value);
    }
  };

  const associations = associationMembership ? associationMembership.split(',') : [];
  const hasAssociation = (code: string) => associations.includes(code);
  const toggleAssociation = (code: string) => {
    const current = associationMembership ? associationMembership.split(',') : [];
    let updated;
    if (current.includes(code)) {
      updated = current.filter(c => c !== code);
    } else {
      updated = [...current, code];
    }
    setAssociationMembership(updated.join(','));
  };

  const handleDobChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value;
    value = value.replace(/[^\d/]/g, '');
    
    if (value.length === 2 && dob.length === 1) {
      value = value + '/';
    } else if (value.length === 5 && dob.length === 4) {
      value = value + '/';
    }
    
    if (value.length <= 10) {
      setDob(value);
    }
  };

  const loadData = async (forceRefresh = false) => {
    try {
      const [rList, hList] = await Promise.all([
        db.getResidents(forceRefresh),
        db.getHouseholds(forceRefresh)
      ]);
      setResidents(rList);
      setHouseholds(hList);

      const wardId = localStorage.getItem('user_ward_id');
      if (wardId) {
        const list = await db.getTDPList(wardId);
        const map: Record<string, string> = {};
        list.forEach(item => {
          map[item.id] = item.tdp_name || item.full_name || 'Tổ dân phố';
        });
        setTdpMap(map);
      }
    } catch (e) {
      showToast('Lỗi tải dữ liệu nhân khẩu!', 'danger');
    }
  };

  const getDbMatchSuggestions = (name: string) => {
    const cleanName = (str: string) => {
      return (str || '')
        .normalize('NFC')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
    };
    const target = cleanName(name);
    const matches = residents.filter(r => cleanName(r.full_name) === target);
    if (matches.length > 0) {
      return `Có ${matches.length} người trùng tên trong hệ thống hiện tại (Có Ngày sinh là: ${matches.map(m => m.dob ? formatToDisplayDate(m.dob) : 'Trống').join(', ')})`;
    }
    return 'Không tìm thấy ai có tên này trong dữ liệu hiện tại trên Web!';
  };

  const handleOpenAddRef = useRef<() => void>(() => {});

  useEffect(() => {
    loadData();

    // Listen to quick add event from Dashboard — use ref to avoid stale closure
    const handleOpenQuickAdd = () => {
      handleOpenAddRef.current();
    };
    window.addEventListener('open-add-resident-modal', handleOpenQuickAdd);

    // Tự động tải lại dữ liệu khi trang Hộ gia đình hoặc trang khác thay đổi dữ liệu
    const handleDbChanged = () => {
      loadData();
    };
    window.addEventListener('db-changed', handleDbChanged);

    return () => {
      window.removeEventListener('open-add-resident-modal', handleOpenQuickAdd);
      window.removeEventListener('db-changed', handleDbChanged);
    };
  }, []);

  useEffect(() => {
    const handleHighlight = (e: Event) => {
      const customEvent = e as CustomEvent;
      const residentId = customEvent.detail;
      const matched = residents.find(r => r.id === residentId);
      if (matched) {
        setSearchInput(matched.full_name);
        setCategoryFilter('all');
        
        setTimeout(() => {
          const row = document.getElementById(`resident-row-${residentId}`);
          if (row) {
            row.scrollIntoView({ behavior: 'smooth', block: 'center' });
            row.style.backgroundColor = '#fef08a';
            setTimeout(() => {
              row.style.transition = 'background-color 1.5s ease';
              row.style.backgroundColor = '';
            }, 2000);
          }
        }, 300);
      }
    };
    window.addEventListener('highlight-resident', handleHighlight);
    return () => window.removeEventListener('highlight-resident', handleHighlight);
  }, [residents]);

  const getAge = (dobString: string) => {
    return calculateExactAge(dobString);
  };

  const handleOpenAdd = () => {
    setEditingResident(null);
    setFullName('');
    setGender('male');
    setDob('');
    setCccd('');
    setCccdIssueDate('');
    setPhone('');
    setOccupation('');
    setPermanentAddress('Quảng Giao, Sầm Sơn, Thanh Hóa');
    setTemporaryAddress('');
    setRelationshipWithHead('Con');
    setIsHead(false);
    setStatus(viewMode === 'temp' ? 'temporary_resident' : 'resident');
    setHouseholdId('');
    setPob('');
    setNotes('');

    // Khởi tạo các trường mới
    setNativePlace('Quảng Giao, Sầm Sơn, Thanh Hóa');
    setEthnicity('Kinh');
    setReligion('Không');
    setNationality('Việt Nam');
    setEducationLevel('12/12');
    setMilitaryService('none');
    setHealthInsuranceNumber('');
    setHasHealthInsurance(true);
    setTemporaryResidenceExpiry('');
    setDeathDate('');
    setAssociationMembership('');
    setIsFormOpen(true);
  };

  // Keep ref synced with latest handleOpenAdd
  handleOpenAddRef.current = handleOpenAdd;

  const handleOpenEdit = (r: Resident) => {
    setEditingResident(r);
    setFullName(r.full_name);
    setGender(r.gender);
    setDob(formatToDisplayDate(r.dob));
    setCccd(r.cccd || '');
    setCccdIssueDate(r.cccd_issue_date ? formatToDisplayDate(r.cccd_issue_date) : '');
    setPhone(r.phone || '');
    setOccupation(r.occupation || '');
    setPermanentAddress(r.permanent_address);
    setTemporaryAddress(r.temporary_address || '');
    setRelationshipWithHead(r.relationship_with_head);
    setIsHead(r.is_head || false);
    setStatus(r.status);
    setHouseholdId(r.household_id || '');
    setPob(r.pob || '');
    setNotes(r.notes || '');

    // Khởi tạo trường mới từ đối tượng r
    setNativePlace(r.native_place || '');
    setEthnicity(r.ethnicity || 'Kinh');
    setReligion(r.religion || 'Không');
    setNationality(r.nationality || 'Việt Nam');
    setEducationLevel(r.education_level || '12/12');
    setMilitaryService(r.military_service || 'none');
    setHealthInsuranceNumber(r.health_insurance_number || '');
    setHasHealthInsurance(r.has_health_insurance !== false);
    setTemporaryResidenceExpiry(r.temporary_residence_expiry ? formatToDisplayDate(r.temporary_residence_expiry) : '');
    setDeathDate(r.death_date ? formatToDisplayDate(r.death_date) : '');
    setAssociationMembership(r.association_membership || '');
    setIsFormOpen(true);
    setActiveMenuId(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) {
      showToast('Tài khoản của bạn không có quyền chỉnh sửa nhân khẩu!', 'warning');
      return;
    }
    if (!fullName.trim() || !dob) {
      showToast('Vui lòng điền họ tên và ngày sinh!', 'warning');
      return;
    }

    if (!isValidDate(dob)) {
      showToast('Ngày sinh không đúng định dạng dd/mm/yyyy (Ví dụ: 02/01/1940)!', 'warning');
      return;
    }

    const dbDob = formatToDbDate(dob);
    const dbExpiry = temporaryResidenceExpiry ? formatToDbDate(temporaryResidenceExpiry) : '';

    if (cccd.trim() && !/^\d{12}$/.test(cccd.trim())) {
      showToast('Số CCCD / Định danh cá nhân phải có đúng 12 chữ số!', 'warning');
      return;
    }

    if (cccdIssueDate && !isValidDate(cccdIssueDate)) {
      showToast('Ngày cấp CCCD không đúng định dạng dd/mm/yyyy (Ví dụ: 10/05/2021)!', 'warning');
      return;
    }

    const dbCccdIssueDate = cccdIssueDate ? formatToDbDate(cccdIssueDate) : '';

    if (status === 'temporary_resident' && temporaryResidenceExpiry && !isValidDate(temporaryResidenceExpiry)) {
      showToast('Thời hạn tạm trú không đúng định dạng dd/mm/yyyy!', 'warning');
      return;
    }

    if (status === 'deceased' && deathDate && !isValidDate(deathDate)) {
      showToast('Ngày mất không đúng định dạng dd/mm/yyyy!', 'warning');
      return;
    }

    const dbDeathDate = (status === 'deceased' && deathDate) ? formatToDbDate(deathDate) : '';

    const payload: Omit<Resident, 'is_senior' | 'created_at'> & { is_senior?: boolean; created_at?: string } = {
      id: editingResident ? editingResident.id : generateUUID(),
      household_id: householdId,
      full_name: fullName,
      gender,
      dob: dbDob,
      cccd,
      cccd_issue_date: dbCccdIssueDate || undefined,
      phone,
      occupation,
      permanent_address: permanentAddress,
      temporary_address: temporaryAddress,
      is_head: isHead,
      relationship_with_head: isHead ? 'Chủ hộ' : relationshipWithHead,
      status,
      pob,
      notes,
      
      // Các trường thông tin mới
      native_place: nativePlace,
      ethnicity,
      religion,
      nationality,
      education_level: educationLevel,
      military_service: militaryService,
      health_insurance_number: healthInsuranceNumber,
      has_health_insurance: hasHealthInsurance,
      temporary_residence_expiry: dbExpiry || undefined,
      death_date: dbDeathDate || undefined,
      association_membership: associationMembership,

      user_id: editingResident ? editingResident.user_id : undefined,
      ward_id: editingResident ? editingResident.ward_id : undefined,

      created_at: editingResident ? editingResident.created_at : new Date().toISOString()
    };

    const wasHeadOfHousehold = editingResident?.is_head && editingResident.household_id;

    try {
      const saved = await db.saveResident(payload);
      
      // If isHead is checked, update household's head_of_household_id & auto-sync HK-CCCD
      if (isHead && householdId) {
        const hh = households.find(h => h.id === householdId);
        if (hh && hh.head_of_household_id !== saved.id) {
          const nextCode = resolveUniqueHouseholdCodeFromCccd(saved.cccd, households, hh.id);
          await db.saveHousehold({
            ...hh,
            head_of_household_id: saved.id,
            household_number: nextCode || hh.household_number
          });
        }
      }

      // Tự động chuyển giao chủ hộ mới nếu chủ hộ cũ thay đổi trạng thái (qua đời, chuyển hộ, hoặc thôi làm chủ hộ)
      if (wasHeadOfHousehold && editingResident) {
        const isNoLongerHead = status === 'deceased' || householdId !== editingResident.household_id || !householdId || !isHead;
        if (isNoLongerHead) {
          await db.autoReassignHeadOfHousehold(editingResident.household_id, editingResident.id);
        }
      }

      showToast(editingResident ? 'Cập nhật nhân khẩu thành công!' : 'Thêm nhân khẩu mới thành công!', 'success');
      setIsFormOpen(false);
      loadData();
      window.dispatchEvent(new CustomEvent('db-changed'));
    } catch (e) {
      showToast('Lỗi khi lưu dữ liệu!', 'danger');
    }
  };

  const handleDelete = async (id: string) => {
    if (isGuest) {
      showToast('Tài khoản của bạn không có quyền xóa nhân khẩu!', 'warning');
      return;
    }
    const residentToDelete = residents.find(r => r.id === id);
    const wasHead = residentToDelete?.is_head && residentToDelete.household_id;

    if (window.confirm('Bạn có chắc chắn muốn xóa nhân khẩu này khỏi hệ thống?')) {
      // 1. Cập nhật UI tức thì (Optimistic update)
      setResidents(prev => prev.filter(r => r.id !== id));

      try {
        await db.deleteResident(id);
        if (wasHead && residentToDelete) {
          await db.autoReassignHeadOfHousehold(residentToDelete.household_id, residentToDelete.id);
        }
        showToast('Xóa nhân khẩu thành công!', 'success');
        await loadData(true);
        window.dispatchEvent(new CustomEvent('db-changed'));
      } catch (e: any) {
        // Khôi phục lại nếu có lỗi
        if (residentToDelete) {
          setResidents(prev => [...prev, residentToDelete]);
        }
        showToast(`Lỗi xóa nhân khẩu: ${e?.message || e}`, 'danger');
      }
    }
    setActiveMenuId(null);
  };



  // Export to Excel/CSV Functionality (Multi-sheet: Tổng hợp + Từng Tổ/Cụm)
  const handleExportCSV = async () => {
    const exportList = showDeceased 
      ? filteredResidents 
      : filteredResidents.filter(r => r.status !== 'deceased');

    if (exportList.length === 0) {
      showToast('Không có dữ liệu để xuất!', 'warning');
      return;
    }

    showToast('Đang khởi tạo file Excel nhiều Sheet theo từng tổ...', 'info');

    const isAllView = !localStorage.getItem('selected_tdp_user_id') || localStorage.getItem('selected_tdp_user_id') === 'all';
    const showTdpCol = isAllView && (localStorage.getItem('user_role') === 'ward_admin' || localStorage.getItem('user_role') === 'super_admin');

    const headers = showTdpCol ? [
      'STT', 'Tổ dân phố', 'Số sổ hộ khẩu', 'Họ tên', 'Giới tính', 'Ngày sinh', 'Quan hệ chủ hộ', 'CCCD / Định danh', 'Ngày cấp CCCD', 'SĐT', 
      'Nghề nghiệp', 'Cụm/Tổ', 'Thường trú', 
      'Nơi sinh', 'Quê quán', 'Dân tộc', 'Tôn giáo', 'Quốc tịch', 
      'Trình độ học vấn', 'Nghĩa vụ quân sự', 'Bảo hiểm y tế', 'Thời hạn tạm trú', 'Trạng thái cư trú', 
      'Ngày mất', 'Tuổi khi mất', 'Ghi chú'
    ] : [
      'STT', 'Số sổ hộ khẩu', 'Họ tên', 'Giới tính', 'Ngày sinh', 'Quan hệ chủ hộ', 'CCCD / Định danh', 'Ngày cấp CCCD', 'SĐT', 
      'Nghề nghiệp', 'Cụm/Tổ', 'Thường trú', 
      'Nơi sinh', 'Quê quán', 'Dân tộc', 'Tôn giáo', 'Quốc tịch', 
      'Trình độ học vấn', 'Nghĩa vụ quân sự', 'Bảo hiểm y tế', 'Thời hạn tạm trú', 'Trạng thái cư trú', 
      'Ngày mất', 'Tuổi khi mất', 'Ghi chú'
    ];

    const matchResidentGroup = (r: Resident, groupName: string) => {
      const hh = householdLookupMap.get(r.household_id);
      if (!hh || !hh.self_management_group) return false;
      const smg = hh.self_management_group.trim().toLowerCase();
      const filterVal = groupName.trim().toLowerCase();

      if (smg === filterVal) return true;
      if (smg.includes(filterVal) || filterVal.includes(smg)) return true;

      const extractNum = (s: string) => {
        const m = s.match(/(\d+)\s*$/);
        return m ? m[1] : null;
      };
      const extractName = (s: string) => {
        const lower = s.toLowerCase();
        if (lower.includes('việt trung')) return 'việt trung';
        return null;
      };

      const numFilter = extractNum(filterVal);
      const numSmg = extractNum(smg);
      const nameFilter = extractName(filterVal);
      const nameSmg = extractName(smg);

      if (nameFilter && nameSmg) {
        return nameFilter === nameSmg;
      } else if (nameFilter) {
        return smg.includes(nameFilter);
      } else if (numFilter && numSmg) {
        return numFilter === numSmg;
      }
      return false;
    };

    try {
      const workbook = new ExcelJS.Workbook();

      const addResidentSheet = (sheetName: string, list: Resident[], headerColorArgb = 'FF0F766E') => {
        // Tên sheet trong Excel tối đa 31 ký tự, loại bỏ ký tự cấm: \ / ? * : [ ]
        const cleanName = sheetName.replace(/[\\/?*:[\]]/g, '').trim().slice(0, 31) || 'Sheet';
        const worksheet = workbook.addWorksheet(cleanName);

        // Tạo cấu trúc cột
        worksheet.columns = headers.map(h => ({ header: h, key: h }));

        const rows = list.map((r, index) => {
          const hh = householdLookupMap.get(r.household_id);
          const hhNum = hh ? hh.household_number : '';
          
          let ageAtDeath = '';
          if (r.status === 'deceased' && r.dob && r.death_date) {
            const birthYear = new Date(r.dob).getFullYear();
            const deathYear = new Date(r.death_date).getFullYear();
            if (birthYear > 0 && deathYear > 0) {
              ageAtDeath = (deathYear - birthYear).toString();
            }
          }

          const rowData: any[] = [
            index + 1, // Cột STT đếm thứ tự từng nhân khẩu
            hhNum || '',
            r.full_name,
            r.gender === 'male' ? 'Nam' : r.gender === 'female' ? 'Nữ' : 'Khác',
            canViewSensitivePII && r.dob ? formatToDisplayDate(r.dob) : '',
            r.relationship_with_head,
            canViewSensitivePII ? (r.cccd || '') : '',
            canViewSensitivePII && r.cccd_issue_date ? formatToDisplayDate(r.cccd_issue_date) : '',
            canViewSensitivePII ? (r.phone || '') : '',
            r.occupation || '',
            hh?.self_management_group || '', // Cụm/Tổ
            r.permanent_address || '', // Thường trú
            r.pob || '',
            r.native_place || '',
            r.ethnicity || 'Kinh',
            r.religion || 'Không',
            r.nationality || 'Việt Nam',
            r.education_level || '12/12',
            r.military_service === 'in_age' ? 'Trong độ tuổi quân sự' : r.military_service === 'serving' ? 'Đang tại ngũ' : r.military_service === 'completed' ? 'Đã hoàn thành' : r.military_service === 'exempted' ? 'Tạm hoãn/Miễn' : 'Không',
            r.has_health_insurance ? (r.health_insurance_number || 'Đã có BHYT') : 'Chưa có BHYT',
            r.temporary_residence_expiry ? formatToDisplayDate(r.temporary_residence_expiry) : '',
            r.status === 'resident' ? 'Thường trú' : r.status === 'temporary_resident' ? 'Tạm trú' : r.status === 'temporary_absent' ? 'Tạm vắng' : r.status === 'stay' ? 'Lưu trú' : 'Đã mất',
            r.status === 'deceased' && r.death_date ? formatToDisplayDate(r.death_date) : '',
            ageAtDeath,
            r.notes || ''
          ];

          if (showTdpCol) {
            rowData.splice(1, 0, r.user_id ? (tdpMap[r.user_id] || '—') : '—');
          }

          return rowData;
        });

        // Thêm các dòng dữ liệu và thiết lập kiểu dáng
        rows.forEach((row, rowIndex) => {
          const addedRow = worksheet.addRow(row);
          const resident = list[rowIndex];

          // Nếu là chủ hộ, tô màu nền xanh lá nhạt và chữ xanh đậm
          if (resident.is_head) {
            addedRow.eachCell(cell => {
              cell.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: 'FFE6F4EA' } // Xanh lá nhạt #E6F4EA
              };
              cell.font = {
                bold: true,
                color: { argb: 'FF137333' }, // Xanh lá đậm #137333
                name: 'Segoe UI',
                size: 11
              };
            });
          } else {
            addedRow.eachCell(cell => {
              cell.font = {
                name: 'Segoe UI',
                size: 11
              };
            });
          }
        });

        // Thống kê đếm tổng số nhân khẩu, nam, nữ, số hộ
        const maleCount = list.filter(r => r.gender === 'male').length;
        const femaleCount = list.filter(r => r.gender === 'female').length;
        const uniqueHhIds = new Set(list.map(r => r.household_id).filter(Boolean));
        const householdCount = uniqueHhIds.size;

        // Dòng tổng kết ở chân bảng
        const summaryRowData: any[] = [
          'TỔNG CỘNG',
          ...(showTdpCol ? [''] : []),
          `${householdCount} hộ`,
          `Tổng: ${list.length} nhân khẩu (${maleCount} Nam, ${femaleCount} Nữ)`,
          ...Array(headers.length - (showTdpCol ? 4 : 3)).fill('')
        ];

        const summaryRow = worksheet.addRow(summaryRowData);
        summaryRow.height = 28;
        summaryRow.eachCell(cell => {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFFEF3C7' } // Vàng kem nhạt sang trọng #FEF3C7
          };
          cell.font = {
            bold: true,
            color: { argb: 'FF92400E' }, // Nâu vàng đậm
            name: 'Segoe UI',
            size: 11
          };
        });

        // Căn chỉnh tiêu đề dòng đầu tiên
        const headerRow = worksheet.getRow(1);
        headerRow.height = 26;
        headerRow.eachCell(cell => {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: headerColorArgb }
          };
          cell.font = {
            bold: true,
            color: { argb: 'FFFFFFFF' },
            name: 'Segoe UI',
            size: 11
          };
          cell.alignment = {
            vertical: 'middle',
            horizontal: 'center',
            wrapText: true
          };
        });

        // Áp dụng đường viền lưới cho toàn bộ các ô và tự động căn chỉnh
        worksheet.eachRow((row, rowNumber) => {
          row.eachCell((cell, colNumber) => {
            cell.border = {
              top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
              left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
              bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
              right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
            };
            if (rowNumber > 1) {
              const headerKey = headers[colNumber - 1] || '';
              if (['STT', 'Giới tính', 'Ngày sinh', 'CCCD / Định danh', 'SĐT', 'Trạng thái cư trú', 'Số sổ hộ khẩu', 'Tổ dân phố'].includes(headerKey)) {
                cell.alignment = {
                  vertical: 'middle',
                  horizontal: 'center'
                };
              } else {
                cell.alignment = {
                  vertical: 'middle',
                  horizontal: 'left'
                };
              }
            }
          });
        });

        // Tự co giãn độ rộng cột
        worksheet.columns.forEach(column => {
          let maxLen = 0;
          column.values?.forEach(v => {
            const valStr = v ? v.toString() : '';
            if (valStr.length > maxLen) {
              maxLen = valStr.length;
            }
          });
          column.width = Math.min(Math.max(maxLen + 4, 12), 40);
        });
      };

      // 1. Sheet 1: Tổng hợp toàn bộ nhân khẩu
      addResidentSheet('Tổng Hợp Toàn TDP', exportList, 'FF0F766E');

      // 2. Tạo các Sheet theo từng Tổ/Cụm
      const groupHeaderColors = ['FF1E3A8A', 'FF1E40AF', 'FF1D4ED8', 'FF2563EB', 'FF0284C7', 'FF0369A1', 'FF0D9488', 'FF115E59'];

      groups.forEach((groupName, idx) => {
        const groupResidents = exportList.filter(r => matchResidentGroup(r, groupName));
        const color = groupHeaderColors[idx % groupHeaderColors.length];
        addResidentSheet(groupName, groupResidents, color);
      });

      // 3. Sheet cho nhân khẩu chưa phân tổ (nếu có)
      const unassignedResidents = exportList.filter(r => !groups.some(g => matchResidentGroup(r, g)));
      if (unassignedResidents.length > 0) {
        addResidentSheet('Chưa Phân Tổ', unassignedResidents, 'FF475569');
      }

      // Tạo Buffer và tải xuống file Excel
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      
      const tdpName = localStorage.getItem('tdp_name') || 'quang_giao';
      const filenameTdp = tdpName.toLowerCase().replace(/\s+/g, '_');
      
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `danh_sach_nhan_khau_${filenameTdp}_${new Date().toISOString().slice(0, 10)}.xlsx`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      
      showToast(`Xuất file Excel thành công gồm ${groups.length + 1} Sheet (Tổng cộng: ${exportList.length} nhân khẩu)!`, 'success');
    } catch (err) {
      console.error(err);
      showToast('Lỗi khi xuất file Excel!', 'danger');
    }
  };

  const handleExportLongevityExcel = async () => {
    // Lọc danh sách các cụ mừng thọ theo năm đã chọn
    const longevityResidents = filteredResidents.filter(r => {
      const age = getLongevityAge(r.dob, longevityYear);
      return MILESTONE_AGES.includes(age) && r.status !== 'deceased';
    });

    if (longevityResidents.length === 0) {
      showToast('Không có dữ liệu người cao tuổi mừng thọ để xuất!', 'warning');
      return;
    }

    showToast('Đang khởi tạo file Excel mừng thọ...', 'info');

    const headers = [
      'STT', 'Họ tên', 'Ngày sinh', 'Tuổi mừng thọ', 'Cụm/Tổ', 'Địa chỉ', 'CCCD / Định danh', 'Ngày cấp CCCD', 'SĐT', 'Ghi chú'
    ];

    const rows = longevityResidents.map((r, idx) => {
      const hh = households.find(h => h.id === r.household_id);
      const age = getLongevityAge(r.dob, longevityYear);
      return [
        idx + 1,
        r.full_name,
        canViewSensitivePII && r.dob ? formatToDisplayDate(r.dob) : '',
        `${age} tuổi`,
        hh?.self_management_group || '',
        hh?.address || '',
        canViewSensitivePII ? (r.cccd || '') : '',
        canViewSensitivePII && r.cccd_issue_date ? formatToDisplayDate(r.cccd_issue_date) : '',
        canViewSensitivePII ? (r.phone || '') : '',
        r.notes || ''
      ];
    });

    try {
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet(`Mừng thọ năm ${longevityYear}`);

      // Tiêu đề lớn của bảng
      worksheet.mergeCells('A1:J1');
      const titleCell = worksheet.getCell('A1');
      titleCell.value = `DANH SÁCH CÁC CỤ MỪNG THỌ NĂM ${longevityYear}`;
      titleCell.font = { bold: true, name: 'Segoe UI', size: 16, color: { argb: 'FF1E3A8A' } };
      titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
      worksheet.getRow(1).height = 40;

      // Hàng tiêu đề bảng (hàng 3)
      const headerRowNumber = 3;
      worksheet.getRow(2).height = 15;
      
      const headerRow = worksheet.getRow(headerRowNumber);
      headerRow.height = 28;
      
      headers.forEach((h, i) => {
        const cell = headerRow.getCell(i + 1);
        cell.value = h;
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF1E3A8A' }
        };
        cell.font = {
          bold: true,
          color: { argb: 'FFFFFFFF' },
          name: 'Segoe UI',
          size: 11
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: 'center'
        };
      });

      // Thêm dữ liệu
      rows.forEach((row) => {
        const addedRow = worksheet.addRow(row);
        addedRow.height = 24;
        addedRow.eachCell((cell, colNumber) => {
          cell.font = { name: 'Segoe UI', size: 11 };
          cell.alignment = {
            vertical: 'middle',
            horizontal: colNumber === 1 || colNumber === 3 || colNumber === 4 || colNumber === 5 ? 'center' : 'left'
          };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
          };
        });
      });

      // Tự co giãn độ rộng cột
      worksheet.columns.forEach((column, colIdx) => {
        if (colIdx === 0) {
          column.width = 6;
        } else {
          let maxLen = 0;
          column.values?.forEach(v => {
            const valStr = v ? v.toString() : '';
            if (valStr.length > maxLen) {
              maxLen = valStr.length;
            }
          });
          column.width = Math.min(Math.max(maxLen + 4, 12), 40);
        }
      });

      // Tạo Buffer và tải xuống
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      
      const tdpName = localStorage.getItem('tdp_name') || 'quang_giao';
      const filenameTdp = tdpName.toLowerCase().replace(/\s+/g, '_');
      
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `danh_sach_mung_tho_${longevityYear}_${filenameTdp}.xlsx`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      
      showToast('Xuất báo cáo mừng thọ thành công!', 'success');
    } catch (err) {
      console.error(err);
      showToast('Lỗi khi xuất file Excel mừng thọ!', 'danger');
    }
  };

  // Print function
  const handlePrint = () => {
    const printList = showDeceased 
      ? filteredResidents 
      : filteredResidents.filter(r => r.status !== 'deceased');

    if (printList.length === 0) {
      showToast('Không có dữ liệu để in!', 'warning');
      return;
    }

    const tdpName = localStorage.getItem('tdp_name') || 'Nam Sầm Sơn';
    const wardName = localStorage.getItem('ward_name') || 'Phường Nam Sầm Sơn';
    let leaderName = localStorage.getItem('leader_name') || 'Kim Tuyến';
    let leaderSigUrl = '';
    try {
      const sigs = JSON.parse(localStorage.getItem('official_signatures') || '[]');
      const toTruong = sigs.find((s: {id:string;name:string;signatureUrl?:string}) => s.id === 'to_truong');
      if (toTruong?.name?.trim()) leaderName = toTruong.name.trim();
      if (toTruong?.signatureUrl?.trim()) leaderSigUrl = toTruong.signatureUrl.trim();
    } catch { /* ignore */ }
    
    const isLongevity = categoryFilter === 'longevity';

    // Determine the main title and subtitle based on filters
    let docTitleHtml = 'DANH SÁCH NHÂN KHẨU';
    let filterSubtitle = 'Toàn tổ dân phố';

    if (categoryFilter === 'senior') {
      docTitleHtml = 'DANH SÁCH NGƯỜI CAO TUỔI (≥ 60 tuổi)';
    } else if (categoryFilter === 'senior70') {
      docTitleHtml = 'DANH SÁCH NGƯỜI CAO TUỔI (≥ 70 tuổi)';
    } else if (categoryFilter === 'senior75') {
      docTitleHtml = 'DANH SÁCH NGƯỜI CAO TUỔI (≥ 75 tuổi)';
    } else if (categoryFilter === 'child') {
      docTitleHtml = 'DANH SÁCH TRẺ EM (< 16 tuổi)';
    } else if (categoryFilter === 'military') {
      docTitleHtml = 'DANH SÁCH THANH NIÊN TRONG ĐỘ TUỔI NGHĨA VỤ QUÂN SỰ (18-27 tuổi)';
    } else if (isLongevity) {
      docTitleHtml = `DANH SÁCH NGƯỜI CAO TUỔI MỪNG THỌ NĂM ${longevityYear}`;
      filterSubtitle = 'Mốc mừng thọ tròn/lẻ';
    }

    if (householdFilter !== 'all') {
      const selectedHh = households.find(h => h.id === householdFilter);
      if (selectedHh) {
        const headRes = residents.find(r => r.id === selectedHh.head_of_household_id);
        filterSubtitle = `Hộ gia đình: ${selectedHh.address} (${headRes ? `Chủ hộ: ${headRes.full_name}` : `Hộ số: ${selectedHh.household_number}`})`;
      }
    } else if (categoryFilter === 'all') {
      filterSubtitle = 'Tất cả nhân khẩu';
    }

    if (groupFilter !== 'all') {
      filterSubtitle += ` | Cụm/Tổ: ${groupFilter}`;
    }

    if (searchTerm.trim()) {
      filterSubtitle += ` (Tìm kiếm theo từ khóa: "${searchTerm}")`;
    }

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showToast('Không thể mở cửa sổ in. Vui lòng cho phép popup trình duyệt!', 'danger');
      return;
    }

    const isAllView = !localStorage.getItem('selected_tdp_user_id') || localStorage.getItem('selected_tdp_user_id') === 'all';
    const showTdpCol = isAllView && (localStorage.getItem('user_role') === 'ward_admin' || localStorage.getItem('user_role') === 'super_admin');

    const rowsHtml = printList.map((r, index) => {
      const formattedDob = canViewSensitivePII && r.dob ? formatToDisplayDate(r.dob) : '';
      
      if (isLongevity) {
        const hh = households.find(h => h.id === r.household_id);
        const longevityAge = getLongevityAge(r.dob, longevityYear);
        return `
          <tr>
            <td style="text-align: center;">${index + 1}</td>
            ${showTdpCol ? `<td style="font-weight: bold; color: #1e3a8a;">${r.user_id ? (tdpMap[r.user_id] || '—') : '—'}</td>` : ''}
            <td style="font-weight: bold; white-space: nowrap;">${r.full_name}</td>
            <td style="text-align: center;">${formattedDob}</td>
            <td style="text-align: center; font-weight: bold; color: #1e3a8a;">${longevityAge} tuổi</td>
            <td style="text-align: center;">${hh?.self_management_group || '—'}</td>
            <td>${hh?.address || '—'}</td>
            <td style="text-align: center;">${canViewSensitivePII ? (r.cccd || '') : ''}</td>
            <td style="text-align: center;">${canViewSensitivePII && r.cccd_issue_date ? formatToDisplayDate(r.cccd_issue_date) : ''}</td>
            <td style="text-align: center;">${canViewSensitivePII ? (r.phone || '') : ''}</td>
            <td>${r.notes || ''}</td>
          </tr>
        `;
      } else {
        const statusText = r.status === 'resident' ? 'Thường trú' :
                           r.status === 'temporary_resident' ? 'Tạm trú' :
                           r.status === 'temporary_absent' ? 'Tạm vắng' : 'Đã mất';
        return `
          <tr>
            <td style="text-align: center;">${index + 1}</td>
            ${showTdpCol ? `<td style="font-weight: bold; color: #1e3a8a;">${r.user_id ? (tdpMap[r.user_id] || '—') : '—'}</td>` : ''}
            <td style="font-weight: bold; white-space: nowrap;">${r.full_name}</td>
            <td style="text-align: center;">${r.gender === 'male' ? 'Nam' : r.gender === 'female' ? 'Nữ' : 'Khác'}</td>
            <td style="text-align: center;">${formattedDob}</td>
            <td style="text-align: center;">${r.relationship_with_head}</td>
            <td style="text-align: center;">${canViewSensitivePII ? (r.cccd || '') : ''}</td>
            <td style="text-align: center;">${canViewSensitivePII && r.cccd_issue_date ? formatToDisplayDate(r.cccd_issue_date) : ''}</td>
            <td style="text-align: center;">${canViewSensitivePII ? (r.phone || '') : ''}</td>
            <td>${r.pob || ''}</td>
            <td>${r.permanent_address || ''}</td>
            <td style="text-align: center;">${statusText}</td>
            <td>${r.notes || ''}</td>
          </tr>
        `;
      }
    }).join('');

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title></title>
        <meta charset="utf-8" />
        <style>
          @media print {
            @page {
              size: A4 landscape;
              margin-top: 20mm;
              margin-bottom: 20mm;
              margin-left: 30mm;
              margin-right: 15mm;
            }
            body {
              margin: 0;
              padding: 0;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
          }
          body {
            font-family: "Times New Roman", Times, serif;
            font-size: 13pt;
            line-height: 1.3;
            color: #000;
            margin: 0;
            padding: 10px;
          }
          .header-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 20px;
          }
          .header-table td {
            border: none;
            padding: 0;
            vertical-align: top;
          }
          .org-title {
            text-align: center;
            font-weight: bold;
            font-size: 12pt;
            text-transform: uppercase;
          }
          .motto {
            text-align: center;
            font-size: 12pt;
          }
          .motto-main {
            font-weight: bold;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }
          .motto-sub {
            font-weight: bold;
          }
          .line-separator {
            width: 80px;
            height: 1px;
            background-color: #000;
            margin: 4px auto 0 auto;
          }
          .line-separator-long {
            width: 150px;
            height: 1px;
            background-color: #000;
            margin: 4px auto 0 auto;
          }
          .doc-title-container {
            text-align: center;
            margin-top: 15px;
            margin-bottom: 15px;
          }
          .doc-title {
            font-size: 16pt;
            font-weight: bold;
            text-transform: uppercase;
            margin: 0 0 5px 0;
          }
          .doc-subtitle {
            font-style: italic;
            font-size: 13pt;
            margin: 0;
          }
          .data-table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 10px;
            margin-bottom: 20px;
          }
          .data-table th, .data-table td {
            border: 1px solid #000;
            padding: 8px 6px;
            font-size: 13pt;
            vertical-align: middle;
          }
          .data-table th {
            font-weight: bold;
            text-align: center;
            background-color: #f2f2f2;
            text-transform: uppercase;
          }
          .signature-section {
            width: 100%;
            border-collapse: collapse;
            margin-top: 30px;
            page-break-inside: avoid;
          }
          .signature-section td {
            border: none;
            text-align: center;
            width: 50%;
            font-size: 13pt;
            vertical-align: top;
          }
          .signature-title {
            font-weight: bold;
            margin-bottom: 60px;
            font-size: 14pt;
          }
          .signature-name {
            font-weight: bold;
            font-size: 14pt;
          }
          .date-placeholder {
            font-style: italic;
            margin-bottom: 5px;
            font-size: 13pt;
          }
        </style>
      </head>
      <body>
        <table class="header-table">
          <tr>
            <td style="width: 38%;">
              <div class="org-title">
                UBND ${wardName.toUpperCase()}<br/>
                TỔ DÂN PHỐ ${tdpName.toUpperCase()}
                <div class="line-separator"></div>
              </div>
            </td>
            <td style="width: 2%;">&nbsp;</td>
            <td style="width: 60%;">
              <div class="motto">
                <div class="motto-main">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
                <div class="motto-sub">Độc lập - Tự do - Hạnh phúc</div>
                <div class="line-separator-long"></div>
              </div>
            </td>
          </tr>
        </table>

        <div class="doc-title-container">
          <h1 class="doc-title">${docTitleHtml}</h1>
          <p class="doc-subtitle">(${filterSubtitle})</p>
        </div>

        <table class="data-table">
          <thead>
            ${isLongevity ? `
              <tr>
                <th style="width: 3%;">STT</th>
                ${showTdpCol ? '<th style="width: 9%;">Tổ dân phố</th>' : ''}
                <th style="width: 17%;">Họ và tên</th>
                <th style="width: 9%;">Ngày sinh</th>
                <th style="width: 9%;">Tuổi mừng thọ</th>
                <th style="width: 9%;">Cụm/Tổ</th>
                <th style="width: 18%;">Địa chỉ thường trú</th>
                <th style="width: 9%;">Số CCCD</th>
                <th style="width: 8%;">Ngày cấp</th>
                <th style="width: 9%;">Số điện thoại</th>
                <th style="width: 9%;">Ghi chú</th>
              </tr>
            ` : `
              <tr>
                <th style="width: 3%;">STT</th>
                ${showTdpCol ? '<th style="width: 9%;">Tổ dân phố</th>' : ''}
                <th style="width: 14%;">Họ và tên</th>
                <th style="width: 5%;">Giới tính</th>
                <th style="width: 8%;">Ngày sinh</th>
                <th style="width: 8%;">Quan hệ với chủ hộ</th>
                <th style="width: 9%;">Số CCCD</th>
                <th style="width: 8%;">Ngày cấp</th>
                <th style="width: 8%;">Số điện thoại</th>
                <th style="width: 12%;">Nơi sinh</th>
                <th style="width: 14%;">Thường trú</th>
                <th style="width: 7%;">Trạng thái</th>
                <th style="width: 8%;">Ghi chú</th>
              </tr>
            `}
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <table style="width: 100%; border-collapse: collapse; margin-top: 30px; page-break-inside: avoid;">
          <tr>
            <td style="width: 50%; border: none;"></td>
            <td style="width: 50%; border: none; text-align: center; font-style: italic; font-size: 12px;">
              ${wardName.replace(/Phường\s+/gi, '') || 'Sầm Sơn'}, ngày ${new Date().getDate()} tháng ${new Date().getMonth() + 1} năm ${new Date().getFullYear()}
            </td>
          </tr>
        </table>

        <table class="signature-section" style="width: 100%; border-collapse: collapse; margin-top: 10px; page-break-inside: avoid;">
          <tr>
            <td style="width: 50%; text-align: center; border: none; vertical-align: top;">
              <div class="signature-title" style="font-weight: bold;">NGƯỜI LẬP BIỂU</div>
              <div style="font-style: italic; font-size: 12px; color: #000; margin-top: 4px;">(Ký, ghi rõ họ tên)</div>
              <div style="height: 110px;"></div>
            </td>
            <td style="width: 50%; text-align: center; border: none; vertical-align: top;">
              <div class="signature-title" style="font-weight: bold;">TỔ TRƯỞNG TỔ DÂN PHỐ</div>
              <div style="font-style: italic; font-size: 12px; color: #000; margin-top: 4px;">(Ký, đóng dấu, ghi rõ họ tên)</div>
              <div style="height: 110px; display: flex; align-items: center; justify-content: center; margin: 5px auto;">
                ${leaderSigUrl ? `<img src="${leaderSigUrl}" alt="Chữ ký" style="height: 110px; max-height: 120px; max-width: 220px; object-fit: contain;" />` : ''}
              </div>
              <div class="signature-name" style="font-weight: bold;">${leaderName}</div>
            </td>
          </tr>
        </table>

        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 300);
          };
        </script>
      </body>
      </html>
    `;

    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  const handleImportCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isGuest) {
      showToast('Tài khoản của bạn không có quyền nhập dữ liệu!', 'warning');
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    const isXlsx = file.name.endsWith('.xlsx') || file.name.endsWith('.xls');

    reader.onload = async (event) => {
      let rows: string[][] = [];

      try {
        if (isXlsx) {
          const arrayBuffer = event.target?.result as ArrayBuffer;
          const workbook = new ExcelJS.Workbook();
          await workbook.xlsx.load(arrayBuffer);
          const worksheet = workbook.worksheets[0];
          if (!worksheet) {
            showToast('File Excel không có trang tính nào!', 'warning');
            return;
          }
          
          const maxCol = worksheet.columnCount;
          worksheet.eachRow((row) => {
            const rowValues: string[] = [];
            for (let c = 1; c <= maxCol; c++) {
              const cell = row.getCell(c);
              let val = cell.value;
              if (val && typeof val === 'object') {
                if ('result' in val) {
                  val = val.result;
                } else if ('richText' in val) {
                  val = (val.richText as any[]).map(t => t.text || '').join('');
                } else if ('text' in val) {
                  val = val.text;
                } else {
                  val = val.toString();
                }
              }
              rowValues.push(val !== undefined && val !== null ? val.toString() : '');
            }
            rows.push(rowValues);
          });
        } else {
          const text = event.target?.result as string;
          if (!text) {
            showToast('File không có dữ liệu hoặc lỗi đọc file!', 'danger');
            return;
          }
          rows = parseCSV(text);
        }

        if (rows.length <= 1) {
          showToast('File không chứa bản ghi nhân khẩu hợp lệ!', 'warning');
          return;
        }

        const [currentResidents, currentHouseholds] = await Promise.all([
          db.getResidents(),
          db.getHouseholds()
        ]);
        let addedCount = 0;
        let updatedCount = 0;
        let skipCount = 0;
        const addedNames: string[] = [];

        const householdsToSave: Household[] = [];
        const residentsToSave: Resident[] = [];

        let currentHouseholdId = '';
        let currentHouseholdNumber = Date.now();
        let lastCsvHhNum = '';

        // 1. Phân tích để tìm dòng tiêu đề (Header Row)
        let nameIdx = 0, genderIdx = 1, dobIdx = 2, addressIdx = 3, cccdIdx = 4, phoneIdx = 5, relIdx = 6, occIdx = 7, pobIdx = 8, statusIdx = 9, notesIdx = 10, hhNumIdx = -1, deathDateIdx = -1, selfManagementGroupIdx = -1;
        
        let headerRowIdx = -1;
        for (let i = 0; i < Math.min(5, rows.length); i++) {
          const r = rows[i];
          if (r.some(cell => typeof cell === 'string' && (cell.toLowerCase().includes('họ') || cell.toLowerCase().includes('tên') || cell.toLowerCase().includes('quan hệ') || cell.toLowerCase().includes('giới tính')))) {
            headerRowIdx = i;
            break;
          }
        }
        
        let startIdx = 0;

        if (headerRowIdx !== -1) {
          startIdx = headerRowIdx + 1;
          const headers = rows[headerRowIdx].map(h => (typeof h === 'string' ? h.toLowerCase() : ''));
          const findIdx = (keywords: string[], fallback: number) => {
            const idx = headers.findIndex(h => keywords.some(kw => h.includes(kw)));
            return idx !== -1 ? idx : fallback;
          };
          
          nameIdx = findIdx(['họ', 'tên', 'name'], 0);
          genderIdx = findIdx(['giới', 'nam', 'nữ', 'gender'], 1);
          dobIdx = findIdx(['sinh', 'dob', 'date'], 2);
          addressIdx = findIdx(['địa chỉ', 'thường trú', 'nơi ở', 'address'], -1);
          cccdIdx = findIdx(['cccd', 'cmnd', 'căn cước', 'định danh'], -1);
          phoneIdx = findIdx(['điện thoại', 'sđt', 'phone'], -1);
          relIdx = findIdx(['quan hệ', 'chủ hộ', 'relation'], 6);
          occIdx = findIdx(['nghề', 'công việc', 'job'], -1);
          pobIdx = findIdx(['nơi sinh', 'quê'], -1);
          statusIdx = findIdx(['trạng thái', 'cư trú', 'status'], -1);
          notesIdx = findIdx(['ghi chú', 'note'], -1);
          hhNumIdx = findIdx(['sổ hộ khẩu', 'mã hộ', 'số hộ'], -1);
          deathDateIdx = findIdx(['ngày mất', 'ngày qua đời', 'death_date', 'mất'], -1);
          selfManagementGroupIdx = findIdx(['cụm', 'tổ', 'tổ tự quản'], -1);
        } else if (rows.length > 0) {
          const firstData = rows[0].map(c => (typeof c === 'string' ? c.toLowerCase().trim() : ''));
          
          const findByRegex = (regex: RegExp, fallback: number) => {
            const idx = firstData.findIndex(c => regex.test(c));
            return idx !== -1 ? idx : fallback;
          };
          const findByKeywords = (keywords: string[], fallback: number) => {
            const idx = firstData.findIndex(c => keywords.some(kw => c === kw || c.includes(kw)));
            return idx !== -1 ? idx : fallback;
          };

          genderIdx = findByKeywords(['nam', 'nữ', 'male', 'female'], 1);
          relIdx = findByKeywords(['chủ hộ', 'vợ', 'chồng', 'con', 'cháu', 'bố', 'mẹ', 'ông', 'bà', 'anh', 'chị', 'em'], 6);
          dobIdx = findByRegex(/^(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}-\w{3}-\d{4})$/, 2);
          cccdIdx = findByRegex(/^\d{9,12}$/, -1);
          phoneIdx = findByRegex(/^\d{10,11}$/, -1);
          addressIdx = -1;
          hhNumIdx = -1;
          deathDateIdx = -1;
          
          const usedIndices = [genderIdx, relIdx, dobIdx, cccdIdx];
          const possibleNameIdx = firstData.findIndex((c, idx) => c.length > 3 && !usedIndices.includes(idx) && !/^\d/.test(c));
          if (possibleNameIdx !== -1) nameIdx = possibleNameIdx;
        }

        for (let i = startIdx; i < rows.length; i++) {
          const row = rows[i];
          if (!row || row.length === 0 || !row[nameIdx]?.trim()) {
            skipCount++;
            continue;
          }

          const fullName = row[nameIdx]?.trim();
          const csvGender = row[genderIdx]?.trim().toLowerCase() || '';
          const gender = (csvGender === 'nam' || csvGender === 'male') ? 'male' : (csvGender === 'nữ' || csvGender === 'female') ? 'female' : 'other';
          
           let rawDob = row[dobIdx]?.trim() || '';
          let finalDob = '';

          const parseDateString = (dStr: string) => {
            const cleanStr = dStr.trim();
            if (!cleanStr) return '';
            
            if (/^\d{4}-\d{2}-\d{2}$/.test(cleanStr)) {
              return cleanStr;
            }
            
            const parts = cleanStr.split(/[\/\-]/);
            if (parts.length === 3) {
              if (parts[0].length === 4) {
                const y = parseInt(parts[0], 10);
                const m = parseInt(parts[1], 10);
                const d = parseInt(parts[2], 10);
                if (!isNaN(y) && !isNaN(m) && !isNaN(d) && m >= 1 && m <= 12) {
                  return `${y}-${m.toString().padStart(2, '0')}-${d.toString().padStart(2, '0')}`;
                }
              }
              if (parts[2].length === 4 || parts[2].length === 2 || parts[2].length === 3) {
                let d = parseInt(parts[0], 10);
                let m = parseInt(parts[1], 10);
                let y = parseInt(parts[2], 10);
                if (!isNaN(d) && !isNaN(m) && !isNaN(y)) {
                  if (m > 12) {
                    const temp = d;
                    d = m;
                    m = temp;
                  }
                  
                  if (y === 60 || y === 160) y = 1960;
                  else if (y === 0 || y === 200 || y === 2) y = 2000;
                  else if (y < 100) {
                    y = y >= 30 ? 1900 + y : 2000 + y;
                  }
                  
                  if (m >= 1 && m <= 12) {
                    const daysInMonth = new Date(y, m, 0).getDate();
                    const finalD = d > daysInMonth ? daysInMonth : d;
                    return `${y.toString().padStart(4, '0')}-${m.toString().padStart(2, '0')}-${finalD.toString().padStart(2, '0')}`;
                  }
                }
              }
            } else if (parts.length === 1 && /^\d{4}$/.test(cleanStr)) {
              // Nếu chỉ có năm (ví dụ: 1990) -> chuyển thành 1990-01-01
              return `${cleanStr}-01-01`;
            }
            
            // Fallback cuối cùng bằng JS Date
            const dateObj = new Date(cleanStr);
            if (!isNaN(dateObj.getTime())) {
              return new Date(dateObj.getTime() - dateObj.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
            }
            return '';
          };

          finalDob = parseDateString(rawDob);
          
          const dob = finalDob || '2000-01-01';

          const permAddress = addressIdx !== -1 ? row[addressIdx]?.trim() : '';
          const cccd = cccdIdx !== -1 ? row[cccdIdx]?.trim() : '';
          const phone = phoneIdx !== -1 ? row[phoneIdx]?.trim() : '';
          const relWithHead = row[relIdx]?.trim() || 'Con';
          const occupation = occIdx !== -1 ? row[occIdx]?.trim() : '';
          const pob = pobIdx !== -1 ? row[pobIdx]?.trim() : '';
          const csvDeathDate = deathDateIdx !== -1 ? row[deathDateIdx]?.trim() : '';
          const deathDateParsed = csvDeathDate ? parseDateString(csvDeathDate) : '';

          const csvStatus = statusIdx !== -1 ? row[statusIdx]?.trim().toLowerCase() : '';
          const status = csvStatus.includes('thường trú') ? 'resident' :
                         csvStatus.includes('tạm trú') ? 'temporary_resident' :
                         csvStatus.includes('tạm vắng') ? 'temporary_absent' :
                         (csvStatus.includes('mất') || csvStatus.includes('deceased') || deathDateParsed) ? 'deceased' : 'resident';
          const notes = notesIdx !== -1 ? row[notesIdx]?.trim() : '';
          const isHead = relWithHead.toLowerCase().includes('chủ hộ') || relWithHead.toLowerCase() === 'chủ' || relWithHead.toLowerCase() === 'bản thân';

          // Đối chiếu xem nhân khẩu đã tồn tại hay chưa (ưu tiên CCCD, sau đó tới Họ tên + Ngày sinh)
          const matched = currentResidents.find(r => {
            // 1. Đối chiếu theo số CCCD (nếu cả hai đều có và không rỗng)
            const cleanCsvCccd = cccd ? cccd.trim() : '';
            const cleanDbCccd = r.cccd ? r.cccd.trim() : '';
            if (cleanCsvCccd !== '' && cleanDbCccd !== '') {
              if (cleanCsvCccd === cleanDbCccd) return true;
            }

            // 2. Đối chiếu bằng Họ tên + Ngày sinh (đã chuẩn hóa khoảng trắng, Unicode NFC và loại bỏ ký tự tàng hình)
            const cleanNameStr = (str: string) => {
              return (str || '')
                .normalize('NFC')
                .replace(/[\u200B-\u200D\uFEFF]/g, '')
                .toLowerCase()
                .replace(/\s+/g, ' ')
                .trim();
            };
            const normDbName = cleanNameStr(r.full_name);
            const normCsvName = cleanNameStr(fullName);
            const isNameMatch = normDbName === normCsvName;

            const normalizeYearInDate = (dStr: string) => {
              if (!dStr) return '';
              const pts = dStr.split('-');
              if (pts.length === 3) {
                let y = parseInt(pts[0], 10);
                if (y === 160 || y === 60) y = 1960;
                if (y === 200 || y === 0 || y === 2) y = 2000;
                return `${y.toString().padStart(4, '0')}-${pts[1]}-${pts[2]}`;
              }
              return dStr;
            };

            const cleanDbDob = normalizeYearInDate(r.dob);
            const cleanCsvDob = normalizeYearInDate(dob);

            const isDbDobEmpty = !r.dob || r.dob === '2000-01-01' || cleanDbDob === '2000-01-01';
            const isCsvDobEmpty = !rawDob || cleanCsvDob === '2000-01-01';

            if (isNameMatch) {
              if (isDbDobEmpty && isCsvDobEmpty) return true;
              return cleanDbDob === cleanCsvDob;
            }
            return false;
          });

          const residentId = mapToUUID(matched ? matched.id : generateUUID());
          const csvHhNum = hhNumIdx !== -1 ? row[hhNumIdx]?.trim() : '';
          const selfManagementGroupVal = selfManagementGroupIdx !== -1 ? row[selfManagementGroupIdx]?.trim() : '';

          if (csvHhNum && csvHhNum !== lastCsvHhNum) {
            currentHouseholdId = '';
            lastCsvHhNum = csvHhNum;
          }

          // Xử lý tạo và nhóm hộ gia đình tự động
          let isNewHousehold = false;
          if (isHead) {
            currentHouseholdId = mapToUUID((matched && matched.household_id) ? matched.household_id : generateUUID());
            const existingHh = currentHouseholds.find(h => h.id === currentHouseholdId);

            const baseHh = existingHh || {
              group_id: 'default',
              policy_type: 'none'
            };

            const cccdAutoCode = formatHouseholdCodeFromCccd(cccd || (matched ? matched.cccd : ''));
            householdsToSave.push({
              ...baseHh,
              id: currentHouseholdId,
              household_number: cccdAutoCode || csvHhNum || (existingHh ? existingHh.household_number : `HK-${(currentHouseholdNumber).toString().slice(-6)}`),
              address: permAddress || (existingHh ? existingHh.address : ''),
              self_management_group: selfManagementGroupVal || (existingHh ? existingHh.self_management_group : ''),
              head_of_household_id: residentId,
              created_at: new Date(Date.now() + i * 1000).toISOString()
            } as Household);

            if (!matched || !matched.household_id) {
              isNewHousehold = true;
              currentHouseholdNumber++;
            }
          } else if (!currentHouseholdId) {
             currentHouseholdId = mapToUUID((matched && matched.household_id) ? matched.household_id : generateUUID());
             const existingHh = currentHouseholds.find(h => h.id === currentHouseholdId);

             const baseHh = existingHh || {
               group_id: 'default',
               policy_type: 'none'
             };

             const cccdAutoCode = formatHouseholdCodeFromCccd(cccd || (matched ? matched.cccd : ''));
             householdsToSave.push({
               ...baseHh,
               id: currentHouseholdId,
               household_number: cccdAutoCode || csvHhNum || (existingHh ? existingHh.household_number : `HK-${(currentHouseholdNumber).toString().slice(-6)}`),
               address: permAddress || (existingHh ? existingHh.address : ''),
               self_management_group: selfManagementGroupVal || (existingHh ? existingHh.self_management_group : ''),
               head_of_household_id: existingHh ? existingHh.head_of_household_id : null,
               created_at: new Date(Date.now() + i * 1000).toISOString()
             } as Household);

             if (!matched || !matched.household_id) {
               currentHouseholdNumber++;
             }
          }

          const baseResident = matched || {};
          const payload: Resident = {
            ...baseResident,
            id: residentId,
            household_id: currentHouseholdId,
            full_name: fullName,
            gender,
            dob,
            pob,
            cccd: cccd || (matched ? matched.cccd : ''),
            phone: phone || (matched ? matched.phone : ''),
            is_head: matched ? matched.is_head : isHead,
            relationship_with_head: matched ? matched.relationship_with_head : relWithHead,
            occupation: occupation || (matched ? matched.occupation : ''),
            status: status || (matched ? matched.status : 'resident'),
            permanent_address: permAddress || (matched ? matched.permanent_address : ''),
            notes: notes || (matched ? matched.notes : ''),
            death_date: deathDateParsed || (matched ? matched.death_date : undefined),
            created_at: new Date(Date.now() + i * 1000).toISOString()
          } as Resident;

          residentsToSave.push(payload as Resident);

          // Cập nhật lại ID chủ hộ trong mảng tạm nếu đã có household
          if (isHead) {
            const tempHh = householdsToSave.find(h => h.id === currentHouseholdId);
            if (tempHh) {
              tempHh.head_of_household_id = residentId;
            }
          }

          if (matched) {
            updatedCount++;
          } else {
            addedCount++;
            addedNames.push(fullName);
          }
        }

        if (householdsToSave.length > 0 || residentsToSave.length > 0) {
          showToast(`Đang đẩy dữ liệu lên máy chủ... (Xin đợi ít phút, không tắt trình duyệt)`, 'success');
          
          // Loại bỏ các bản ghi trùng lặp ID (giữ lại bản ghi cuối cùng) để tránh lỗi ON CONFLICT DO UPDATE của PostgreSQL
          const uniqueHouseholds = Array.from(new Map(householdsToSave.map(h => [h.id, h])).values());
          const uniqueResidents = Array.from(new Map(residentsToSave.map(r => [r.id, r])).values());

          // Lưu Household có head = null trước để tránh lỗi khoá ngoại
          const householdsWithoutHead = uniqueHouseholds.map(h => ({...h, head_of_household_id: null}));
          await (db as any).saveHouseholdsBulk(householdsWithoutHead);
          
          // Lưu Resident
          await (db as any).saveResidentsBulk(uniqueResidents);
          
          // Cập nhật lại Household với head_of_household_id chuẩn xác
          const householdsWithHead = uniqueHouseholds.filter(h => h.head_of_household_id !== null);
          if (householdsWithHead.length > 0) {
            await (db as any).saveHouseholdsBulk(householdsWithHead);
          }
        }

        if (addedCount > 0) {
          setImportAlertData({
            isOpen: true,
            addedCount,
            updatedCount,
            addedNames
          });
        } else {
          showToast(`Nhập dữ liệu hoàn tất! Đã cập nhật toàn bộ ${updatedCount} nhân khẩu.`, 'success');
        }
        loadData();
        window.dispatchEvent(new CustomEvent('db-changed'));
      } catch (err) {
        showToast(`Lỗi nhập dữ liệu: ${err instanceof Error ? err.message : 'Không rõ nguyên nhân'}`, 'danger');
        console.error(err);
      }
    };

    // Bắt đầu đọc file sau khi đã đăng ký sự kiện onload
    if (isXlsx) {
      reader.readAsArrayBuffer(file);
    } else {
      reader.readAsText(file, 'utf-8');
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Filters calculation
  const filteredResidents = useMemo(() => residents.filter(r => {
    const isMovedOut = r.status === 'moved_out' || (r.relationship_with_head || '').trim().toLowerCase() === 'thành viên chuyển đi';

    // Filter by temporary status or moved out in temp view mode
    if (viewMode === 'temp') {
      const isTempOrMovedOut = r.status === 'temporary_resident' || r.status === 'temporary_absent' || r.status === 'stay' || isMovedOut;
      if (!isTempOrMovedOut) {
        return false;
      }
    }

    // Search query matches
    const name = r.full_name.toLowerCase();
    const cccdCode = (r.cccd || '').toLowerCase();
    const phoneNum = (r.phone || '').toLowerCase();
    const query = searchTerm.toLowerCase().trim();
    
    let matchesSearch = false;
    // Kiểm tra gõ tắt tìm kiếm mừng thọ dạng "70-150"
    const isLongevityShortcut = /^70\s*-\s*150$/.test(query);
    if (isLongevityShortcut) {
      const longevityAge = getLongevityAge(r.dob, longevityYear);
      matchesSearch = MILESTONE_AGES.includes(longevityAge);
    } else {
      matchesSearch = name.includes(query) || cccdCode.includes(query) || phoneNum.includes(query);
    }

    // Category filter matches (bỏ qua với người đã mất khi showDeceased = true)
    const age = getAge(r.dob);
    let matchesCategory = true;
    if (categoryFilter === 'senior') {
      matchesCategory = age >= 60;
    } else if (categoryFilter === 'senior70') {
      matchesCategory = age >= 70;
    } else if (categoryFilter === 'senior75') {
      matchesCategory = age >= 75;
    } else if (categoryFilter === 'child') {
      matchesCategory = age < 16;
    } else if (categoryFilter === 'military') {
      matchesCategory = r.gender === 'male' && age >= 18 && age <= 27 && (!r.military_service || r.military_service === 'none' || r.military_service === 'in_age');
    } else if (categoryFilter === 'longevity') {
      const longevityAge = getLongevityAge(r.dob, longevityYear);
      matchesCategory = MILESTONE_AGES.includes(longevityAge);
    }
    // Nếu người đã mất và đang bật "Hiện người đã mất" thì không bị ảnh hưởng bởi categoryFilter
    if (showDeceased && r.status === 'deceased') {
      matchesCategory = true;
    }

    // Household filter matches
    let matchesHousehold = true;
    if (householdFilter !== 'all') {
      matchesHousehold = r.household_id === householdFilter;
    }

    // Moved out filter matches (Ẩn người chuyển đi khỏi danh sách nhân khẩu chính viewMode === 'all', trừ khi tick showMovedOut)
    let matchesMovedOut = true;
    if (showMovedOut) {
      matchesMovedOut = isMovedOut;
    } else if (viewMode === 'all') {
      matchesMovedOut = !isMovedOut;
    }

    // Deceased filter matches (Bật checkbox showDeceased sẽ CHỈ hiện người đã mất)
    let matchesDeceased = true;
    if (showDeceased) {
      matchesDeceased = r.status === 'deceased';
    } else {
      // Nếu không chọn "Chỉ hiện người đã mất":
      // - Nếu có từ khóa tìm kiếm hoặc lọc theo hộ gia đình cụ thể, cho phép hiển thị cả người đã mất (nếu không phải là moved_out)
      // - Ngược lại (mặc định), ẩn người đã mất khỏi bảng tổng nhân khẩu
      if (searchTerm.trim() !== '' || householdFilter !== 'all') {
        matchesDeceased = true;
      } else {
        matchesDeceased = r.status !== 'deceased';
      }
    }

    // Group filter matches
    let matchesGroup = true;
    if (groupFilter !== 'all') {
      const hh = householdLookupMap.get(r.household_id);
      if (!hh || !hh.self_management_group) {
        matchesGroup = false;
      } else {
        const smg = hh.self_management_group.trim().toLowerCase();
        const filterVal = groupFilter.trim().toLowerCase();

        // Chuẩn hoá: cả hai phía đều bỏ dấu cách thừa
        if (smg === filterVal) {
          matchesGroup = true;
        } else if (smg.includes(filterVal) || filterVal.includes(smg)) {
          matchesGroup = true;
        } else {
          // So khớp thông minh theo số Tổ ở cuối chuỗi
          // Ví dụ: "tổ 4" vs "tổ tự quản số 4" hoặc "4"
          const extractNum = (s: string) => {
            const m = s.match(/(\d+)\s*$/);
            return m ? m[1] : null;
          };
          const extractName = (s: string) => {
            // Kiểm tra xem có phải là tên đặc biệt (Việt Trung, ...)
            const lower = s.toLowerCase();
            if (lower.includes('việt trung')) return 'việt trung';
            return null;
          };

          const numFilter = extractNum(filterVal);
          const numSmg = extractNum(smg);
          const nameFilter = extractName(filterVal);
          const nameSmg = extractName(smg);

          if (nameFilter && nameSmg) {
            matchesGroup = nameFilter === nameSmg;
          } else if (nameFilter) {
            matchesGroup = smg.includes(nameFilter);
          } else if (numFilter && numSmg) {
            matchesGroup = numFilter === numSmg;
          } else {
            matchesGroup = false;
          }
        }
      }
    }

    return matchesSearch && matchesCategory && matchesHousehold && matchesMovedOut && matchesDeceased && matchesGroup;
  }).sort((a, b) => {
    // Nhóm theo hộ gia đình (sắp xếp cùng hộ ở cạnh nhau)
    if (a.household_id !== b.household_id) {
      const idA = a.household_id || '';
      const idB = b.household_id || '';
      if (idA && idB) {
        const hhA = householdLookupMap.get(idA);
        const hhB = householdLookupMap.get(idB);
        if (hhA && hhB) {
          const timeA = new Date(hhA.created_at || 0).getTime();
          const timeB = new Date(hhB.created_at || 0).getTime();
          if (timeA !== timeB) return timeA - timeB;
        }
      }
      return idA.localeCompare(idB);
    }
    // Trong cùng hộ: chủ hộ lên đầu
    if (a.is_head && !b.is_head) return -1;
    if (!a.is_head && b.is_head) return 1;
    // Sắp xếp theo ngày thêm vào (created_at)
    const timeA = new Date(a.created_at || 0).getTime();
    const timeB = new Date(b.created_at || 0).getTime();
    return timeA - timeB;
  }), [residents, householdLookupMap, searchTerm, categoryFilter, householdFilter, showDeceased, groupFilter, longevityYear, viewMode]);

  const totalPages = Math.ceil(filteredResidents.length / pageSize) || 1;
  const paginatedResidents = filteredResidents.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const getHouseholdAddress = (hId: string) => {
    const hh = householdLookupMap.get(hId);
    return hh ? hh.address : 'Chưa định vị hộ';
  };

  const getHouseholdInfo = (hId: string) => {
    const hh = householdLookupMap.get(hId);
    if (!hh) return 'Chưa có hộ';
    const head = residents.find(r => r.id === hh.head_of_household_id);
    const headName = head ? head.full_name : 'Chưa rõ chủ hộ';
    const shortAddress = hh.address.split(',')[0];
    return `Chủ hộ: ${headName} (${shortAddress})`;
  };

  const getStatusText = (statusVal: string, relVal?: string) => {
    if (statusVal === 'moved_out' || (relVal || '').trim().toLowerCase() === 'thành viên chuyển đi') {
      return 'Đã chuyển đi';
    }
    switch (statusVal) {
      case 'resident': return 'Thường trú';
      case 'temporary_resident': return 'Tạm trú';
      case 'temporary_absent': return 'Tạm vắng';
      case 'stay': return 'Lưu trú';
      case 'moved_out': return 'Đã chuyển đi';
      default: return 'Đã mất';
    }
  };

  return (
    <div className="residents-container">
      <div className="page-header">
        <div className="header-info">
          <h1>
            {viewMode === 'temp' 
              ? 'Quản lý Tạm trú – Tạm vắng' 
              : viewMode === 'changes' 
                ? 'Biến động nhân khẩu' 
                : 'Danh sách Nhân khẩu'}
          </h1>
          <p>
            {viewMode === 'temp' 
              ? 'Quản lý danh sách cư dân đăng ký tạm trú, tạm vắng và lưu trú trên địa bàn.' 
              : viewMode === 'changes'
                ? 'Theo dõi lịch sử biến động, thay đổi thông tin nhân khẩu.'
                : 'Quản lý thông tin chi tiết của từng cư dân cư trú tại Tổ dân phố.'}
          </p>
        </div>
        <div className="header-actions">
          <div className="vertical-actions-group">
            {!isGuest && (
              <button className="btn btn-secondary btn-import-excel" onClick={() => fileInputRef.current?.click()}>
                <FileUp size={16} />
                Nhập Excel/CSV
              </button>
            )}
            <input 
              type="file" 
              ref={fileInputRef} 
              style={{ display: 'none' }} 
              accept=".csv,.txt,.xlsx,.xls" 
              onChange={handleImportCSV} 
            />
            {canPrintExport && (
              <ExportDropdownButton
                items={[
                  { label: 'In danh sách A4', onClick: handlePrint, icon: 'print' },
                  { label: 'Xuất Excel / CSV', onClick: handleExportCSV, icon: 'excel' },
                  ...(categoryFilter === 'longevity'
                    ? [{ label: 'Xuất Excel Mừng Thọ', onClick: handleExportLongevityExcel, icon: 'excel' as const, color: '#854d0e' }]
                    : []),
                ]}
              />
            )}
          </div>
          {!isGuest && (
            <button className="btn btn-primary" onClick={handleOpenAdd}>
              <UserPlus size={16} />
              Thêm nhân khẩu
            </button>
          )}
        </div>
      </div>

      <div className="filter-section" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flex: '1 1 300px', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '1 1 240px', minWidth: 0, maxWidth: '380px' }}>
              <div className="search-box" style={{ flex: 1, minWidth: 0, width: 'auto', maxWidth: 'none', height: '38px', padding: '0 12px', boxSizing: 'border-box' }}>
                <Search size={16} style={{ flexShrink: 0 }} />
                <input 
                  type="text" 
                  placeholder="Tìm hoặc đọc tên, CCCD, Sđt..." 
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  style={{ minWidth: 0, width: '100%' }}
                />
              </div>
              <div style={{ flexShrink: 0 }}>
                <VoiceInputButton
                  currentValue={searchInput}
                  size="sm"
                  showAiRefine={false}
                  title="Tìm kiếm nhân khẩu bằng giọng nói"
                  onTranscript={(text) => setSearchInput(text)}
                />
              </div>
            </div>

            {(() => {
              const activeCount =
                (categoryFilter !== 'all' ? 1 : 0) +
                (groupFilter !== 'all' ? 1 : 0) +
                (householdFilter !== 'all' ? 1 : 0) +
                (showDeceased ? 1 : 0);
              return (
                <FilterToggleButton
                  isOpen={showFilterPanel}
                  activeCount={activeCount}
                  onToggle={() => setShowFilterPanel(v => !v)}
                  onReset={() => {
                    setCategoryFilter('all');
                    setGroupFilter('all');
                    setHouseholdFilter('all');
                    setShowDeceased(false);
                  }}
                />
              );
            })()}
          </div>

          {categoryFilter === 'longevity' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-dark)' }}>Năm mừng thọ:</span>
              <select
                value={longevityYear}
                onChange={(e) => setLongevityYear(parseInt(e.target.value))}
                style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.84rem', fontWeight: 700 }}
              >
                {Array.from({ length: 5 }, (_, i) => {
                  const y = new Date().getFullYear() - 1 + i;
                  return <option key={y} value={y}>{y}</option>;
                })}
              </select>
            </div>
          )}
        </div>

        {showFilterPanel && (
          <FilterDropdownPanel>
            {viewMode !== 'temp' && (
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                  👥 Nhóm đối tượng
                </label>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as any)}
                  style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.84rem', fontWeight: categoryFilter !== 'all' ? 700 : 500 }}
                >
                  <option value="all">👥 Tất cả nhân khẩu</option>
                  <option value="senior">👴 Người cao tuổi (≥60 tuổi)</option>
                  <option value="senior70">👴 Người cao tuổi (≥70 tuổi)</option>
                  <option value="senior75">👴 Người cao tuổi (≥75 tuổi)</option>
                  <option value="child">👶 Trẻ em (&lt;16 tuổi)</option>
                  <option value="military">🛡️ Thanh niên NVQS (18-27 tuổi)</option>
                  <option value="longevity">🎉 Mừng thọ (70-150 tuổi)</option>
                </select>
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                📍 Tổ tự quản
              </label>
              <select
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.84rem', fontWeight: groupFilter !== 'all' ? 700 : 500 }}
              >
                <option value="all">📍 Toàn tổ dân phố</option>
                {groups.map(g => (
                  <option key={g} value={g}>🏢 {g}</option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                🏠 Hộ gia đình
              </label>
              <select
                value={householdFilter}
                onChange={(e) => setHouseholdFilter(e.target.value)}
                style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.84rem', fontWeight: householdFilter !== 'all' ? 700 : 500 }}
              >
                <option value="all">Tất cả hộ gia đình</option>
                {households
                  .filter(h => {
                    if (viewMode !== 'temp') return true;
                    const members = residents.filter(r => r.household_id === h.id);
                    return members.some(r => r.status === 'temporary_resident' || r.status === 'temporary_absent' || r.status === 'stay');
                  })
                  .map(h => {
                    const headRes = residents.find(r => r.id === h.head_of_household_id);
                    return (
                      <option key={h.id} value={h.id}>
                        {h.address} ({headRes ? `Chủ hộ: ${headRes.full_name}` : `Hộ số: ${h.household_number}`})
                      </option>
                    );
                  })}
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <label
                htmlFor="show-deceased-checkbox"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  width: '100%',
                  padding: '7px 10px',
                  backgroundColor: showDeceased ? '#fef2f2' : '#ffffff',
                  borderRadius: '8px',
                  border: showDeceased ? '1px solid #fecaca' : '1px solid #cbd5e1',
                  cursor: 'pointer',
                  fontSize: '0.83rem',
                  color: '#334155',
                  fontWeight: 600,
                  margin: 0,
                  minHeight: '36px',
                  boxSizing: 'border-box'
                }}
              >
                <input
                  type="checkbox"
                  id="show-deceased-checkbox"
                  checked={showDeceased}
                  onChange={(e) => setShowDeceased(e.target.checked)}
                  style={{ cursor: 'pointer', width: '15px', height: '15px', margin: 0 }}
                />
                <span>
                  🕯️ Người đã mất
                  {residents.filter(r => r.status === 'deceased').length > 0 && (
                    <span style={{ backgroundColor: '#ef4444', color: 'white', borderRadius: '10px', padding: '1px 6px', fontSize: '0.72rem', marginLeft: '5px' }}>
                      {formatNumber(residents.filter(r => r.status === 'deceased').length)}
                    </span>
                  )}
                </span>
              </label>
            </div>
          </FilterDropdownPanel>
        )}
      </div>

      {(() => {
        if (categoryFilter === 'all' && groupFilter === 'all' && householdFilter === 'all' && !showDeceased && !searchTerm.trim() && viewMode === 'all') {
          return null;
        }

        let icon = '📊';
        let title = '';
        let subtitle = '';
        let bgGradient = 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)';
        let borderColor = '#93c5fd';
        let iconBg = '#2563eb';
        let titleColor = '#1e40af';
        let badgeUnit = 'người';

        if (categoryFilter === 'senior') {
          icon = '👴';
          title = 'THỐNG KÊ NGƯỜI CAO TUỔI (Từ 60 tuổi trở lên)';
          subtitle = 'Danh sách tổng hợp các nhân khẩu có độ tuổi từ 60 trở lên trong địa bàn Tổ dân phố.';
          bgGradient = 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)';
          borderColor = '#93c5fd';
          iconBg = '#2563eb';
          titleColor = '#1e40af';
        } else if (categoryFilter === 'senior70') {
          icon = '👴';
          title = 'THỐNG KÊ NGƯỜI CAO TUỔI (Từ 70 tuổi trở lên)';
          subtitle = 'Danh sách tổng hợp các nhân khẩu có độ tuổi từ 70 trở lên trong địa bàn Tổ dân phố.';
          bgGradient = 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)';
          borderColor = '#86efac';
          iconBg = '#16a34a';
          titleColor = '#166534';
          badgeUnit = 'người';
        } else if (categoryFilter === 'senior75') {
          icon = '👴';
          title = 'THỐNG KÊ NGƯỜI CAO TUỔI (Từ 75 tuổi trở lên)';
          subtitle = 'Danh sách tổng hợp các nhân khẩu có độ tuổi từ 75 trở lên trong địa bàn Tổ dân phố.';
          bgGradient = 'linear-gradient(135deg, #f0fdfa 0%, #ccfbf1 100%)';
          borderColor = '#5eead4';
          iconBg = '#0d9488';
          titleColor = '#115e59';
          badgeUnit = 'người';
        } else if (categoryFilter === 'child') {
          icon = '👶';
          title = 'THỐNG KÊ TRẺ EM (Dưới 16 tuổi)';
          subtitle = 'Danh sách các cháu nhỏ và thiếu niên dưới 16 tuổi trong địa bàn Tổ dân phố.';
          bgGradient = 'linear-gradient(135deg, #faf5ff 0%, #f3e8ff 100%)';
          borderColor = '#c084fc';
          iconBg = '#9333ea';
          titleColor = '#6b21a8';
          badgeUnit = 'cháu';
        } else if (categoryFilter === 'military') {
          icon = '🛡️';
          title = 'THỐNG KÊ THANH NIÊN TRONG ĐỘ TUỔI NGHĨA VỤ QUÂN SỰ (18 - 27 tuổi)';
          subtitle = 'Danh sách nam thanh niên từ 18 đến 27 tuổi thuộc diện đăng ký, quản lý hoặc tham gia NVQS.';
          bgGradient = 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)';
          borderColor = '#86efac';
          iconBg = '#16a34a';
          titleColor = '#166534';
          badgeUnit = 'thanh niên';
        } else if (categoryFilter === 'longevity') {
          icon = '🎉';
          title = `THỐNG KÊ DANH SÁCH MỪNG THỌ NĂM ${longevityYear} (70 - 150 tuổi)`;
          subtitle = `Danh sách các cụ tròn mốc tuổi mừng thọ (70, 75, 80, 85, 90, 95, 100+ tuổi) trong năm ${longevityYear}.`;
          bgGradient = 'linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%)';
          borderColor = '#fdba74';
          iconBg = '#ea580c';
          titleColor = '#9a3412';
          badgeUnit = 'cụ';
        } else if (showDeceased) {
          icon = '🖤';
          title = 'THỐNG KÊ DANH SÁCH NHÂN KHẨU ĐÃ MẤT';
          subtitle = 'Danh sách nhân khẩu đã qua đời được lưu trữ hồ sơ trong hệ thống.';
          bgGradient = 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)';
          borderColor = '#cbd5e1';
          iconBg = '#475569';
          titleColor = '#334155';
        } else if (showMovedOut) {
          icon = '🚪';
          title = 'THỐNG KÊ DANH SÁCH NHÂN KHẨU ĐÃ CHUYỂN ĐI';
          subtitle = 'Danh sách các nhân khẩu đã báo chuyển đi / cắt khẩu khỏi địa bàn Tổ dân phố.';
          bgGradient = 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)';
          borderColor = '#cbd5e1';
          iconBg = '#64748b';
          titleColor = '#334155';
        } else if (groupFilter !== 'all') {
          icon = '🏢';
          title = `THỐNG KÊ NHÂN KHẨU - ${groupFilter.toUpperCase()}`;
          subtitle = `Danh sách nhân khẩu đang cư trú tại ${groupFilter}.`;
          bgGradient = 'linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%)';
          borderColor = '#7dd3fc';
          iconBg = '#0284c7';
          titleColor = '#075985';
        } else if (searchTerm.trim()) {
          icon = '🔍';
          title = `KẾT QUẢ TÌM KIẾM NHÂN KHẨU: "${searchTerm.trim()}"`;
          subtitle = `Danh sách các nhân khẩu khớp với từ khóa tìm kiếm.`;
          bgGradient = 'linear-gradient(135deg, #fdf4ff 0%, #fae8ff 100%)';
          borderColor = '#f0abfc';
          iconBg = '#c026d3';
          titleColor = '#86198f';
        }

        const maleCount = filteredResidents.filter(r => r.gender === 'male').length;
        const femaleCount = filteredResidents.filter(r => r.gender === 'female').length;

        return (
          <div style={{
            background: bgGradient,
            border: `1.5px solid ${borderColor}`,
            borderRadius: '12px',
            padding: '12px 20px',
            marginBottom: '16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
            boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
            animation: 'fadeIn 0.25s ease'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{
                background: iconBg,
                color: '#ffffff',
                borderRadius: '10px',
                width: '42px',
                height: '42px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '20px',
                boxShadow: '0 2px 4px rgba(0, 0, 0, 0.15)'
              }}>
                {icon}
              </div>
              <div>
                <h4 style={{ margin: 0, color: titleColor, fontSize: '0.98rem', fontWeight: '700' }}>
                  {title}
                </h4>
                <p style={{ margin: '2px 0 0 0', color: '#475569', fontSize: '0.85rem' }}>
                  {subtitle}
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
              <div style={{ background: '#ffffff', padding: '6px 16px', borderRadius: '10px', border: `1.5px solid ${borderColor}`, textAlign: 'center', boxShadow: '0 2px 4px rgba(0,0,0,0.03)' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b', display: 'block', fontWeight: '600' }}>Tổng số danh sách:</span>
                <strong style={{ fontSize: '1.2rem', color: titleColor }}>{filteredResidents.length}</strong> <span style={{ fontSize: '0.85rem', color: titleColor, fontWeight: 'bold' }}>{badgeUnit}</span>
              </div>
              <div style={{ background: '#ffffff', padding: '6px 16px', borderRadius: '10px', border: `1.5px solid ${borderColor}`, textAlign: 'center', boxShadow: '0 2px 4px rgba(0,0,0,0.03)' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b', display: 'block', fontWeight: '600' }}>Cơ cấu Nam / Nữ:</span>
                <strong style={{ fontSize: '1.05rem', color: '#0284c7' }}>{maleCount} Nam</strong> - <strong style={{ fontSize: '1.05rem', color: '#db2777' }}>{femaleCount} Nữ</strong>
              </div>
            </div>
          </div>
        );
      })()}

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              {showTdpCol && <th>Tổ dân phố</th>}
              <th>Họ và tên</th>
              <th>Giới tính / Tuổi</th>
              {canViewSensitivePII && <th>Ngày sinh</th>}
              {canViewSensitivePII && <th>CCCD / Định danh</th>}
              <th>Quan hệ chủ hộ</th>
              <th>Địa chỉ hộ dân</th>
              <th>Trạng thái</th>
              <th>Hành động</th>
            </tr>
          </thead>
          <tbody>
            {paginatedResidents.map((resident) => {
              const isDeceased = resident.status === 'deceased';
              return (
                <tr 
                  key={resident.id} 
                  id={`resident-row-${resident.id}`}
                  style={isDeceased ? { opacity: 0.65, backgroundColor: '#f8fafc' } : {}}
                >
                  {showTdpCol && (
                    <td style={{ fontWeight: '600', color: 'var(--primary)' }}>
                      📍 {resident.user_id ? (tdpMap[resident.user_id] || '—') : '—'}
                    </td>
                  )}
                  <td>
                    <div className="resident-name-cell">
                      <div className="avatar-sm" style={isDeceased ? { backgroundColor: '#cbd5e1', color: '#64748b' } : {}}>{resident.full_name.charAt(0)}</div>
                      <div>
                        <div className="name" style={isDeceased ? { color: '#64748b', textDecoration: 'line-through' } : {}}>
                          {resident.full_name} {isDeceased && <span style={{ fontSize: '0.8rem', color: '#94a3b8', fontStyle: 'italic', fontWeight: 'normal', textDecoration: 'none', display: 'inline-block', marginLeft: '6px' }}>🕯️ (Đã mất)</span>}
                        </div>
                        <div className="subtext">
                          {canViewSensitivePII && (
                            <span>{resident.phone ? `SĐT: ${resident.phone}` : 'Chưa có SĐT'}</span>
                          )}
                          <span className="mobile-household-info">{canViewSensitivePII ? ' | ' : ''}{getHouseholdInfo(resident.household_id)}</span>
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span>{resident.gender === 'male' ? 'Nam' : 'Nữ'}</span>
                    <span className="age-badge">
                      ({categoryFilter === 'longevity' 
                        ? `${getLongevityAge(resident.dob, longevityYear)} tuổi mừng thọ` 
                        : `${getAge(resident.dob)} tuổi`
                      })
                    </span>
                  </td>
                  {canViewSensitivePII && <td>{formatToDisplayDate(resident.dob)}</td>}
                  {canViewSensitivePII && (
                    <td>
                      <code className="cccd-code">{resident.cccd || 'Chưa cấp'}</code>
                      {resident.cccd_issue_date && (
                        <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>
                          Cấp: {formatToDisplayDate(resident.cccd_issue_date)}
                        </div>
                      )}
                    </td>
                  )}
                  <td>
                    <span className={`relation-badge ${resident.is_head ? 'head' : ''}`}>
                      {resident.relationship_with_head}
                    </span>
                  </td>
                  <td style={{maxWidth: '200px'}}>
                    {(() => {
                      const hh = householdLookupMap.get(resident.household_id);
                      if (!hh) return <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>Chưa có hộ</span>;
                      const headRes = hh.head_of_household_id ? residentsLookupMap.get(hh.head_of_household_id) : undefined;
                      const headName = headRes ? headRes.full_name : 'Chưa rõ chủ hộ';
                      return (
                        <div style={{ lineHeight: '1.4' }}>
                          <div style={{ fontWeight: '600', fontSize: '0.85rem', color: 'var(--text-primary)', marginBottom: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            🏠 {headName}
                          </div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {hh.address}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: '#6366f1', fontWeight: '500', marginTop: '1px' }}>
                            Sổ: {hh.household_number}
                          </div>
                        </div>
                      );
                    })()}
                  </td>
                  <td>
                    <span className={`status-dot ${resident.status === 'resident' ? 'green' : resident.status === 'temporary_resident' ? 'blue' : resident.status === 'stay' ? 'pink' : resident.status === 'moved_out' || (resident.relationship_with_head || '').trim().toLowerCase() === 'thành viên chuyển đi' ? 'gray' : 'orange'}`}></span>
                    {getStatusText(resident.status, resident.relationship_with_head)}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button 
                        className="icon-btn-sm" 
                        onClick={() => {
                          setSelectedResident(resident);
                          setIsDetailOpen(true);
                        }} 
                        title="Xem lý lịch chi tiết"
                        style={{ 
                          border: '1px solid var(--border)', 
                          background: '#f8fafc',
                          cursor: 'pointer',
                          transition: 'all 0.2s'
                        }}
                        onMouseOver={(e) => {
                          e.currentTarget.style.backgroundColor = 'rgba(15, 118, 110, 0.08)';
                          e.currentTarget.style.borderColor = '#0f766e';
                        }}
                        onMouseOut={(e) => {
                          e.currentTarget.style.backgroundColor = '#f8fafc';
                          e.currentTarget.style.borderColor = 'var(--border)';
                        }}
                      >
                        <Eye size={14} style={{ color: '#0f766e' }} />
                      </button>
                      {!isGuest && (
                        <>
                          <button 
                            className="icon-btn-sm" 
                            onClick={() => handleOpenEdit(resident)} 
                            title="Chỉnh sửa hồ sơ"
                            style={{ 
                              border: '1px solid var(--border)', 
                              background: '#f8fafc',
                              cursor: 'pointer',
                              transition: 'all 0.2s'
                            }}
                            onMouseOver={(e) => {
                              e.currentTarget.style.backgroundColor = 'rgba(37, 99, 235, 0.08)';
                              e.currentTarget.style.borderColor = 'var(--primary-light)';
                            }}
                            onMouseOut={(e) => {
                              e.currentTarget.style.backgroundColor = '#f8fafc';
                              e.currentTarget.style.borderColor = 'var(--border)';
                            }}
                          >
                            <Edit2 size={14} style={{ color: 'var(--primary)' }} />
                          </button>
                          <button 
                            className="icon-btn-sm" 
                            onClick={() => handleDelete(resident.id)} 
                            title="Xóa nhân khẩu"
                            style={{ 
                              border: '1px solid rgba(239, 68, 68, 0.2)', 
                              background: 'rgba(239, 68, 68, 0.02)',
                              cursor: 'pointer',
                              transition: 'all 0.2s'
                            }}
                            onMouseOver={(e) => {
                              e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.08)';
                              e.currentTarget.style.borderColor = 'var(--danger)';
                            }}
                            onMouseOut={(e) => {
                              e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.02)';
                              e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.2)';
                            }}
                          >
                            <Trash2 size={14} style={{ color: 'var(--danger)' }} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {filteredResidents.length === 0 && (
              <tr>
                <td colSpan={8} style={{textAlign: 'center', padding: '32px', color: 'var(--text-muted)'}}>
                  Không tìm thấy nhân khẩu nào.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Controls */}
      {filteredResidents.length > 0 && (
        <div className="pagination-container">
          <div className="pagination-info">
            Hiển thị <strong>{formatNumber(Math.min(filteredResidents.length, (currentPage - 1) * pageSize + 1))}-{formatNumber(Math.min(filteredResidents.length, currentPage * pageSize))}</strong> trong số <strong>{formatNumber(filteredResidents.length)}</strong> nhân khẩu
          </div>
          <div className="pagination-buttons">
            <button 
              className="pagination-btn" 
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              disabled={currentPage === 1}
            >
              ◄ Trang trước
            </button>
            <span className="pagination-page-indicator">
              Trang {currentPage} / {totalPages}
            </span>
            <button 
              className="pagination-btn" 
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              disabled={currentPage === totalPages}
            >
              Trang sau ►
            </button>
          </div>
        </div>
      )}

      {/* Add/Edit Modal */}
      {isFormOpen && (
        <div className="modal-overlay">
          <div className="modal-content medium" style={{ maxWidth: '680px' }}>
            <div className="modal-header">
              <h2>{editingResident ? 'Chỉnh sửa nhân khẩu' : 'Thêm nhân khẩu mới'}</h2>
              <button className="close-btn" onClick={() => setIsFormOpen(false)}><X size={24} /></button>
            </div>
            <form onSubmit={handleSubmit} className="modal-form" style={{ maxHeight: '75vh', overflowY: 'auto', paddingRight: '6px' }}>
              <h3 style={{ margin: '0 0 12px 0', fontSize: '0.95rem', color: 'var(--primary)', borderBottom: '1px solid var(--border)', paddingBottom: '4px' }}>1. Thông tin lý lịch</h3>
              
              <div className="form-row">
                <div className="form-group">
                  <label>Họ và tên *</label>
                  <input 
                    type="text" 
                    value={fullName} 
                    onChange={(e) => setFullName(e.target.value)} 
                    placeholder="Ví dụ: Nguyễn Kim Tuyến" 
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Giới tính *</label>
                  <select value={gender} onChange={(e: any) => setGender(e.target.value)} required>
                    <option value="male">Nam</option>
                    <option value="female">Nữ</option>
                    <option value="other">Khác</option>
                  </select>
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Ngày sinh *</label>
                  <input 
                    type="text" 
                    value={dob} 
                    onChange={(e) => setDob(autoFormatDateInput(e.target.value))} 
                    placeholder="Ví dụ: 02/01/1940"
                    maxLength={10}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Dân tộc</label>
                  <input 
                    type="text" 
                    value={ethnicity} 
                    onChange={(e) => setEthnicity(e.target.value)} 
                    placeholder="Ví dụ: Kinh" 
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>CCCD / Định danh cá nhân</label>
                  <input 
                    type="text" 
                    value={cccd} 
                    onChange={(e) => setCccd(e.target.value)} 
                    placeholder="12 chữ số" 
                  />
                </div>
                <div className="form-group">
                  <label>Ngày cấp CCCD</label>
                  <input 
                    type="text" 
                    value={cccdIssueDate} 
                    onChange={(e) => setCccdIssueDate(autoFormatDateInput(e.target.value))} 
                    placeholder="Ví dụ: 10/05/2021" 
                    maxLength={10}
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Tôn giáo</label>
                  <input 
                    type="text" 
                    value={religion} 
                    onChange={(e) => setReligion(e.target.value)} 
                    placeholder="Ví dụ: Không, Phật giáo..." 
                  />
                </div>
                <div className="form-group">
                  <label>Quốc tịch</label>
                  <input 
                    type="text" 
                    value={nationality} 
                    onChange={(e) => setNationality(e.target.value)} 
                    placeholder="Ví dụ: Việt Nam" 
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Trình độ học vấn</label>
                <select value={educationLevel} onChange={(e) => setEducationLevel(e.target.value)}>
                  <option value="12/12">12/12</option>
                  <option value="9/12">9/12</option>
                  <option value="Cấp I">Cấp I</option>
                  <option value="Cấp II">Cấp II</option>
                  <option value="Đại học">Đại học</option>
                  <option value="Cao đẳng">Cao đẳng</option>
                  <option value="Trung cấp">Trung cấp</option>
                  <option value="Thạc sĩ">Thạc sĩ</option>
                  <option value="Tiến sĩ">Tiến sĩ</option>
                  <option value="Chưa đi học">Chưa đi học</option>
                  <option value="Còn nhỏ">Còn nhỏ</option>
                  <option value="Khác">Khác</option>
                </select>
              </div>

              <h3 style={{ margin: '16px 0 12px 0', fontSize: '0.95rem', color: 'var(--primary)', borderBottom: '1px solid var(--border)', paddingBottom: '4px' }}>2. Cư trú & Liên hệ</h3>

              <div className="form-row">
                <div className="form-group">
                  <label>Nơi sinh</label>
                  <input 
                    type="text" 
                    value={pob} 
                    onChange={(e) => setPob(e.target.value)} 
                    placeholder="Ví dụ: Xã Quảng Giao, Quảng Xương, Thanh Hóa" 
                  />
                </div>
                <div className="form-group">
                  <label>Quê quán</label>
                  <input 
                    type="text" 
                    value={nativePlace} 
                    onChange={(e) => setNativePlace(e.target.value)} 
                    placeholder="Ví dụ: Xã Quảng Giao, Quảng Xương, Thanh Hóa" 
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Số điện thoại</label>
                  <input 
                    type="text" 
                    value={phone} 
                    onChange={(e) => setPhone(e.target.value)} 
                    placeholder="Ví dụ: 0912345678" 
                  />
                </div>
                <div className="form-group">
                  <label>Nghề nghiệp</label>
                  <input 
                    type="text" 
                    value={occupation} 
                    onChange={(e) => setOccupation(e.target.value)} 
                    placeholder="Ví dụ: Kinh doanh tự do, Hưu trí..." 
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Hộ gia đình cư trú liên kết</label>
                <SearchableHouseholdSelect 
                  households={households} 
                  residents={residents} 
                  value={householdId} 
                  onChange={setHouseholdId} 
                />
              </div>

              <div className="form-row">
                <div className="form-group" style={{alignSelf: 'center', flexDirection: 'row', gap: '8px', paddingTop: '16px'}}>
                  <input 
                    type="checkbox" 
                    id="isHeadCheck"
                    checked={isHead} 
                    onChange={(e) => {
                      setIsHead(e.target.checked);
                      if (e.target.checked) setRelationshipWithHead('Chủ hộ');
                    }} 
                  />
                  <label htmlFor="isHeadCheck" style={{cursor: 'pointer'}}>Là chủ hộ của gia đình</label>
                </div>
                {!isHead && (
                  <div className="form-group">
                    <label>Quan hệ với chủ hộ</label>
                    <input 
                      type="text" 
                      value={relationshipWithHead} 
                      onChange={(e) => setRelationshipWithHead(e.target.value)} 
                      placeholder="Con, Vợ, Chồng, Cháu ngoại, Con dâu, Bố vợ..." 
                    />
                    <div style={{ display: 'flex', gap: '4px', marginTop: '6px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', alignSelf: 'center' }}>Chọn nhanh:</span>
                      {['Vợ', 'Chồng', 'Con', 'Con dâu', 'Con rể', 'Cháu nội', 'Cháu ngoại', 'Bố vợ', 'Mẹ vợ', 'Bố chồng', 'Mẹ chồng', 'Anh chồng', 'Chị dâu', 'Em chồng', 'Em dâu', 'Cô', 'Dì', 'Chú', 'Bác'].map(rel => (
                        <button
                          key={rel}
                          type="button"
                          onClick={() => setRelationshipWithHead(rel)}
                          style={{
                            padding: '2px 7px',
                            borderRadius: '6px',
                            border: '1px solid var(--border)',
                            background: relationshipWithHead === rel ? '#dbeafe' : 'var(--bg-main)',
                            color: relationshipWithHead === rel ? '#1d4ed8' : 'var(--text-main)',
                            fontSize: '0.73rem',
                            cursor: 'pointer',
                            fontWeight: relationshipWithHead === rel ? '700' : 'normal'
                          }}
                        >
                          {rel}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Trạng thái cư trú</label>
                  <select value={status} onChange={(e: any) => setStatus(e.target.value)}>
                    <option value="resident">Thường trú</option>
                    <option value="temporary_resident">Tạm trú</option>
                    <option value="temporary_absent">Tạm vắng (Có đăng ký)</option>
                    <option value="stay">Lưu trú (Khách vãng lai)</option>
                    <option value="moved_out">Đã chuyển đi (Cắt hộ / Chuyển khỏi TDP)</option>
                    <option value="deceased">Đã qua đời</option>
                  </select>
                </div>
                {status === 'temporary_resident' && (
                  <div className="form-group">
                    <label>Thời hạn tạm trú (dd/mm/yyyy)</label>
                    <input 
                      type="text" 
                      value={temporaryResidenceExpiry} 
                      onChange={(e) => setTemporaryResidenceExpiry(autoFormatDateInput(e.target.value))} 
                      placeholder="Ví dụ: 31/12/2026"
                      maxLength={10}
                    />
                  </div>
                )}
                {status === 'deceased' && (
                  <div className="form-group">
                    <label>Ngày mất (dd/mm/yyyy)</label>
                    <input 
                      type="text" 
                      value={deathDate} 
                      onChange={(e) => setDeathDate(autoFormatDateInput(e.target.value))} 
                      placeholder="Ví dụ: 25/06/2026"
                      maxLength={10}
                    />
                  </div>
                )}
              </div>

              <div className="form-group">
                <label>Địa chỉ thường trú gốc (Nếu tạm trú / lưu trú)</label>
                <input 
                  type="text" 
                  value={permanentAddress} 
                  onChange={(e) => setPermanentAddress(e.target.value)} 
                  placeholder="Địa chỉ ghi trên sổ hộ khẩu gốc" 
                />
              </div>

              <h3 style={{ margin: '16px 0 12px 0', fontSize: '0.95rem', color: 'var(--primary)', borderBottom: '1px solid var(--border)', paddingBottom: '4px' }}>3. An sinh & Đoàn thể</h3>

              <div className="form-row">
                <div className="form-group">
                  <label>Nghĩa vụ quân sự</label>
                  <select value={militaryService} onChange={(e: any) => setMilitaryService(e.target.value)}>
                    <option value="none">Không thuộc diện / Nữ</option>
                    <option value="in_age">Trong độ tuổi gọi nhập ngũ (18-27)</option>
                    <option value="serving">Đang phục vụ tại ngũ</option>
                    <option value="completed">Đã hoàn thành nghĩa vụ quân sự</option>
                    <option value="exempted">Tạm hoãn hoặc Miễn nghĩa vụ</option>
                  </select>
                </div>
                <div className="form-group" style={{ display: 'flex', flexDirection: 'column', gap: '4px', paddingTop: '10px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontWeight: '600' }}>
                    <input 
                      type="checkbox" 
                      checked={hasHealthInsurance} 
                      onChange={(e) => setHasHealthInsurance(e.target.checked)} 
                    />
                    Đã có Bảo hiểm y tế (BHYT)
                  </label>
                  {hasHealthInsurance && (
                    <input 
                      type="text" 
                      value={healthInsuranceNumber} 
                      onChange={(e) => setHealthInsuranceNumber(e.target.value)} 
                      placeholder="Mã số thẻ BHYT (nếu có)" 
                      style={{ padding: '6px 10px', fontSize: '0.85rem' }}
                    />
                  )}
                </div>
              </div>

              <div className="form-group">
                <label>Thành viên Đoàn thể địa phương</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', padding: '8px 0', backgroundColor: '#f8fafc', borderRadius: '8px', paddingLeft: '12px', border: '1px solid var(--border)' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.9rem', fontWeight: '500', color: 'var(--text-main)' }}>
                    <input type="checkbox" checked={hasAssociation('nct')} onChange={() => toggleAssociation('nct')} />
                    Chi hội Người cao tuổi
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.9rem', fontWeight: '500', color: 'var(--text-main)' }}>
                    <input type="checkbox" checked={hasAssociation('ccb')} onChange={() => toggleAssociation('ccb')} />
                    Chi hội Cựu chiến binh
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.9rem', fontWeight: '500', color: 'var(--text-main)' }}>
                    <input type="checkbox" checked={hasAssociation('pn')} onChange={() => toggleAssociation('pn')} />
                    Chi hội Phụ nữ
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.9rem', fontWeight: '500', color: 'var(--text-main)' }}>
                    <input type="checkbox" checked={hasAssociation('dt')} onChange={() => toggleAssociation('dt')} />
                    Chi đoàn Thanh niên
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.9rem', fontWeight: '500', color: 'var(--text-main)' }}>
                    <input type="checkbox" checked={hasAssociation('nd')} onChange={() => toggleAssociation('nd')} />
                    Chi hội Nông dân
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.9rem', fontWeight: '500', color: 'var(--text-main)' }}>
                    <input type="checkbox" checked={hasAssociation('dqtv')} onChange={() => toggleAssociation('dqtv')} />
                    Lực lượng Dân quân tự vệ
                  </label>
                </div>
              </div>

              <div className="form-group">
                <label>Ghi chú</label>
                <textarea 
                  value={notes} 
                  onChange={(e) => setNotes(e.target.value)} 
                  placeholder="Nhập thông tin ghi chú về nhân khẩu..." 
                  style={{ height: '60px', resize: 'none', padding: '10px', borderRadius: '8px', border: '1px solid var(--border)' }}
                />
              </div>

              <div className="form-actions" style={{ borderTop: '1px solid var(--border)', paddingTop: '16px', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setIsFormOpen(false)}>Hủy bỏ</button>
                <button type="submit" className="btn btn-primary">Lưu hồ sơ</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail View Modal */}
      {isDetailOpen && selectedResident && (
        <div className="modal-overlay">
          <div className="modal-content medium" style={{ maxWidth: '680px' }}>
            <div className="modal-header" style={{ borderBottom: '2px solid #0f766e', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div className="avatar-sm" style={{ width: '42px', height: '42px', fontSize: '1.2rem', backgroundColor: 'rgba(15, 118, 110, 0.1)', color: '#0f766e', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold' }}>
                  {selectedResident.full_name.charAt(0)}
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.3rem', color: 'var(--text-main)' }}>{selectedResident.full_name}</h2>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Lý lịch trích ngang nhân khẩu</span>
                </div>
              </div>
              <button className="close-btn" onClick={() => setIsDetailOpen(false)}><X size={24} /></button>
            </div>
            
            <div className="detail-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '20px', padding: '20px 0', maxHeight: '60vh', overflowY: 'auto' }}>
              <div className="detail-section-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
                
                {/* Column 1 */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <h3 style={{ margin: '0 0 8px 0', fontSize: '1rem', color: '#0f766e', borderBottom: '1px solid var(--border)', paddingBottom: '6px', fontWeight: '700' }}>Thông tin nhân thân</h3>
                  <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Tên gọi khác:</span> <span className="val" style={{ color: 'var(--text-main)' }}>{selectedResident.other_name || '—'}</span></div>
                  {canViewSensitivePII && (
                    <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Ngày sinh:</span> <span className="val" style={{ color: 'var(--text-main)' }}>{formatToDisplayDate(selectedResident.dob)}</span></div>
                  )}
                  <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Giới tính:</span> <span className="val" style={{ color: 'var(--text-main)' }}>{selectedResident.gender === 'male' ? 'Nam' : selectedResident.gender === 'female' ? 'Nữ' : 'Khác'}</span></div>
                  <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Dân tộc:</span> <span className="val" style={{ color: 'var(--text-main)' }}>{selectedResident.ethnicity || 'Kinh'}</span></div>
                  <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Tôn giáo:</span> <span className="val" style={{ color: 'var(--text-main)' }}>{selectedResident.religion || 'Không'}</span></div>
                  <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Quốc tịch:</span> <span className="val" style={{ color: 'var(--text-main)' }}>{selectedResident.nationality || 'Việt Nam'}</span></div>
                  <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Nghề nghiệp:</span> <span className="val" style={{ color: 'var(--text-main)' }}>{selectedResident.occupation || '—'}</span></div>
                </div>

                {/* Column 2 */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <h3 style={{ margin: '0 0 8px 0', fontSize: '1rem', color: '#0f766e', borderBottom: '1px solid var(--border)', paddingBottom: '6px', fontWeight: '700' }}>Giấy tờ & Liên lạc</h3>
                  {canViewSensitivePII && (
                    <>
                      <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Số CCCD/Định danh:</span> <span className="val" style={{ fontFamily: 'monospace', fontWeight: 'bold', color: 'var(--text-main)' }}>{selectedResident.cccd || 'Chưa cấp'}</span></div>
                      {selectedResident.cccd_issue_date && (
                        <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Ngày cấp CCCD:</span> <span className="val" style={{ color: 'var(--text-main)' }}>{formatToDisplayDate(selectedResident.cccd_issue_date)}</span></div>
                      )}
                      <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Số điện thoại:</span> <span className="val" style={{ color: 'var(--text-main)' }}>{selectedResident.phone || '—'}</span></div>
                    </>
                  )}
                  <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Trình độ học vấn:</span> <span className="val" style={{ color: 'var(--text-main)' }}>{selectedResident.education_level || '12/12'}</span></div>
                  <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Nghĩa vụ quân sự:</span> <span className="val" style={{ color: 'var(--text-main)' }}>
                    {selectedResident.military_service === 'in_age' ? 'Trong độ tuổi gọi nhập ngũ' : 
                     selectedResident.military_service === 'serving' ? 'Đang phục vụ tại ngũ' :
                     selectedResident.military_service === 'completed' ? 'Đã hoàn thành' :
                     selectedResident.military_service === 'exempted' ? 'Được tạm hoãn hoặc miễn' : 'Không'}
                  </span></div>
                  <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Bảo hiểm y tế:</span> <span className="val" style={{ color: 'var(--text-main)' }}>
                    {selectedResident.has_health_insurance ? `Đã có BHYT (Thẻ số: ${selectedResident.health_insurance_number || '—'})` : 'Chưa tham gia BHYT'}
                  </span></div>
                </div>
              </div>

              {/* Cư trú đầy đủ */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <h3 style={{ margin: '0 0 4px 0', fontSize: '1rem', color: '#0f766e', borderBottom: '1px solid var(--border)', paddingBottom: '6px', fontWeight: '700' }}>Thông tin Cư trú</h3>
                <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Trạng thái cư trú:</span> <span className="val" style={{ fontWeight: 'bold', color: 'var(--text-main)' }}>
                  {selectedResident.status === 'resident' ? 'Thường trú' : 
                   selectedResident.status === 'temporary_resident' ? 'Tạm trú' :
                   selectedResident.status === 'temporary_absent' ? 'Tạm vắng (Đã đăng ký)' : 
                   selectedResident.status === 'stay' ? 'Lưu trú (Khách vãng lai)' : 'Đã mất'}
                </span></div>
                {selectedResident.status === 'temporary_resident' && (
                  <div className="detail-item" style={{ backgroundColor: '#f0fdfa', padding: '8px 12px', borderRadius: '6px', border: '1px dashed #5eead4', fontSize: '0.95rem' }}>
                    <span className="label" style={{ color: '#0f766e', fontWeight: '600' }}>Thời hạn tạm trú đến ngày:</span> 
                    <span className="val" style={{ color: '#0f766e', fontWeight: 'bold' }}>{selectedResident.temporary_residence_expiry ? formatToDisplayDate(selectedResident.temporary_residence_expiry) : 'Chưa cập nhật'}</span>
                  </div>
                )}
                {selectedResident.status === 'deceased' && (
                  <div className="detail-item" style={{ backgroundColor: '#fef2f2', padding: '8px 12px', borderRadius: '6px', border: '1px dashed #fca5a5', fontSize: '0.95rem' }}>
                    <span className="label" style={{ color: '#b91c1c', fontWeight: '600' }}>Ngày qua đời:</span> 
                    <span className="val" style={{ color: '#b91c1c', fontWeight: 'bold' }}>{selectedResident.death_date ? formatToDisplayDate(selectedResident.death_date) : 'Chưa cập nhật'}</span>
                  </div>
                )}
                <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Hộ gia đình cư trú:</span> <span className="val" style={{ color: 'var(--text-main)' }}>{getHouseholdAddress(selectedResident.household_id)} ({selectedResident.relationship_with_head})</span></div>
                <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Nơi sinh:</span> <span className="val" style={{ color: 'var(--text-main)' }}>{selectedResident.pob || '—'}</span></div>
                <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Quê quán:</span> <span className="val" style={{ color: 'var(--text-main)' }}>{selectedResident.native_place || '—'}</span></div>
                <div className="detail-item" style={{ fontSize: '0.95rem' }}><span className="label" style={{ fontWeight: '600', color: 'var(--text-muted)' }}>Địa chỉ thường trú gốc:</span> <span className="val" style={{ color: 'var(--text-main)' }}>{selectedResident.permanent_address || '—'}</span></div>
              </div>

              {/* Các hội đoàn thể tham gia */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <h3 style={{ margin: '0 0 4px 0', fontSize: '1rem', color: '#0f766e', borderBottom: '1px solid var(--border)', paddingBottom: '6px', fontWeight: '700' }}>Thành viên đoàn thể địa phương</h3>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', paddingTop: '4px' }}>
                  {selectedResident.association_membership ? selectedResident.association_membership.split(',').map((code) => {
                    let label = '';
                    if (code === 'nct') { label = 'Hội Người cao tuổi'; }
                    else if (code === 'ccb') { label = 'Hội Cựu chiến binh'; }
                    else if (code === 'pn') { label = 'Hội Liên hiệp Phụ nữ'; }
                    else if (code === 'dt') { label = 'Đoàn Thanh niên'; }
                    else if (code === 'nd') { label = 'Hội Nông dân'; }
                    if (!label) return null;
                    return (
                      <span key={code} style={{
                        padding: '6px 12px',
                        borderRadius: '20px',
                        fontSize: '0.8rem',
                        fontWeight: '600',
                        backgroundColor: code === 'nct' ? '#dbeafe' : code === 'ccb' ? '#d1fae5' : code === 'pn' ? '#fce7f3' : code === 'nd' ? '#fef3c7' : '#e0f2fe',
                        color: code === 'nct' ? '#1e40af' : code === 'ccb' ? '#065f46' : code === 'pn' ? '#9d174d' : code === 'nd' ? '#92400e' : '#0369a1'
                      }}>
                        {label}
                      </span>
                    );
                  }) : <span style={{ fontStyle: 'italic', color: 'var(--text-muted)', fontSize: '0.9rem' }}>Chưa đăng ký tham gia hội đoàn thể nào.</span>}
                </div>
              </div>

              {/* Ghi chú */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <h3 style={{ margin: '0', fontSize: '1rem', color: '#0f766e', fontWeight: '700' }}>Ghi chú hành chính</h3>
                <div style={{ padding: '12px', backgroundColor: '#f8fafc', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.9rem', color: 'var(--text-main)', minHeight: '50px', whiteSpace: 'pre-line' }}>
                  {selectedResident.notes || 'Không có ghi chú nào.'}
                </div>
              </div>
            </div>

            <div className="form-actions" style={{ borderTop: '1px solid var(--border)', paddingTop: '16px', marginTop: '0' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setIsDetailOpen(false)}>Đóng lại</button>
              {!isGuest && (
                <button type="button" className="btn btn-primary" onClick={() => {
                  setIsDetailOpen(false);
                  handleOpenEdit(selectedResident);
                }} style={{ background: 'linear-gradient(135deg, #0f766e 0%, #0d9488 100%)', border: 'none', color: 'white' }}>Chỉnh sửa hồ sơ</button>
              )}
            </div>
          </div>
        </div>
      )}



      {importAlertData && importAlertData.isOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.4)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: '20px'
        }}>
          <div style={{
            background: '#f0f9ff',
            border: '1px solid #bae6fd',
            borderRadius: '16px',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
            width: '100%',
            maxWidth: '500px',
            overflow: 'hidden'
          }}>
            <div style={{
              background: 'linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%)',
              padding: '20px',
              borderBottom: '1px solid #bae6fd',
              display: 'flex',
              alignItems: 'center',
              gap: '12px'
            }}>
              <div style={{
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                backgroundColor: '#0284c7',
                color: 'white',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 'bold',
                fontSize: '1.25rem'
              }}>
                ℹ
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', color: '#0369a1', fontWeight: '700' }}>Kết quả nhập dữ liệu</h3>
                <p style={{ margin: '2px 0 0 0', fontSize: '0.85rem', color: '#075985' }}>
                  Đã đối chiếu và cập nhật {importAlertData.updatedCount} nhân khẩu.
                </p>
              </div>
            </div>

            <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{
                backgroundColor: '#ffffff',
                border: '1px solid #e0f2fe',
                borderRadius: '12px',
                padding: '16px',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
              }}>
                <p style={{ margin: '0 0 12px 0', fontSize: '0.95rem', color: '#0369a1', fontWeight: '600' }}>
                  ⚠️ Có {importAlertData.addedCount} nhân khẩu được thêm mới:
                </p>
                <div style={{
                  maxHeight: '200px',
                  overflowY: 'auto',
                  padding: '8px 12px',
                  backgroundColor: '#f8fafc',
                  border: '1px solid #f1f5f9',
                  borderRadius: '8px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px'
                }}>
                  {importAlertData.addedNames.map((name, idx) => (
                    <div key={idx} style={{ fontSize: '0.9rem', color: '#334155', fontWeight: '500' }}>
                      {idx + 1}. <span style={{ color: '#0369a1', fontWeight: '600' }}>{name}</span>
                      <div style={{ fontSize: '0.8rem', color: '#64748b', paddingLeft: '16px', marginTop: '2px', fontStyle: 'italic' }}>
                        👉 {getDbMatchSuggestions(name)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{
                fontSize: '0.85rem',
                color: '#075985',
                lineHeight: '1.4',
                backgroundColor: '#e0f2fe',
                padding: '12px',
                borderRadius: '8px',
                borderLeft: '4px solid #0284c7'
              }}>
                <strong>Lưu ý:</strong> Nếu đây là những người đã có sẵn trên Web nhưng bị tạo trùng, vui lòng kiểm tra lại xem <strong>Họ tên</strong> hoặc <strong>Ngày sinh</strong> trong file Excel của họ có bị gõ sai so với dữ liệu trên hệ thống hay không nhé!
              </div>
            </div>

            <div style={{
              padding: '16px 24px',
              backgroundColor: '#f8fafc',
              borderTop: '1px solid #bae6fd',
              display: 'flex',
              justifyContent: 'flex-end'
            }}>
              <button
                onClick={() => setImportAlertData(null)}
                style={{
                  backgroundColor: '#0284c7',
                  color: 'white',
                  border: 'none',
                  padding: '10px 20px',
                  borderRadius: '8px',
                  fontWeight: '600',
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                  boxShadow: '0 2px 4px rgba(2, 132, 199, 0.2)',
                  transition: 'all 0.2s'
                }}
              >
                Xác nhận & Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        .residents-container {
          animation: fadeIn 0.4s ease-out;
        }

        .page-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          margin-bottom: 24px;
        }

        .header-actions {
          display: flex;
          gap: 12px;
          align-items: flex-start;
        }

         .header-actions .btn {
          padding: 8px 14px !important;
          font-size: 0.85rem !important;
          height: auto !important;
          min-height: 36px !important;
          display: inline-flex !important;
          align-items: center !important;
          gap: 6px !important;
          border-radius: 6px !important;
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1) !important;
          font-weight: 600 !important;
          box-shadow: 0 4px 6px -1px rgba(0,0,0,0.08), 0 2px 4px -1px rgba(0,0,0,0.04) !important;
        }
        
        .header-actions .btn:hover {
          transform: translateY(-2px) !important;
          box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05) !important;
        }

        .vertical-actions-group {
          display: flex;
          flex-direction: column;
          gap: 8px;
          align-items: stretch;
        }

        /* Customize Nhập Excel/CSV button */
        .btn-import-excel {
          background-color: #f0fdf4 !important;
          border: 1px solid #bbf7d0 !important;
          color: #166534 !important;
        }
        .btn-import-excel:hover {
          background-color: #dcfce7 !important;
          border-color: #86efac !important;
          transform: translateY(-1px);
        }

        /* Customize In danh sách button */
        .btn-print-list {
          background-color: #e0e7ff !important;
          border: 1px solid #c7d2fe !important;
          color: #3730a3 !important;
        }
        .btn-print-list:hover {
          background-color: #e0e7ff !important;
          border-color: #a5b4fc !important;
          opacity: 0.95;
          transform: translateY(-1px);
        }

        /* Customize Xuất Excel/CSV button */
        .btn-export-excel {
          background-color: #f0fdfa !important;
          border: 1px solid #ccfbf1 !important;
          color: #0f766e !important;
        }
        .btn-export-excel:hover {
          background-color: #ccfbf1 !important;
          border-color: #99f6e4 !important;
          transform: translateY(-1px);
        }

        /* Align Thêm nhân khẩu button size */
        .header-actions .btn-primary {
          background: linear-gradient(135deg, var(--primary) 0%, #1d4ed8 100%) !important;
          box-shadow: 0 2px 4px rgba(37, 99, 235, 0.2) !important;
          color: white !important;
          border: none !important;
        }
        .header-actions .btn-primary:hover {
          box-shadow: 0 4px 6px rgba(37, 99, 235, 0.3) !important;
          transform: translateY(-1px);
        }

        .filter-section {
          background: white;
          padding: 16px;
          border-radius: var(--radius-md);
          border: 1px solid var(--border);
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 20px;
          gap: 20px;
          flex-wrap: wrap;
        }

        .search-box {
          flex: 1;
          display: flex;
          align-items: center;
          gap: 10px;
          background-color: #f8fafc;
          padding: 10px 16px;
          border-radius: 8px;
          border: 1px solid var(--border);
          min-width: 250px;
          max-width: 350px;
        }

        .search-box input {
          border: none;
          background: none;
          outline: none;
          width: 100%;
          font-size: 1rem;
        }

        .filter-dropdown-box {
          display: flex;
          align-items: center;
          gap: 8px;
          background-color: #ffffff;
          padding: 10px 14px;
          border-radius: 8px;
          border: 1px solid var(--border);
          min-width: 180px;
          max-width: 220px;
          box-shadow: 0 4px 6px -1px rgba(0,0,0,0.08), 0 2px 4px -1px rgba(0,0,0,0.04);
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
        }

        .filter-dropdown-box:hover {
          transform: translateY(-2px);
          box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -2px rgba(0,0,0,0.05);
        }

        .household-select-filter {
          border: none;
          background: none;
          outline: none;
          width: 100%;
          font-size: 0.95rem;
          font-weight: 500;
          color: var(--text-dark);
          cursor: pointer;
        }

        .filter-btns {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
        }

        .filter-btn {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 8px 16px;
          border-radius: 8px;
          font-size: 0.88rem;
          font-weight: 600;
          color: var(--text-muted);
          background-color: #ffffff;
          border: 1px solid #e2e8f0;
          cursor: pointer;
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
          box-shadow: 0 4px 6px -1px rgba(0,0,0,0.08), 0 2px 4px -1px rgba(0,0,0,0.04);
        }

        .filter-btn:hover {
          background-color: #ffffff;
          color: var(--text-dark);
          border-color: #cbd5e1;
          transform: translateY(-2px);
          box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05);
        }

        .filter-btn.active {
          transform: translateY(0);
        }

        /* Default category states - uniform light sky blue */
        .filter-btn-all,
        .filter-btn-group,
        .filter-btn-senior,
        .filter-btn-senior70,
        .filter-btn-senior75,
        .filter-btn-child,
        .filter-btn-military,
        .filter-btn-longevity {
          background-color: #eff6ff !important;
          color: #0369a1 !important;
          border-color: #bae6fd !important;
        }

        /* Active category states */
        .filter-btn-all.active {
          background-color: #2563eb !important;
          color: #ffffff !important;
          border-color: #2563eb !important;
          box-shadow: 0 6px 20px rgba(37, 99, 235, 0.4) !important;
        }

        .filter-btn-group.active {
          background-color: #0284c7 !important;
          color: #ffffff !important;
          border-color: #0284c7 !important;
          box-shadow: 0 6px 20px rgba(2, 132, 199, 0.4) !important;
        }

        .filter-btn-senior.active {
          background-color: #16a34a !important;
          color: #ffffff !important;
          border-color: #16a34a !important;
          box-shadow: 0 6px 20px rgba(22, 163, 74, 0.4) !important;
        }

        .filter-btn-senior70.active {
          background-color: #059669 !important;
          color: #ffffff !important;
          border-color: #059669 !important;
          box-shadow: 0 6px 20px rgba(5, 150, 105, 0.4) !important;
        }

        .filter-btn-senior75.active {
          background-color: #0d9488 !important;
          color: #ffffff !important;
          border-color: #0d9488 !important;
          box-shadow: 0 6px 20px rgba(13, 148, 136, 0.4) !important;
        }

        .filter-btn-child.active {
          background-color: #7e22ce !important;
          color: #ffffff !important;
          border-color: #7e22ce !important;
          box-shadow: 0 6px 20px rgba(126, 34, 206, 0.4) !important;
        }

        .filter-btn-military.active {
          background-color: #f0fdf4 !important;
          color: #15803d !important;
          border-color: #22c55e !important;
          box-shadow: 0 6px 20px rgba(34, 197, 94, 0.3) !important;
        }

        .filter-btn-longevity.active {
          background-color: #ca8a04 !important;
          color: #ffffff !important;
          border-color: #ca8a04 !important;
          box-shadow: 0 6px 20px rgba(202, 138, 4, 0.4) !important;
        }

        .table-container {
          background: white;
          border-radius: var(--radius-lg);
          border: 1px solid var(--border);
          overflow-x: auto;
        }

        .data-table {
          width: 100%;
          min-width: 850px;
          border-collapse: collapse;
          text-align: left;
        }

        .data-table th {
          background-color: #f0fdf4;
          padding: 16px;
          font-size: 0.85rem;
          font-weight: 700;
          color: #166534;
          letter-spacing: 0.5px;
          border-bottom: 2px solid #bbf7d0;
        }

        .data-table td {
          padding: 16px;
          border-bottom: 1px solid var(--border);
          font-size: 0.95rem;
        }

        .resident-name-cell {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .avatar-sm {
          width: 36px;
          height: 36px;
          background-color: rgba(37, 99, 235, 0.1);
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: 700;
          color: var(--primary);
        }

        .name {
          font-weight: 600;
          color: var(--text-main);
        }

        .subtext {
          font-size: 0.8rem;
          color: var(--text-muted);
        }

        .age-badge {
          font-size: 0.8rem;
          color: var(--text-muted);
          margin-left: 4px;
        }

        .cccd-code {
          font-family: monospace;
          background-color: #f1f5f9;
          padding: 2px 6px;
          border-radius: 4px;
          font-size: 0.9rem;
        }

        .relation-badge {
          font-size: 0.8rem;
          padding: 4px 10px;
          border-radius: 20px;
          background-color: #f1f5f9;
          font-weight: 600;
        }

        .relation-badge.head {
          background-color: rgba(37, 99, 235, 0.1);
          color: var(--primary);
        }

        .status-dot {
          display: inline-block;
          width: 8px;
          height: 8px;
          border-radius: 50%;
          margin-right: 8px;
        }

        .status-dot.green { background-color: var(--success); }
        .status-dot.blue { background-color: var(--info); }
        .status-dot.pink { background-color: #ec4899; }
        .status-dot.orange { background-color: var(--warning); }

        .action-menu-container {
          position: relative;
        }

        .dropdown-menu-res {
          position: absolute;
          right: 0;
          top: 100%;
          background: white;
          border: 1px solid var(--border);
          box-shadow: var(--shadow-lg);
          border-radius: 8px;
          width: 140px;
          z-index: 10;
          overflow: hidden;
          display: flex;
          flex-direction: column;
        }

        .dropdown-menu-res button {
          padding: 10px 16px;
          font-size: 0.85rem;
          text-align: left;
          width: 100%;
          font-weight: 500;
          display: flex;
          align-items: center;
          gap: 8px;
          color: var(--text-main);
        }

        .dropdown-menu-res button:hover {
          background-color: #f8fafc;
        }

        .dropdown-menu-res button.delete-opt {
          color: var(--danger);
        }

        .dropdown-menu-res button.delete-opt:hover {
          background-color: rgba(239, 68, 68, 0.05);
        }

        .icon-btn-sm {
          width: 32px;
          height: 32px;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 6px;
          color: var(--text-muted);
        }

        .icon-btn-sm:hover {
          background-color: #f1f5f9;
          color: var(--primary);
        }

        /* Modal styling is now global in App.css */


        .mobile-household-info {
          display: none;
        }

        @media (max-width: 1024px) {
          .data-table th:nth-child(4),
          .data-table td:nth-child(4) { display: none; }
          .data-table th:nth-child(6),
          .data-table td:nth-child(6) { display: none; }
          .mobile-household-info {
            display: inline;
          }
        }

        @media (max-width: 768px) {
          .filter-section {
            flex-direction: column;
            align-items: stretch;
          }
          .page-header {
            flex-direction: column;
            gap: 16px;
          }
          .header-actions {
            width: 100%;
          }
          .header-actions .btn {
            flex: 1;
          }
        }
      `}</style>
    </div>
  );
};

export default Residents;
