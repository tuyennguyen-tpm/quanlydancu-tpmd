import React, { useState, useEffect, useMemo, useDeferredValue, useCallback } from 'react';
import { 
  Home, 
  Search, 
  Plus, 
  MapPin, 
  Users, 
  ChevronRight,
  MoreVertical,
  Trash2,
  Edit2,
  X,
  CreditCard,
  Printer,
  UserPlus,
  FileSpreadsheet,
  Filter,
  LogOut,
  Gift
} from 'lucide-react';
import { db, generateUUID } from '../services/db';
import { showToast } from '../utils/toast';
import { formatDateVN, autoFormatDateInput } from '../utils/dateUtils';
import type { GiftRecord, Household, IncomeLevel, Resident } from '../types';
import { INCOME_LEVELS, INCOME_LEVEL_MAP, getEffectiveIncomeLevel, formatIncomeVND } from '../utils/incomeUtils';
import { resolveUniqueHouseholdCodeFromCccd } from '../utils/householdCodeUtils';
import { GIFT_OCCASION_PRESETS, getGiftCountInYear, getGiftHistory, getGiftsByYear, getGiftYears, getTotalGiftValueInYear } from '../utils/giftUtils';
import ExcelJS from 'exceljs';
import { VoiceInputButton } from '../components/VoiceInputButton';
import { HouseholdAddressImporter } from '../components/HouseholdAddressImporter';
import { DEFAULT_ADMIN_ADDRESS, combineFullAddress, splitFullAddress } from '../utils/addressUtils';
import { parseCoordinatesFromText } from '../utils/geoUtils';


const formatToDisplayDate = (dateStr: string) => {
  return formatDateVN(dateStr);
};

const formatNumber = (num: number) => {
  if (num === undefined || num === null || isNaN(num)) return '0';
  return new Intl.NumberFormat('vi-VN').format(num);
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

const Households = () => {
  const [households, setHouseholds] = useState<Household[]>([]);
  const [residents, setResidents] = useState<Resident[]>([]);
  const [tdpMap, setTdpMap] = useState<Record<string, string>>({});
  const [searchInput, setSearchInput] = useState('');
  const searchTerm = useDeferredValue(searchInput);
  // 1. Tối ưu hóa hiệu năng: Map lưu trữ danh sách nhân khẩu theo household_id
  const residentsByHouseholdMap = useMemo(() => {
    const map = new Map<string, Resident[]>();
    residents.forEach(r => {
      if (!map.has(r.household_id)) {
        map.set(r.household_id, []);
      }
      map.get(r.household_id)!.push(r);
    });
    return map;
  }, [residents]);

  // 2. Tối ưu hóa hiệu năng: Map lưu trữ tên chủ hộ của hộ gia đình
  const householdHeadNameMap = useMemo(() => {
    const resMap = new Map<string, Resident>();
    residents.forEach(r => {
      resMap.set(r.id, r);
    });

    const hhHeadMap = new Map<string, Resident>();
    residents.forEach(r => {
      if (r.is_head) {
        hhHeadMap.set(r.household_id, r);
      }
    });

    const nameMap = new Map<string, string>();
    households.forEach(h => {
      let head = h.head_of_household_id ? resMap.get(h.head_of_household_id) : undefined;
      if (!head) {
        head = hhHeadMap.get(h.id);
      }
      if (head) {
        const name = head.status === 'deceased' ? `${head.full_name} (Đã mất)` : head.full_name;
        nameMap.set(h.id, name);
      } else {
        nameMap.set(h.id, 'Chưa xác định');
      }
    });
    return nameMap;
  }, [households, residents]);

  const getHeadName = useCallback((h: Household | null) => {
    if (!h) return '';
    return householdHeadNameMap.get(h.id) || 'Chưa xác định';
  }, [householdHeadNameMap]);

  const [policyFilter, setPolicyFilter] = useState<string>('all');
  const [incomeFilter, setIncomeFilter] = useState<string>('all');
  const [giftFilter, setGiftFilter] = useState<string>('all');
  const [awayFilter, setAwayFilter] = useState<string>('all');
  const [showFilterDropdown, setShowFilterDropdown] = useState<boolean>(false);
  const [showExportMenu, setShowExportMenu] = useState<boolean>(false);
  const currentGiftYear = new Date().getFullYear();
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [tdpList, setTdpList] = useState<any[]>([]);
  const [tdpFilter, setTdpFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 50;

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, policyFilter, incomeFilter, giftFilter, awayFilter, groupFilter, tdpFilter]);
  
  // Modals state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingHousehold, setEditingHousehold] = useState<Household | null>(null);
  const [viewingMembersHousehold, setViewingMembersHousehold] = useState<Household | null>(null);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);

  // Add Member Modal state
  const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);
  const [targetHouseholdForMember, setTargetHouseholdForMember] = useState<Household | null>(null);
  const [editingMember, setEditingMember] = useState<Resident | null>(null);
  
  // Add Member form fields
  const [mFullName, setMFullName] = useState('');
  const [mGender, setMGender] = useState<'male' | 'female' | 'other'>('male');
  const [mDob, setMDob] = useState('');
  const [mCccd, setMCccd] = useState('');
  const [mCccdIssueDate, setMCccdIssueDate] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mOccupation, setMOccupation] = useState('');
  const [mRelationship, setMRelationship] = useState('Con');
  const [mStatus, setMStatus] = useState<'resident' | 'temporary_absent' | 'temporary_resident' | 'deceased' | 'stay' | 'moved_out'>('resident');
  const [mPob, setMPob] = useState('');
  const [mNotes, setMNotes] = useState('');

  // Guest Mode checking
  const [currentRole, setCurrentRole] = useState(localStorage.getItem('current_role') || 'mat_tran');
  
  useEffect(() => {
    const handleRoleChange = (e: Event) => {
      const customEvent = e as CustomEvent;
      setCurrentRole(customEvent.detail || 'mat_tran');
    };
    window.addEventListener('role-changed', handleRoleChange);
    return () => window.removeEventListener('role-changed', handleRoleChange);
  }, []);

  const isThuQuy = currentRole === 'thu_quy';
  const isGuest = localStorage.getItem('guest_mode') === 'true' || isThuQuy || (currentRole !== 'to_truong' && currentRole !== 'admin');

  // Phân quyền tài khoản (phường vs tổ)
  const userRoleVal = localStorage.getItem('user_role') || 'tdp_leader';
  const isWardAdmin = userRoleVal === 'ward_admin' || userRoleVal === 'super_admin';

  const isDemoRole = currentRole === 'demo' || currentRole === 'trang_chu';
  const isHomeReadOnly = isDemoRole || localStorage.getItem('guest_mode') === 'true';
  // Chỉ Admin và Tổ trưởng TDP (không ở chế độ khách công khai) mới được xem Ngày sinh, CCCD, SĐT
  const canViewSensitivePII = localStorage.getItem('guest_mode') !== 'true' && (currentRole === 'admin' || currentRole === 'to_truong');
  const isCanBoChung = currentRole === 'chung' || currentRole === 'admin' || currentRole === 'to_truong' || currentRole === 'all' || currentRole === 'can_bo_chung';
  const canPrintExport = !isThuQuy && isCanBoChung && !isDemoRole && localStorage.getItem('guest_mode') !== 'true';

  // State for Transfer / Split Household
  const [transferringMember, setTransferringMember] = useState<Resident | null>(null);
  const [targetHouseholdIdForTransfer, setTargetHouseholdIdForTransfer] = useState<string>('');
  const [transferType, setTransferType] = useState<'internal' | 'external'>('internal');
  const [transferReason, setTransferReason] = useState<string>('');
  const [transferSearchQuery, setTransferSearchQuery] = useState<string>('');

  // Danh sách các hộ gia đình đích (kèm thông tin chi tiết chủ hộ để tìm kiếm và phân biệt)
  const targetHouseholdsList = useMemo(() => {
    if (!transferringMember) return [];
    return households
      .filter(h => h.id !== transferringMember.household_id && h.status !== 'moved_out')
      .map(h => {
        const head = residents.find(r => r.id === h.head_of_household_id);
        const memberCount = residents.filter(r => r.household_id === h.id && r.status !== 'moved_out' && r.status !== 'deceased').length;
        
        let headBirthYear = '';
        if (head?.dob) {
          const parts = head.dob.split(/[-/]/);
          headBirthYear = parts[0]?.length === 4 ? parts[0] : parts[parts.length - 1];
        }
        
        const cccdLast4 = head?.cccd ? head.cccd.slice(-4) : '';
        
        return {
          ...h,
          head,
          headName: head ? head.full_name : 'Chưa rõ chủ hộ',
          headDob: head?.dob || '',
          headBirthYear,
          headCccd: head?.cccd || '',
          cccdLast4,
          headPhone: head?.phone || '',
          memberCount,
          groupName: h.self_management_group || h.fire_safety_group || ''
        };
      });
  }, [households, residents, transferringMember]);

  const filteredTargetHouseholds = useMemo(() => {
    const query = transferSearchQuery.trim().toLowerCase();
    if (!query) return targetHouseholdsList;
    
    const removeAccents = (str: string) => 
      str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
    
    const queryNoAccents = removeAccents(query);

    return targetHouseholdsList.filter(item => {
      const nameNoAccents = removeAccents(item.headName);
      const addressNoAccents = removeAccents(item.address || '');
      const hkNoAccents = removeAccents(item.household_number || '');
      const groupNoAccents = removeAccents(item.groupName || '');
      const cccd = item.headCccd;
      const birthYear = item.headBirthYear;
      const phone = item.headPhone;

      return nameNoAccents.includes(queryNoAccents) ||
             addressNoAccents.includes(queryNoAccents) ||
             hkNoAccents.includes(queryNoAccents) ||
             groupNoAccents.includes(queryNoAccents) ||
             cccd.includes(query) ||
             birthYear.includes(query) ||
             phone.includes(query);
    });
  }, [targetHouseholdsList, transferSearchQuery]);

  const selectedTargetHousehold = useMemo(() => {
    if (!targetHouseholdIdForTransfer) return null;
    return targetHouseholdsList.find(h => h.id === targetHouseholdIdForTransfer) || null;
  }, [targetHouseholdsList, targetHouseholdIdForTransfer]);

  const [splittingMember, setSplittingMember] = useState<Resident | null>(null);
  const [newHkNumberForSplit, setNewHkNumberForSplit] = useState<string>('');
  const [newAddressForSplit, setNewAddressForSplit] = useState<string>('');

  // Confirmation state for Report Deceased
  const [deceasedConfirmMember, setDeceasedConfirmMember] = useState<Resident | null>(null);
  // Suggested replacement head after a head is reported deceased
  const [suggestedNewHead, setSuggestedNewHead] = useState<{ household: Household; candidate: Resident } | null>(null);

  // State cho Báo chuyển đi cả hộ
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [transferTargetHousehold, setTransferTargetHousehold] = useState<Household | null>(null);
  const [transferDestination, setTransferDestination] = useState('');

  // State cho Quản lý số lần nhận quà trong năm
  const [giftModalHousehold, setGiftModalHousehold] = useState<Household | null>(null);
  const [giftSelectedYear, setGiftSelectedYear] = useState<string>(String(new Date().getFullYear()));
  const [giftDate, setGiftDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [giftOccasion, setGiftOccasion] = useState<string>('');
  const [giftDonor, setGiftDonor] = useState<string>('');
  const [giftValue, setGiftValue] = useState<string>('');
  const [giftNote, setGiftNote] = useState<string>('');
  const [isSavingGift, setIsSavingGift] = useState<boolean>(false);

  const handleOpenGiftModal = (h: Household) => {
    setGiftModalHousehold(h);
    setGiftSelectedYear(String(currentGiftYear));
    setGiftDate(new Date().toISOString().slice(0, 10));
    setGiftOccasion('');
    setGiftDonor('');
    setGiftValue('');
    setGiftNote('');
    setActiveMenuId(null);
  };

  const handleAddGiftRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!giftModalHousehold) return;
    const occasionTrim = giftOccasion.trim();
    if (!occasionTrim) {
      showToast('Vui lòng chọn hoặc nhập dịp tặng quà!', 'warning');
      return;
    }
    const parsedVal = giftValue.trim() ? parseInt(giftValue.replace(/\D/g, ''), 10) : NaN;
    const newRecord: GiftRecord = {
      id: generateUUID(),
      date: giftDate || new Date().toISOString().slice(0, 10),
      occasion: occasionTrim,
      donor: giftDonor.trim() || undefined,
      value: !isNaN(parsedVal) && parsedVal > 0 ? parsedVal : undefined,
      note: giftNote.trim() || undefined,
    };

    try {
      setIsSavingGift(true);
      const nextHistory = [newRecord, ...getGiftHistory(giftModalHousehold)];
      const updatedHousehold: Household = {
        ...giftModalHousehold,
        gift_history: nextHistory,
      };
      await db.saveHousehold(updatedHousehold);
      setHouseholds(prev => prev.map(item => item.id === updatedHousehold.id ? updatedHousehold : item));
      setGiftModalHousehold(updatedHousehold);
      setGiftOccasion('');
      setGiftDonor('');
      setGiftValue('');
      setGiftNote('');
      showToast('Đã ghi nhận lượt nhận quà thành công!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Lỗi khi lưu lượt nhận quà.', 'danger');
    } finally {
      setIsSavingGift(false);
    }
  };

  const handleDeleteGiftRecord = async (recordId: string) => {
    if (!giftModalHousehold) return;
    try {
      setIsSavingGift(true);
      const nextHistory = getGiftHistory(giftModalHousehold).filter(g => g.id !== recordId);
      const updatedHousehold: Household = {
        ...giftModalHousehold,
        gift_history: nextHistory,
      };
      await db.saveHousehold(updatedHousehold);
      setHouseholds(prev => prev.map(item => item.id === updatedHousehold.id ? updatedHousehold : item));
      setGiftModalHousehold(updatedHousehold);
      showToast('Đã xóa lượt nhận quà!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Lỗi khi xóa lượt nhận quà.', 'danger');
    } finally {
      setIsSavingGift(false);
    }
  };

  // New Head of Household details (for quick add)
  const [createNewHead, setCreateNewHead] = useState(false);
  const [newHeadName, setNewHeadName] = useState('');
  const [newHeadGender, setNewHeadGender] = useState<'male' | 'female' | 'other'>('male');
  const [newHeadDob, setNewHeadDob] = useState('');
  const [newHeadCccd, setNewHeadCccd] = useState('');
  const [newHeadCccdIssueDate, setNewHeadCccdIssueDate] = useState('');
  const [newHeadPhone, setNewHeadPhone] = useState('');
  const [newHeadOccupation, setNewHeadOccupation] = useState('');

  // Form fields
  const [householdNumber, setHouseholdNumber] = useState('');
  const [address, setAddress] = useState('');
  const [adminAddress, setAdminAddress] = useState(DEFAULT_ADMIN_ADDRESS);
  const [policyType, setPolicyType] = useState<'none' | 'poor' | 'near_poor' | 'policy_family' | 'martyr_family' | 'meritorious_family'>('none');
  const [incomeLevel, setIncomeLevel] = useState<IncomeLevel | ''>('');
  const [estimatedIncome, setEstimatedIncome] = useState('');
  const [isAwayHousehold, setIsAwayHousehold] = useState(false);
  const [awayNote, setAwayNote] = useState('');
  const [syncMembersAway, setSyncMembersAway] = useState(true);
  const [headId, setHeadId] = useState('');
  const [lat, setLat] = useState('19.7420');
  const [lng, setLng] = useState('105.9230');
  const [fireSafetyGroup, setFireSafetyGroup] = useState('');
  const [selfManagementGroup, setSelfManagementGroup] = useState('');
  const [quickCoordInput, setQuickCoordInput] = useState('');

  const handleGetGpsInHouseholdModal = () => {
    if (!navigator.geolocation) {
      showToast('Trình duyệt hoặc thiết bị của bạn không hỗ trợ định vị GPS!', 'warning');
      return;
    }
    showToast('Đang kết nối GPS...', 'info');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        showToast(`Đã lấy tọa độ GPS thực tế (±${Math.round(pos.coords.accuracy)}m)!`, 'success');
      },
      (err) => {
        console.error('GPS error:', err);
        showToast('Không thể lấy vị trí GPS. Vui lòng cấp quyền truy cập vị trí trong trình duyệt!', 'warning');
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  // State cho thông tin Gia đình liệt sỹ 27/07
  const [martyrName, setMartyrName] = useState('');
  const [martyrObjectType, setMartyrObjectType] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccountHolder, setBankAccountHolder] = useState('');
  const [bankAccountHolderCccd, setBankAccountHolderCccd] = useState('');
  const [martyrRelation, setMartyrRelation] = useState('');

  const [groups, setGroups] = useState<string[]>(() => {
    const saved = localStorage.getItem('tdp_groups_config');
    return saved ? JSON.parse(saved) : ['Tổ Việt Trung', 'Tổ 4', 'Tổ 5', 'Tổ 6', 'Tổ 7', 'Tổ 8', 'Tổ 9'];
  });

  useEffect(() => {
    const handleGroupsChange = () => {
      const saved = localStorage.getItem('tdp_groups_config');
      setGroups(saved ? JSON.parse(saved) : ['Tổ Việt Trung', 'Tổ 4', 'Tổ 5', 'Tổ 6', 'Tổ 7', 'Tổ 8', 'Tổ 9']);
    };
    window.addEventListener('tdp-groups-changed', handleGroupsChange);
    return () => window.removeEventListener('tdp-groups-changed', handleGroupsChange);
  }, []);

  const handleNewHeadDobChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value;
    value = value.replace(/[^\d/]/g, '');
    
    if (value.length === 2 && newHeadDob.length === 1) {
      value = value + '/';
    } else if (value.length === 5 && newHeadDob.length === 4) {
      value = value + '/';
    }
    
    if (value.length <= 10) {
      setNewHeadDob(value);
    }
  };

  const handleMDobChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value;
    value = value.replace(/[^\d/]/g, '');
    
    if (value.length === 2 && mDob.length === 1) {
      value = value + '/';
    } else if (value.length === 5 && mDob.length === 4) {
      value = value + '/';
    }
    
    if (value.length <= 10) {
      setMDob(value);
    }
  };

  const loadData = async (forceRefresh = false) => {
    try {
      const [hList, rList] = await Promise.all([
        db.getHouseholds(forceRefresh),
        db.getResidents(forceRefresh)
      ]);
      setHouseholds(hList);
      setResidents(rList);

      const wardId = localStorage.getItem('user_ward_id');
      let list: any[] = [];
      const map: Record<string, string> = {};
      if (wardId) {
        list = await db.getTDPList(wardId);
        list.forEach(item => {
          map[item.id] = item.tdp_name || item.full_name || 'Tổ dân phố';
        });
        setTdpMap(map);
        setTdpList(list);
      }
      if (list.length === 0) {
        const uniqueUserIds = Array.from(new Set(hList.map(h => h.user_id).filter(Boolean)));
        const fallbackList = uniqueUserIds.map(uid => ({
          id: uid as string,
          tdp_name: map[uid as string] || localStorage.getItem('tdp_name') || `Tổ dân phố (ID: ${uid})`
        }));
        setTdpList(fallbackList);
      }
    } catch (e) {
      showToast('Lỗi tải dữ liệu!', 'danger');
    }
  };

  const [tdpName, setTdpName] = useState(
    localStorage.getItem('tdp_name') || 'Nam Sầm Sơn'
  );

  useEffect(() => {
    loadData();
    const handleStorageChange = () => {
      setTdpName(localStorage.getItem('tdp_name') || 'Nam Sầm Sơn');
    };
    const handleDbChanged = () => {
      loadData();
    };
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('tdp-name-changed', handleStorageChange);
    window.addEventListener('db-changed', handleDbChanged);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('tdp-name-changed', handleStorageChange);
      window.removeEventListener('db-changed', handleDbChanged);
    };
  }, []);

  useEffect(() => {
    const checkAndExecuteHouseholdHighlight = (detail: any) => {
      if (!detail) return;
      const targetId = typeof detail === 'string' ? detail : detail?.id;
      const query = typeof detail === 'string' ? detail : detail?.query || detail?.name || '';
      const qClean = query.trim().toLowerCase();

      // 1. Tìm theo ID
      let matched = targetId ? households.find(h => h.id === targetId) : undefined;

      // 2. Nếu không tìm thấy theo ID, tìm theo tên chủ hộ hoặc số hộ
      if (!matched && qClean) {
        matched = households.find(h => {
          const headName = getHeadName(h).toLowerCase();
          const hkNum = (h.household_number || '').toLowerCase();
          const addr = (h.address || '').toLowerCase();
          return headName.includes(qClean) || hkNum.includes(qClean) || addr.includes(qClean);
        });

        // 3. Nếu không khớp chủ hộ, tìm trong thành viên của hộ
        if (!matched) {
          const memberMatched = residents.find(r => r.full_name?.toLowerCase().includes(qClean));
          if (memberMatched) {
            matched = households.find(h => h.id === memberMatched.household_id);
          }
        }
      }

      if (matched) {
        const ownerName = getHeadName(matched);
        setSearchInput(ownerName || query);
        setPolicyFilter('all');
        setGroupFilter('all');
        setTdpFilter('all');
        setCurrentPage(1);

        const tryScroll = (attempts = 0) => {
          const card = document.getElementById(`household-card-${matched!.id}`);
          if (card) {
            card.scrollIntoView({ behavior: 'smooth', block: 'center' });
            card.style.borderColor = '#2563eb';
            card.style.boxShadow = '0 0 0 4px rgba(37, 99, 235, 0.45), 0 10px 25px -5px rgba(37, 99, 235, 0.3)';
            card.style.transform = 'scale(1.02)';
            card.style.transition = 'all 0.35s ease';
            setTimeout(() => {
              card.style.borderColor = '';
              card.style.boxShadow = '';
              card.style.transform = '';
            }, 4000);
          } else if (attempts < 6) {
            setTimeout(() => tryScroll(attempts + 1), 200);
          }
        };

        setTimeout(() => tryScroll(0), 300);
      } else if (query) {
        setSearchInput(query);
        setPolicyFilter('all');
        setGroupFilter('all');
        setCurrentPage(1);
      }
    };

    const handleHighlight = (e: Event) => {
      const customEvent = e as CustomEvent;
      checkAndExecuteHouseholdHighlight(customEvent.detail);
    };

    window.addEventListener('highlight-household', handleHighlight);

    // Kiểm tra nếu có lệnh tìm kiếm đang chờ từ Trợ lý ảo
    try {
      const pendingRaw = localStorage.getItem('assistant_pending_search');
      if (pendingRaw) {
        const pending = JSON.parse(pendingRaw);
        if (pending.tab === 'households' && Date.now() - pending.timestamp < 6000) {
          localStorage.removeItem('assistant_pending_search');
          checkAndExecuteHouseholdHighlight(pending);
        }
      }
    } catch {}

    return () => window.removeEventListener('highlight-household', handleHighlight);
  }, [households, residents, getHeadName]);

  const getHouseholdMembers = (hId: string) => {
    return residents
      .filter(r => r.household_id === hId && r.status !== 'moved_out' && (r.relationship_with_head || '').trim().toLowerCase() !== 'thành viên chuyển đi')
      .sort((a, b) => {
        // Chủ hộ luôn lên đầu
        if (a.is_head && !b.is_head) return -1;
        if (!a.is_head && b.is_head) return 1;
        // Còn lại sắp xếp theo ngày thêm (created_at)
        return (a.created_at || '').localeCompare(b.created_at || '');
      });
  };

  const handleOpenAdd = () => {
    setEditingHousehold(null);
    setHouseholdNumber(`HK-${Math.floor(10000 + Math.random() * 90000)}`);
    setAddress('');
    setAdminAddress(DEFAULT_ADMIN_ADDRESS);
    setPolicyType('none');
    setIncomeLevel('');
    setEstimatedIncome('');
    setIsAwayHousehold(false);
    setAwayNote('');
    setSyncMembersAway(true);
    setHeadId('');
    setQuickCoordInput('');
    setLat('');
    setLng('');
    setFireSafetyGroup('');
    setSelfManagementGroup('');
    setMartyrName('');
    setMartyrObjectType('');
    setBankAccountNumber('');
    setBankName('');
    setBankAccountHolder('');
    setBankAccountHolderCccd('');
    setMartyrRelation('');
    setCreateNewHead(false);
    setNewHeadName('');
    setNewHeadGender('male');
    setNewHeadDob('');
    setNewHeadCccd('');
    setNewHeadCccdIssueDate('');
    setNewHeadPhone('');
    setNewHeadOccupation('');
    setIsFormOpen(true);
  };

  const handleOpenEdit = (h: Household) => {
    setEditingHousehold(h);
    setHouseholdNumber(h.household_number);
    const splitAddr = splitFullAddress(h.address || '');
    setAddress(splitAddr.streetPart);
    setAdminAddress(splitAddr.adminPart);
    setPolicyType(h.policy_type);
    setIncomeLevel(getEffectiveIncomeLevel(h));
    setEstimatedIncome(h.estimated_income ? String(h.estimated_income) : '');
    setIsAwayHousehold(Boolean(h.is_away_household));
    setAwayNote(h.away_note || '');
    setSyncMembersAway(true);
    setHeadId(h.head_of_household_id || '');
    setQuickCoordInput('');
    setLat(h.latitude !== undefined && h.latitude !== null ? h.latitude.toString() : '');
    setLng(h.longitude !== undefined && h.longitude !== null ? h.longitude.toString() : '');
    setFireSafetyGroup(h.fire_safety_group || '');
    setSelfManagementGroup(h.self_management_group || '');
    setMartyrName(h.martyr_name || '');
    setMartyrObjectType(h.martyr_object_type || '');
    setBankAccountNumber(h.bank_account_number || '');
    setBankName(h.bank_name || '');
    setBankAccountHolder(h.bank_account_holder || '');
    setBankAccountHolderCccd(h.bank_account_holder_cccd || '');
    setMartyrRelation(h.martyr_relation || '');
    setCreateNewHead(false);
    setNewHeadName('');
    setNewHeadGender('male');
    setNewHeadDob('');
    setNewHeadCccd('');
    setNewHeadPhone('');
    setNewHeadOccupation('');
    setIsFormOpen(true);
    setActiveMenuId(null);
  };

  const syncHouseholdMembersPresence = async (hhId: string, markAway: boolean): Promise<number> => {
    const members = residents.filter(
      r => r.household_id === hhId && r.status !== 'deceased' && r.status !== 'moved_out'
    );
    const targetFrom = markAway ? 'resident' : 'temporary_absent';
    const targetTo = markAway ? 'temporary_absent' : 'resident';
    const toUpdate = members.filter(m => m.status === targetFrom);
    if (toUpdate.length === 0) return 0;

    for (const m of toUpdate) {
      await db.saveResident({ ...m, status: targetTo });
    }
    setResidents(prev => prev.map(r => (
      r.household_id === hhId && r.status === targetFrom ? { ...r, status: targetTo } : r
    )));
    return toUpdate.length;
  };

  const handleToggleAwayHousehold = async (h: Household) => {
    const nextAway = !h.is_away_household;
    setActiveMenuId(null);
    try {
      const updated: Household = {
        ...h,
        is_away_household: nextAway,
        away_note: nextAway ? h.away_note : undefined,
      };
      await db.saveHousehold(updated);
      setHouseholds(prev => prev.map(item => item.id === updated.id ? updated : item));
      const syncedCount = await syncHouseholdMembersPresence(h.id, nextAway);
      if (nextAway) {
        showToast(
          syncedCount > 0
            ? `Đã đánh dấu hộ đi làm ăn xa và chuyển ${syncedCount} nhân khẩu sang Tạm vắng!`
            : 'Đã đánh dấu hộ đi làm ăn xa (vắng mặt tại địa phương)!',
          'success'
        );
      } else {
        showToast(
          syncedCount > 0
            ? `Đã đánh dấu hộ về địa phương và chuyển ${syncedCount} nhân khẩu sang Thường trú!`
            : 'Đã bỏ đánh dấu đi làm ăn xa!',
          'success'
        );
      }
    } catch (err: any) {
      showToast(err?.message || 'Lỗi khi cập nhật trạng thái vắng mặt.', 'danger');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fullCombinedAddress = combineFullAddress(address, adminAddress);
    if (!fullCombinedAddress) {
      showToast('Vui lòng nhập địa chỉ!', 'warning');
      return;
    }

    if (createNewHead) {
      if (!newHeadName.trim()) {
        showToast('Vui lòng nhập họ tên chủ hộ mới!', 'warning');
        return;
      }
      if (!newHeadDob) {
        showToast('Vui lòng nhập ngày sinh chủ hộ mới!', 'warning');
        return;
      }
      if (!isValidDate(newHeadDob)) {
        showToast('Ngày sinh chủ hộ không đúng định dạng dd/mm/yyyy (Ví dụ: 02/01/1940)!', 'warning');
        return;
      }
    }

    try {
      const hhId = editingHousehold ? editingHousehold.id : generateUUID();
      let finalHeadId = headId;

      // Bước 1: Tạo hộ gia đình TRƯỚC (vì nhân khẩu có ràng buộc FK tới households)
      const parsedLat = lat.trim() ? parseFloat(lat) : NaN;
      const parsedLng = lng.trim() ? parseFloat(lng) : NaN;

      const parsedEstimatedIncome = estimatedIncome.trim()
        ? parseInt(estimatedIncome.replace(/\D/g, ''), 10)
        : NaN;
      const finalIncomeLevel: IncomeLevel | undefined = incomeLevel
        ? incomeLevel
        : (policyType === 'poor' ? 'poor' : policyType === 'near_poor' ? 'near_poor' : undefined);

      const payload: Household = {
        id: hhId,
        household_number: householdNumber,
        address: fullCombinedAddress,
        head_of_household_id: finalHeadId || null,
        group_id: db.getGroupId(),
        latitude: !isNaN(parsedLat) ? parsedLat : undefined,
        longitude: !isNaN(parsedLng) ? parsedLng : undefined,
        policy_type: policyType,
        income_level: finalIncomeLevel,
        estimated_income: !isNaN(parsedEstimatedIncome) && parsedEstimatedIncome > 0 ? parsedEstimatedIncome : undefined,
        gift_history: editingHousehold?.gift_history,
        is_away_household: isAwayHousehold,
        away_note: isAwayHousehold ? (awayNote.trim() || undefined) : undefined,
        agri_data: editingHousehold?.agri_data,
        fire_safety_group: fireSafetyGroup || undefined,
        self_management_group: selfManagementGroup || undefined,
        // Thông tin liệt sỹ 27/07
        martyr_name: policyType === 'martyr_family' ? (martyrName.trim() || undefined) : undefined,
        martyr_object_type: policyType === 'martyr_family' ? (martyrObjectType.trim() || undefined) : undefined,
        bank_account_number: policyType === 'martyr_family' ? (bankAccountNumber.trim() || undefined) : undefined,
        bank_name: policyType === 'martyr_family' ? (bankName.trim() || undefined) : undefined,
        bank_account_holder: policyType === 'martyr_family' ? (bankAccountHolder.trim() || undefined) : undefined,
        bank_account_holder_cccd: policyType === 'martyr_family' ? (bankAccountHolderCccd.trim() || undefined) : undefined,
        martyr_relation: policyType === 'martyr_family' ? (martyrRelation.trim() || undefined) : undefined,
        user_id: editingHousehold ? editingHousehold.user_id : undefined,
        ward_id: editingHousehold ? editingHousehold.ward_id : undefined,
        created_at: editingHousehold ? editingHousehold.created_at : new Date().toISOString()
      };
      await db.saveHousehold(payload);

      // Đồng bộ trạng thái nhân khẩu nếu người dùng đổi trạng thái "Cả nhà đi làm ăn xa"
      if (editingHousehold && syncMembersAway && Boolean(editingHousehold.is_away_household) !== isAwayHousehold) {
        await syncHouseholdMembersPresence(hhId, isAwayHousehold);
      }

      // Đồng bộ vai trò Chủ hộ và tự động chuyển đổi mối quan hệ thông minh trong danh sách nhân khẩu
      if (editingHousehold && finalHeadId) {
        const hhMembers = residents.filter(r => r.household_id === hhId);
        const newHead = hhMembers.find(r => r.id === finalHeadId);
        
        // Chuẩn hóa Unicode NFC và chữ thường để tránh lỗi lệch ký tự có dấu tiếng Việt
        const cleanRel = (str: string) => {
          return (str || '')
            .normalize('NFC')
            .toLowerCase()
            .trim();
        };

        const prevRel = cleanRel(newHead?.relationship_with_head || 'Con');

        for (const member of hhMembers) {
          let needsUpdate = false;
          let updatedIsHead = member.is_head;
          let updatedRelationship = member.relationship_with_head || 'Thành viên';
          const curRel = cleanRel(updatedRelationship);

          if (member.id === finalHeadId) {
            if (!member.is_head || curRel !== 'chủ hộ') {
              updatedIsHead = true;
              updatedRelationship = 'Chủ hộ';
              needsUpdate = true;
            }
          } else {
            // Tự động suy luận mối quan hệ mới cho các thành viên dựa trên chủ hộ mới
            let newRel = updatedRelationship;
            if (prevRel.includes('con')) {
              // Chủ hộ mới trước đây là Con
              if (member.id === editingHousehold.head_of_household_id || curRel === 'chủ hộ' || curRel === 'chồng') {
                newRel = 'Bố';
              } else if (curRel === 'vợ') {
                newRel = 'Mẹ';
              } else if (curRel.includes('con')) {
                // Anh chị em
                const getYear = (dStr: string) => {
                  if (!dStr) return 0;
                  const pts = dStr.split('-');
                  return pts.length === 3 ? parseInt(pts[0], 10) : 0;
                };
                const headY = getYear(newHead?.dob || '');
                const memberY = getYear(member.dob || '');
                if (headY && memberY) {
                  if (memberY < headY) {
                    newRel = member.gender === 'female' ? 'Chị' : 'Anh';
                  } else {
                    newRel = 'Em';
                  }
                } else {
                  newRel = 'Anh/Chị/Em';
                }
              } else if (curRel.includes('cháu')) {
                newRel = 'Cháu';
              }
            } else if (prevRel === 'vợ') {
              // Chủ hộ mới trước đây là Vợ
              if (member.id === editingHousehold.head_of_household_id || curRel === 'chủ hộ') {
                newRel = 'Chồng';
              } else if (curRel.includes('con')) {
                newRel = 'Con';
              } else if (curRel.includes('cháu')) {
                newRel = 'Cháu';
              }
            } else if (prevRel === 'chồng') {
              // Chủ hộ mới trước đây là Chồng
              if (member.id === editingHousehold.head_of_household_id || curRel === 'chủ hộ') {
                newRel = 'Vợ';
              } else if (curRel.includes('con')) {
                newRel = 'Con';
              }
            } else if (prevRel.includes('cháu')) {
              // Chủ hộ mới trước đây là Cháu
              if (member.id === editingHousehold.head_of_household_id || curRel === 'chủ hộ') {
                newRel = member.gender === 'female' ? 'Bà' : 'Ông';
              }
            } else if (prevRel === 'bố' || prevRel === 'mẹ') {
              // Chủ hộ mới trước đây là Bố hoặc Mẹ của chủ hộ cũ (quay lại hộ cũ)
              if (member.id === editingHousehold.head_of_household_id || curRel === 'chủ hộ') {
                newRel = 'Con';
              } else if (curRel === 'mẹ' && prevRel === 'bố') {
                newRel = 'Vợ';
              } else if (curRel === 'bố' && prevRel === 'mẹ') {
                newRel = 'Chồng';
              } else if (
                curRel === 'anh' ||
                curRel === 'chị' ||
                curRel === 'em'
              ) {
                newRel = 'Con';
              }
            } else if (prevRel.includes('em')) {
              // Chủ hộ mới trước đây là Em (Em trai/Em gái/Em)
              if (member.id === editingHousehold.head_of_household_id || curRel === 'chủ hộ') {
                newRel = member.gender === 'female' ? 'Chị' : 'Anh';
              } else if (curRel === 'vợ') {
                newRel = 'Chị dâu';
              } else if (curRel === 'chồng') {
                newRel = 'Anh rể';
              } else if (curRel.includes('con')) {
                newRel = 'Cháu';
              } else {
                newRel = 'Thành viên';
              }
            } else if (prevRel.includes('anh') || prevRel.includes('chị')) {
              // Chủ hộ mới trước đây là Anh/Chị
              if (member.id === editingHousehold.head_of_household_id || curRel === 'chủ hộ') {
                newRel = 'Em';
              } else if (curRel === 'vợ') {
                newRel = 'Em dâu';
              } else if (curRel === 'chồng') {
                newRel = 'Em rể';
              } else if (curRel.includes('con')) {
                newRel = 'Cháu';
              } else {
                newRel = 'Thành viên';
              }
            }

            if (member.is_head || cleanRel(updatedRelationship) !== cleanRel(newRel)) {
              updatedIsHead = false;
              updatedRelationship = newRel;
              needsUpdate = true;
            }
          }

          if (needsUpdate) {
            await db.saveResident({
              ...member,
              is_head: updatedIsHead,
              relationship_with_head: updatedRelationship
            });
          }
        }
      }

      // Bước 2: Tạo chủ hộ mới (nếu có), sau khi hộ đã được tạo thành công
      if (!editingHousehold && createNewHead) {
        const generatedHeadId = generateUUID();
        const dbNewHeadDob = formatToDbDate(newHeadDob);
        const dbNewHeadCccdIssueDate = newHeadCccdIssueDate && isValidDate(newHeadCccdIssueDate) ? formatToDbDate(newHeadCccdIssueDate) : undefined;
        const headPayload: Omit<Resident, 'is_senior' | 'created_at'> & { is_senior?: boolean; created_at?: string } = {
          id: generatedHeadId,
          household_id: hhId,
          full_name: newHeadName.trim(),
          gender: newHeadGender,
          dob: dbNewHeadDob,
          cccd: newHeadCccd.trim(),
          cccd_issue_date: dbNewHeadCccdIssueDate,
          phone: newHeadPhone.trim(),
          occupation: newHeadOccupation.trim(),
          permanent_address: fullCombinedAddress,
          is_head: true,
          relationship_with_head: 'Chủ hộ',
          status: 'resident',
          created_at: new Date().toISOString()
        };
        await db.saveResident(headPayload);
        finalHeadId = generatedHeadId;

        // Bước 3: Cập nhật lại hộ với head_of_household_id đúng
        await db.saveHousehold({ ...payload, head_of_household_id: finalHeadId });
      }
      showToast(editingHousehold ? 'Cập nhật hộ dân thành công!' : 'Thêm hộ dân mới thành công!', 'success');
      setIsFormOpen(false);
      loadData();
      window.dispatchEvent(new CustomEvent('db-changed'));
    } catch (e) {
      showToast('Lỗi khi lưu dữ liệu!', 'danger');
    }
  };

  const handleTransferHousehold = async () => {
    if (!transferringMember) return;
    if (transferType === 'internal' && !targetHouseholdIdForTransfer) return;
    if (transferType === 'external' && !transferReason.trim()) {
      showToast('Vui lòng nhập lý do chuyển đi!', 'warning');
      return;
    }

    try {
      const oldHh = households.find(h => h.id === transferringMember.household_id);
      
      let updatedResident: Resident;
      
      if (transferType === 'internal') {
        updatedResident = {
          ...transferringMember,
          household_id: targetHouseholdIdForTransfer,
          is_head: false,
          relationship_with_head: 'Thành viên'
        };
      } else {
        // Chuyển đi nơi khác (ra khỏi tổ/TDP)
        const oldNotes = transferringMember.notes ? transferringMember.notes.trim() : '';
        const moveNote = `Chuyển đi: ${transferReason.trim()}`;
        const updatedNotes = oldNotes ? `${oldNotes} | ${moveNote}` : moveNote;
        
        updatedResident = {
          ...transferringMember,
          household_id: '', // Clear household_id so they disappear from this household list
          is_head: false,
          relationship_with_head: 'Thành viên chuyển đi',
          status: 'moved_out', // Mark as moved out (transferred away)
          notes: updatedNotes
        };
      }
      
      await db.saveResident(updatedResident);
      
      if (oldHh && oldHh.head_of_household_id === transferringMember.id) {
        await db.autoReassignHeadOfHousehold(oldHh.id, transferringMember.id);
      }

      if (transferType === 'internal') {
        showToast(`Đã chuyển nhân khẩu ${transferringMember.full_name} sang hộ gia đình mới!`, 'success');
      } else {
        showToast(`Đã chuyển đi nhân khẩu ${transferringMember.full_name} (Lý do: ${transferReason.trim()})!`, 'success');
      }
      
      setTransferringMember(null);
      setTargetHouseholdIdForTransfer('');
      setTransferReason('');
      setTransferSearchQuery('');
      setTransferType('internal');
      setViewingMembersHousehold(null);
      loadData();
      window.dispatchEvent(new CustomEvent('db-changed'));
    } catch (e) {
      showToast('Lỗi khi chuyển hộ gia đình!', 'danger');
    }
  };

  const handleSplitHousehold = async () => {
    if (!splittingMember || !newHkNumberForSplit.trim() || !newAddressForSplit.trim()) {
      showToast('Vui lòng điền đầy đủ số sổ và địa chỉ hộ mới!', 'warning');
      return;
    }
    try {
      const newHhId = generateUUID();
      const oldHh = households.find(h => h.id === splittingMember.household_id);
      
      const newHh: Household = {
        id: newHhId,
        household_number: newHkNumberForSplit.trim(),
        address: newAddressForSplit.trim(),
        head_of_household_id: splittingMember.id,
        group_id: db.getGroupId(),
        latitude: 19.7420,
        longitude: 105.9230,
        policy_type: 'none',
        created_at: new Date().toISOString()
      };
      await db.saveHousehold(newHh);
      
      const updatedResident: Resident = {
        ...splittingMember,
        household_id: newHhId,
        is_head: true,
        relationship_with_head: 'Chủ hộ'
      };
      await db.saveResident(updatedResident);
      
      if (oldHh && oldHh.head_of_household_id === splittingMember.id) {
        await db.saveHousehold({
          ...oldHh,
          head_of_household_id: null
        });
      }

      showToast(`Đã tách hộ mới thành công cho ${splittingMember.full_name}!`, 'success');
      setSplittingMember(null);
      setNewHkNumberForSplit('');
      setNewAddressForSplit('');
      setViewingMembersHousehold(null);
      loadData();
      window.dispatchEvent(new CustomEvent('db-changed'));
    } catch (e) {
      showToast('Lỗi khi tách hộ khẩu mới!', 'danger');
    }
  };

  const executeReportDeceased = async (member: Resident) => {
    try {
      const updatedResident: Resident = {
        ...member,
        status: 'deceased',
        is_head: false
      };
      await db.saveResident(updatedResident);

      const hh = households.find(h => h.id === member.household_id);
      if (hh && hh.head_of_household_id === member.id) {
        // Không xóa ngay lập tức head_of_household_id của hộ về null nữa để tránh hiển thị "Chưa xác định"
        // Hộ vẫn giữ liên kết với chủ hộ cũ (trạng thái hiển thị sẽ kèm "(Đã mất)")

        // Tìm người thay thế phù hợp nhất: ưu tiên Vợ/Chồng > Con lớn tuổi nhất
        const otherMembers = residents.filter(
          r => r.household_id === member.household_id && r.id !== member.id && r.status !== 'deceased'
        );
        const cleanR = (s: string) => (s || '').normalize('NFC').toLowerCase().trim();
        const spouseRels = ['vợ', 'chồng'];
        const childRels = ['con', 'con dâu', 'con rể'];
        
        let candidate: Resident | undefined =
          otherMembers.find(m => spouseRels.includes(cleanR(m.relationship_with_head || '')));

        if (!candidate) {
          // Tìm con lớn tuổi nhất
          const children = otherMembers.filter(m => childRels.some(c => cleanR(m.relationship_with_head || '').includes(c)));
          if (children.length > 0) {
            candidate = children.sort((a, b) => (a.dob || '') < (b.dob || '') ? -1 : 1)[0];
          }
        }

        if (!candidate && otherMembers.length > 0) {
          candidate = otherMembers[0];
        }

        if (candidate) {
          // Hiển thị modal gợi ý chọn chủ hộ mới
          setSuggestedNewHead({ household: hh, candidate });
        }
      }

      showToast(`Đã ghi nhận báo mất cho nhân khẩu ${member.full_name} thành công!`, 'success');
      setViewingMembersHousehold(null);
      loadData();
      window.dispatchEvent(new CustomEvent('db-changed'));
    } catch (e) {
      showToast('Lỗi khi thực hiện báo mất!', 'danger');
    }
  };

  const handleSetNewHead = async (newHead: Resident) => {
    if (isGuest) {
      showToast('Bạn không có quyền thực hiện thao tác này!', 'warning');
      return;
    }
    if (!window.confirm(`Bạn có chắc chắn muốn đặt ${newHead.full_name} làm Chủ hộ mới?`)) {
      return;
    }

    try {
      const hhId = newHead.household_id;
      const hh = households.find(h => h.id === hhId);
      if (!hh) return;

      // 1. Cập nhật head_of_household_id của hộ trong bảng households
      await db.saveHousehold({
        ...hh,
        head_of_household_id: newHead.id
      });

      // 2. Cập nhật các nhân khẩu trong hộ
      const hhMembers = residents.filter(r => r.household_id === hhId);
      
      const cleanRel = (str: string) => {
        return (str || '')
          .normalize('NFC')
          .toLowerCase()
          .trim();
      };
      const prevRel = cleanRel(newHead.relationship_with_head || 'Con');

      for (const member of hhMembers) {
        let needsUpdate = false;
        let updatedIsHead = member.is_head;
        let updatedRelationship = member.relationship_with_head || 'Thành viên';
        const curRel = cleanRel(updatedRelationship);

        if (member.id === newHead.id) {
          if (!member.is_head || curRel !== 'chủ hộ') {
            updatedIsHead = true;
            updatedRelationship = 'Chủ hộ';
            needsUpdate = true;
          }
        } else {
          // Tự động suy luận mối quan hệ mới cho các thành viên dựa trên chủ hộ mới
          let newRel = updatedRelationship;
          if (prevRel.includes('con')) {
            // Chủ hộ mới trước đây là Con
            if (member.id === hh.head_of_household_id || curRel === 'chủ hộ' || curRel === 'chồng') {
              newRel = 'Bố';
            } else if (curRel === 'vợ') {
              newRel = 'Mẹ';
            } else if (curRel.includes('con')) {
              const getYear = (dStr: string) => {
                if (!dStr) return 0;
                const pts = dStr.split('-');
                return pts.length === 3 ? parseInt(pts[0], 10) : 0;
              };
              const headY = getYear(newHead.dob || '');
              const memberY = getYear(member.dob || '');
              if (headY && memberY) {
                if (memberY < headY) {
                  newRel = member.gender === 'female' ? 'Chị' : 'Anh';
                } else {
                  newRel = 'Em';
                }
              } else {
                newRel = 'Anh/Chị/Em';
              }
            } else if (curRel.includes('cháu')) {
              newRel = 'Cháu';
            }
          } else if (prevRel === 'vợ') {
            // Chủ hộ mới trước đây là Vợ
            if (member.id === hh.head_of_household_id || curRel === 'chủ hộ') {
              newRel = 'Chồng';
            } else if (curRel.includes('con')) {
              newRel = 'Con';
            } else if (curRel.includes('cháu')) {
              newRel = 'Cháu';
            }
          } else if (prevRel === 'chồng') {
            // Chủ hộ mới trước đây là Chồng
            if (member.id === hh.head_of_household_id || curRel === 'chủ hộ') {
              newRel = 'Vợ';
            } else if (curRel.includes('con')) {
              newRel = 'Con';
            }
          } else if (prevRel.includes('cháu')) {
            // Chủ hộ mới trước đây là Cháu
            if (member.id === hh.head_of_household_id || curRel === 'chủ hộ') {
              newRel = member.gender === 'female' ? 'Bà' : 'Ông';
            }
          } else if (prevRel === 'bố' || prevRel === 'mẹ') {
            // Chủ hộ mới trước đây là Bố hoặc Mẹ
            if (member.id === hh.head_of_household_id || curRel === 'chủ hộ') {
              newRel = 'Con';
            } else if (curRel === 'mẹ' && prevRel === 'bố') {
              newRel = 'Vợ';
            } else if (curRel === 'bố' && prevRel === 'mẹ') {
              newRel = 'Chồng';
            } else if (curRel === 'anh' || curRel === 'chị' || curRel === 'em') {
              newRel = 'Con';
            }
          } else if (prevRel.includes('em')) {
            // Chủ hộ mới trước đây là Em (Em trai/Em gái/Em)
            if (member.id === hh.head_of_household_id || curRel === 'chủ hộ') {
              newRel = member.gender === 'female' ? 'Chị' : 'Anh';
            } else if (curRel === 'vợ') {
              newRel = 'Chị dâu';
            } else if (curRel === 'chồng') {
              newRel = 'Anh rể';
            } else if (curRel.includes('con')) {
              newRel = 'Cháu';
            } else {
              newRel = 'Thành viên';
            }
          } else if (prevRel.includes('anh') || prevRel.includes('chị')) {
            // Chủ hộ mới trước đây là Anh/Chị
            if (member.id === hh.head_of_household_id || curRel === 'chủ hộ') {
              newRel = 'Em';
            } else if (curRel === 'vợ') {
              newRel = 'Em dâu';
            } else if (curRel === 'chồng') {
              newRel = 'Em rể';
            } else if (curRel.includes('con')) {
              newRel = 'Cháu';
            } else {
              newRel = 'Thành viên';
            }
          } else {
            newRel = 'Thành viên';
          }

          if (member.is_head || cleanRel(updatedRelationship) !== cleanRel(newRel)) {
            updatedIsHead = false;
            updatedRelationship = newRel;
            needsUpdate = true;
          }
        }

        if (needsUpdate) {
          await db.saveResident({
            ...member,
            is_head: updatedIsHead,
            relationship_with_head: updatedRelationship
          });
        }
      }

      showToast(`Đã thay đổi chủ hộ thành công sang ${newHead.full_name}!`, 'success');
      loadData();
      
      // Cập nhật lại state của modal xem chi tiết
      setViewingMembersHousehold({
        ...hh,
        head_of_household_id: newHead.id
      });
      
      window.dispatchEvent(new CustomEvent('db-changed'));
    } catch (e) {
      showToast('Lỗi khi thay đổi chủ hộ!', 'danger');
    }
  };

  const RELATIONSHIP_OPTIONS = [
    'Chủ hộ',
    // Vợ / Chồng
    'Vợ',
    'Chồng',
    // Con cái
    'Con',
    'Con dâu',
    'Con rể',
    'Con nuôi',
    // Cháu chắt
    'Cháu',
    'Cháu nội',
    'Cháu ngoại',
    'Cháu dâu',
    'Cháu rể',
    // Bố mẹ & Bố mẹ vợ / Bố mẹ chồng
    'Bố',
    'Mẹ',
    'Bố vợ',
    'Mẹ vợ',
    'Bố chồng',
    'Mẹ chồng',
    // Anh chị em ruột & Anh chị em dâu/rể/chồng
    'Anh',
    'Chị',
    'Em',
    'Anh chồng',
    'Chị dâu',
    'Em chồng',
    'Em dâu',
    'Anh rể',
    'Em rể',
    // Cô, Dì, Chú, Bác, Cậu, Mợ, Thím
    'Cô',
    'Dì',
    'Chú',
    'Bác',
    'Cậu',
    'Mợ',
    'Thím',
    // Ông bà
    'Ông',
    'Bà',
    'Ông ngoại',
    'Bà ngoại',
    // Khác
    'Thành viên',
    'Khác'
  ];

  const handleUpdateRelationship = async (member: Resident, newRelationship: string) => {
    if (isGuest) {
      showToast('Bạn không có quyền chỉnh sửa!', 'warning');
      return;
    }
    try {
      await db.saveResident({
        ...member,
        relationship_with_head: newRelationship
      });
      showToast(`Đã cập nhật quan hệ của ${member.full_name} thành "${newRelationship}"!`, 'success');
      loadData();
    } catch (e) {
      showToast('Lỗi khi cập nhật mối quan hệ!', 'danger');
    }
  };

  const handlePrintHousehold = (h: Household) => {
    if (!canPrintExport) {
      showToast('Vai trò hiện tại không có quyền in hoặc xuất file!', 'warning');
      return;
    }
    const members = getHouseholdMembers(h.id);
    const headName = getHeadName(h);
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

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showToast('Không thể mở cửa sổ in. Vui lòng cho phép popup trình duyệt!', 'danger');
      return;
    }

    const rowsHtml = members.map((r, index) => {
      const formattedDob = canViewSensitivePII && r.dob ? formatToDisplayDate(r.dob) : '';
      const statusText = r.status === 'resident' ? 'Thường trú' :
                         r.status === 'temporary_resident' ? 'Tạm trú' :
                         r.status === 'temporary_absent' ? 'Tạm vắng' : 'Đã mất';
      return `
        <tr>
          <td style="text-align: center;">${index + 1}</td>
          <td style="font-weight: bold;">${r.full_name}</td>
          <td style="text-align: center;">${r.gender === 'male' ? 'Nam' : r.gender === 'female' ? 'Nữ' : 'Khác'}</td>
          <td style="text-align: center;">${formattedDob}</td>
          <td style="text-align: center;">${r.relationship_with_head}</td>
          <td style="text-align: center;">${canViewSensitivePII ? (r.cccd || '') : ''}</td>
          <td style="text-align: center;">${canViewSensitivePII && r.cccd_issue_date ? formatToDisplayDate(r.cccd_issue_date) : ''}</td>
          <td style="text-align: center;">${canViewSensitivePII ? (r.phone || '') : ''}</td>
          <td>${r.occupation || ''}</td>
          <td style="text-align: center;">${statusText}</td>
          <td>${r.notes || ''}</td>
        </tr>
      `;
    }).join('');

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Sổ hộ khẩu - ${headName}</title>
        <meta charset="utf-8" />
        <style>
          @media print {
            @page {
              size: A4 portrait;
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
            font-size: 14pt;
            line-height: 1.4;
            color: #000;
            margin: 0;
            padding: 10px;
          }
          .header-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 25px;
          }
          .header-table td {
            border: none;
            padding: 0;
            vertical-align: top;
          }
          .org-title {
            text-align: center;
            font-weight: bold;
            font-size: 13pt;
            text-transform: uppercase;
          }
          .motto {
            text-align: center;
            font-size: 13pt;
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
            margin-top: 20px;
            margin-bottom: 25px;
          }
          .doc-title {
            font-size: 18pt;
            font-weight: bold;
            text-transform: uppercase;
            margin: 0 0 5px 0;
          }
          .doc-subtitle {
            font-style: italic;
            font-size: 13pt;
            margin: 0;
          }
          .info-table {
            width: 100%;
            margin-bottom: 20px;
          }
          .info-table td {
            padding: 4px 0;
            font-size: 14pt;
          }
          .info-label {
            font-weight: bold;
            width: 180px;
          }
          .data-table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 15px;
            margin-bottom: 30px;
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
            margin-top: 40px;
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
            margin-bottom: 80px;
          }
          .signature-name {
            font-weight: bold;
          }
          .date-placeholder {
            font-style: italic;
            margin-bottom: 5px;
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
          <h1 class="doc-title">THÔNG TIN HỘ KHẨU GIA ĐÌNH</h1>
          <p class="doc-subtitle">Số sổ: ${h.household_number}</p>
        </div>

        <table class="info-table">
          <tr>
            <td class="info-label">Chủ hộ gia đình:</td>
            <td><strong>${headName}</strong></td>
          </tr>
          <tr>
            <td class="info-label">Địa chỉ thường trú:</td>
            <td>${h.address}</td>
          </tr>
          <tr>
            <td class="info-label">Diện chính sách:</td>
            <td>${getPolicyLabel(h.policy_type)}</td>
          </tr>
          <tr>
            <td class="info-label">Tọa độ địa bàn:</td>
            <td>Vĩ độ: ${h.latitude || 'Chưa cập nhật'}, Kinh độ: ${h.longitude || 'Chưa cập nhật'}</td>
          </tr>
          <tr>
            <td class="info-label">Số thành viên:</td>
            <td>${members.filter(m => m.status !== 'deceased').length} nhân khẩu</td>
          </tr>
        </table>

        <h3 style="margin-top: 25px; margin-bottom: 10px; border-bottom: 1px solid #000; padding-bottom: 5px; font-size: 14px; text-transform: uppercase;">Danh sách nhân khẩu trong hộ</h3>
        <table class="data-table">
          <thead>
            <tr>
              <th style="width: 4%;">STT</th>
              <th style="width: 17%;">Họ và tên</th>
              <th style="width: 7%;">Giới tính</th>
              <th style="width: 10%;">Ngày sinh</th>
              <th style="width: 10%;">Quan hệ chủ hộ</th>
              <th style="width: 11%;">Số CCCD</th>
              <th style="width: 10%;">Ngày cấp</th>
              <th style="width: 10%;">Số điện thoại</th>
              <th style="width: 11%;">Nghề nghiệp</th>
              <th style="width: 10%;">Trạng thái</th>
              <th>Ghi chú</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml.length > 0 ? rowsHtml : '<tr><td colspan="11" style="text-align: center; padding: 20px;">Hộ gia đình chưa khai báo nhân khẩu</td></tr>'}
          </tbody>
        </table>

        <table style="width: 100%; border-collapse: collapse; margin-top: 30px; page-break-inside: avoid;">
          <tr>
            <td style="width: 50%; border: none;"></td>
            <td style="width: 50%; border: none; text-align: center; font-style: italic; font-size: 13px;">
              ${wardName.replace(/Phường\s+/gi, '') || 'Sầm Sơn'}, ngày ${new Date().getDate()} tháng ${new Date().getMonth() + 1} năm ${new Date().getFullYear()}
            </td>
          </tr>
        </table>

        <table class="signature-section" style="width: 100%; border-collapse: collapse; margin-top: 10px; page-break-inside: avoid;">
          <tr>
            <td style="width: 50%; text-align: center; border: none; vertical-align: top;">
              <div class="signature-title" style="font-weight: bold;">NGƯỜI XÁC NHẬN</div>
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

  const handleOpenAddMember = (h: Household) => {
    setTargetHouseholdForMember(h);
    setEditingMember(null);
    setMFullName('');
    setMGender('male');
    setMDob('');
    setMCccd('');
    setMCccdIssueDate('');
    setMPhone('');
    setMOccupation('');
    setMRelationship('Con');
    setMStatus('resident');
    setMPob('');
    setMNotes('');
    setIsAddMemberOpen(true);
  };

  const handleOpenEditMember = (member: Resident) => {
    const hh = households.find(h => h.id === member.household_id);
    if (!hh) return;
    setTargetHouseholdForMember(hh);
    setEditingMember(member);
    setMFullName(member.full_name);
    setMGender(member.gender);
    setMDob(member.dob ? formatToDisplayDate(member.dob) : '');
    setMCccd(member.cccd || '');
    setMCccdIssueDate(member.cccd_issue_date ? formatToDisplayDate(member.cccd_issue_date) : '');
    setMPhone(member.phone || '');
    setMOccupation(member.occupation || '');
    setMRelationship(member.relationship_with_head || 'Thành viên');
    setMStatus(member.status);
    setMPob(member.pob || '');
    setMNotes(member.notes || '');
    setIsAddMemberOpen(true);
  };

  const handleAddMemberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetHouseholdForMember) return;
    if (!mFullName.trim() || !mDob) {
      showToast('Vui lòng điền họ tên và ngày sinh!', 'warning');
      return;
    }

    if (!isValidDate(mDob)) {
      showToast('Ngày sinh thành viên không đúng định dạng dd/mm/yyyy (Ví dụ: 02/01/1940)!', 'warning');
      return;
    }

    if (mCccdIssueDate && !isValidDate(mCccdIssueDate)) {
      showToast('Ngày cấp CCCD không đúng định dạng dd/mm/yyyy (Ví dụ: 10/05/2021)!', 'warning');
      return;
    }

    const dbMDob = formatToDbDate(mDob);
    const dbMCccdIssueDate = mCccdIssueDate ? formatToDbDate(mCccdIssueDate) : '';

    const payload: Omit<Resident, 'is_senior' | 'created_at'> & { is_senior?: boolean; created_at?: string } = {
      id: editingMember ? editingMember.id : generateUUID(),
      household_id: targetHouseholdForMember.id,
      full_name: mFullName.trim(),
      gender: mGender,
      dob: dbMDob,
      cccd: mCccd.trim(),
      cccd_issue_date: dbMCccdIssueDate || undefined,
      phone: mPhone.trim(),
      occupation: mOccupation.trim(),
      permanent_address: targetHouseholdForMember.address,
      is_head: mRelationship === 'Chủ hộ',
      relationship_with_head: mRelationship,
      status: mStatus,
      pob: mPob.trim(),
      notes: mNotes.trim(),
      user_id: editingMember ? editingMember.user_id : targetHouseholdForMember.user_id,
      ward_id: editingMember ? editingMember.ward_id : targetHouseholdForMember.ward_id,
      created_at: editingMember ? (editingMember.created_at || new Date().toISOString()) : new Date().toISOString()
    };

    try {
      const saved = await db.saveResident(payload);

      if (mRelationship === 'Chủ hộ') {
        await db.saveHousehold({
          ...targetHouseholdForMember,
          head_of_household_id: saved.id
        });
      } else {
        if (editingMember && editingMember.id === targetHouseholdForMember.head_of_household_id && editingMember.is_head && mRelationship !== 'Chủ hộ') {
          await db.saveHousehold({
            ...targetHouseholdForMember,
            head_of_household_id: null
          });
        }
      }

      showToast(editingMember ? 'Cập nhật thông tin thành viên thành công!' : 'Thêm thành viên mới thành công!', 'success');
      setIsAddMemberOpen(false);
      setEditingMember(null);
      loadData();
      window.dispatchEvent(new CustomEvent('db-changed'));
    } catch (e) {
      showToast(editingMember ? 'Lỗi khi cập nhật thành viên!' : 'Lỗi khi thêm thành viên!', 'danger');
    }
  };

  const handleDelete = async (id: string) => {
    if (window.confirm('Bạn có chắc chắn muốn xóa hộ dân này? Hành động này sẽ đồng thời xóa hoặc giải liên kết tất cả nhân khẩu thuộc hộ này.')) {
      setHouseholds(prev => prev.filter(h => h.id !== id));
      try {
        await db.deleteHousehold(id);
        showToast('Xóa hộ dân thành công!', 'success');
        await loadData(true);
        window.dispatchEvent(new CustomEvent('db-changed'));
      } catch (e: any) {
        await loadData(true);
        showToast(`Không thể xóa hộ dân: ${e?.message || e}`, 'danger');
      }
    }
    setActiveMenuId(null);
  };

  const handleTransferEntireHousehold = (h: Household) => {
    if (isGuest) {
      showToast('Tài khoản của bạn không có quyền thực hiện hành động này!', 'warning');
      return;
    }
    setTransferTargetHousehold(h);
    setTransferDestination('');
    setIsTransferModalOpen(true);
    setActiveMenuId(null);
  };

  const confirmTransferEntireHousehold = async () => {
    if (!transferTargetHousehold) return;
    const h = transferTargetHousehold;
    const cleanDestination = transferDestination.trim();
    if (!cleanDestination) {
      showToast('Vui lòng nhập nơi chuyển đến!', 'warning');
      return;
    }

    const headName = getHeadName(h);
    const members = getHouseholdMembers(h.id).filter(m => m.status !== 'deceased');
    const memberCount = members.length;

    try {
      const memberList = members.map(m => m.full_name).join(', ');
      await db.saveSecurityLog({
        id: generateUUID(),
        title: `Cả hộ chuyển đi - Sổ ${h.household_number}`,
        description: `Chủ hộ: ${headName}. Địa chỉ cũ: ${h.address}. Số thành viên chuyển đi: ${memberCount} (${memberList}). Nơi chuyển đến: ${cleanDestination}.`,
        date: new Date().toISOString().split('T')[0],
        type: 'ok'
      });

      // 2. Chuyển trạng thái hộ thành 'moved_out'
      await db.saveHousehold({
        ...h,
        status: 'moved_out'
      });

      // 3. Cập nhật trạng thái các thành viên thành 'moved_out' (đã chuyển đi) và quan hệ 'Thành viên chuyển đi'
      for (const member of members) {
        await db.saveResident({
          ...member,
          status: 'moved_out',
          relationship_with_head: 'Thành viên chuyển đi'
        });
      }

      showToast('Báo chuyển đi cả hộ thành công và đã lưu vết lịch sử!', 'success');
      setIsTransferModalOpen(false);
      setTransferTargetHousehold(null);
      loadData();
      window.dispatchEvent(new CustomEvent('db-changed'));
    } catch (err) {
      showToast('Lỗi khi thực hiện chuyển đi cả hộ!', 'danger');
      console.error(err);
    }
  };

  // Filter & Search Logic
  // Trả về tên thành viên khớp với từ khóa (không phải chủ hộ), dùng để hiển thị badge
  const getMatchedMemberName = useCallback((hId: string, query: string): string | null => {
    if (!query.trim()) return null;
    const q = query.toLowerCase();
    const members = residentsByHouseholdMap.get(hId) || [];
    const matched = members.find(r => !r.is_head && r.full_name.toLowerCase().includes(q));
    return matched ? matched.full_name : null;
  }, [residentsByHouseholdMap]);

  const filteredHouseholds = useMemo(() => households.filter(h => {
    if (h.status === 'moved_out') return false;
    const headName = getHeadName(h).toLowerCase();
    const addr = h.address.toLowerCase();
    const num = h.household_number.toLowerCase();
    const query = searchTerm.toLowerCase();

    // Tìm theo chủ hộ, địa chỉ, số sổ HOẶC bất kỳ thành viên nào trong hộ
    const matchesByHead = headName.includes(query) || addr.includes(query) || num.includes(query);
    const matchesByMember = !!getMatchedMemberName(h.id, searchTerm);
    const matchesSearch = matchesByHead || matchesByMember;

    const matchesPolicy = (() => {
      if (policyFilter === 'all') return true;
      if (policyFilter === 'has_temp') {
        const members = residentsByHouseholdMap.get(h.id) || [];
        return members.some(m => m.status === 'temporary_resident' || m.status === 'temporary_absent' || m.status === 'stay');
      }
      return h.policy_type === policyFilter;
    })();
    
    // Lọc theo mức thu nhập (nội bộ TDP)
    const matchesIncome = (() => {
      if (incomeFilter === 'all') return true;
      const eff = getEffectiveIncomeLevel(h);
      if (incomeFilter === 'unclassified') return !eff;
      return eff === incomeFilter;
    })();

    // Lọc theo số lần nhận quà trong năm hiện tại
    const matchesGift = (() => {
      if (giftFilter === 'all') return true;
      const count = getGiftCountInYear(h, currentGiftYear);
      if (giftFilter === 'none_this_year') return count === 0;
      if (giftFilter === 'has_this_year') return count >= 1;
      if (giftFilter === 'two_plus_this_year') return count >= 2;
      return true;
    })();

    // Lọc theo trạng thái hiện diện (có mặt vs cả nhà đi làm ăn xa)
    const matchesAway = (() => {
      if (awayFilter === 'all') return true;
      if (awayFilter === 'away') return Boolean(h.is_away_household);
      if (awayFilter === 'present') return !h.is_away_household;
      return true;
    })();

    // Phân quyền lọc: tài khoản phường thì lọc theo tổ dân phố, tài khoản TDP thì lọc theo tổ
    const matchesTdp = !isWardAdmin || tdpFilter === 'all' || h.user_id === tdpFilter;
    const matchesGroup = isWardAdmin || groupFilter === 'all' || h.self_management_group === groupFilter;

    return matchesSearch && matchesPolicy && matchesIncome && matchesGift && matchesAway && matchesTdp && matchesGroup;
  }).sort((a, b) => {
    // Sắp xếp theo số của Số sổ hộ khẩu (vd: HH000001 -> 1)
    const numA = parseInt(a.household_number.replace(/\D/g, '') || '0', 10);
    const numB = parseInt(b.household_number.replace(/\D/g, '') || '0', 10);
    if (numA !== numB) return numA - numB;
    // Fallback nếu trùng số
    return a.id.localeCompare(b.id);
  }), [households, residents, residentsByHouseholdMap, searchTerm, policyFilter, incomeFilter, giftFilter, awayFilter, currentGiftYear, groupFilter, isWardAdmin, tdpFilter]);

  const stats = useMemo(() => {
    const totalH = filteredHouseholds.length;
    const hhIds = new Set(filteredHouseholds.map(h => h.id));
    const awayHhIds = new Set(filteredHouseholds.filter(h => h.is_away_household).map(h => h.id));
    const activeResidents = residents.filter(r => hhIds.has(r.household_id) && r.status !== 'deceased' && r.status !== 'moved_out' && (r.relationship_with_head || '').trim().toLowerCase() !== 'thành viên chuyển đi');
    const totalR = activeResidents.length;
    const absentR = activeResidents.filter(r => r.status === 'temporary_absent' || awayHhIds.has(r.household_id)).length;
    return {
      totalHouseholds: totalH,
      totalResidents: totalR,
      awayHouseholds: awayHhIds.size,
      absentResidents: absentR
    };
  }, [filteredHouseholds, residents]);

  const totalPages = Math.ceil(filteredHouseholds.length / pageSize) || 1;
  const paginatedHouseholds = filteredHouseholds.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // ─── Hàm in danh sách A4 ───
  const handlePrintList = () => {
    if (!canPrintExport) {
      showToast('Vai trò hiện tại không có quyền in hoặc xuất file!', 'warning');
      return;
    }
    if (filteredHouseholds.length === 0) {
      showToast('Không có dữ liệu để in!', 'warning');
      return;
    }
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showToast('Trình duyệt đang chặn popup. Vui lòng cho phép popup để in!', 'warning');
      return;
    }
    const tdpNameVal = localStorage.getItem('tdp_name') || 'TDP Quảng Giao';
    const wardNameVal = localStorage.getItem('ward_name') || 'Phường';
    const policyLabel = policyFilter === 'poor' ? 'Hộ nghèo'
      : policyFilter === 'near_poor' ? 'Hộ cận nghèo'
      : policyFilter === 'policy_family' ? 'Gia đình chính sách'
      : policyFilter === 'martyr_family' ? 'Người có công/ Thân nhân liệt sỹ'
      : policyFilter === 'has_temp' ? 'Tạm trú, tạm vắng'
      : 'Tất cả các loại';
    const groupLabel = groupFilter !== 'all' ? ` – ${groupFilter}` : '';
    const today = new Date().toLocaleDateString('vi-VN');
    
    let leaderName = localStorage.getItem('leader_name') || 'Kim Tuyến';
    let leaderSigUrl = '';
    try {
      const sigs = JSON.parse(localStorage.getItem('official_signatures') || '[]');
      const toTruong = sigs.find((s: {id:string;name:string;signatureUrl?:string}) => s.id === 'to_truong');
      if (toTruong?.name?.trim()) leaderName = toTruong.name.trim();
      if (toTruong?.signatureUrl?.trim()) leaderSigUrl = toTruong.signatureUrl.trim();
    } catch { /* ignore */ }

    const isAllView = !localStorage.getItem('selected_tdp_user_id') || localStorage.getItem('selected_tdp_user_id') === 'all';
    const showTdpCol = isAllView && (localStorage.getItem('user_role') === 'ward_admin' || localStorage.getItem('user_role') === 'super_admin');

    // Nếu đang lọc Gia đình liệt sỹ 27/07 → dùng bảng cột chuyên biệt
    if (policyFilter === 'martyr_family') {
      const martyrRows = filteredHouseholds.map((h, idx) => {
        const headName = getHeadName(h);
        const headRes = h.head_of_household_id ? residents.find(r => r.id === h.head_of_household_id) : undefined;
        const cccdVal = h.bank_account_holder_cccd || headRes?.cccd || '';
        const cccdDateVal = (headRes && headRes.cccd === h.bank_account_holder_cccd && headRes.cccd_issue_date) 
          ? formatToDisplayDate(headRes.cccd_issue_date) 
          : (headRes?.cccd_issue_date ? formatToDisplayDate(headRes.cccd_issue_date) : '');
        return `<tr style="border-bottom:1px solid #e2e8f0">
          <td style="padding:7px 8px;text-align:center;color:#64748b">${idx + 1}</td>
          <td style="padding:7px 8px;font-weight:600">${headName}</td>
          <td style="padding:7px 8px">${h.address}</td>
          <td style="padding:7px 8px;text-align:center">${h.martyr_object_type || ''}</td>
          <td style="padding:7px 8px;font-weight:600">${h.martyr_name || ''}</td>
          <td style="padding:7px 8px;font-family:monospace">${h.bank_account_number || ''}</td>
          <td style="padding:7px 8px">${h.bank_name || ''}</td>
          <td style="padding:7px 8px">${h.bank_account_holder || ''}</td>
          <td style="padding:7px 8px;font-family:monospace">${cccdVal}</td>
          <td style="padding:7px 8px;text-align:center">${cccdDateVal}</td>
          <td style="padding:7px 8px;text-align:center">${h.martyr_relation || ''}</td>
        </tr>`;
      }).join('');

      const martyrHtml = `<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8">
      <title>Danh sách Người có công/ Thân nhân liệt sỹ – ${tdpNameVal}</title>
      <style>
        body { font-family: 'Times New Roman', serif; font-size: 12pt; margin: 20px; color: #000; }
        h2 { text-align:center; font-size:15pt; font-weight:bold; margin:0 0 2px; text-transform:uppercase; letter-spacing:1px; color:#000; }
        .subtitle { text-align:center; font-size:12pt; color:#000; margin-bottom:16px; }
        table { width:100%; border-collapse:collapse; border: 1px solid #000; }
        thead tr { background:transparent; color:#000; }
        thead th { padding:7px 5px; font-size:11pt; text-align:center; border: 1px solid #000; font-weight:bold; vertical-align:middle; }
        tbody td { padding:7px 5px; font-size:11pt; border: 1px solid #000; vertical-align:middle; }
        @media print {
          @page { size: A4 landscape; margin-top:15mm; margin-bottom:15mm; margin-left:15mm; margin-right:10mm; }
          body { margin: 0; }
        }
      </style>
      </head><body>
      <h2>Danh sách Người có công/ Thân nhân liệt sỹ</h2>
      <div class="subtitle">${tdpNameVal} – ${wardNameVal} &nbsp;|&nbsp; Ngày in: ${today} &nbsp;|&nbsp; Tổng số: <strong>${formatNumber(filteredHouseholds.length)}</strong> hộ</div>
      <table>
        <thead><tr>
          <th style="width:35px">STT</th>
          <th>Họ và tên<br/>(chủ hộ)</th>
          <th>Trú quán</th>
          <th style="width:90px">Loại đối tượng</th>
          <th>Họ và tên<br/>liệt sỹ</th>
          <th style="width:120px">Số tài khoản</th>
          <th style="width:100px">Tên Ngân hàng</th>
          <th>Họ và tên người<br/>đứng tên tài khoản</th>
          <th style="width:110px">Số CCCD<br/>của chủ TK</th>
          <th style="width:95px">Ngày cấp</th>
          <th style="width:80px">Mối quan hệ</th>
        </tr></thead>
        <tbody>${martyrRows}</tbody>
      </table>
      <table style="width: 100%; border: none; margin-top: 30px; page-break-inside: avoid;">
        <tr>
          <td style="width: 60%; border: none;"></td>
          <td style="width: 40%; border: none; text-align: center; font-family: 'Times New Roman', serif;">
            <div style="font-style: italic; color: #000; font-size: 12pt; margin-bottom: 5px;">${wardNameVal.replace(/Phường\s+/gi, '') || 'Quảng Giao'}, ngày ${today}</div>
            <div style="font-weight: bold; font-size: 13pt; text-transform: uppercase;">Tổ trưởng dân phố</div>
            <div style="font-style: italic; font-size: 12pt; margin-top: 4px; margin-bottom: 5px;">(Ký, đóng dấu, ghi rõ họ tên)</div>
            <div style="height: 110px; display: flex; align-items: center; justify-content: center; margin: 5px auto;">
              ${leaderSigUrl ? `<img src="${leaderSigUrl}" alt="Chữ ký" style="height: 110px; max-height: 120px; max-width: 220px; object-fit: contain;" />` : ''}
            </div>
            <div style="font-weight: bold; font-size: 13pt;">${leaderName}</div>
          </td>
        </tr>
      </table>
      <script>window.onload = function() { window.print(); }<\/script>
      </body></html>`;
      printWindow.document.write(martyrHtml);
      printWindow.document.close();
      return;
    }

    // ── Bảng thông thường (không phải liệt sỹ) ──
    const rows = filteredHouseholds.map((h, idx) => {
      const headName = getHeadName(h);
      const hhMembersAll = residentsByHouseholdMap.get(h.id) || [];
      const headRes = (h.head_of_household_id ? hhMembersAll.find(r => r.id === h.head_of_household_id) : undefined)
        || hhMembersAll.find(r => r.is_head)
        || (h.head_of_household_id ? residents.find(r => r.id === h.head_of_household_id) : undefined);
      const headDob = headRes?.dob ? formatToDisplayDate(headRes.dob) : '';
      const headCccd = headRes?.cccd || '';
      const headCccdIssueDate = headRes?.cccd_issue_date ? formatToDisplayDate(headRes.cccd_issue_date) : '';
      const members = getHouseholdMembers(h.id);
      const memberCount = members.filter(m => m.status !== 'deceased').length;
      const pLabel = getPolicyLabel(h.policy_type);
      const policyBadge = h.policy_type !== 'none'
        ? `<span style="background:#fef3c7;color:#92400e;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:700">${pLabel}</span>`
        : '';
      return `<tr style="border-bottom:1px solid #e2e8f0">
        <td style="padding:7px 8px;text-align:center;color:#64748b">${idx + 1}</td>
        ${showTdpCol ? `<td style="padding:7px 8px;font-weight:600;color:#1e3a8a">${h.user_id ? (tdpMap[h.user_id] || '—') : '—'}</td>` : ''}
        <td style="padding:7px 8px;font-weight:600">${h.household_number}</td>
        <td style="padding:7px 8px;white-space:nowrap">${headName}</td>
        <td style="padding:7px 8px;text-align:center;white-space:nowrap">${headDob}</td>
        <td style="padding:7px 8px;text-align:center;font-family:monospace">${headCccd}</td>
        <td style="padding:7px 8px;text-align:center">${headCccdIssueDate}</td>
        <td style="padding:7px 8px">${h.address}</td>
        <td style="padding:7px 8px;text-align:center">${memberCount}</td>
        <td style="padding:7px 8px;text-align:center">${h.self_management_group || '—'}</td>
        <td style="padding:7px 8px;text-align:center">${policyBadge || '—'}</td>
        <td style="padding:7px 8px"></td>
      </tr>`;
    }).join('');

    const htmlContent = `<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8">
    <title>Danh sách hộ dân – ${tdpNameVal}</title>
    <style>
      body { font-family: 'Times New Roman', serif; font-size: 14pt; margin: 20px; color: #000; }
      h2 { text-align:center; font-size:16pt; font-weight:bold; margin:0 0 2px; text-transform:uppercase; letter-spacing:1px; color:#000; }
      .subtitle { text-align:center; font-size:13pt; color:#000; margin-bottom:16px; }
      table { width:100%; border-collapse:collapse; border: 1px solid #000; }
      thead tr { background:transparent; color:#000; }
      thead th { padding:8px 6px; font-size:13pt; text-align:center; border: 1px solid #000; font-weight:bold; }
      tbody td { padding:8px 6px; font-size:13pt; border: 1px solid #000; }
      .footer { text-align:right; margin-top:24px; font-size:13pt; color:#000; }
      @media print {
        @page {
          size: A4 landscape;
          margin-top: 20mm;
          margin-bottom: 20mm;
          margin-left: 30mm;
          margin-right: 15mm;
        }
        body { margin: 0; }
      }
    </style>
    </head><body>
    <h2>Danh sách hộ dân – ${policyLabel}${groupLabel}</h2>
    <div class="subtitle">${tdpNameVal} – ${wardNameVal} &nbsp;|&nbsp; Ngày in: ${today} &nbsp;|&nbsp; Tổng số: <strong>${formatNumber(filteredHouseholds.length)}</strong> hộ</div>
    <table>
      <thead><tr>
        <th style="width:35px">STT</th>
        ${showTdpCol ? '<th style="width:110px">Tổ dân phố</th>' : ''}
        <th style="width:90px">Số hộ khẩu</th>
        <th>Chủ hộ</th>
        <th style="width:95px">Ngày sinh</th>
        <th style="width:110px">Số CCCD</th>
        <th style="width:95px">Ngày cấp</th>
        <th>Địa chỉ</th>
        <th style="width:55px">Số NK</th>
        <th style="width:95px">Tổ tự quản</th>
        <th style="width:120px">Diện chính sách</th>
        <th style="width:100px">Ghi chú</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <table style="width: 100%; border: none; margin-top: 30px; page-break-inside: avoid;">
      <tr>
        <td style="width: 60%; border: none;"></td>
        <td style="width: 40%; border: none; text-align: center; font-family: 'Times New Roman', serif;">
          <div style="font-style: italic; color: #000; font-size: 13pt; margin-bottom: 5px;">${wardNameVal.replace(/Phường\s+/gi, '') || 'Quảng Giao'}, ngày ${today}</div>
          <div style="font-weight: bold; font-size: 14pt; text-transform: uppercase;">Tổ trưởng dân phố</div>
          <div style="font-style: italic; font-size: 13pt; margin-top: 4px; margin-bottom: 5px;">(Ký, đóng dấu, ghi rõ họ tên)</div>
          <div style="height: 110px; display: flex; align-items: center; justify-content: center; margin: 5px auto;">
            ${leaderSigUrl ? `<img src="${leaderSigUrl}" alt="Chữ ký" style="height: 110px; max-height: 120px; max-width: 220px; object-fit: contain;" />` : ''}
          </div>
          <div style="font-weight: bold; font-size: 14pt;">${leaderName}</div>
        </td>
      </tr>
    </table>
    <script>window.onload = function() { window.print(); }<\/script>
    </body></html>`;
    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };



  // ─── Hàm xuất Excel danh sách ───
  const handleExportListExcel = async () => {
    if (!canPrintExport) {
      showToast('Vai trò hiện tại không có quyền in hoặc xuất file!', 'warning');
      return;
    }
    if (filteredHouseholds.length === 0) {
      showToast('Không có dữ liệu để xuất!', 'warning');
      return;
    }
    try {
      const tdpNameVal = isWardAdmin 
        ? (tdpFilter !== 'all' ? (tdpMap[tdpFilter] || 'Tổ dân phố') : 'Tất cả TDP')
        : (localStorage.getItem('tdp_name') || 'TDP');
      const wardNameVal = localStorage.getItem('ward_name') || 'Phường';
      const policyLabel = policyFilter === 'poor' ? 'Hộ nghèo'
        : policyFilter === 'near_poor' ? 'Hộ cận nghèo'
        : policyFilter === 'policy_family' ? 'Gia đình chính sách'
        : policyFilter === 'martyr_family' ? 'Người có công/ Thân nhân liệt sỹ'
        : policyFilter === 'has_temp' ? 'Tạm trú, tạm vắng'
        : 'Tất cả';
      const groupLabel = isWardAdmin
        ? (tdpFilter !== 'all' ? ` - ${tdpMap[tdpFilter] || 'TDP'}` : '')
        : (groupFilter !== 'all' ? ` - ${groupFilter}` : '');

      const workbook = new ExcelJS.Workbook();

      // ── Xuất Excel chuyên biệt cho Gia đình liệt sỹ 27/07 ──
      if (policyFilter === 'martyr_family') {
        const ws = workbook.addWorksheet('DS Gia dinh liet sy');
        const totalCols = 'K'; // 11 cột: A→K

        // Tiêu đề
        ws.mergeCells(`A1:${totalCols}1`);
        const titleCell = ws.getCell('A1');
        titleCell.value = 'DANH SÁCH NGƯỜI CÓ CÔNG/ THÂN NHÂN LIỆT SỸ';
        titleCell.font = { name: 'Times New Roman', size: 14, bold: true, color: { argb: 'FF4C1D95' } };
        titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
        ws.getRow(1).height = 32;

        ws.mergeCells(`A2:${totalCols}2`);
        const subCell = ws.getCell('A2');
        subCell.value = `${tdpNameVal} – ${wardNameVal}  |  Ngày xuất: ${new Date().toLocaleDateString('vi-VN')}  |  Tổng số: ${filteredHouseholds.length} hộ`;
        subCell.font = { name: 'Times New Roman', size: 11, italic: true, color: { argb: 'FF475569' } };
        subCell.alignment = { horizontal: 'center', vertical: 'middle' };
        ws.getRow(2).height = 22;

        // Header row – 11 cột
        const martyrHeaders = [
          'STT',
          'Họ và tên (chủ hộ)',
          'Trú quán',
          'Loại đối tượng',
          'Họ và tên liệt sỹ',
          'Số tài khoản',
          'Tên Ngân hàng',
          'Họ và tên người đứng tên tài khoản',
          'Số CCCD của chủ TK',
          'Ngày cấp CCCD',
          'Mối quan hệ'
        ];
        const martyrHeaderRow = ws.addRow(martyrHeaders);
        martyrHeaderRow.height = 32;
        martyrHeaderRow.eachCell(cell => {
          cell.font = { name: 'Times New Roman', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4C1D95' } };
          cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
          cell.border = {
            top: { style: 'thin' }, bottom: { style: 'thin' },
            left: { style: 'thin' }, right: { style: 'thin' }
          };
        });

        // Data rows
        filteredHouseholds.forEach((h, idx) => {
          const headName = getHeadName(h);
          const headRes = h.head_of_household_id ? residents.find(r => r.id === h.head_of_household_id) : undefined;
          const cccdVal = h.bank_account_holder_cccd || headRes?.cccd || '';
          const cccdDateVal = (headRes && headRes.cccd === h.bank_account_holder_cccd && headRes.cccd_issue_date) 
            ? formatToDisplayDate(headRes.cccd_issue_date) 
            : (headRes?.cccd_issue_date ? formatToDisplayDate(headRes.cccd_issue_date) : '');
          const rowData = [
            idx + 1,
            headName,
            h.address,
            h.martyr_object_type || '',
            h.martyr_name || '',
            h.bank_account_number || '',
            h.bank_name || '',
            h.bank_account_holder || '',
            cccdVal,
            cccdDateVal,
            h.martyr_relation || ''
          ];
          const dataRow = ws.addRow(rowData);
          dataRow.height = 22;
          dataRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(2).alignment = { horizontal: 'left', vertical: 'middle' };
          dataRow.getCell(3).alignment = { horizontal: 'left', vertical: 'middle' };
          dataRow.getCell(4).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(5).alignment = { horizontal: 'left', vertical: 'middle' };
          dataRow.getCell(6).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(7).alignment = { horizontal: 'left', vertical: 'middle' };
          dataRow.getCell(8).alignment = { horizontal: 'left', vertical: 'middle' };
          dataRow.getCell(9).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(10).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(11).alignment = { horizontal: 'center', vertical: 'middle' };

          dataRow.eachCell(cell => {
            if (!cell.font) cell.font = { name: 'Times New Roman', size: 11 };
            else cell.font = { ...cell.font, name: 'Times New Roman', size: 11 };
            cell.border = {
              top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
              bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
              left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
              right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
            };
          });
          if (idx % 2 === 1) {
            dataRow.eachCell(cell => {
              cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF5FF' } };
            });
          }
        });

        // Column widths
        ws.columns = [
          { width: 6 },   // STT
          { width: 26 },  // Họ tên chủ hộ
          { width: 32 },  // Trú quán
          { width: 18 },  // Loại đối tượng
          { width: 26 },  // Tên liệt sỹ
          { width: 18 },  // Số TK
          { width: 18 },  // Tên NH
          { width: 32 },  // Tên người đứng tên
          { width: 18 },  // CCCD chủ TK
          { width: 15 },  // Ngày cấp CCCD
          { width: 16 }   // Mối quan hệ
        ];

        const buffer = await workbook.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `DanhSach_GiaDinhLietSy_${tdpNameVal}_${new Date().getFullYear()}.xlsx`;
        link.click();
        showToast(`Xuất Excel thành công! ${formatNumber(filteredHouseholds.length)} hộ gia đình liệt sỹ.`, 'success');
        return;
      }

      // ── Xuất Excel thông thường ──
      const ws = workbook.addWorksheet('Danh sach ho dan');
      const isAllView = !localStorage.getItem('selected_tdp_user_id') || localStorage.getItem('selected_tdp_user_id') === 'all';
      const showTdpCol = isAllView && (localStorage.getItem('user_role') === 'ward_admin' || localStorage.getItem('user_role') === 'super_admin');
      const maxCol = showTdpCol ? 'L' : 'K';

      // Tiêu đề
      ws.mergeCells(`A1:${maxCol}1`);
      const titleCell = ws.getCell('A1');
      titleCell.value = `DANH SÁCH HỘ DÂN – ${policyLabel.toUpperCase()}${groupLabel.toUpperCase()}`;
      titleCell.font = { name: 'Times New Roman', size: 14, bold: true, color: { argb: 'FF1E3A8A' } };
      titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(1).height = 30;

      ws.mergeCells(`A2:${maxCol}2`);
      const subCell = ws.getCell('A2');
      subCell.value = `${tdpNameVal} – ${wardNameVal}  |  Ngày xuất: ${new Date().toLocaleDateString('vi-VN')}  |  Tổng số: ${filteredHouseholds.length} hộ`;
      subCell.font = { name: 'Times New Roman', size: 11, italic: true, color: { argb: 'FF475569' } };
      subCell.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(2).height = 22;

      // Header row
      const headers = showTdpCol 
        ? ['STT', 'Tổ dân phố', 'Số hộ khẩu', 'Chủ hộ', 'Ngày sinh', 'Số CCCD', 'Ngày cấp CCCD', 'Địa chỉ', 'Số nhân khẩu', 'Tổ tự quản', 'Diện chính sách', 'Ghi chú']
        : ['STT', 'Số hộ khẩu', 'Chủ hộ', 'Ngày sinh', 'Số CCCD', 'Ngày cấp CCCD', 'Địa chỉ', 'Số nhân khẩu', 'Tổ tự quản', 'Diện chính sách', 'Ghi chú'];
      const headerRow = ws.addRow(headers);
      headerRow.height = 26;
      headerRow.eachCell(cell => {
        cell.font = { name: 'Times New Roman', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = {
          top: { style: 'thin' }, bottom: { style: 'thin' },
          left: { style: 'thin' }, right: { style: 'thin' }
        };
      });

      // Data rows
      filteredHouseholds.forEach((h, idx) => {
        const headName = getHeadName(h);
        const hhMembersAll = residentsByHouseholdMap.get(h.id) || [];
        const headRes = (h.head_of_household_id ? hhMembersAll.find(r => r.id === h.head_of_household_id) : undefined)
          || hhMembersAll.find(r => r.is_head)
          || (h.head_of_household_id ? residents.find(r => r.id === h.head_of_household_id) : undefined);
        const headDob = canViewSensitivePII && headRes?.dob ? formatToDisplayDate(headRes.dob) : '';
        const headCccd = canViewSensitivePII ? (headRes?.cccd || '') : '';
        const headCccdIssueDate = canViewSensitivePII && headRes?.cccd_issue_date ? formatToDisplayDate(headRes.cccd_issue_date) : '';
        const memberCount = getHouseholdMembers(h.id).filter(m => m.status !== 'deceased').length;
        const pLabel = getPolicyLabel(h.policy_type);
        const rowData = showTdpCol ? [
          idx + 1,
          h.user_id ? (tdpMap[h.user_id] || '—') : '—',
          h.household_number,
          headName,
          headDob,
          headCccd,
          headCccdIssueDate,
          h.address,
          memberCount,
          h.self_management_group || '',
          h.policy_type !== 'none' ? pLabel : '',
          ''
        ] : [
          idx + 1,
          h.household_number,
          headName,
          headDob,
          headCccd,
          headCccdIssueDate,
          h.address,
          memberCount,
          h.self_management_group || '',
          h.policy_type !== 'none' ? pLabel : '',
          ''
        ];
        const dataRow = ws.addRow(rowData);
        dataRow.height = 22;

        if (showTdpCol) {
          dataRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(2).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(4).alignment = { horizontal: 'left', vertical: 'middle' };
          dataRow.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(6).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(7).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(8).alignment = { horizontal: 'left', vertical: 'middle' };
          dataRow.getCell(9).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(10).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(11).alignment = { horizontal: 'center', vertical: 'middle' };
          if (h.policy_type !== 'none') {
            const color = h.policy_type === 'poor' ? 'FFEF4444'
              : h.policy_type === 'near_poor' ? 'FFF97316'
              : h.policy_type === 'policy_family' ? 'FF3B82F6'
              : 'FF8B5CF6';
            dataRow.getCell(11).font = { color: { argb: color }, bold: true, name: 'Times New Roman', size: 11 };
          }
        } else {
          dataRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(2).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(3).alignment = { horizontal: 'left', vertical: 'middle' };
          dataRow.getCell(4).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(6).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(7).alignment = { horizontal: 'left', vertical: 'middle' };
          dataRow.getCell(8).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(9).alignment = { horizontal: 'center', vertical: 'middle' };
          dataRow.getCell(10).alignment = { horizontal: 'center', vertical: 'middle' };
          if (h.policy_type !== 'none') {
            const color = h.policy_type === 'poor' ? 'FFEF4444'
              : h.policy_type === 'near_poor' ? 'FFF97316'
              : h.policy_type === 'policy_family' ? 'FF3B82F6'
              : 'FF8B5CF6';
            dataRow.getCell(10).font = { color: { argb: color }, bold: true, name: 'Times New Roman', size: 11 };
          }
        }

        dataRow.eachCell(cell => {
          if (!cell.font) cell.font = { name: 'Times New Roman', size: 11 };
          else cell.font = { ...cell.font, name: 'Times New Roman', size: 11 };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
          };
        });
        if (idx % 2 === 1) {
          dataRow.eachCell(cell => {
            if (!cell.fill || (cell.fill as any).fgColor?.argb === 'FFFFFFFF') {
              cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
            }
          });
        }
      });

      // Column widths
      if (showTdpCol) {
        ws.columns = [
          { width: 6 }, { width: 18 }, { width: 14 }, { width: 24 }, { width: 14 }, { width: 16 }, { width: 14 }, { width: 30 },
          { width: 12 }, { width: 16 }, { width: 22 }, { width: 20 }
        ];
      } else {
        ws.columns = [
          { width: 6 }, { width: 14 }, { width: 24 }, { width: 14 }, { width: 16 }, { width: 14 }, { width: 32 },
          { width: 12 }, { width: 16 }, { width: 22 }, { width: 20 }
        ];
      }

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      const safePolicy = policyLabel.replace(/ /g, '_');
      link.download = `DanhSach_HoDan_${safePolicy}_${tdpNameVal}_${new Date().getFullYear()}.xlsx`;
      link.click();
      showToast(`Xuất Excel thành công! ${formatNumber(filteredHouseholds.length)} hộ.`, 'success');
    } catch (err) {
      showToast('Lỗi khi xuất file Excel!', 'danger');
      console.error(err);
    }
  };


  const getPolicyLabel = (type: string) => {
    switch (type) {
      case 'poor': return 'Hộ nghèo';
      case 'near_poor': return 'Hộ cận nghèo';
      case 'policy_family': return 'Gia đình chính sách';
      case 'martyr_family': return 'Người có công/ Thân nhân liệt sỹ';
      case 'meritorious_family': return 'Người có công/ Thân nhân liệt sỹ';
      default: return 'Bình thường';
    }
  };

  return (
    <div className="households-page">
      <div className="page-header">
        <h1>Quản lý Hộ dân</h1>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}>
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.95rem' }}>
            Danh sách các hộ gia đình đang sinh sống tại Tổ dân phố {tdpName}.
          </p>
          {!isGuest && (
            <button 
              className="btn btn-primary" 
              onClick={handleOpenAdd} 
              style={{ 
                flexShrink: 0, 
                height: '38px', 
                padding: '0 16px', 
                display: 'inline-flex', 
                alignItems: 'center', 
                gap: '6px', 
                fontSize: '0.9rem',
                boxSizing: 'border-box'
              }}
            >
              <Plus size={18} /> Thêm hộ mới
            </button>
          )}
        </div>
      </div>

      <div className="filter-bar" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '10px', position: 'relative' }}>
        {/* Hàng chính siêu gọn: Tìm kiếm + Nút sổ xuống Bộ lọc + Tóm tắt + Nút sổ xuống In/Xuất */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', width: '100%' }}>
          {/* Cụm trái: Tìm kiếm + Nút sổ xuống Bộ lọc */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flex: '1 1 300px', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '1 1 240px', minWidth: 0, maxWidth: '380px' }}>
              <div className="search-box" style={{ flex: 1, minWidth: 0, width: 'auto', maxWidth: 'none', height: '38px', padding: '0 12px', boxSizing: 'border-box' }}>
                <Search size={16} style={{ flexShrink: 0 }} />
                <input 
                  type="text" 
                  placeholder="Tìm hoặc đọc tên hộ..." 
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
                  title="Tìm kiếm hộ gia đình bằng giọng nói"
                  onTranscript={(text) => setSearchInput(text)}
                />
              </div>
            </div>

            {(() => {
              const activeFilterCount =
                (policyFilter !== 'all' ? 1 : 0) +
                (incomeFilter !== 'all' ? 1 : 0) +
                (giftFilter !== 'all' ? 1 : 0) +
                (awayFilter !== 'all' ? 1 : 0) +
                ((isWardAdmin ? tdpFilter : groupFilter) !== 'all' ? 1 : 0);
              return (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setShowFilterDropdown(prev => !prev);
                      setShowExportMenu(false);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      height: '36px',
                      padding: '0 13px',
                      borderRadius: '9px',
                      border: (showFilterDropdown || activeFilterCount > 0) ? '1.5px solid #2563eb' : '1.5px solid var(--border)',
                      backgroundColor: (showFilterDropdown || activeFilterCount > 0) ? '#eff6ff' : '#ffffff',
                      color: (showFilterDropdown || activeFilterCount > 0) ? '#1d4ed8' : '#334155',
                      fontWeight: '700',
                      fontSize: '0.84rem',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    <Filter size={15} />
                    <span>Bộ lọc{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
                    <span style={{ fontSize: '0.7rem', marginLeft: '2px' }}>{showFilterDropdown ? '▲' : '▼'}</span>
                  </button>

                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPolicyFilter('all');
                        setIncomeFilter('all');
                        setGiftFilter('all');
                        setAwayFilter('all');
                        setGroupFilter('all');
                        setTdpFilter('all');
                      }}
                      style={{
                        height: '36px',
                        padding: '0 10px',
                        borderRadius: '9px',
                        border: '1px solid #fecaca',
                        backgroundColor: '#fef2f2',
                        color: '#dc2626',
                        fontWeight: '600',
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      ✕ Xóa lọc
                    </button>
                  )}
                </>
              );
            })()}
          </div>

          {/* Cụm phải: Thống kê gọn + Nút sổ xuống In / Xuất */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '10px',
              padding: '6px 12px',
              borderRadius: '9px',
              border: '1px solid #dbeafe',
              backgroundColor: '#f8fafc',
              fontSize: '0.81rem',
              fontWeight: '700',
              whiteSpace: 'nowrap',
              flexWrap: 'wrap'
            }}>
              <span style={{ color: '#1d4ed8', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Home size={14} /> {formatNumber(stats.totalHouseholds)} hộ
              </span>
              <span style={{ color: '#cbd5e1' }}>|</span>
              <span style={{ color: '#15803d', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Users size={14} /> {formatNumber(stats.totalResidents)} NK
              </span>
              {stats.awayHouseholds > 0 && (
                <>
                  <span style={{ color: '#cbd5e1' }}>|</span>
                  <span
                    onClick={() => setAwayFilter(prev => prev === 'away' ? 'all' : 'away')}
                    title="Bấm để lọc nhanh hộ đi làm ăn xa"
                    style={{ color: '#7c3aed', cursor: 'pointer' }}
                  >
                    ✈️ {formatNumber(stats.awayHouseholds)} hộ vắng
                  </span>
                </>
              )}
            </div>

            {!isGuest && (
              <HouseholdAddressImporter compactTrigger />
            )}

            {canPrintExport && (
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(prev => !prev);
                    setShowFilterDropdown(false);
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    height: '36px',
                    padding: '0 13px',
                    borderRadius: '9px',
                    border: '1.5px solid #bbf7d0',
                    backgroundColor: '#f0fdf4',
                    color: '#15803d',
                    fontWeight: '700',
                    fontSize: '0.83rem',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap'
                  }}
                >
                  <FileSpreadsheet size={15} />
                  <span>In / Xuất</span>
                  <span style={{ fontSize: '0.68rem' }}>{showExportMenu ? '▲' : '▼'}</span>
                </button>

                {showExportMenu && (
                  <div style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    right: 0,
                    minWidth: '185px',
                    backgroundColor: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: '10px',
                    boxShadow: '0 10px 25px rgba(15, 23, 42, 0.14)',
                    padding: '6px',
                    zIndex: 80,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px'
                  }}>
                    <button
                      type="button"
                      onClick={() => {
                        setShowExportMenu(false);
                        handlePrintList();
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: '7px',
                        border: 'none',
                        backgroundColor: 'transparent',
                        color: '#334155',
                        fontWeight: '600',
                        fontSize: '0.84rem',
                        cursor: 'pointer',
                        textAlign: 'left'
                      }}
                    >
                      <Printer size={15} style={{ color: '#2563eb' }} /> In danh sách A4
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowExportMenu(false);
                        handleExportListExcel();
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: '7px',
                        border: 'none',
                        backgroundColor: 'transparent',
                        color: '#15803d',
                        fontWeight: '600',
                        fontSize: '0.84rem',
                        cursor: 'pointer',
                        textAlign: 'left'
                      }}
                    >
                      <FileSpreadsheet size={15} /> Xuất file Excel
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Bảng Bộ lọc sổ xuống gọn gàng (ẩn khi không dùng) */}
        {showFilterDropdown && (
          <div style={{
            width: '100%',
            padding: '12px 14px',
            borderRadius: '12px',
            backgroundColor: '#f8fafc',
            border: '1px solid #cbd5e1',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
            gap: '10px',
            boxSizing: 'border-box'
          }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: '#475569', marginBottom: '4px' }}>
                📋 Diện chính sách
              </label>
              <select
                value={policyFilter}
                onChange={(e) => setPolicyFilter(e.target.value)}
                style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.84rem', fontWeight: policyFilter !== 'all' ? '700' : '500' }}
              >
                <option value="all">Tất cả diện chính sách</option>
                <option value="has_temp">Tạm trú, tạm vắng</option>
                <option value="poor">Hộ nghèo</option>
                <option value="near_poor">Hộ cận nghèo</option>
                <option value="policy_family">Gia đình chính sách</option>
                <option value="martyr_family">Người có công / Thân nhân liệt sỹ</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: '#475569', marginBottom: '4px' }}>
                💰 Mức thu nhập (nội bộ TDP)
              </label>
              <select
                value={incomeFilter}
                onChange={(e) => setIncomeFilter(e.target.value)}
                style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.84rem', fontWeight: incomeFilter !== 'all' ? '700' : '500' }}
              >
                <option value="all">Tất cả mức thu nhập</option>
                {INCOME_LEVELS.map(lvl => (
                  <option key={lvl.value} value={lvl.value}>{lvl.label}</option>
                ))}
                <option value="unclassified">Chưa phân loại</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: '#475569', marginBottom: '4px' }}>
                🎁 Nhận quà năm {currentGiftYear}
              </label>
              <select
                value={giftFilter}
                onChange={(e) => setGiftFilter(e.target.value)}
                style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.84rem', fontWeight: giftFilter !== 'all' ? '700' : '500' }}
              >
                <option value="all">Tất cả (Quà {currentGiftYear})</option>
                <option value="none_this_year">Chưa nhận quà {currentGiftYear}</option>
                <option value="has_this_year">Đã nhận ≥ 1 lần ({currentGiftYear})</option>
                <option value="two_plus_this_year">Đã nhận ≥ 2 lần ({currentGiftYear})</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: '#475569', marginBottom: '4px' }}>
                🏠 Hiện diện tại địa phương
              </label>
              <select
                value={awayFilter}
                onChange={(e) => setAwayFilter(e.target.value)}
                style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.84rem', fontWeight: awayFilter !== 'all' ? '700' : '500' }}
              >
                <option value="all">Tất cả hiện diện</option>
                <option value="present">Có mặt tại địa phương</option>
                <option value="away">✈️ Cả nhà đi làm ăn xa</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: '#475569', marginBottom: '4px' }}>
                {isWardAdmin ? '📍 Tổ dân phố' : '👥 Tổ tự quản'}
              </label>
              {isWardAdmin ? (
                <select
                  value={tdpFilter}
                  onChange={(e) => setTdpFilter(e.target.value)}
                  style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.84rem', fontWeight: tdpFilter !== 'all' ? '700' : '500' }}
                >
                  <option value="all">Tất cả TDP</option>
                  {tdpList.map(t => (
                    <option key={t.id} value={t.id}>{t.tdp_name || t.full_name || 'Tổ dân phố'}</option>
                  ))}
                </select>
              ) : (
                <select
                  value={groupFilter}
                  onChange={(e) => setGroupFilter(e.target.value)}
                  style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '0.84rem', fontWeight: groupFilter !== 'all' ? '700' : '500' }}
                >
                  <option value="all">Tất cả Tổ</option>
                  {groups.map(g => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="household-grid">
        {paginatedHouseholds.map(h => {
          const members = getHouseholdMembers(h.id);
          const headName = getHeadName(h);
          const matchedMember = getMatchedMemberName(h.id, searchTerm);
          return (
            <div key={h.id} id={`household-card-${h.id}`} className="household-card">
              <div className="card-top" style={{ flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: 0 }}>
                  <div className="head-avatar">
                    <Home size={24} />
                  </div>
                  <div className="household-quick-actions">
                    {canPrintExport && (
                      <button 
                        className="quick-action-btn print-btn" 
                        onClick={() => handlePrintHousehold(h)}
                        title="In thông tin hộ"
                      >
                        <Printer size={14} />
                        <span>In sổ</span>
                      </button>
                    )}
                    {!isGuest && (
                      <button 
                        className="quick-action-btn add-member-btn" 
                        onClick={() => handleOpenAddMember(h)}
                        title="Thêm thành viên"
                      >
                        <UserPlus size={14} />
                        <span>Thêm thành viên</span>
                      </button>
                    )}
                  </div>
                </div>
                {!isGuest && (
                  <div className="card-menu-container">
                    <button className="icon-btn-sm" onClick={() => setActiveMenuId(activeMenuId === h.id ? null : h.id)}>
                      <MoreVertical size={16} />
                    </button>
                    {activeMenuId === h.id && (
                      <div className="dropdown-menu">
                        <button onClick={() => handleOpenEdit(h)}><Edit2 size={14} /> Chỉnh sửa</button>
                        <button onClick={() => handleToggleAwayHousehold(h)}>
                          {h.is_away_household ? '🏠 Đánh dấu đã về địa phương' : '✈️ Cả nhà đi làm ăn xa'}
                        </button>
                        <button onClick={() => handleTransferEntireHousehold(h)}><LogOut size={14} /> Báo chuyển đi cả hộ</button>
                        <button className="delete-opt" onClick={() => handleDelete(h.id)}><Trash2 size={14} /> Xóa hộ</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              
              <div className="card-body">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                  <div className="hk-number" style={{ margin: 0 }}>Sổ: {h.household_number}</div>
                  {h.user_id && tdpMap[h.user_id] && (
                    <span style={{
                      fontSize: '0.7rem',
                      backgroundColor: '#f1f5f9',
                      color: '#475569',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      fontWeight: '600',
                      border: '1px solid #e2e8f0',
                      whiteSpace: 'nowrap'
                    }}>
                      📍 {tdpMap[h.user_id]}
                    </span>
                  )}
                </div>
                <h3 className="head-name">{headName}</h3>
                <div className="info-row">
                  <MapPin size={16} />
                  <span>{h.address}</span>
                </div>
                <div className="info-row">
                  <Users size={16} />
                  <span>{members.filter(m => m.status !== 'deceased').length} thành viên</span>
                </div>
                {matchedMember && searchTerm.trim() && (
                  <div style={{ marginTop: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <span style={{
                      fontSize: '0.75rem',
                      backgroundColor: '#eff6ff',
                      color: '#1d4ed8',
                      padding: '3px 10px',
                      borderRadius: '20px',
                      border: '1px solid #bfdbfe',
                      fontWeight: '600',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}>
                      🔍 Tìm thấy qua: {matchedMember}
                    </span>
                  </div>
                )}
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px', borderTop: '1px dashed var(--border)', paddingTop: '8px', alignItems: 'center' }}>
                  {h.self_management_group && (
                    <span style={{ fontSize: '0.72rem', backgroundColor: '#f0fdf4', color: '#166534', padding: '2px 8px', borderRadius: '4px', border: '1px solid #bbf7d0', fontWeight: '600' }}>
                      👥 {h.self_management_group}
                    </span>
                  )}
                  {h.fire_safety_group && (
                    <span style={{ fontSize: '0.72rem', backgroundColor: '#fef2f2', color: '#991b1b', padding: '2px 8px', borderRadius: '4px', border: '1px solid #fecaca', fontWeight: '600' }}>
                      🔥 {h.fire_safety_group}
                    </span>
                  )}
                  {h.is_away_household && (
                    <span
                      title={h.away_note ? `Ghi chú: ${h.away_note}` : 'Hộ có nhà tại địa phương nhưng cả nhà đi làm ăn xa (vắng mặt)'}
                      style={{ fontSize: '0.72rem', backgroundColor: '#faf5ff', color: '#7c3aed', padding: '2px 8px', borderRadius: '4px', border: '1px solid #d8b4fe', fontWeight: '700' }}
                    >
                      ✈️ Cả nhà đi làm ăn xa{h.away_note ? ` (${h.away_note})` : ''}
                    </span>
                  )}
                  {(() => {
                    const effIncome = getEffectiveIncomeLevel(h);
                    // Tránh lặp nhãn với Hộ nghèo / Cận nghèo đã hiện ở card-footer, trừ khi có thu nhập ước tính
                    const showLevelBadge = effIncome && !(effIncome === 'poor' && h.policy_type === 'poor') && !(effIncome === 'near_poor' && h.policy_type === 'near_poor');
                    const meta = effIncome ? INCOME_LEVEL_MAP[effIncome] : null;
                    const giftCount = getGiftCountInYear(h, currentGiftYear);
                    return (
                      <>
                        {showLevelBadge && meta && (
                          <span
                            title={meta.hint}
                            style={{
                              fontSize: '0.72rem',
                              backgroundColor: meta.bg,
                              color: meta.color,
                              padding: '2px 8px',
                              borderRadius: '4px',
                              border: `1px solid ${meta.border}`,
                              fontWeight: '600'
                            }}
                          >
                            💰 {meta.label}
                          </span>
                        )}
                        {h.estimated_income && h.estimated_income > 0 ? (
                          <span
                            title="Thu nhập bình quân ước tính (VNĐ/người/tháng)"
                            style={{
                              fontSize: '0.72rem',
                              backgroundColor: '#f8fafc',
                              color: '#334155',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              border: '1px solid #cbd5e1',
                              fontWeight: '600'
                            }}
                          >
                            ≈ {formatIncomeVND(h.estimated_income)}
                          </span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => handleOpenGiftModal(h)}
                          title={`Xem hoặc ghi nhận lượt nhận quà năm ${currentGiftYear}`}
                          style={{
                            fontSize: '0.72rem',
                            backgroundColor: giftCount > 0 ? '#fffbeb' : '#f8fafc',
                            color: giftCount > 0 ? '#b45309' : '#64748b',
                            padding: '2px 8px',
                            borderRadius: '4px',
                            border: giftCount > 0 ? '1px solid #fcd34d' : '1px dashed #cbd5e1',
                            fontWeight: '600',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          <Gift size={12} />
                          {giftCount > 0
                            ? `Quà ${currentGiftYear}: ${giftCount} lần`
                            : (isGuest ? `Quà ${currentGiftYear}: 0 lần` : `+ Quà ${currentGiftYear}`)}
                        </button>
                      </>
                    );
                  })()}
                </div>
              </div>

              <div className="card-footer">
                 <span className={`type-tag ${h.policy_type === 'poor' ? 'danger' : h.policy_type === 'near_poor' ? 'warning' : h.policy_type === 'policy_family' ? 'info' : h.policy_type === 'martyr_family' ? 'martyr' : ''}`}>
                   {getPolicyLabel(h.policy_type)}
                 </span>
                 <button className="btn-detail" onClick={() => setViewingMembersHousehold(h)}>
                   Chi tiết <ChevronRight size={14} />
                 </button>
              </div>
            </div>
          );
        })}
        {filteredHouseholds.length === 0 && (
          <div className="empty-grid-placeholder">Không tìm thấy hộ dân nào trùng khớp.</div>
        )}
      </div>

      {/* Pagination Controls */}
      {filteredHouseholds.length > 0 && (
        <div className="pagination-container">
          <div className="pagination-info">
            Hiển thị <strong>{formatNumber(Math.min(filteredHouseholds.length, (currentPage - 1) * pageSize + 1))}-{formatNumber(Math.min(filteredHouseholds.length, currentPage * pageSize))}</strong> trong số <strong>{formatNumber(filteredHouseholds.length)}</strong> hộ dân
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
          <div className="modal-content">
            <div className="modal-header">
              <h2>{editingHousehold ? 'Chỉnh sửa hộ dân' : 'Thêm hộ dân mới'}</h2>
              <button className="close-btn" onClick={() => setIsFormOpen(false)}><X size={24} /></button>
            </div>
            <form onSubmit={handleSubmit} className="modal-form">
              <div className="form-group">
                <label>Số sổ hộ khẩu / Mã định danh hộ *</label>
                <input 
                  type="text" 
                  value={householdNumber} 
                  onChange={(e) => setHouseholdNumber(e.target.value)} 
                  placeholder="Ví dụ: HK-12345" 
                  required
                />
              </div>

              <div className="form-group">
                <label>Địa chỉ nhà *</label>
                <input 
                  type="text" 
                  value={address} 
                  onChange={(e) => setAddress(e.target.value)} 
                  placeholder="Ví dụ: Số 08, Ngõ 13, Đường số 21" 
                  required
                />
              </div>

              <div className="form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <label style={{ margin: 0 }}>Địa chỉ hành chính mặc định (nối sau địa chỉ nhà)</label>
                  {adminAddress !== DEFAULT_ADMIN_ADDRESS && (
                    <button
                      type="button"
                      onClick={() => setAdminAddress(DEFAULT_ADMIN_ADDRESS)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: '#0284c7',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      ↺ Đặt lại mặc định
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={adminAddress}
                  onChange={(e) => setAdminAddress(e.target.value)}
                  placeholder={DEFAULT_ADMIN_ADDRESS}
                />
                {combineFullAddress(address, adminAddress) && (
                  <div style={{
                    marginTop: '6px',
                    padding: '6px 10px',
                    borderRadius: '7px',
                    background: '#f0f9ff',
                    border: '1px solid #bae6fd',
                    fontSize: '0.76rem',
                    color: '#0369a1',
                    lineHeight: 1.4,
                  }}>
                    <strong>Địa chỉ đầy đủ khi lưu:</strong> {combineFullAddress(address, adminAddress)}
                  </div>
                )}
              </div>

              {/* Tiện ích nhập nhanh tọa độ từ link Zalo/Google Maps hoặc GPS */}
              <div style={{
                background: '#f8fafc',
                border: '1px dashed #cbd5e1',
                borderRadius: '8px',
                padding: '8px 12px',
                marginBottom: '10px'
              }}>
                <div style={{ fontSize: '0.76rem', fontWeight: '700', color: '#334155', marginBottom: '6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '4px' }}>
                  <span>📍 Nhập nhanh từ Zalo / Google Maps hoặc GPS:</span>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    {(lat || lng) && (
                      <button
                        type="button"
                        onClick={() => {
                          setLat('');
                          setLng('');
                          setQuickCoordInput('');
                          showToast('Đã xóa tọa độ (gỡ ghim khỏi bản đồ)!', 'info');
                        }}
                        style={{
                          border: '1px solid #fca5a5',
                          background: '#fef2f2',
                          color: '#dc2626',
                          borderRadius: '6px',
                          padding: '2px 8px',
                          fontSize: '0.72rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '3px'
                        }}
                        title="Xóa tọa độ để gỡ hộ này khỏi bản đồ"
                      >
                        <span>🗑️ Xóa tọa độ</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleGetGpsInHouseholdModal}
                      style={{
                        border: '1px solid #2563eb',
                        background: '#eff6ff',
                        color: '#2563eb',
                        borderRadius: '6px',
                        padding: '2px 8px',
                        fontSize: '0.72rem',
                        fontWeight: '700',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                      title="Lấy tọa độ GPS thực tế của bạn ngay bây giờ"
                    >
                      <span>🛰️ Lấy GPS hiện tại</span>
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  placeholder="Dán link Zalo, Google Maps hoặc tọa độ (ví dụ: 19.742351, 105.923412)..."
                  value={quickCoordInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setQuickCoordInput(val);
                    const parsed = parseCoordinatesFromText(val);
                    if (parsed) {
                      setLat(parsed.lat.toFixed(6));
                      setLng(parsed.lng.toFixed(6));
                      showToast('Đã trích xuất và điền tọa độ thành công!', 'success');
                    }
                  }}
                  style={{
                    width: '100%',
                    padding: '6px 10px',
                    fontSize: '0.78rem',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Vĩ độ (Latitude)</label>
                  <input 
                    type="number" 
                    step="0.000001" 
                    value={lat} 
                    onChange={(e) => setLat(e.target.value)} 
                  />
                </div>
                <div className="form-group">
                  <label>Kinh độ (Longitude)</label>
                  <input 
                    type="number" 
                    step="0.000001" 
                    value={lng} 
                    onChange={(e) => setLng(e.target.value)} 
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Tổ tự quản liên kết</label>
                  <select 
                    value={selfManagementGroup} 
                    onChange={(e) => setSelfManagementGroup(e.target.value)} 
                  >
                    <option value="">-- Chọn Cụm/Tổ tự quản --</option>
                    {groups.map(g => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label>Tổ liên gia an toàn PCCC</label>
                  <input 
                    type="text" 
                    value={fireSafetyGroup} 
                    onChange={(e) => setFireSafetyGroup(e.target.value)} 
                    placeholder="Ví dụ: Tổ liên gia số 2" 
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Phân loại diện chính sách</label>
                <select
                  value={policyType}
                  onChange={(e: any) => {
                    const nextVal = e.target.value;
                    setPolicyType(nextVal);
                    if (nextVal === 'poor') setIncomeLevel('poor');
                    else if (nextVal === 'near_poor') setIncomeLevel('near_poor');
                  }}
                >
                  <option value="none">Bình thường</option>
                  <option value="poor">Hộ nghèo</option>
                  <option value="near_poor">Hộ cận nghèo</option>
                  <option value="policy_family">Gia đình chính sách</option>
                  <option value="martyr_family">Người có công/ Thân nhân liệt sỹ</option>
                </select>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Phân loại mức thu nhập (nội bộ TDP)</label>
                  <select
                    value={incomeLevel}
                    onChange={(e) => setIncomeLevel(e.target.value as IncomeLevel | '')}
                  >
                    <option value="">-- Chưa phân loại --</option>
                    {INCOME_LEVELS.map(lvl => (
                      <option key={lvl.value} value={lvl.value}>{lvl.label}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label>Thu nhập ước tính (đ/người/tháng - tùy chọn)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={estimatedIncome}
                    onChange={(e) => setEstimatedIncome(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="VD: 5000000 (không bắt buộc)"
                  />
                  {estimatedIncome && parseInt(estimatedIncome, 10) > 0 && (
                    <div style={{ fontSize: '0.75rem', color: '#047857', marginTop: '4px', fontWeight: '600' }}>
                      ≈ {formatIncomeVND(parseInt(estimatedIncome, 10))}
                    </div>
                  )}
                </div>
              </div>

              {/* Trạng thái hộ có nhà tại địa phương nhưng cả nhà đi làm ăn xa */}
              <div style={{
                backgroundColor: isAwayHousehold ? '#faf5ff' : '#f8fafc',
                border: isAwayHousehold ? '1.5px solid #d8b4fe' : '1px solid #e2e8f0',
                borderRadius: '10px',
                padding: '12px 14px',
                marginBottom: '12px'
              }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: '700', fontSize: '0.88rem', color: isAwayHousehold ? '#7c3aed' : '#334155', margin: 0 }}>
                  <input
                    type="checkbox"
                    checked={isAwayHousehold}
                    onChange={(e) => setIsAwayHousehold(e.target.checked)}
                    style={{ width: '16px', height: '16px', accentColor: '#7c3aed', cursor: 'pointer' }}
                  />
                  ✈️ Có nhà tại địa phương nhưng cả nhà đi làm ăn xa (vắng mặt)
                </label>

                {isAwayHousehold && (
                  <div style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <input
                      type="text"
                      value={awayNote}
                      onChange={(e) => setAwayNote(e.target.value)}
                      placeholder="Ghi chú nơi đi / liên hệ (VD: Làm ở Hà Nội, khóa cửa, SĐT...)"
                      style={{ width: '100%' }}
                    />
                    {editingHousehold && !editingHousehold.is_away_household && (
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', color: '#6b21a8', cursor: 'pointer', margin: 0 }}>
                        <input
                          type="checkbox"
                          checked={syncMembersAway}
                          onChange={(e) => setSyncMembersAway(e.target.checked)}
                          style={{ width: '14px', height: '14px', accentColor: '#7c3aed' }}
                        />
                        Tự động chuyển các thành viên đang thường trú sang Tạm vắng (cập nhật số vắng mặt)
                      </label>
                    )}
                  </div>
                )}

                {!isAwayHousehold && editingHousehold?.is_away_household && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', color: '#15803d', cursor: 'pointer', marginTop: '8px', marginBottom: 0 }}>
                    <input
                      type="checkbox"
                      checked={syncMembersAway}
                      onChange={(e) => setSyncMembersAway(e.target.checked)}
                      style={{ width: '14px', height: '14px', accentColor: '#16a34a' }}
                    />
                    Tự động chuyển các thành viên tạm vắng trở lại Thường trú
                  </label>
                )}
              </div>

              {/* Phần nhập thông tin liệt sỹ – chỉ hiện khi chọn Gia đình liệt sỹ 27/07 */}
              {policyType === 'martyr_family' && (
                <div style={{
                  backgroundColor: '#faf5ff',
                  border: '1.5px solid #e9d5ff',
                  borderRadius: '10px',
                  padding: '16px',
                  marginBottom: '8px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                    <span style={{ fontSize: '1.1rem' }}>🎖️</span>
                    <span style={{ fontWeight: '700', fontSize: '0.92rem', color: '#7c3aed' }}>Thông tin Người có công/ Thân nhân liệt sỹ</span>
                  </div>

                  <div className="form-row">
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label>Họ và tên liệt sỹ</label>
                      <input
                        type="text"
                        value={martyrName}
                        onChange={(e) => setMartyrName(e.target.value)}
                        placeholder="Ví dụ: Nguyễn Kim Tuyến"
                      />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label>Loại đối tượng</label>
                      <input
                        type="text"
                        value={martyrObjectType}
                        onChange={(e) => setMartyrObjectType(e.target.value)}
                        placeholder="Ví dụ: Con liệt sỹ, Vợ liệt sỹ..."
                      />
                    </div>
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>Mối quan hệ của người nhận với liệt sỹ</label>
                    <input
                      type="text"
                      value={martyrRelation}
                      onChange={(e) => setMartyrRelation(e.target.value)}
                      placeholder="Ví dụ: Con gái, Vợ, Bố..."
                    />
                  </div>

                  <div style={{ borderTop: '1px dashed #d8b4fe', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: '700', color: '#9333ea', marginBottom: '-4px' }}>💳 Thông tin tài khoản ngân hàng</div>
                    <div className="form-row">
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label>Số tài khoản</label>
                        <input
                          type="text"
                          value={bankAccountNumber}
                          onChange={(e) => setBankAccountNumber(e.target.value)}
                          placeholder="Ví dụ: 0123456789012"
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label>Tên Ngân hàng</label>
                        <input
                          type="text"
                          value={bankName}
                          onChange={(e) => setBankName(e.target.value)}
                          placeholder="Ví dụ: Agribank, Vietcombank..."
                        />
                      </div>
                    </div>
                    <div className="form-row">
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label>Họ tên người đứng tên tài khoản</label>
                        <input
                          type="text"
                          value={bankAccountHolder}
                          onChange={(e) => setBankAccountHolder(e.target.value)}
                          placeholder="Tên người đứng tên TK"
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label>Số CCCD người đứng tên TK</label>
                        <input
                          type="text"
                          value={bankAccountHolderCccd}
                          onChange={(e) => setBankAccountHolderCccd(e.target.value)}
                          placeholder="Ví dụ: 038065001234"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {!editingHousehold && (
                <div className="form-group" style={{ backgroundColor: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px solid var(--border)', marginBottom: '16px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 'bold' }}>
                    <input 
                      type="checkbox" 
                      checked={createNewHead} 
                      onChange={(e) => {
                        setCreateNewHead(e.target.checked);
                        if (e.target.checked) setHeadId('');
                      }} 
                    />
                    Tạo nhanh nhân khẩu chủ hộ mới
                  </label>
                  
                  {createNewHead && (
                    <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label>Họ và tên chủ hộ *</label>
                        <input 
                          type="text" 
                          value={newHeadName} 
                          onChange={(e) => setNewHeadName(e.target.value)} 
                          placeholder="Ví dụ: Nguyễn Kim Tuyến"
                        />
                      </div>
                      
                      <div className="form-row" style={{ display: 'flex', gap: '12px', margin: 0 }}>
                        <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                          <label>Giới tính *</label>
                          <select value={newHeadGender} onChange={(e: any) => setNewHeadGender(e.target.value)}>
                            <option value="male">Nam</option>
                            <option value="female">Nữ</option>
                            <option value="other">Khác</option>
                          </select>
                        </div>
                        <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                          <label>Ngày sinh *</label>
                          <input 
                            type="text" 
                            value={newHeadDob} 
                            onChange={(e) => setNewHeadDob(autoFormatDateInput(e.target.value))} 
                            placeholder="Ví dụ: 02/01/1940"
                            maxLength={10}
                          />
                        </div>
                      </div>

                      <div className="form-row" style={{ display: 'flex', gap: '12px', margin: 0 }}>
                        <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                          <label>Số CCCD / Định danh</label>
                          <input 
                            type="text" 
                            value={newHeadCccd} 
                            onChange={(e) => {
                              const val = e.target.value;
                              setNewHeadCccd(val);
                              const autoCode = resolveUniqueHouseholdCodeFromCccd(val, households);
                              if (autoCode) setHouseholdNumber(autoCode);
                            }} 
                            placeholder="Số CCCD"
                          />
                        </div>
                        <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                          <label>Ngày cấp CCCD</label>
                          <input 
                            type="text" 
                            value={newHeadCccdIssueDate} 
                            onChange={(e) => setNewHeadCccdIssueDate(autoFormatDateInput(e.target.value))} 
                            placeholder="Ví dụ: 10/05/2021"
                            maxLength={10}
                          />
                        </div>
                      </div>

                      <div className="form-row" style={{ display: 'flex', gap: '12px', margin: 0 }}>
                        <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                          <label>Số điện thoại</label>
                          <input 
                            type="text" 
                            value={newHeadPhone} 
                            onChange={(e) => setNewHeadPhone(e.target.value)} 
                            placeholder="Số điện thoại"
                          />
                        </div>
                        <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                          <label>Nghề nghiệp chủ hộ</label>
                          <input 
                            type="text" 
                            value={newHeadOccupation} 
                            onChange={(e) => setNewHeadOccupation(e.target.value)} 
                            placeholder="Ví dụ: Kinh doanh, Ngư dân..."
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {(!createNewHead || editingHousehold) && (
                <div className="form-group">
                  <label>Chủ hộ (Chọn từ nhân khẩu có sẵn trong hộ)</label>
                  <select value={headId} onChange={(e) => {
                    const nextHeadId = e.target.value;
                    setHeadId(nextHeadId);
                    if (nextHeadId) {
                      const picked = residents.find(r => r.id === nextHeadId);
                      const autoCode = resolveUniqueHouseholdCodeFromCccd(picked?.cccd, households, editingHousehold?.id);
                      if (autoCode && autoCode !== householdNumber) {
                        setHouseholdNumber(autoCode);
                        if (editingHousehold && nextHeadId !== editingHousehold.head_of_household_id) {
                          showToast(`Đã tự cập nhật số hộ khẩu theo CCCD Chủ hộ mới: ${autoCode}`, 'info');
                        }
                      }
                    }
                  }}>
                    <option value="">-- Chưa chọn / Chưa lập nhân khẩu --</option>
                    {(editingHousehold 
                      ? residents.filter(r => r.household_id === editingHousehold.id) 
                      : residents
                    ).map(r => (
                      <option key={r.id} value={r.id}>
                        {r.full_name} ({r.relationship_with_head || 'Thành viên'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="form-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setIsFormOpen(false)}>Hủy bỏ</button>
                <button type="submit" className="btn btn-primary">Lưu thông tin</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Members Modal */}
      {viewingMembersHousehold && (
        <div className="modal-overlay">
          <div className="modal-content large">
            <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2>Thành viên hộ: {getHeadName(viewingMembersHousehold)}</h2>
                <p style={{fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '4px'}}>
                  Địa chỉ: {viewingMembersHousehold.address} | Mã sổ: {viewingMembersHousehold.household_number}
                  {viewingMembersHousehold.self_management_group && ` | 👥 ${viewingMembersHousehold.self_management_group}`}
                  {viewingMembersHousehold.fire_safety_group && ` | 🔥 ${viewingMembersHousehold.fire_safety_group}`}
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                {!isGuest && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => handleOpenAddMember(viewingMembersHousehold)}
                    style={{ padding: '6px 12px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px', height: 'fit-content' }}
                  >
                    <Plus size={15} /> Thêm nhân khẩu
                  </button>
                )}
                <button className="close-btn" onClick={() => setViewingMembersHousehold(null)}><X size={24} /></button>
              </div>
            </div>
            
            <div className="members-modal-body">
              <table className="modal-table">
                <thead>
                  <tr>
                    <th>Họ và tên</th>
                    <th>Quan hệ chủ hộ</th>
                    {canViewSensitivePII && <th>Ngày sinh</th>}
                    {canViewSensitivePII && <th>CCCD</th>}
                    {canViewSensitivePII && <th>Số điện thoại</th>}
                    <th>Nghề nghiệp</th>
                    <th>Trạng thái</th>
                    {!isGuest && <th>Biến động hộ</th>}
                  </tr>
                </thead>
                <tbody>
                  {getHouseholdMembers(viewingMembersHousehold.id).map(member => {
                    const isDeceased = member.status === 'deceased';
                    return (
                      <tr key={member.id} style={isDeceased ? { opacity: 0.65, backgroundColor: '#f8fafc' } : {}}>
                        <td style={{fontWeight: '600', color: isDeceased ? '#64748b' : '#0f172a', textDecoration: isDeceased ? 'line-through' : 'none'}}>
                          {member.full_name} {isDeceased && <span style={{ fontSize: '0.78rem', color: '#94a3b8', fontStyle: 'italic', fontWeight: 'normal', textDecoration: 'none', display: 'inline-block', marginLeft: '6px' }}>🕯️ (Đã mất)</span>}
                        </td>
                        <td>
                          {member.is_head ? (
                            <span className="relation-badge head">Chủ hộ</span>
                          ) : isDeceased ? (
                            <span style={{ color: '#cbd5e1', fontStyle: 'italic', fontSize: '0.85rem' }}>—</span>
                          ) : isGuest ? (
                            <span style={{ color: '#475569', fontSize: '0.9rem' }}>{member.relationship_with_head || 'Thành viên'}</span>
                          ) : (
                            <select
                              className="relation-select"
                              value={member.relationship_with_head || 'Thành viên'}
                              onChange={(e) => handleUpdateRelationship(member, e.target.value)}
                              title="Thay đổi mối quan hệ với chủ hộ"
                            >
                              {RELATIONSHIP_OPTIONS.filter(o => o !== 'Chủ hộ').map(opt => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          )}
                        </td>

                        {canViewSensitivePII && (
                          <td style={{ color: '#475569' }}>{formatToDisplayDate(member.dob)}</td>
                        )}
                        {canViewSensitivePII && (
                          <td>
                            <code style={{ fontFamily: 'monospace', fontSize: '0.88rem', color: '#334155' }}>{member.cccd || '—'}</code>
                            {member.cccd_issue_date && (
                              <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>
                                Cấp: {formatToDisplayDate(member.cccd_issue_date)}
                              </div>
                            )}
                          </td>
                        )}
                        {canViewSensitivePII && (
                          <td style={{ color: '#475569' }}>{member.phone || '—'}</td>
                        )}
                        <td style={{ color: '#475569' }}>{member.occupation || 'Tự do'}</td>
                        <td>
                          <span className={`status-tag ${member.status}`}>
                            {member.status === 'resident' ? 'Thường trú' : member.status === 'temporary_resident' ? 'Tạm trú' : member.status === 'temporary_absent' ? 'Tạm vắng' : member.status === 'stay' ? 'Lưu trú' : 'Đã mất'}
                          </span>
                        </td>
                        {!isGuest && (
                          <td>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button 
                                className="action-btn-sm edit" 
                                onClick={() => handleOpenEditMember(member)}
                                title="Sửa thông tin nhân khẩu"
                                style={{ backgroundColor: '#fff7ed', color: '#c2410c', borderColor: '#fdba74' }}
                              >
                                Sửa
                              </button>
                              {!member.is_head && !isDeceased && (
                                <button 
                                  className="action-btn-sm head" 
                                  onClick={() => handleSetNewHead(member)}
                                  title="Đặt làm chủ hộ mới"
                                  style={{ backgroundColor: '#eff6ff', color: '#1d4ed8', borderColor: '#bfdbfe' }}
                                >
                                  Đặt chủ hộ
                                </button>
                              )}
                              <button 
                                className="action-btn-sm transfer" 
                                onClick={() => {
                                  setTransferringMember(member);
                                  setTargetHouseholdIdForTransfer('');
                                  setTransferType('internal');
                                  setTransferReason('');
                                  setTransferSearchQuery('');
                                }}
                                title="Chuyển sang hộ gia đình khác"
                              >
                                Chuyển hộ
                              </button>
                              <button 
                                className="action-btn-sm split" 
                                onClick={() => {
                                  setSplittingMember(member);
                                  setNewHkNumberForSplit('');
                                  setNewAddressForSplit('');
                                }}
                                title="Tách ra làm chủ hộ mới"
                              >
                                Tách hộ
                              </button>
                              {!isDeceased && (
                                <button 
                                  className="action-btn-sm deceased" 
                                  onClick={() => setDeceasedConfirmMember(member)}
                                  title="Báo nhân khẩu này đã mất"
                                >
                                  Báo mất
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {getHouseholdMembers(viewingMembersHousehold.id).length === 0 && (
                    <tr>
                      <td colSpan={canViewSensitivePII ? (isGuest ? 7 : 8) : (isGuest ? 4 : 5)} style={{textAlign: 'center', padding: '24px', color: 'var(--text-muted)'}}>
                        Hộ gia đình này hiện chưa khai báo nhân khẩu. Vui lòng thêm nhân khẩu ở tab "Quản lý Nhân khẩu".
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Transfer Member Modal */}
      {transferringMember && (
        <div className="modal-overlay" style={{ zIndex: 1100 }}>
          <div className="modal-content" style={{ maxWidth: '540px' }}>
            <div className="modal-header">
              <h2>Chuyển nhân khẩu sang hộ khác</h2>
              <button className="close-btn" onClick={() => { setTransferringMember(null); setTransferSearchQuery(''); }}><X size={24} /></button>
            </div>
            <div className="modal-form" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ background: '#f1f5f9', padding: '10px 14px', borderRadius: '8px', fontSize: '0.9rem', color: 'var(--text-main)' }}>
                👤 Nhân khẩu cần chuyển: <strong style={{ color: '#1d4ed8' }}>{transferringMember.full_name}</strong>
                {transferringMember.cccd ? ` (CCCD: ${transferringMember.cccd})` : ''}
              </div>

              <div className="form-group">
                <label>Hình thức chuyển *</label>
                <div style={{ display: 'flex', gap: '20px', marginTop: '6px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 'normal', cursor: 'pointer', fontSize: '13px' }}>
                    <input 
                      type="radio" 
                      name="transferType" 
                      checked={transferType === 'internal'} 
                      onChange={() => setTransferType('internal')}
                      style={{ cursor: 'pointer' }}
                    />
                    Trong tổ dân phố
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 'normal', cursor: 'pointer', fontSize: '13px' }}>
                    <input 
                      type="radio" 
                      name="transferType" 
                      checked={transferType === 'external'} 
                      onChange={() => setTransferType('external')}
                      style={{ cursor: 'pointer' }}
                    />
                    Chuyển đi nơi khác (ra ngoài TDP)
                  </label>
                </div>
              </div>
              
              {transferType === 'internal' ? (
                <div className="form-group">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <label style={{ margin: 0, fontWeight: '700', fontSize: '13px' }}>
                      Chọn hộ gia đình chuyển đến *
                    </label>
                    <span style={{ fontSize: '11.5px', color: '#64748b' }}>
                      {transferSearchQuery ? `Khớp: ${filteredTargetHouseholds.length} hộ` : `Tổng: ${targetHouseholdsList.length} hộ`}
                    </span>
                  </div>

                  {/* Ô tìm kiếm thông minh */}
                  <div style={{ position: 'relative', marginBottom: '8px' }}>
                    <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                    <input 
                      type="text"
                      value={transferSearchQuery}
                      onChange={(e) => setTransferSearchQuery(e.target.value)}
                      placeholder="Gõ tên chủ hộ, năm sinh, 4 số cuối CCCD, số nhà, số sổ..."
                      style={{
                        width: '100%',
                        padding: '9px 30px 9px 34px',
                        borderRadius: '6px',
                        border: '1.5px solid #cbd5e1',
                        fontSize: '12.5px',
                        boxSizing: 'border-box',
                        background: '#f8fafc',
                        outline: 'none',
                        transition: 'border-color 0.2s'
                      }}
                      onFocus={(e) => { e.currentTarget.style.borderColor = '#2563eb'; e.currentTarget.style.background = '#ffffff'; }}
                      onBlur={(e) => { e.currentTarget.style.borderColor = '#cbd5e1'; }}
                    />
                    {transferSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setTransferSearchQuery('')}
                        style={{
                          position: 'absolute',
                          right: '8px',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'none',
                          border: 'none',
                          color: '#94a3b8',
                          cursor: 'pointer',
                          fontSize: '13px',
                          padding: '2px 4px'
                        }}
                        title="Xóa tìm kiếm"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  {/* Danh sách gợi ý hiển thị trực tiếp (Không cần bấm mở dropdown) */}
                  <div 
                    style={{
                      border: '1.5px solid #cbd5e1',
                      borderRadius: '8px',
                      backgroundColor: '#ffffff',
                      maxHeight: '220px',
                      overflowY: 'auto',
                      boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.03)'
                    }}
                  >
                    {filteredTargetHouseholds.length === 0 ? (
                      <div style={{ padding: '16px', textAlign: 'center', color: '#94a3b8', fontSize: '12.5px' }}>
                        {transferSearchQuery ? `❌ Không tìm thấy hộ nào khớp với "${transferSearchQuery}"` : 'Chưa có dữ liệu hộ gia đình'}
                      </div>
                    ) : (
                      filteredTargetHouseholds.slice(0, 100).map((h) => {
                        const isSelected = targetHouseholdIdForTransfer === h.id;
                        return (
                          <div
                            key={h.id}
                            onClick={() => setTargetHouseholdIdForTransfer(h.id)}
                            style={{
                              padding: '10px 12px',
                              cursor: 'pointer',
                              borderBottom: '1px solid #f1f5f9',
                              backgroundColor: isSelected ? '#ecfdf5' : 'transparent',
                              borderLeft: isSelected ? '4px solid #10b981' : '4px solid transparent',
                              transition: 'all 0.15s ease'
                            }}
                            onMouseEnter={(e) => {
                              if (!isSelected) e.currentTarget.style.backgroundColor = '#f8fafc';
                            }}
                            onMouseLeave={(e) => {
                              if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div style={{ fontWeight: '700', fontSize: '13px', color: isSelected ? '#047857' : '#1e293b' }}>
                                {isSelected ? '✅ ' : '👤 '}{h.headName.toUpperCase()}
                                {h.headBirthYear && (
                                  <span style={{ fontWeight: '600', color: '#64748b', fontSize: '12px', marginLeft: '6px' }}>
                                    (SN: {h.headBirthYear})
                                  </span>
                                )}
                                {h.cccdLast4 && (
                                  <span style={{ fontWeight: '500', color: '#0284c7', fontSize: '12px', marginLeft: '6px' }}>
                                    CCCD: ...{h.cccdLast4}
                                  </span>
                                )}
                              </div>
                              {isSelected && (
                                <span style={{ fontSize: '11px', fontWeight: '700', color: '#059669', background: '#d1fae5', padding: '2px 8px', borderRadius: '10px' }}>
                                  Đã chọn
                                </span>
                              )}
                            </div>
                            <div style={{ display: 'flex', gap: '10px', fontSize: '11.5px', color: '#64748b', marginTop: '3px', flexWrap: 'wrap' }}>
                              <span>📜 Sổ: <strong style={{ color: '#334155' }}>{h.household_number}</strong></span>
                              <span>📍 {h.address}</span>
                              <span>👥 {h.memberCount} nhân khẩu</span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                  {filteredTargetHouseholds.length > 100 && (
                    <div style={{ fontSize: '11px', color: '#94a3b8', textAlign: 'center', marginTop: '4px' }}>
                      * Hiển thị trước 100/{filteredTargetHouseholds.length} hộ. Gõ thêm từ khóa để tìm chính xác hơn.
                    </div>
                  )}

                  {/* Thẻ xác nhận thông tin hộ đã chọn */}
                  {selectedTargetHousehold && (
                    <div style={{
                      marginTop: '10px',
                      background: 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)',
                      border: '1.5px solid #86efac',
                      borderRadius: '8px',
                      padding: '10px 12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                      fontSize: '12px',
                      color: '#166534'
                    }}>
                      <div style={{ fontWeight: '800', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>🏡 Thông tin hộ nhận:</span> 
                        <span style={{ color: '#15803d' }}>{selectedTargetHousehold.headName}</span>
                        {selectedTargetHousehold.headBirthYear && (
                          <span style={{ fontSize: '12px', fontWeight: '600', color: '#047857' }}>(Sinh năm: {selectedTargetHousehold.headBirthYear})</span>
                        )}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px', color: '#374151', fontSize: '12px', marginTop: '3px' }}>
                        <div><strong>Số sổ hộ:</strong> {selectedTargetHousehold.household_number}</div>
                        <div><strong>CCCD chủ hộ:</strong> {selectedTargetHousehold.headCccd || 'Chưa có'}</div>
                        <div><strong>Địa chỉ:</strong> {selectedTargetHousehold.address}</div>
                        <div><strong>Quy mô hộ:</strong> {selectedTargetHousehold.memberCount} nhân khẩu</div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="form-group">
                  <label>Lý do / Địa điểm chuyển đi *</label>
                  <input 
                    type="text" 
                    value={transferReason} 
                    onChange={(e) => setTransferReason(e.target.value)}
                    placeholder="Ví dụ: đi lấy chồng ở hà nội, đi nước ngoài..."
                    required
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid var(--border)',
                      fontSize: '13px',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>
              )}

              <div className="form-actions" style={{ marginTop: '10px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => { setTransferringMember(null); setTransferSearchQuery(''); }}>Hủy</button>
                <button 
                  type="button" 
                  className="btn btn-primary" 
                  onClick={handleTransferHousehold}
                  disabled={transferType === 'internal' ? !targetHouseholdIdForTransfer : !transferReason.trim()}
                >
                  Xác nhận chuyển
                </button>
              </div>
            </div>
          </div>
        </div>
      )}


      {/* Split Member Modal */}
      {splittingMember && (
        <div className="modal-overlay" style={{ zIndex: 1100 }}>
          <div className="modal-content" style={{ maxWidth: '450px' }}>
            <div className="modal-header">
              <h2>Tách hộ khẩu mới</h2>
              <button className="close-btn" onClick={() => setSplittingMember(null)}><X size={24} /></button>
            </div>
            <div className="modal-form" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <p style={{ margin: 0, fontSize: '0.95rem', color: 'var(--text-main)' }}>
                Tách nhân khẩu <strong>{splittingMember.full_name}</strong> ra làm chủ hộ cho một hộ gia đình mới:
              </p>
              
              <div className="form-group">
                <label>Số sổ hộ khẩu mới *</label>
                <input 
                  type="text" 
                  value={newHkNumberForSplit} 
                  onChange={(e) => setNewHkNumberForSplit(e.target.value)}
                  placeholder="Ví dụ: HK-9988"
                  required
                />
              </div>

              <div className="form-group">
                <label>Địa chỉ nhà mới *</label>
                <input 
                  type="text" 
                  value={newAddressForSplit} 
                  onChange={(e) => setNewAddressForSplit(e.target.value)}
                  placeholder="Ví dụ: Số 12, Ngõ 3 TDP Quảng Giao"
                  required
                />
              </div>

              <div className="form-actions" style={{ marginTop: '10px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setSplittingMember(null)}>Hủy</button>
                <button 
                  type="button" 
                  className="btn btn-primary" 
                  onClick={handleSplitHousehold}
                  disabled={!newHkNumberForSplit.trim() || !newAddressForSplit.trim()}
                >
                  Xác nhận tách hộ
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Deceased Confirmation Modal */}
      {deceasedConfirmMember && (
        <div className="modal-overlay" style={{ zIndex: 1200 }}>
          <div className="modal-content" style={{ maxWidth: '450px', borderRadius: '16px', border: '1px solid #bae6fd', boxShadow: '0 10px 25px -5px rgba(3, 105, 161, 0.1), 0 8px 10px -6px rgba(3, 105, 161, 0.05)' }}>
            <div className="modal-header" style={{ backgroundColor: '#e0f2fe', borderBottom: '1px solid #bae6fd', padding: '16px 24px', borderTopLeftRadius: '15px', borderTopRightRadius: '15px' }}>
              <h2 style={{ color: '#0369a1', margin: 0, fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                🕯️ Xác nhận báo mất
              </h2>
              <button className="close-btn" style={{ color: '#0369a1' }} onClick={() => setDeceasedConfirmMember(null)}><X size={24} /></button>
            </div>
            
            <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <p style={{ margin: 0, fontSize: '0.95rem', color: '#334155', lineHeight: '1.6' }}>
                Bạn có chắc chắn muốn xác nhận nhân khẩu <strong>{deceasedConfirmMember.full_name}</strong> đã mất? 
                <br /><br />
                <span style={{ color: '#dc2626', fontWeight: '500' }}>Lưu ý:</span> Hệ thống sẽ tự động cập nhật trạng thái cư trú của họ thành <strong>"Đã mất"</strong> và gỡ vai trò chủ hộ nếu có.
              </p>
              
              <div style={{ margin: 0, border: 'none', padding: 0, display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                <button 
                  type="button" 
                  className="btn btn-secondary" 
                  onClick={() => setDeceasedConfirmMember(null)}
                  style={{ minHeight: '40px', padding: '0 20px', borderRadius: '8px', fontWeight: '600' }}
                >
                  Hủy bỏ
                </button>
                <button 
                  type="button" 
                  className="btn btn-primary" 
                  onClick={() => {
                    executeReportDeceased(deceasedConfirmMember);
                    setDeceasedConfirmMember(null);
                  }}
                  style={{ backgroundColor: '#0284c7', borderColor: '#0284c7', color: 'white', minHeight: '40px', padding: '0 20px', borderRadius: '8px', fontWeight: '600' }}
                  onMouseOver={(e) => e.currentTarget.style.backgroundColor = '#0369a1'}
                  onMouseOut={(e) => e.currentTarget.style.backgroundColor = '#0284c7'}
                >
                  Xác nhận
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Suggested New Head Modal */}
      {suggestedNewHead && (
        <div className="modal-overlay" style={{ zIndex: 1200 }}>
          <div className="modal-content" style={{ maxWidth: '450px', borderRadius: '16px', border: '1px solid #bbf7d0', boxShadow: '0 10px 25px -5px rgba(22, 101, 52, 0.1)' }}>
            <div className="modal-header" style={{ backgroundColor: '#f0fdf4', borderBottom: '1px solid #bbf7d0', padding: '16px 24px', borderTopLeftRadius: '15px', borderTopRightRadius: '15px' }}>
              <h2 style={{ color: '#166534', margin: 0, fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                🏠 Chọn chủ hộ mới
              </h2>
              <button className="close-btn" style={{ color: '#166534' }} onClick={() => setSuggestedNewHead(null)}><X size={22} /></button>
            </div>
            <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <p style={{ margin: 0, fontSize: '0.95rem', color: '#374151', lineHeight: '1.6' }}>
                Chủ hộ vừa được khai tử. Hệ thống gợi ý đặt <strong>{suggestedNewHead.candidate.full_name}</strong> ({suggestedNewHead.candidate.relationship_with_head}) làm <strong>Chủ hộ mới</strong> của hộ này.
              </p>
              <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b', fontStyle: 'italic' }}>
                Bạn có thể xác nhận ngay hoặc bỏ qua và tự chỉ định chủ hộ sau qua chức năng Sửa hộ gia đình.
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                <button 
                  type="button" 
                  className="btn btn-secondary"
                  onClick={() => setSuggestedNewHead(null)}
                  style={{ minHeight: '40px', padding: '0 20px', borderRadius: '8px', fontWeight: '600' }}
                >
                  Bỏ qua
                </button>
                <button 
                  type="button" 
                  className="btn btn-primary"
                  style={{ backgroundColor: '#16a34a', borderColor: '#16a34a', color: 'white', minHeight: '40px', padding: '0 20px', borderRadius: '8px', fontWeight: '600' }}
                  onMouseOver={(e) => e.currentTarget.style.backgroundColor = '#166534'}
                  onMouseOut={(e) => e.currentTarget.style.backgroundColor = '#16a34a'}
                  onClick={async () => {
                    try {
                      const { household, candidate } = suggestedNewHead;
                      await db.saveHousehold({ ...household, head_of_household_id: candidate.id });
                      await db.saveResident({ ...candidate, is_head: true, relationship_with_head: 'Chủ hộ' });
                      showToast(`Đã đặt ${candidate.full_name} làm Chủ hộ mới!`, 'success');
                      setSuggestedNewHead(null);
                      loadData();
                      window.dispatchEvent(new CustomEvent('db-changed'));
                    } catch {
                      showToast('Lỗi khi cập nhật chủ hộ mới!', 'danger');
                    }
                  }}
                >
                  Xác nhận đặt làm Chủ hộ
                </button>
              </div>
            </div>
          </div>
        </div>
      )}


      {isAddMemberOpen && targetHouseholdForMember && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="modal-header">
              <div>
                <h2>{editingMember ? 'Chỉnh sửa thành viên' : 'Thêm thành viên mới'}</h2>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Hộ gia đình: <strong>{getHeadName(targetHouseholdForMember)}</strong> | Sổ: {targetHouseholdForMember.household_number}
                </p>
              </div>
              <button className="close-btn" onClick={() => { setIsAddMemberOpen(false); setEditingMember(null); }}><X size={24} /></button>
            </div>
            <form onSubmit={handleAddMemberSubmit} className="modal-form">
              <div className="form-group">
                <label>Họ và tên *</label>
                <input 
                  type="text" 
                  value={mFullName} 
                  onChange={(e) => setMFullName(e.target.value)} 
                  placeholder="Ví dụ: Nguyễn Kim Tuyến" 
                  required
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Giới tính *</label>
                  <select value={mGender} onChange={(e: any) => setMGender(e.target.value)} required>
                    <option value="male">Nam</option>
                    <option value="female">Nữ</option>
                    <option value="other">Khác</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Ngày sinh *</label>
                  <input 
                    type="text" 
                    value={mDob} 
                    onChange={(e) => setMDob(autoFormatDateInput(e.target.value))} 
                    placeholder="Ví dụ: 02/01/1940"
                    maxLength={10}
                    required
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Số CCCD / Định danh</label>
                  <input 
                    type="text" 
                    value={mCccd} 
                    onChange={(e) => setMCccd(e.target.value)} 
                    placeholder="Ví dụ: 038065001234"
                  />
                </div>
                <div className="form-group">
                  <label>Ngày cấp CCCD</label>
                  <input 
                    type="text" 
                    value={mCccdIssueDate} 
                    onChange={(e) => setMCccdIssueDate(autoFormatDateInput(e.target.value))} 
                    placeholder="Ví dụ: 10/05/2021"
                    maxLength={10}
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Số điện thoại</label>
                  <input 
                    type="text" 
                    value={mPhone} 
                    onChange={(e) => setMPhone(e.target.value)} 
                    placeholder="Ví dụ: 0912345678"
                  />
                </div>
                <div className="form-group">
                  <label>Nghề nghiệp</label>
                  <input 
                    type="text" 
                    value={mOccupation} 
                    onChange={(e) => setMOccupation(e.target.value)} 
                    placeholder="Ví dụ: Học sinh, Kinh doanh..."
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Quan hệ với chủ hộ *</label>
                  <select value={mRelationship} onChange={(e) => setMRelationship(e.target.value)} required>
                    {RELATIONSHIP_OPTIONS.map(opt => (
                      <option key={opt} value={opt}>{opt === 'Khác' ? 'Quan hệ khác' : opt}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label>Trạng thái cư trú *</label>
                  <select value={mStatus} onChange={(e: any) => setMStatus(e.target.value)} required>
                    <option value="resident">Thường trú</option>
                    <option value="temporary_resident">Tạm trú</option>
                    <option value="temporary_absent">Tạm vắng</option>
                    <option value="stay">Lưu trú (Khách vãng lai)</option>
                    <option value="deceased">Đã mất</option>
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label>Nơi sinh</label>
                <input 
                  type="text" 
                  value={mPob} 
                  onChange={(e) => setMPob(e.target.value)} 
                  placeholder="Ví dụ: Bệnh viện Thanh Hóa"
                />
              </div>

              <div className="form-group">
                <label>Ghi chú</label>
                <textarea 
                  value={mNotes} 
                  onChange={(e) => setMNotes(e.target.value)} 
                  placeholder="Ghi chú thêm thông tin (nếu có)..."
                  rows={2}
                  style={{ width: '100%', padding: '10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', outline: 'none', resize: 'none' }}
                />
              </div>

              <div className="form-actions">
                <button type="button" className="btn btn-secondary" onClick={() => { setIsAddMemberOpen(false); setEditingMember(null); }}>Hủy bỏ</button>
                <button type="submit" className="btn btn-primary">{editingMember ? 'Cập nhật thành viên' : 'Thêm thành viên'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isTransferModalOpen && transferTargetHousehold && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3>Báo chuyển đi cả hộ</h3>
              <button className="close-btn" onClick={() => { setIsTransferModalOpen(false); setTransferTargetHousehold(null); }}><X size={24} /></button>
            </div>
            
            <form onSubmit={(e) => { e.preventDefault(); confirmTransferEntireHousehold(); }}>
              <div style={{ marginBottom: '16px', fontSize: '0.92rem', color: '#475569', lineHeight: '1.6' }}>
                Hộ của ông/bà <strong>{getHeadName(transferTargetHousehold)}</strong> có <strong>{getHouseholdMembers(transferTargetHousehold.id).filter(m => m.status !== 'deceased').length}</strong> nhân khẩu đang thường trú.
              </div>

              <div className="form-group" style={{ marginBottom: '20px' }}>
                <label style={{ fontWeight: '600', marginBottom: '8px', display: 'block' }}>Nhập nơi chuyển đến của hộ gia đình:</label>
                <input 
                  type="text" 
                  value={transferDestination} 
                  onChange={(e) => setTransferDestination(e.target.value)} 
                  placeholder="Ví dụ: Chuyển đi thành phố HCM"
                  required
                  autoFocus
                  style={{
                    width: '100%',
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1.5px solid var(--border)',
                    fontSize: '0.95rem',
                    outline: 'none',
                    transition: 'border-color 0.2s'
                  }}
                />
              </div>

              <div className="form-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => { setIsTransferModalOpen(false); setTransferTargetHousehold(null); }}>Hủy bỏ</button>
                <button type="submit" className="btn btn-primary" style={{ backgroundColor: '#d97706', borderColor: '#d97706', color: 'white' }}>Xác nhận chuyển</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Quản lý lịch sử & số lần nhận quà trong năm */}
      {giftModalHousehold && (() => {
        const yearsList = getGiftYears(giftModalHousehold);
        const yearGifts = giftSelectedYear === 'all'
          ? [...getGiftHistory(giftModalHousehold)].sort((a, b) => (b.date || '').localeCompare(a.date || ''))
          : getGiftsByYear(giftModalHousehold, parseInt(giftSelectedYear, 10));
        const currentYearCount = getGiftCountInYear(giftModalHousehold, currentGiftYear);
        const currentYearTotalVal = getTotalGiftValueInYear(giftModalHousehold, currentGiftYear);

        return (
          <div className="modal-overlay" onClick={() => setGiftModalHousehold(null)}>
            <div
              className="modal-content"
              style={{ maxWidth: '580px', width: '95%' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#b45309', margin: 0, fontSize: '1.1rem' }}>
                  <Gift size={20} /> Lịch sử nhận quà hộ gia đình
                </h2>
                <button className="close-btn" onClick={() => setGiftModalHousehold(null)}><X size={20} /></button>
              </div>

              <div style={{ padding: '16px 20px', maxHeight: '78vh', overflowY: 'auto' }}>
                {/* Tóm tắt hộ & tổng số lần năm hiện tại */}
                <div style={{
                  backgroundColor: '#fffbeb',
                  border: '1px solid #fde68a',
                  borderRadius: '10px',
                  padding: '12px 14px',
                  marginBottom: '16px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px'
                }}>
                  <div>
                    <div style={{ fontWeight: '700', fontSize: '0.96rem', color: '#1e293b' }}>
                      Hộ ông/bà: {getHeadName(giftModalHousehold)}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '2px' }}>
                      Sổ: {giftModalHousehold.household_number} • {giftModalHousehold.address}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '0.78rem', color: '#92400e', fontWeight: '600' }}>Năm {currentGiftYear}</div>
                    <div style={{ fontSize: '1.15rem', fontWeight: '800', color: '#b45309' }}>
                      {currentYearCount} lần nhận quà
                    </div>
                    {currentYearTotalVal > 0 && (
                      <div style={{ fontSize: '0.75rem', color: '#78350f', fontWeight: '600' }}>
                        Tổng giá trị: {formatNumber(currentYearTotalVal)} đ
                      </div>
                    )}
                  </div>
                </div>

                {/* Form ghi nhận nhanh */}
                {!isGuest && (
                  <form
                    onSubmit={handleAddGiftRecord}
                    style={{
                      backgroundColor: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      padding: '14px',
                      marginBottom: '16px'
                    }}
                  >
                    <div style={{ fontWeight: '700', fontSize: '0.88rem', color: '#1e293b', marginBottom: '10px' }}>
                      + Ghi nhận đợt nhận quà mới
                    </div>

                    {/* Gợi ý nhanh các dịp phổ biến */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                      {GIFT_OCCASION_PRESETS.map(preset => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setGiftOccasion(preset)}
                          style={{
                            fontSize: '0.75rem',
                            padding: '3px 9px',
                            borderRadius: '999px',
                            border: giftOccasion === preset ? '1.5px solid #d97706' : '1px solid #cbd5e1',
                            backgroundColor: giftOccasion === preset ? '#fef3c7' : '#fff',
                            color: giftOccasion === preset ? '#92400e' : '#475569',
                            fontWeight: giftOccasion === preset ? '700' : '500',
                            cursor: 'pointer'
                          }}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>

                    <div className="form-row">
                      <div className="form-group" style={{ marginBottom: '10px' }}>
                        <label>Dịp / Tên đợt quà *</label>
                        <input
                          type="text"
                          value={giftOccasion}
                          onChange={(e) => setGiftOccasion(e.target.value)}
                          placeholder="VD: Tết Nguyên Đán, Quà 27/7..."
                          required
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: '10px' }}>
                        <label>Ngày nhận</label>
                        <input
                          type="date"
                          value={giftDate}
                          onChange={(e) => setGiftDate(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div className="form-row">
                      <div className="form-group" style={{ marginBottom: '10px' }}>
                        <label>Nguồn tặng (tùy chọn)</label>
                        <input
                          type="text"
                          value={giftDonor}
                          onChange={(e) => setGiftDonor(e.target.value)}
                          placeholder="VD: UBND Phường, TDP, Mạnh thường quân..."
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: '10px' }}>
                        <label>Giá trị ước tính (VNĐ - tùy chọn)</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={giftValue}
                          onChange={(e) => setGiftValue(e.target.value.replace(/[^\d]/g, ''))}
                          placeholder="VD: 500000"
                        />
                      </div>
                    </div>

                    <div className="form-group" style={{ marginBottom: '12px' }}>
                      <label>Ghi chú quà (tùy chọn)</label>
                      <input
                        type="text"
                        value={giftNote}
                        onChange={(e) => setGiftNote(e.target.value)}
                        placeholder="VD: 10kg gạo + 300.000đ tiền mặt..."
                      />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="submit"
                        disabled={isSavingGift}
                        className="btn btn-primary"
                        style={{ backgroundColor: '#d97706', borderColor: '#d97706', color: '#fff', padding: '7px 16px' }}
                      >
                        {isSavingGift ? 'Đang lưu...' : '+ Ghi nhận nhận quà'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Danh sách lịch sử theo năm */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', gap: '8px' }}>
                  <div style={{ fontWeight: '700', fontSize: '0.88rem', color: '#334155' }}>
                    Danh sách các lần đã nhận ({yearGifts.length})
                  </div>
                  <select
                    value={giftSelectedYear}
                    onChange={(e) => setGiftSelectedYear(e.target.value)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.82rem',
                      fontWeight: '600',
                      color: '#334155',
                      backgroundColor: '#fff'
                    }}
                  >
                    {yearsList.map(y => (
                      <option key={y} value={String(y)}>Năm {y}</option>
                    ))}
                    <option value="all">Tất cả các năm</option>
                  </select>
                </div>

                {yearGifts.length === 0 ? (
                  <div style={{
                    textAlign: 'center',
                    padding: '20px',
                    color: '#64748b',
                    fontSize: '0.85rem',
                    backgroundColor: '#f8fafc',
                    borderRadius: '8px',
                    border: '1px dashed #cbd5e1'
                  }}>
                    Chưa có lượt nhận quà nào {giftSelectedYear === 'all' ? '' : `trong năm ${giftSelectedYear}`}.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {yearGifts.map((item, idx) => (
                      <div
                        key={item.id || idx}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: '10px',
                          padding: '10px 12px',
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                          backgroundColor: '#fff'
                        }}
                      >
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: '700', fontSize: '0.88rem', color: '#1e293b' }}>
                              🎁 {item.occasion}
                            </span>
                            <span style={{ fontSize: '0.75rem', color: '#64748b', backgroundColor: '#f1f5f9', padding: '1px 7px', borderRadius: '4px' }}>
                              {formatToDisplayDate(item.date)}
                            </span>
                            {item.value && item.value > 0 ? (
                              <span style={{ fontSize: '0.75rem', fontWeight: '700', color: '#b45309', backgroundColor: '#fef3c7', padding: '1px 7px', borderRadius: '4px' }}>
                                {formatNumber(item.value)} đ
                              </span>
                            ) : null}
                          </div>
                          {(item.donor || item.note) && (
                            <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: '4px' }}>
                              {item.donor ? <span>Nguồn: <strong>{item.donor}</strong></span> : null}
                              {item.donor && item.note ? ' • ' : ''}
                              {item.note ? <span>{item.note}</span> : null}
                            </div>
                          )}
                        </div>
                        {!isGuest && (
                          <button
                            type="button"
                            disabled={isSavingGift}
                            onClick={() => handleDeleteGiftRecord(item.id)}
                            title="Xóa lượt nhận quà này"
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#dc2626',
                              cursor: 'pointer',
                              padding: '4px',
                              borderRadius: '4px'
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      <style>{`
        .households-page { animation: fadeIn 0.4s ease-out; }
        .household-quick-actions {
          display: flex;
          gap: 4px;
          flex-wrap: nowrap;
          flex-shrink: 0;
        }
        .quick-action-btn {
          height: 28px;
          padding: 0 8px;
          border-radius: 6px;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 0.72rem;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.15s ease-in-out;
          white-space: nowrap;
          border: 1px solid transparent;
        }
        .quick-action-btn:hover {
          transform: translateY(-1px);
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
        }
        .quick-action-btn:active {
          transform: translateY(0);
          box-shadow: none;
        }
        .quick-action-btn.print-btn {
          background-color: #eff6ff;
          color: #1d4ed8;
          border-color: #3b82f6;
        }
        .quick-action-btn.print-btn:hover {
          background-color: #dbeafe;
          border-color: #2563eb;
          color: #1e40af;
        }
        .quick-action-btn.add-member-btn {
          background-color: #f0fdf4;
          color: #15803d;
          border-color: #22c55e;
        }
        .quick-action-btn.add-member-btn:hover {
          background-color: #dcfce7;
          border-color: #16a34a;
          color: #166534;
        }
        .filter-bar { 
          margin-bottom: 24px; 
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 16px;
        }
        .search-box {
          background: white;
          padding: 12px 16px;
          border-radius: var(--radius-md);
          border: 1px solid var(--border);
          display: flex;
          align-items: center;
          gap: 12px;
          flex: 1;
          min-width: 400px;
          max-width: 800px;
        }
        .search-box input { border: none; outline: none; width: 100%; font-size: 1rem; }

        .filter-tabs { display: flex; gap: 8px; }
        .tab-mini {
          padding: 8px 16px;
          border-radius: 8px;
          font-size: 0.9rem;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
          box-shadow: 0 4px 6px -1px rgba(0,0,0,0.08), 0 2px 4px -1px rgba(0,0,0,0.04);
        }
        .tab-mini:hover {
          transform: translateY(-2px);
          box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -2px rgba(0,0,0,0.05);
        }
        
        .tab-mini:nth-of-type(1),
        .tab-mini:nth-of-type(2),
        .tab-mini:nth-of-type(3),
        .tab-mini:nth-of-type(4),
        .tab-mini:nth-of-type(5),
        .tab-mini:nth-of-type(6) {
          background-color: #eff6ff !important;
          color: #0369a1 !important;
          border: 1px solid #bae6fd !important;
        }
        
        .tab-mini:nth-of-type(1).active {
          background-color: #2563eb !important;
          color: white !important;
          border-color: #2563eb !important;
          box-shadow: 0 6px 20px rgba(37, 99, 235, 0.4) !important;
          transform: translateY(0);
        }

        .tab-mini:nth-of-type(2).active {
          background-color: #ef4444 !important;
          color: white !important;
          border-color: #ef4444 !important;
          box-shadow: 0 6px 20px rgba(239, 68, 68, 0.4) !important;
          transform: translateY(0);
        }

        .tab-mini:nth-of-type(3).active,
        .tab-mini:nth-of-type(5).active,
        .tab-mini:nth-of-type(6).active {
          background-color: #d97706 !important;
          color: white !important;
          border-color: #d97706 !important;
          box-shadow: 0 6px 20px rgba(217, 119, 6, 0.4) !important;
          transform: translateY(0);
        }

        .tab-mini:nth-of-type(4).active {
          background-color: #6366f1 !important;
          color: white !important;
          border-color: #6366f1 !important;
          box-shadow: 0 6px 20px rgba(99, 102, 241, 0.4) !important;
          transform: translateY(0);
        }

        .household-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
          gap: 20px;
        }

        .household-card {
          background: white;
          border-radius: var(--radius-lg);
          border: 1px solid var(--border);
          padding: 20px;
          transition: all 0.3s;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          position: relative;
        }

        .household-card:hover {
          box-shadow: var(--shadow-lg);
          border-color: var(--primary);
          transform: translateY(-4px);
        }

        .card-top {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 12px;
        }

        .head-avatar {
          width: 48px;
          height: 48px;
          border-radius: 12px;
          background-color: rgba(37, 99, 235, 0.1);
          color: var(--primary);
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .card-menu-container {
          position: relative;
        }

        .dropdown-menu {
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

        .dropdown-menu button {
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

        .dropdown-menu button:hover {
          background-color: #f8fafc;
        }

        .dropdown-menu button.delete-opt {
          color: var(--danger);
        }

        .dropdown-menu button.delete-opt:hover {
          background-color: rgba(239, 68, 68, 0.05);
        }

        .hk-number {
          font-size: 0.75rem;
          font-weight: 700;
          color: var(--text-muted);
          text-transform: uppercase;
          margin-bottom: 4px;
        }

        .head-name { font-size: 1.15rem; font-weight: 700; margin-bottom: 12px; color: var(--text-main); }
        .info-row { display: flex; align-items: center; gap: 8px; color: var(--text-muted); font-size: 0.95rem; margin-bottom: 8px; }
        
        .card-footer {
          margin-top: 20px;
          padding-top: 16px;
          border-top: 1px solid #f1f5f9;
          display: flex;
          justify-content: space-between;
          align-items: center;
        }

        .type-tag {
          font-size: 0.75rem;
          font-weight: 700;
          padding: 4px 10px;
          border-radius: 20px;
          background-color: #f1f5f9;
        }

        .type-tag.danger { background-color: rgba(239, 68, 68, 0.1); color: var(--danger); }
        .type-tag.warning { background-color: rgba(245, 158, 11, 0.1); color: var(--warning); }
        .type-tag.info { background-color: rgba(59, 130, 246, 0.1); color: var(--info); }
        .type-tag.martyr { background-color: rgba(168, 85, 247, 0.1); color: #a855f7; }

        .btn-detail {
          display: flex;
          align-items: center;
          gap: 4px;
          color: var(--primary);
          font-size: 0.85rem;
          font-weight: 600;
          border: none;
          background: none;
        }

        .empty-grid-placeholder {
          grid-column: 1 / -1;
          text-align: center;
          padding: 40px;
          background: white;
          border-radius: var(--radius-lg);
          border: 1px dashed var(--border);
          color: var(--text-muted);
        }

        /* Modal styling is now global in App.css */


        /* Modal Table */
        .members-modal-body {
          overflow-x: auto;
          position: relative;
        }

        .modal-table {
          width: 100%;
          border-collapse: separate;
          border-spacing: 0;
          text-align: left;
          font-size: 0.9rem;
        }

        .modal-table tbody tr {
          background-color: #ffffff;
        }
 
        .modal-table th {
          background-color: #f8fafc;
          padding: 14px 12px;
          font-weight: 700;
          color: #475569;
          border-bottom: 2px solid #e2e8f0;
          white-space: nowrap;
        }
 
        .modal-table td {
          padding: 14px 12px;
          border-bottom: 1px solid var(--border);
          vertical-align: middle;
        }

        /* Cố định cột Họ và tên bên trái khi kéo thanh trượt ngang */
        .modal-table th:first-child {
          position: sticky;
          left: 0;
          z-index: 3;
          background-color: #f8fafc;
          min-width: 155px;
          max-width: 215px;
          border-right: 1px solid #e2e8f0;
          box-shadow: 3px 0 8px -2px rgba(15, 23, 42, 0.09);
        }

        .modal-table td:first-child:not([colspan]) {
          position: sticky;
          left: 0;
          z-index: 2;
          background-color: inherit;
          min-width: 155px;
          max-width: 215px;
          border-right: 1px solid #e2e8f0;
          box-shadow: 3px 0 8px -2px rgba(15, 23, 42, 0.08);
        }
 
        .relation-badge {
          font-size: 0.75rem;
          padding: 3px 10px;
          border-radius: 12px;
          background-color: #f1f5f9;
          font-weight: 600;
          white-space: nowrap;
          display: inline-block;
        }
 
        .relation-badge.head {
          background-color: #e0f2fe;
          color: #0369a1;
        }
 
        .status-tag {
          font-size: 0.75rem;
          padding: 3px 10px;
          border-radius: 12px;
          font-weight: 600;
          white-space: nowrap;
          display: inline-block;
        }
 
        .status-tag.resident { background-color: rgba(16, 185, 129, 0.1); color: var(--success); }
        .status-tag.temporary_resident { background-color: rgba(59, 130, 246, 0.1); color: var(--info); }
        .status-tag.temporary_absent { background-color: rgba(245, 158, 11, 0.1); color: var(--warning); }
        .status-tag.stay { background-color: rgba(236, 72, 153, 0.1); color: #db2777; }
        .status-tag.deceased { background-color: #e2e8f0; color: #475569; }

        .action-btn-sm {
          padding: 6px 12px;
          font-size: 0.78rem;
          font-weight: 600;
          border-radius: 6px;
          cursor: pointer;
          transition: all 0.2s ease;
          border: 1px solid transparent;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          white-space: nowrap;
          outline: none;
        }

        .action-btn-sm.transfer {
          background-color: #f0f9ff;
          color: #0369a1;
          border-color: #bae6fd;
        }

        .action-btn-sm.transfer:hover {
          background-color: #e0f2fe;
          border-color: #7dd3fc;
        }

        .action-btn-sm.split {
          background-color: #f0fdf4;
          color: #166534;
          border-color: #bbf7d0;
        }

        .action-btn-sm.split:hover {
          background-color: #dcfce7;
          border-color: #86efac;
        }

        .action-btn-sm.deceased {
          background-color: #fef2f2;
          color: #991b1b;
          border-color: #fecaca;
        }

        .action-btn-sm.deceased:hover {
          background-color: #fee2e2;
          border-color: #fca5a5;
        }

        .relation-select {
          appearance: none;
          -webkit-appearance: none;
          font-size: 0.8rem;
          font-weight: 600;
          padding: 4px 26px 4px 10px;
          border-radius: 10px;
          border: 1.5px solid #bae6fd;
          background-color: #f0f9ff;
          color: #0369a1;
          cursor: pointer;
          outline: none;
          transition: all 0.2s ease;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%230369a1' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
          background-repeat: no-repeat;
          background-position: right 7px center;
          min-width: 90px;
        }

        .relation-select:hover {
          border-color: #7dd3fc;
          background-color: #e0f2fe;
        }

        .relation-select:focus {
          border-color: #0284c7;
          box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.15);
        }

        .relation-select:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        @media (max-width: 768px) {
          .filter-bar {
            flex-direction: column;
            align-items: stretch;
          }
          .search-box {
            max-width: 100%;
          }
        }
      `}</style>
    </div>
  );
};

export default Households;
