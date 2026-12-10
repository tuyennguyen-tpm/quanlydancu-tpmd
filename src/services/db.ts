// v2.1 - Su dung bang app_config cho dong bo ma PIN (khong phu thuoc documents)
import { createClient } from '@supabase/supabase-js';
import type { Household, Resident, FinancialRecord, Complaint, Meeting, Document, PolicyActivity, MeetingMinutesData, HouseholdFund, WardFund, SponsorRecord } from '../types';
import { appCache } from './cache';
import { resolveUniqueHouseholdCodeFromCccd } from '../utils/householdCodeUtils';


// Types for logs not defined in index.ts
export interface SecurityLog {
  id: string;
  title: string;
  description: string;
  date: string;
  type: 'ok' | 'alert';
}

export interface EnvironmentLog {
  id: string;
  area: string;
  status: 'ok' | 'warning' | 'danger';
  last_cleaned: string;
}

// Chế độ Offline độc lập: bật khi build bằng BUILD_OFFLINE_EXE.bat (VITE_OFFLINE_ONLY=true)
// hoặc khi người dùng chủ động bật "Chế độ Offline trên thiết bị" trong Cài đặt.
export const isOfflineOnlyBuild: boolean = import.meta.env.VITE_OFFLINE_ONLY === 'true';

export const isOfflineLocalMode = (): boolean => {
  return isOfflineOnlyBuild || localStorage.getItem('offline_mode') === 'true';
};

export const setOfflineLocalMode = (enabled: boolean): void => {
  if (enabled) {
    localStorage.setItem('offline_mode', 'true');
    localStorage.removeItem('guest_mode');
    if (!localStorage.getItem('current_role') || localStorage.getItem('current_role') === 'demo' || localStorage.getItem('current_role') === 'trang_chu') {
      localStorage.setItem('current_role', 'to_truong');
    }
  } else {
    localStorage.removeItem('offline_mode');
  }
  refreshSupabaseClient();
  window.location.reload();
};

const getSupabaseClient = () => {
  // Ở chế độ Offline hoàn toàn: không kết nối Supabase, toàn bộ dữ liệu lưu an toàn trên thiết bị
  if (isOfflineLocalMode()) {
    return null;
  }

  let localUrl = localStorage.getItem('supabase_url');
  let localKey = localStorage.getItem('supabase_anon_key');

  // Tự động xóa cache nếu đang lưu URL của project cũ bị quá băng thông
  if (localUrl && (localUrl.includes('yvtmckpdpinipxyvphdm') || localUrl.includes('zebrotq') || localUrl.includes('pxnvgoqmtydqxljtiyinb'))) {
    localStorage.removeItem('supabase_url');
    localStorage.removeItem('supabase_anon_key');
    localUrl = null;
    localKey = null;
  }

  let rawUrl = localUrl || import.meta.env.VITE_SUPABASE_URL || 'https://pxnvgoqmtydqxljtyinb.supabase.co';
  let rawKey = localKey || import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_IlXMJqlHdpVgSKMBB1PCwQ_als-0lLf';

  if (!rawUrl || rawUrl.includes('yvtmckpdpinipxyvphdm') || rawUrl.includes('zebrotq') || rawUrl.includes('pxnvgoqmtydqxljtiyinb')) {
    rawUrl = 'https://pxnvgoqmtydqxljtyinb.supabase.co';
    rawKey = 'sb_publishable_IlXMJqlHdpVgSKMBB1PCwQ_als-0lLf';
  }

  const url = (rawUrl || '').trim();
  const key = (rawKey || '').trim().replace(/[\r\n\t]/g, '');
  if (url && key) {
    try {
      return createClient(url, key, {
        auth: { persistSession: true },
        realtime: {
          params: {
            apikey: key
          }
        }
      });
    } catch (e) {
      console.error('Failed to create Supabase client:', e);
    }
  }
  return null;
};

// Initialize Supabase Client
export let supabase = getSupabaseClient();

export const refreshSupabaseClient = () => {
  supabase = getSupabaseClient();
  localStorage.removeItem('detected_missing_tables');
  window.dispatchEvent(new CustomEvent('missing-tables-updated', { detail: [] }));
};

// Initial Seed Data for LocalStorage Fallback
const seedHouseholds: Household[] = [
  { id: 'H001', household_number: 'HK-99281', address: 'Số 45, Nam Sầm Sơn, Thanh Hóa', head_of_household_id: 'R001', group_id: 'NAM_SAM_SON_01', latitude: 19.7425, longitude: 105.9235, policy_type: 'none', created_at: '2026-01-10T08:00:00Z' },
  { id: 'H002', household_number: 'HK-83921', address: 'Số 47, Nam Sầm Sơn, Thanh Hóa', head_of_household_id: 'R005', group_id: 'NAM_SAM_SON_01', latitude: 19.7415, longitude: 105.9225, policy_type: 'poor', created_at: '2026-02-15T09:30:00Z' },
  { id: 'H003', household_number: 'HK-72810', address: 'Số 49, Nam Sầm Sơn, Thanh Hóa', head_of_household_id: 'R007', group_id: 'NAM_SAM_SON_01', latitude: 19.7420, longitude: 105.9240, policy_type: 'none', created_at: '2026-03-20T10:15:00Z' },
  { id: 'H004', household_number: 'HK-61729', address: 'Số 51, Nam Sầm Sơn, Thanh Hóa', head_of_household_id: 'R008', group_id: 'NAM_SAM_SON_01', latitude: 19.7430, longitude: 105.9215, policy_type: 'near_poor', created_at: '2026-04-05T14:20:00Z' },
  { id: 'H005', household_number: 'HK-50192', address: 'Số 53, Nam Sầm Sơn, Thanh Hóa', head_of_household_id: 'R009', group_id: 'NAM_SAM_SON_01', latitude: 19.7405, longitude: 105.9250, policy_type: 'policy_family', created_at: '2026-05-12T11:45:00Z' },
];

const seedResidents: Resident[] = [
  { id: 'R001', household_id: 'H001', full_name: 'Nguyễn Kim Tuyến', gender: 'male', dob: '1965-05-12', cccd: '038065001234', phone: '0912345678', occupation: 'Kinh doanh tự do', permanent_address: 'Số 45, Nam Sầm Sơn, Thanh Hóa', is_head: true, relationship_with_head: 'Chủ hộ', is_senior: false, status: 'resident', created_at: '2026-01-10T08:00:00Z', association_membership: 'ccb' },
  { id: 'R002', household_id: 'H001', full_name: 'Lê Thị Dung', gender: 'female', dob: '1968-08-20', cccd: '038168005678', phone: '0987654321', occupation: 'Nội trợ', permanent_address: 'Số 45, Nam Sầm Sơn, Thanh Hóa', is_head: false, relationship_with_head: 'Vợ', is_senior: false, status: 'resident', created_at: '2026-01-10T08:05:00Z', association_membership: 'pn' },
  { id: 'R003', household_id: 'H001', full_name: 'Lê Thanh Tùng', gender: 'male', dob: '1995-10-15', cccd: '038095004321', phone: '0965432198', occupation: 'Kỹ sư phần mềm', permanent_address: 'Số 45, Nam Sầm Sơn, Thanh Hóa', is_head: false, relationship_with_head: 'Con', is_senior: false, status: 'temporary_absent', created_at: '2026-01-10T08:10:00Z' },
  { id: 'R004', household_id: 'H001', full_name: 'Lê Minh Trang', gender: 'female', dob: '2018-04-02', cccd: '038218001122', phone: '', occupation: 'Học sinh', permanent_address: 'Số 45, Nam Sầm Sơn, Thanh Hóa', is_head: false, relationship_with_head: 'Cháu nội', is_senior: false, status: 'resident', created_at: '2026-03-01T09:00:00Z' },
  
  { id: 'R005', household_id: 'H002', full_name: 'Trần Thị Năm', gender: 'female', dob: '1940-02-10', cccd: '038140003456', phone: '0356789123', occupation: 'Hưu trí', permanent_address: 'Số 47, Nam Sầm Sơn, Thanh Hóa', is_head: true, relationship_with_head: 'Chủ hộ', is_senior: true, status: 'resident', created_at: '2026-02-15T09:30:00Z', association_membership: 'pn,nct' },
  { id: 'R006', household_id: 'H002', full_name: 'Trần Văn Cường', gender: 'male', dob: '1972-03-15', cccd: '038072007788', phone: '0909090909', occupation: 'Lao động tự do', permanent_address: 'Số 47, Nam Sầm Sơn, Thanh Hóa', is_head: false, relationship_with_head: 'Con', is_senior: false, status: 'resident', created_at: '2026-02-15T09:35:00Z', association_membership: 'ccb' },
  
  { id: 'R007', household_id: 'H003', full_name: 'Trần Văn Hải', gender: 'male', dob: '1980-04-25', cccd: '038080009999', phone: '0933445566', occupation: 'Ngư dân', permanent_address: 'Số 49, Nam Sầm Sơn, Thanh Hóa', is_head: true, relationship_with_head: 'Chủ hộ', is_senior: false, status: 'resident', created_at: '2026-03-20T10:15:00Z' },
  
  { id: 'R008', household_id: 'H004', full_name: 'Phạm Minh Đức', gender: 'male', dob: '1985-09-05', cccd: '038085002233', phone: '0977889900', occupation: 'Thợ điện', permanent_address: 'Số 51, Nam Sầm Sơn, Thanh Hóa', is_head: true, relationship_with_head: 'Chủ hộ', is_senior: false, status: 'resident', created_at: '2026-04-05T14:20:00Z' },
  
  { id: 'R009', household_id: 'H005', full_name: 'Hoàng Thị Lan', gender: 'female', dob: '1946-12-30', cccd: '038146004455', phone: '0944556677', occupation: 'Thương binh', permanent_address: 'Số 53, Nam Sầm Sơn, Thanh Hóa', is_head: true, relationship_with_head: 'Chủ hộ', is_senior: true, status: 'resident', created_at: '2026-05-12T11:45:00Z', association_membership: 'pn,nct' },
];

const seedFinancialRecords: FinancialRecord[] = [
  { id: 'F001', group_id: 'NAM_SAM_SON_01', type: 'income', amount: 12500000, category: 'Quỹ vận động', description: 'Thu Quỹ Vì người nghèo năm 2026', recorded_by: 'Nguyễn Kim Tuyến', date: '2026-06-10', created_at: '2026-06-10T10:00:00Z' },
  { id: 'F002', group_id: 'NAM_SAM_SON_01', type: 'expense', amount: 2400000, category: 'Cơ sở vật chất', description: 'Sửa chữa đèn đường ngõ 45 bị hỏng', recorded_by: 'Trần Văn Cường', date: '2026-06-08', created_at: '2026-06-08T15:30:00Z' },
  { id: 'F003', group_id: 'NAM_SAM_SON_01', type: 'income', amount: 8400000, category: 'Phí dịch vụ', description: 'Thu phí vệ sinh môi trường Quý 2/2026', recorded_by: 'Lê Thị Dung', date: '2026-06-05', created_at: '2026-06-05T09:00:00Z' },
  { id: 'F004', group_id: 'NAM_SAM_SON_01', type: 'expense', amount: 1000000, category: 'An sinh', description: 'Hỗ trợ tang lễ hộ khó khăn', recorded_by: 'Nguyễn Kim Tuyến', date: '2026-06-01', created_at: '2026-06-01T08:00:00Z' },
];

const seedComplaints: Complaint[] = [];

const seedMeetings: Meeting[] = [
  { id: 'M001', group_id: 'NAM_SAM_SON_01', title: 'Họp bàn phương án bê tông hóa ngõ 47', content: 'Thảo luận đóng góp kinh phí và nhân công của các hộ gia đình ngõ 47 để bê tông hóa đường ngõ.', date: '2026-06-15T19:30:00Z', location: 'Nhà văn hóa tổ', attendance_count: 0, created_at: '2026-06-01T10:00:00Z' },
  { id: 'M002', group_id: 'NAM_SAM_SON_01', title: 'Họp định kỳ tháng 05/2026', content: 'Đánh giá tình hình trật tự, thu nộp quỹ đầu năm và phát động phong trào ngày chủ nhật xanh.', date: '2026-05-15T19:30:00Z', location: 'Nhà văn hóa tổ', attendance_count: 85, created_at: '2026-05-01T09:00:00Z' },
];

const seedDocuments: Document[] = [
  { id: 'D001', group_id: 'NAM_SAM_SON_01', title: 'Nghị quyết số 12/NQ-TDP về vệ sinh môi trường', type: 'directive', file_url: '#', uploaded_at: '2026-05-30T00:00:00Z' },
  { id: 'D002', group_id: 'NAM_SAM_SON_01', title: 'Công văn 456/UBND về việc tiêm chủng mở rộng hè 2026', type: 'report', file_url: '#', uploaded_at: '2026-06-01T00:00:00Z' },
  { id: 'D003', group_id: 'NAM_SAM_SON_01', title: 'Kế hoạch tổ chức Tết thiếu nhi 1/6 cho trẻ em trong tổ', type: 'plan', file_url: '#', uploaded_at: '2026-05-20T00:00:00Z' },
];

const seedSecurityLogs: SecurityLog[] = [];

const seedEnvironmentLogs: EnvironmentLog[] = [];

const seedPolicyActivities: PolicyActivity[] = [];

const getTenantPrefix = (): string => {
  const currentUserId = localStorage.getItem('supabase_user_id');
  const isGuest = localStorage.getItem('guest_mode') === 'true';
  const tenantId = localStorage.getItem('guest_tenant_id');
  
  if (isGuest && tenantId) {
    return `tenant_${tenantId}_`;
  }
  if (currentUserId) {
    return `user_${currentUserId}_`;
  }
  return 'demo_';
};

const getStorageItem = <T>(key: string, defaultValue: T): T => {
  const prefix = getTenantPrefix();
  const prefixedKey = prefix + key;

  const isDemo = prefix === 'demo_';
  const actualDefault = isDemo ? defaultValue : (Array.isArray(defaultValue) ? [] as unknown as T : defaultValue);

  const item = localStorage.getItem(prefixedKey);
  if (!item) {
    localStorage.setItem(prefixedKey, JSON.stringify(actualDefault));
    return actualDefault;
  }
  return JSON.parse(item);
};

// Migrate existing residents in localStorage to add association_membership if missing or empty for seed ids
const migrateResidentsAssociation = () => {
  try {
    const raw = localStorage.getItem('residents');
    if (!raw) return;
    const residents: Resident[] = JSON.parse(raw);
    // Seed residents that should have default memberships
    const seedMap: Record<string, string> = {
      'R001': 'ccb',
      'R002': 'pn',
      'R005': 'pn,nct',
      'R006': 'ccb',
      'R009': 'pn,nct'
    };
    let changed = false;
    const updated = residents.map(r => {
      // Only update seed residents that don't already have a valid (non-empty) association
      if (seedMap[r.id] && !r.association_membership) {
        changed = true;
        return { ...r, association_membership: seedMap[r.id] };
      }
      return r;
    });
    if (changed) {
      localStorage.setItem('residents', JSON.stringify(updated));
      console.log('[DB] Migrated residents association_membership in localStorage');
    }
  } catch (e) {
    console.error('[DB] Migration error:', e);
  }
};

// Run migration on module load
migrateResidentsAssociation();

const setStorageItem = <T>(key: string, value: T): void => {
  const prefix = getTenantPrefix();
  const prefixedKey = prefix + key;
  localStorage.setItem(prefixedKey, JSON.stringify(value));
};

const handleDbError = (action: string, error: any) => {
  console.error(`Supabase DB Error during ${action}:`, error);
  
  const message = error?.message || (typeof error === 'string' ? error : JSON.stringify(error));
  const details = error?.details ? ` (Details: ${error.details})` : '';
  const hint = error?.hint ? ` (Hint: ${error.hint})` : '';
  const code = error?.code ? ` [Code: ${error.code}]` : '';
  const fullErrorMessage = `${message}${details}${hint}${code}`;

  let missingTable = '';
  if (message.includes('Could not find the table') || message.includes('does not exist')) {
    const match = message.match(/table ['"]public\.(\w+)['"]/) || message.match(/relation ["']public\.(\w+)["']/);
    if (match && match[1]) {
      missingTable = match[1];
    } else {
      if (action.includes('môi trường')) missingTable = 'environment_logs';
      else if (action.includes('an ninh')) missingTable = 'security_logs';
      else if (action.includes('chính sách')) missingTable = 'policy_activities';
      else if (action.includes('thu chi')) missingTable = 'financial_records';
      else if (action.includes('hộ dân')) missingTable = 'households';
      else if (action.includes('nhân khẩu')) missingTable = 'residents';
      else if (action.includes('phản ánh')) missingTable = 'complaints';
      else if (action.includes('cuộc họp')) missingTable = 'meetings';
      else if (action.includes('tài liệu')) missingTable = 'documents';
      else if (action.includes('biên bản')) missingTable = 'meeting_minutes';
      else if (action.includes('cấu hình') || action.includes('PIN')) missingTable = 'app_config';
      else if (action.includes('quỹ phường') || action.includes('thiên tai') || action.includes('đền ơn')) missingTable = 'ward_funds';
    }
  }

  let isAlreadyFlagged = false;
  if (missingTable) {
    try {
      const missingList = JSON.parse(localStorage.getItem('detected_missing_tables') || '[]');
      if (!missingList.includes(missingTable)) {
        missingList.push(missingTable);
        localStorage.setItem('detected_missing_tables', JSON.stringify(missingList));
        window.dispatchEvent(new CustomEvent('missing-tables-updated', { detail: missingList }));
      } else {
        isAlreadyFlagged = true;
      }
    } catch (e) {
      console.error('Failed to update detected_missing_tables in localStorage', e);
    }
  }

  const isFetchError = message.includes('Failed to fetch') || fullErrorMessage.includes('ERR_INSUFFICIENT_RESOURCES') || fullErrorMessage.includes('NetworkError');
  const isReadAction = action.toLowerCase().includes('tải') || action.toLowerCase().includes('lấy') || action.toLowerCase().includes('đọc');

  // Only show the toast warning if it's not a missing table error that has already been flagged and not a background read fetch error
  if (!isAlreadyFlagged && !(isFetchError && isReadAction)) {
    const ev = new CustomEvent('show-toast', { 
      detail: { 
        message: `Cảnh báo: Lỗi kết nối CSDL khi ${action} (${fullErrorMessage}). Dữ liệu đang ghi tạm cục bộ.`, 
        type: 'warning' 
      } 
    });
    window.dispatchEvent(ev);
  }
};

export const getActualSessionUserId = async (): Promise<string | null> => {
  if (supabase) {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.user?.id || null;
  }
  return null;
};

export const getSessionUserId = async (): Promise<string | null> => {
  const selectedTdpId = localStorage.getItem('selected_tdp_user_id');
  if (selectedTdpId && selectedTdpId !== 'all') {
    return selectedTdpId;
  }
  return getActualSessionUserId();
};

const getTenantFilter = (): { field: 'user_id' | 'ward_id'; value: string } | null => {
  const isGuest = localStorage.getItem('guest_mode') === 'true';
  const tenantId = localStorage.getItem('guest_tenant_id');
  if (isGuest && tenantId) {
    // Nếu tenantId là ID cũ bị chết thì fallback sang user mới
    const safeTenantId = tenantId === 'b3c31146-3399-4add-b600-7f39f34a1bac' ? 'b6986043-87f9-446b-b317-80476fa67a7e' : tenantId;
    return { field: 'user_id', value: safeTenantId };
  }

  const userRole = localStorage.getItem('user_role');
  let selectedTdpId = localStorage.getItem('selected_tdp_user_id');

  // Nếu selectedTdpId là ID của database cũ thì xóa ngay
  if (selectedTdpId === 'b3c31146-3399-4add-b600-7f39f34a1bac' || selectedTdpId === 'null' || selectedTdpId === 'undefined') {
    localStorage.removeItem('selected_tdp_user_id');
    selectedTdpId = null;
  }

  // Ward Admin / Super Admin: lọc theo ward_id khi chọn "Tất cả", hoặc user_id khi chọn Tổ cụ thể
  if (userRole === 'ward_admin' || userRole === 'super_admin') {
    if (selectedTdpId && selectedTdpId !== 'all') {
      return { field: 'user_id', value: selectedTdpId };
    }
    const wardId = localStorage.getItem('user_ward_id') || '81b0839d-a9a3-40e3-bdc9-9a119b2ee181';
    if (wardId) {
      return { field: 'ward_id', value: wardId };
    }
    return null;
  }

  // TDP Leader hoặc các vai trò khác:
  if (selectedTdpId && selectedTdpId !== 'all') {
    return { field: 'user_id', value: selectedTdpId };
  }
  const currentUserId = localStorage.getItem('supabase_user_id') || 'b6986043-87f9-446b-b317-80476fa67a7e';
  if (currentUserId) {
    return { field: 'user_id', value: currentUserId };
  }
  return null;
};

const enrichPayload = (payload: any) => {
  const wardId = localStorage.getItem('user_ward_id') || '81b0839d-a9a3-40e3-bdc9-9a119b2ee181';
  if (!payload.ward_id) {
    payload.ward_id = wardId;
  }
  if (!payload.user_id) {
    payload.user_id = localStorage.getItem('supabase_user_id') || 'b6986043-87f9-446b-b317-80476fa67a7e';
  }
  // Chuyển status 'moved_out' thành 'temporary_absent' cho Supabase nếu database chứa CHECK constraint cũ
  if (payload.status === 'moved_out') {
    payload.status = 'temporary_absent';
  }
  return payload;
};

export const mapToUUID = (id: string): string => {
  if (!id) return '';
  if (id.length === 36 && id.includes('-')) return id;
  
  const prefix = id.charAt(0);
  const numStr = id.replace(/[^0-9]/g, '');
  const num = parseInt(numStr, 10) || 0;
  const hexNum = num.toString(16).padStart(12, '0');
  
  let typePrefix = '0';
  if (prefix === 'H') typePrefix = 'a';
  else if (prefix === 'R') typePrefix = 'b';
  else if (prefix === 'F') typePrefix = 'c';
  else if (prefix === 'C') typePrefix = 'd';
  else if (prefix === 'M') typePrefix = 'e';
  else if (prefix === 'D') typePrefix = 'f';
  else if (prefix === 'S') typePrefix = '1';
  else if (prefix === 'E') typePrefix = '2';
  else if (prefix === 'P') typePrefix = '3';
  
  return `${typePrefix}0000000-0000-0000-0000-${hexNum}`;
};

export const generateUUID = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

export const seedTenantData = async (userId: string): Promise<void> => {
  if (!supabase) return;
  try {
    console.log('Seeding initial data for tenant:', userId);
    
    // 1. Seed Households
    const householdsPayload = seedHouseholds.map(h => ({
      ...h,
      id: mapToUUID(h.id),
      head_of_household_id: h.head_of_household_id ? mapToUUID(h.head_of_household_id) : null,
      user_id: userId
    }));
    await supabase.from('households').insert(householdsPayload);

    // 2. Seed Residents
    const residentsPayload = seedResidents.map(r => ({
      ...r,
      id: mapToUUID(r.id),
      household_id: mapToUUID(r.household_id),
      user_id: userId
    }));
    await supabase.from('residents').insert(residentsPayload);

    // 3. Seed Financial Records
    const financePayload = seedFinancialRecords.map(f => ({
      ...f,
      id: mapToUUID(f.id),
      user_id: userId
    }));
    await supabase.from('financial_records').insert(financePayload);

    // 4. Seed Complaints
    const complaintsPayload = seedComplaints.map(c => ({
      ...c,
      id: mapToUUID(c.id),
      resident_id: mapToUUID(c.resident_id),
      user_id: userId
    }));
    await supabase.from('complaints').insert(complaintsPayload);

    // 5. Seed Meetings
    const meetingsPayload = seedMeetings.map(m => ({
      ...m,
      id: mapToUUID(m.id),
      user_id: userId
    }));
    await supabase.from('meetings').insert(meetingsPayload);

    // 6. Seed Documents
    const docsPayload = seedDocuments.map(d => ({
      ...d,
      id: mapToUUID(d.id),
      user_id: userId
    }));
    await supabase.from('documents').insert(docsPayload);

    // 7. Seed Security Logs
    const securityPayload = seedSecurityLogs.map(s => ({
      ...s,
      id: mapToUUID(s.id),
      user_id: userId
    }));
    await supabase.from('security_logs').insert(securityPayload);

    // 8. Seed Environment Logs
    const envPayload = seedEnvironmentLogs.map(e => ({
      ...e,
      id: mapToUUID(e.id),
      user_id: userId
    }));
    await supabase.from('environment_logs').insert(envPayload);

    // 9. Seed Policy Activities
    const policyPayload = seedPolicyActivities.map(p => ({
      id: mapToUUID(p.id),
      title: p.title,
      description: p.desc,
      target_group: p.targetGroup,
      date: p.date,
      user_id: userId
    }));
    await supabase.from('policy_activities').insert(policyPayload);

    // 10. Seed Guest PIN config
    await supabase.from('app_config').insert({
      user_id: userId,
      key: 'guest_pin',
      value: '1234'
    });

    console.log('Seed data completed successfully for tenant:', userId);
  } catch (err) {
    console.error('Failed to seed tenant data:', err);
  }
};

export const checkAndSeedUser = async (userId: string): Promise<void> => {
  if (!supabase) return;
  try {
    // 1. Ensure user has a profile & retrieve their ward_id
    let defaultWardId = '';
    const { data: profile } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
    
    if (profile && profile.ward_id) {
      defaultWardId = profile.ward_id;
    } else {
      // Ensure a default ward exists
      const { data: wards } = await supabase.from('wards').select('id').limit(1);
      if (wards && wards.length > 0) {
        defaultWardId = wards[0].id;
      } else {
        // Create default ward
        const { data: newWard } = await supabase.from('wards').insert({ name: 'Quảng Giao' }).select().single();
        if (newWard) defaultWardId = newWard.id;
      }
    }

    if (!profile && defaultWardId) {
      // Create profile
      await supabase.from('profiles').insert({
        id: userId,
        ward_id: defaultWardId,
        role: 'tdp_leader',
        tdp_name: localStorage.getItem('tdp_name') || 'Tổ dân phố Quảng Giao',
        full_name: 'Tổ trưởng'
      });
    }

    // 2.5 Ensure a default master key exists for testing and first setup
    if (defaultWardId) {
      try {
        const { count: keyCount } = await supabase.from('registration_keys').select('*', { count: 'exact', head: true });
        if (keyCount === 0) {
          await supabase.from('registration_keys').insert({
            key: 'REG-WARD-MASTER-KEY',
            ward_id: defaultWardId,
            role: 'ward_admin',
            tdp_name: 'Ban quản trị Phường',
            is_used: false
          });
        }
      } catch (e) {
        console.error('Failed to seed master key:', e);
      }
    }

    // 3. Update old records with null ward_id to default ward_id
    if (defaultWardId) {
      await supabase.from('households').update({ ward_id: defaultWardId }).eq('user_id', userId).is('ward_id', null);
      await supabase.from('residents').update({ ward_id: defaultWardId }).eq('user_id', userId).is('ward_id', null);
      await supabase.from('financial_records').update({ ward_id: defaultWardId }).eq('user_id', userId).is('ward_id', null);
      await supabase.from('complaints').update({ ward_id: defaultWardId }).eq('user_id', userId).is('ward_id', null);
      await supabase.from('meetings').update({ ward_id: defaultWardId }).eq('user_id', userId).is('ward_id', null);
      await supabase.from('documents').update({ ward_id: defaultWardId }).eq('user_id', userId).is('ward_id', null);
      await supabase.from('security_logs').update({ ward_id: defaultWardId }).eq('user_id', userId).is('ward_id', null);
      await supabase.from('environment_logs').update({ ward_id: defaultWardId }).eq('user_id', userId).is('ward_id', null);
      await supabase.from('policy_activities').update({ ward_id: defaultWardId }).eq('user_id', userId).is('ward_id', null);
      await supabase.from('meeting_minutes').update({ ward_id: defaultWardId }).eq('user_id', userId).is('ward_id', null);
      await supabase.from('household_funds').update({ ward_id: defaultWardId }).eq('user_id', userId).is('ward_id', null);
      await supabase.from('ward_funds').update({ ward_id: defaultWardId }).eq('user_id', userId).is('ward_id', null);
    }

    // 4. Tu dong xoa cac du lieu mau (seed data) neu co lo update len Supabase de dam bao csdl that sach 100%
    try {
      const seedHhIds = seedHouseholds.map(h => mapToUUID(h.id));
      const seedResIds = seedResidents.map(r => mapToUUID(r.id));
      const seedFinIds = seedFinancialRecords.map(f => mapToUUID(f.id));
      const seedMeetingIds = seedMeetings.map(m => mapToUUID(m.id));
      const seedDocIds = seedDocuments.map(d => mapToUUID(d.id));

      await supabase.from('residents').delete().in('id', seedResIds);
      await supabase.from('households').delete().in('id', seedHhIds);
      await supabase.from('financial_records').delete().in('id', seedFinIds);
      await supabase.from('meetings').delete().in('id', seedMeetingIds);
      await supabase.from('documents').delete().in('id', seedDocIds);
      console.log('[DB] Da quet va don sach du lieu mau (seed data) khoi Supabase.');
    } catch (e) {
      console.warn('[DB] Quet du lieu mau that bai:', e);
    }
  } catch (err) {
    console.error('Failed to check or seed user data:', err);
  }
};


// === HELPER: High Speed Parallel pagination fetch ===
// Tối ưu hóa: Lấy ngay 1000 dòng đầu tiên VÀ tổng count trong cùng 1 request duy nhất!
const fetchAllParallel = async <T>(
  buildQuery: (selectOpts?: any) => any,
  chunkSize = 1000
): Promise<T[]> => {
  if (!supabase) return [];
  try {
    const firstRes = await buildQuery({ count: 'exact' }).range(0, chunkSize - 1);
    if (firstRes.error || !firstRes.data || firstRes.data.length === 0) {
      return [];
    }
    const count = firstRes.count;
    const allData: T[] = [...firstRes.data];

    // Nếu bảng có nhiều hơn 1000 dòng, tải các trang còn lại song song
    if (typeof count === 'number' && count > chunkSize) {
      const chunks: Promise<any>[] = [];
      for (let from = chunkSize; from < count; from += chunkSize) {
        const to = Math.min(from + chunkSize - 1, count - 1);
        chunks.push(buildQuery().range(from, to));
      }

      const results = await Promise.all(chunks);
      for (const res of results) {
        if (!res.error && Array.isArray(res.data)) {
          allData.push(...res.data);
        }
      }
    }
    return allData;
  } catch (err) {
    console.warn('[DB] fetchAllParallel query failed, falling back:', err);
  }

  // Fallback dự phòng
  try {
    const firstRes = await buildQuery().range(0, chunkSize - 1);
    if (firstRes.error || !firstRes.data || firstRes.data.length === 0) {
      return [];
    }
    let allData: T[] = [...firstRes.data];
    if (firstRes.data.length === chunkSize) {
      let from = chunkSize;
      while (true) {
        const res = await buildQuery().range(from, from + chunkSize - 1);
        if (res.error || !res.data || res.data.length === 0) break;
        allData.push(...res.data);
        if (res.data.length < chunkSize) break;
        from += chunkSize;
      }
    }
    return allData;
  } catch (err) {
    console.error('[DB] fetchAllParallel fallback error:', err);
    return [];
  }
};


export const db = {
  // --- Ward Multi-tenancy & Key verification ---
  validateRegistrationKey: async (keyText: string): Promise<{ valid: boolean; role?: string; tdp_name?: string; ward_id?: string; message: string }> => {
    if (!supabase) return { valid: false, message: 'Cơ sở dữ liệu chưa được kết nối.' };
    try {
      const cleanKey = keyText.replace(/\s+/g, '');
      const { data, error } = await supabase
        .from('registration_keys')
        .select('*, wards(name)')
        .eq('key', cleanKey)
        .single();
      if (error || !data) {
        return { valid: false, message: 'Mã kích hoạt không chính xác.' };
      }
      if (data.is_used) {
        return { valid: false, message: 'Mã kích hoạt này đã được sử dụng.' };
      }
      if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) {
        return { valid: false, message: 'Mã kích hoạt này đã hết hạn sử dụng.' };
      }
      return { 
        valid: true, 
        role: data.role, 
        tdp_name: data.tdp_name, 
        ward_id: data.ward_id, 
        message: `Mã kích hoạt hợp lệ thuộc ${data.wards?.name || 'Phường'}` 
      };
    } catch (e: any) {
      return { valid: false, message: `Lỗi kiểm tra mã: ${e.message || e}` };
    }
  },
  useRegistrationKey: async (keyText: string, userId: string): Promise<boolean> => {
    if (!supabase) return false;
    try {
      const cleanKey = keyText.replace(/\s+/g, '');
      const { error } = await supabase
        .from('registration_keys')
        .update({ is_used: true, used_by: userId })
        .eq('key', cleanKey);
      return !error;
    } catch (e) {
      console.error('Failed to use key:', e);
      return false;
    }
  },
  getUserProfile: async (userId: string): Promise<any> => {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*, wards(name)')
        .eq('id', userId)
        .single();
      if (error) return null;
      return data;
    } catch (e) {
      console.error('Failed to get user profile:', e);
      return null;
    }
  },
  createUserProfile: async (profile: any): Promise<boolean> => {
    if (!supabase) return false;
    try {
      const { error } = await supabase
        .from('profiles')
        .insert(profile);
      return !error;
    } catch (e) {
      console.error('Failed to create user profile:', e);
      return false;
    }
  },
  getTDPList: async (wardId: string): Promise<any[]> => {
    if (!supabase) return [];
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, tdp_name, full_name')
        .eq('ward_id', wardId)
        .eq('role', 'tdp_leader');
      if (error) return [];
      return data || [];
    } catch (e) {
      console.error('Failed to get TDP list:', e);
      return [];
    }
  },
  getAllTDPProfiles: async (): Promise<any[]> => {
    const client = supabase;
    if (!client) return [];
    try {
      const { data, error } = await client
        .from('profiles')
        .select('*, wards(name)')
        .eq('role', 'tdp_leader');
      if (error) return [];
      return data || [];
    } catch (e) {
      console.error('Failed to get all TDP profiles:', e);
      return [];
    }
  },
  transferTDP: async (tdpUserId: string, newWardId: string): Promise<boolean> => {
    const client = supabase;
    if (!client) return false;
    try {
      // 1. Update profile ward_id
      const { error: profileErr } = await client
        .from('profiles')
        .update({ ward_id: newWardId })
        .eq('id', tdpUserId);
      if (profileErr) throw profileErr;
 
      // 2. Update all associated entities
      const tables = [
        'households', 'residents', 'financial_records', 'complaints', 
        'meetings', 'documents', 'security_logs', 'environment_logs', 
        'policy_activities', 'meeting_minutes', 'household_funds', 'ward_funds'
      ];
 
      await Promise.all(tables.map(async (table) => {
        const { error } = await client
          .from(table)
          .update({ ward_id: newWardId })
          .eq('user_id', tdpUserId);
        if (error) {
          console.warn(`[DB] Failed to update ward_id in table ${table}:`, error);
        }
      }));
 
      return true;
    } catch (e) {
      console.error('Failed to transfer TDP:', e);
      return false;
    }
  },
  generateRegistrationKey: async (wardId: string, role: string, tdpName?: string, expiresAt?: string | null): Promise<string> => {
    if (!supabase) return '';
    try {
      const key = `REG-${role === 'ward_admin' ? 'WARD' : 'TDP'}-${Math.random().toString(36).substring(2, 8).toUpperCase()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      const { error } = await supabase
        .from('registration_keys')
        .insert({
          key,
          ward_id: wardId,
          role,
          tdp_name: tdpName || null,
          expires_at: expiresAt || null
        });
      if (error) throw error;
      return key;
    } catch (e) {
      console.error('Failed to generate key:', e);
      return '';
    }
  },
 
  deleteRegistrationKey: async (keyText: string): Promise<boolean> => {
    if (!supabase) return false;
    try {
      const cleanKey = keyText.replace(/\s+/g, '');
      const { error } = await supabase
        .from('registration_keys')
        .delete()
        .eq('key', cleanKey);
      return !error;
    } catch (e) {
      console.error('Failed to delete key:', e);
      return false;
    }
  },
 
  resetRegistrationKey: async (keyText: string): Promise<boolean> => {
    if (!supabase) return false;
    try {
      const cleanKey = keyText.replace(/\s+/g, '');
      const { error } = await supabase
        .from('registration_keys')
        .update({ is_used: false, used_by: null })
        .eq('key', cleanKey);
      return !error;
    } catch (e) {
      console.error('Failed to reset key:', e);
      return false;
    }
  },
 
  updateRegistrationKey: async (keyText: string, updates: { role: string; tdp_name: string | null; ward_id: string; expires_at: string | null }): Promise<boolean> => {
    if (!supabase) return false;
    try {
      const cleanKey = keyText.replace(/\s+/g, '');
      const { error } = await supabase
        .from('registration_keys')
        .update(updates)
        .eq('key', cleanKey);
      return !error;
    } catch (e) {
      console.error('Failed to update key:', e);
      return false;
    }
  },

  // --- Households ---
  getHouseholds: async (forceRefresh = false): Promise<Household[]> => {
    const tenantFilter = getTenantFilter();
    const cacheKey = `households_${tenantFilter?.field || 'all'}_${tenantFilter?.value || 'all'}`;

    if (!forceRefresh) {
      const freshCached = await appCache.get<Household[]>(cacheKey, 30 * 1000);
      if (freshCached && freshCached.length > 0) return freshCached;

      const staleCached = await (appCache as any).getStale?.(cacheKey);
      if (staleCached && staleCached.length > 0) {
        setTimeout(() => {
          db.getHouseholds(true).then(fresh => {
            if (fresh && fresh.length > 0) {
              window.dispatchEvent(new CustomEvent('db-changed', { detail: { fromRemote: true, silent: true, table: 'households' } }));
            }
          }).catch(() => {});
        }, 10);
        return staleCached;
      }
    }

    return appCache.dedupe(cacheKey, async () => {
      if (supabase) {
        try {
          const allData = await fetchAllParallel<Household>(
            (opts) => {
              let q = supabase!.from('households').select('*', opts).order('created_at', { ascending: true }).order('id', { ascending: true });
              if (tenantFilter) q = q.eq(tenantFilter.field, tenantFilter.value);
              return q;
            }
          );
          if (allData.length > 0) {
            // Merge local fallback for optional newly-added columns if DB migrations haven't run yet
            const incomeFallback = getStorageItem<Record<string, { income_level?: Household['income_level']; estimated_income?: number }>>('household_income_fallback', {});
            const giftFallback = getStorageItem<Record<string, Household['gift_history']>>('household_gift_fallback', {});
            const awayFallback = getStorageItem<Record<string, { is_away_household?: boolean; away_note?: string }>>('household_away_fallback', {});
            const agriFallback = getStorageItem<Record<string, Household['agri_data']>>('household_agri_fallback', {});
            const mergedData = allData.map(h => {
              const fb = incomeFallback[h.id];
              const gFb = giftFallback[h.id];
              const aFb = awayFallback[h.id];
              const agFb = agriFallback[h.id];
              if (!fb && !gFb && !aFb && !agFb) return h;
              return {
                ...h,
                income_level: h.income_level ?? fb?.income_level,
                estimated_income: h.estimated_income ?? fb?.estimated_income,
                gift_history: Array.isArray(h.gift_history) ? h.gift_history : (gFb ?? h.gift_history),
                is_away_household: typeof h.is_away_household === 'boolean' ? h.is_away_household : (aFb?.is_away_household ?? h.is_away_household),
                away_note: h.away_note ?? aFb?.away_note,
                agri_data: h.agri_data ?? agFb
              };
            });
            await appCache.set(cacheKey, mergedData);
            return mergedData;
          }
        } catch (e) {
          console.error('Supabase getHouseholds error, falling back to local storage', e);
        }
      }
      const list = getStorageItem<Household[]>('households', seedHouseholds);
      return list.sort((a, b) => {
        const diff = new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
        if (diff !== 0) return diff;
        return a.id.localeCompare(b.id);
      });
    });
  },
  saveHousehold: async (household: Omit<Household, 'created_at'> & { created_at?: string }): Promise<Household> => {
    const fullHousehold: Household = {
      ...household,
      created_at: household.created_at || new Date().toISOString()
    };
    if (supabase) {
      const uId = await getSessionUserId();
      const payload = enrichPayload({ 
        ...fullHousehold, 
        user_id: fullHousehold.user_id || uId,
        ward_id: fullHousehold.ward_id || localStorage.getItem('user_ward_id') || undefined,
        head_of_household_id: fullHousehold.head_of_household_id || null
      });
      const { data, error } = await supabase.from('households').upsert(payload).select().single();
      if (error) {
        // Nếu lỗi do cột chưa tồn tại (cột mức thu nhập hoặc cột liệt sỹ chưa được migrate),
        // thử lại an toàn không có các cột chưa tồn tại để không làm gián đoạn ứng dụng
        const isMissingColumnErr = (err: any) =>
          err?.message?.toLowerCase().includes('column') ||
          err?.code === '42703' ||
          err?.code === 'PGRST204' ||
          err?.message?.toLowerCase().includes('does not exist') ||
          err?.message?.toLowerCase().includes('schema cache');

        if (isMissingColumnErr(error)) {
          console.warn('Một số cột mới (vắng mặt / quà tặng / mức thu nhập / liệt sỹ) chưa được tạo trên Supabase. Đang lưu an toàn với các cột hiện có.');
          // Lưu tạm các trường mới vào fallback cục bộ
          if (fullHousehold.income_level !== undefined || fullHousehold.estimated_income !== undefined) {
            const incomeFallback = getStorageItem<Record<string, { income_level?: Household['income_level']; estimated_income?: number }>>('household_income_fallback', {});
            incomeFallback[fullHousehold.id] = {
              income_level: fullHousehold.income_level,
              estimated_income: fullHousehold.estimated_income
            };
            setStorageItem('household_income_fallback', incomeFallback);
          }
          if (fullHousehold.gift_history !== undefined) {
            const giftFallback = getStorageItem<Record<string, Household['gift_history']>>('household_gift_fallback', {});
            giftFallback[fullHousehold.id] = fullHousehold.gift_history;
            setStorageItem('household_gift_fallback', giftFallback);
          }
          if (fullHousehold.is_away_household !== undefined || fullHousehold.away_note !== undefined) {
            const awayFallback = getStorageItem<Record<string, { is_away_household?: boolean; away_note?: string }>>('household_away_fallback', {});
            awayFallback[fullHousehold.id] = {
              is_away_household: fullHousehold.is_away_household,
              away_note: fullHousehold.away_note
            };
            setStorageItem('household_away_fallback', awayFallback);
          }
          if (fullHousehold.agri_data !== undefined) {
            const agriFallback = getStorageItem<Record<string, Household['agri_data']>>('household_agri_fallback', {});
            agriFallback[fullHousehold.id] = fullHousehold.agri_data;
            setStorageItem('household_agri_fallback', agriFallback);
          }

          // Bước -1: Chỉ bỏ cột agri_data (giữ nguyên vắng mặt, quà tặng, thu nhập, liệt sỹ)
          const { agri_data: _ag, ...withoutAgriPayload } = payload as any;
          const retryAgri = await supabase.from('households').upsert(withoutAgriPayload).select().single();
          let savedRow = retryAgri.data;
          let retryError = retryAgri.error;

          // Bước 0: Nếu vẫn lỗi thiếu cột, bỏ tiếp 2 cột vắng mặt cả hộ
          let withoutAwayPayload = withoutAgriPayload;
          if (retryError && isMissingColumnErr(retryError)) {
            const { is_away_household: _iah, away_note: _an, ...rest } = withoutAgriPayload;
            withoutAwayPayload = rest;
            const retryAway = await supabase.from('households').upsert(withoutAwayPayload).select().single();
            savedRow = retryAway.data;
            retryError = retryAway.error;
          }

          // Bước 1: Nếu vẫn lỗi thiếu cột, bỏ tiếp cột gift_history
          let withoutGiftPayload = withoutAwayPayload;
          if (retryError && isMissingColumnErr(retryError)) {
            const { gift_history: _gh, ...rest } = withoutAwayPayload;
            withoutGiftPayload = rest;
            const retry0 = await supabase.from('households').upsert(withoutGiftPayload).select().single();
            savedRow = retry0.data;
            retryError = retry0.error;
          }

          // Bước 2: Nếu vẫn lỗi thiếu cột, bỏ tiếp 2 cột thu nhập mới
          let withoutIncomePayload = withoutGiftPayload;
          if (retryError && isMissingColumnErr(retryError)) {
            const { income_level: _il, estimated_income: _ei, ...rest } = withoutGiftPayload;
            withoutIncomePayload = rest;
            const retry1 = await supabase.from('households').upsert(withoutIncomePayload).select().single();
            savedRow = retry1.data;
            retryError = retry1.error;
          }

          // Bước 3: Nếu vẫn lỗi thiếu cột (chưa migrate cột liệt sỹ), bỏ luôn các cột liệt sỹ
          if (retryError && isMissingColumnErr(retryError)) {
            const { martyr_name, martyr_object_type, bank_account_number, bank_name,
                    bank_account_holder, bank_account_holder_cccd, martyr_relation,
                    ...basePayload } = withoutIncomePayload;
            const retry2 = await supabase.from('households').upsert(basePayload).select().single();
            savedRow = retry2.data;
            retryError = retry2.error;
          }

          if (retryError) {
            handleDbError('lưu hộ dân', retryError);
            throw new Error(`Không thể lưu hộ dân: ${retryError.message}`);
          }
          if (savedRow) {
            const mergedSaved: Household = {
              ...savedRow,
              income_level: savedRow.income_level ?? fullHousehold.income_level,
              estimated_income: savedRow.estimated_income ?? fullHousehold.estimated_income,
              gift_history: Array.isArray(savedRow.gift_history) ? savedRow.gift_history : fullHousehold.gift_history,
              is_away_household: typeof savedRow.is_away_household === 'boolean' ? savedRow.is_away_household : fullHousehold.is_away_household,
              away_note: savedRow.away_note ?? fullHousehold.away_note,
              agri_data: savedRow.agri_data ?? fullHousehold.agri_data
            };
            const households = getStorageItem<Household[]>('households', seedHouseholds);
            const index = households.findIndex(h => h.id === household.id);
            if (index >= 0) households[index] = mergedSaved;
            else households.push(mergedSaved);
            setStorageItem('households', households);
            await appCache.invalidate('households');
            return mergedSaved;
          }
        } else {
          handleDbError('lưu hộ dân', error);
          throw new Error(`Không thể lưu hộ dân: ${error.message}`);
        }
      }
      if (data) {
        const households = getStorageItem<Household[]>('households', seedHouseholds);
        const index = households.findIndex(h => h.id === household.id);
        if (index >= 0) households[index] = data;
        else households.push(data);
        setStorageItem('households', households);
        await appCache.invalidate('households');
        return data;
      }
    }
    // Fallback: chỉ lưu localStorage khi không có kết nối Supabase
    const households = getStorageItem<Household[]>('households', seedHouseholds);
    const index = households.findIndex(h => h.id === household.id);
    if (index >= 0) {
      households[index] = fullHousehold;
    } else {
      households.push(fullHousehold);
    }
    setStorageItem('households', households);
    await appCache.invalidate('households');
    return fullHousehold;
  },

  deleteHousehold: async (id: string): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('households').delete().eq('id', id);
        if (error) {
          handleDbError('xóa hộ dân', error);
          throw new Error(error.message || 'Lỗi khi xóa hộ dân trên máy chủ');
        }
      } catch (e: any) {
        console.error('Supabase deleteHousehold error:', e);
        throw e;
      }
    }
    const households = getStorageItem<Household[]>('households', seedHouseholds);
    const filtered = households.filter(h => h.id !== id);
    setStorageItem('households', filtered);
    
    // Cascading delete for residents in this household in LocalStorage
    const residents = getStorageItem<Resident[]>('residents', seedResidents);
    const filteredResidents = residents.filter(r => r.household_id !== id);
    setStorageItem('residents', filteredResidents);
    await appCache.invalidate('households');
    await appCache.invalidate('residents');
    return true;
  },
  saveHouseholdsBulk: async (households: Household[]): Promise<boolean> => {
    if (households.length === 0) return true;
    const fullHouseholds = households.map(h => ({
      ...h,
      created_at: h.created_at || new Date().toISOString()
    }));
    
    if (supabase) {
      const uId = await getSessionUserId();
      const wardId = localStorage.getItem('user_ward_id') || undefined;
      const payload = fullHouseholds.map(h => enrichPayload({
        ...h,
        user_id: h.user_id || uId,
        ward_id: h.ward_id || wardId,
        head_of_household_id: h.head_of_household_id || null
      }));
      
      // Chia nhỏ thành các chunks (mỗi chunk 100 bản ghi) để tránh lỗi Timeout/Rate limit
      const chunkSize = 100;
      for (let i = 0; i < payload.length; i += chunkSize) {
        const chunk = payload.slice(i, i + chunkSize);
        const { error } = await supabase.from('households').upsert(chunk);
        if (error) {
          const isMissingCol = error.message?.toLowerCase().includes('column') ||
            error.code === '42703' ||
            error.code === 'PGRST204' ||
            error.message?.toLowerCase().includes('schema cache');
          if (isMissingCol) {
            const safeChunk = chunk.map((item: any) => {
              const { income_level: _il, estimated_income: _ei, gift_history: _gh, is_away_household: _iah, away_note: _an, agri_data: _ag, ...rest } = item;
              return rest;
            });
            const { error: error2 } = await supabase.from('households').upsert(safeChunk);
            if (error2) {
              handleDbError('lưu danh sách hộ dân (bulk)', error2);
              throw new Error(`Không thể lưu hộ dân: ${error2.message}`);
            }
          } else {
            handleDbError('lưu danh sách hộ dân (bulk)', error);
            throw new Error(`Không thể lưu hộ dân: ${error.message}`);
          }
        }
      }
      return true;
    }
    
    // Fallback LocalStorage
    const currentHouseholds = getStorageItem<Household[]>('households', seedHouseholds);
    fullHouseholds.forEach(h => {
      const idx = currentHouseholds.findIndex(ext => ext.id === h.id);
      if (idx >= 0) currentHouseholds[idx] = h;
      else currentHouseholds.push(h);
    });
    setStorageItem('households', currentHouseholds);
    await appCache.invalidate('households');
    return true;
  },

  // --- Residents ---
  getResidents: async (forceRefresh = false): Promise<Resident[]> => {
    const tenantFilter = getTenantFilter();
    const cacheKey = `residents_${tenantFilter?.field || 'all'}_${tenantFilter?.value || 'all'}`;

    if (!forceRefresh) {
      const freshCached = await appCache.get<Resident[]>(cacheKey, 30 * 1000);
      if (freshCached && freshCached.length > 0) return freshCached;

      const staleCached = await (appCache as any).getStale?.(cacheKey);
      if (staleCached && staleCached.length > 0) {
        setTimeout(() => {
          db.getResidents(true).then(fresh => {
            if (fresh && fresh.length > 0) {
              window.dispatchEvent(new CustomEvent('db-changed', { detail: { fromRemote: true, silent: true, table: 'residents' } }));
            }
          }).catch(() => {});
        }, 10);
        return staleCached;
      }
    }

    return appCache.dedupe(cacheKey, async () => {
      if (supabase) {
        try {
          const allData = await fetchAllParallel<any>(
            (opts) => {
              let q = supabase!.from('residents').select('*', opts).order('created_at', { ascending: true }).order('id', { ascending: true });
              if (tenantFilter) q = q.eq(tenantFilter.field, tenantFilter.value);
              return q;
            }
          );
          if (allData.length > 0) {
            const currentYear = new Date().getFullYear();
            const mapped = allData.map((r: any) => {
              const dobYear = r.dob ? new Date(r.dob).getFullYear() : 0;
              return {
                ...r,
                is_senior: dobYear > 0 ? (currentYear - dobYear) >= 80 : false
              };
            });
            await appCache.set(cacheKey, mapped);
            return mapped;
          }
        } catch (e) {
          console.error('Supabase getResidents error, falling back to local storage', e);
        }
      }
      const list = getStorageItem<Resident[]>('residents', seedResidents);
      return list.sort((a, b) => {
        const diff = new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
        if (diff !== 0) return diff;
        return a.id.localeCompare(b.id);
      });
    });
  },
  saveResident: async (resident: Omit<Resident, 'created_at' | 'is_senior'> & { created_at?: string; is_senior?: boolean }): Promise<Resident> => {
    const dobYear = new Date(resident.dob).getFullYear();
    const currentYear = new Date().getFullYear();
    const isSenior = (currentYear - dobYear) >= 80;
    
    const fullResident: Resident = {
      ...resident,
      is_senior: isSenior,
      created_at: resident.created_at || new Date().toISOString()
    };
    if (supabase) {
      const uId = await getSessionUserId();
      const { is_senior, ...dbPayload } = enrichPayload({ 
        ...fullResident, 
        user_id: fullResident.user_id || uId,
        ward_id: fullResident.ward_id || localStorage.getItem('user_ward_id') || undefined,
        household_id: fullResident.household_id || null
      });
      let { data, error } = await supabase.from('residents').upsert(dbPayload).select().single();
      if (error) {
        const isMissingColumn = error.message?.toLowerCase().includes('column') || 
                                error.code === '42703' ||
                                error.message?.toLowerCase().includes('does not exist');
        if (isMissingColumn && (dbPayload as any).cccd_issue_date) {
          console.warn('Cột cccd_issue_date chưa được tạo trên Supabase. Lưu tạm không có ngày cấp CCCD. Hãy chạy SQL migration.');
          const { cccd_issue_date, ...basePayload } = dbPayload as any;
          const retryRes = await supabase.from('residents').upsert(basePayload).select().single();
          data = retryRes.data;
          error = retryRes.error;
        }
      }
      if (error) {
        handleDbError('lưu nhân khẩu', error);
        throw new Error(`Không thể lưu nhân khẩu: ${error.message}`);
      }
      if (data) {
        const fullRes = {
          ...data,
          cccd_issue_date: fullResident.cccd_issue_date,
          is_senior: fullResident.is_senior
        } as Resident;
        const residents = getStorageItem<Resident[]>('residents', seedResidents);
        const index = residents.findIndex(r => r.id === resident.id);
        if (index >= 0) residents[index] = fullRes;
        else residents.push(fullRes);
        setStorageItem('residents', residents);
        await appCache.invalidate('residents');
        return fullRes;
      }
    }
    // Fallback: chỉ lưu localStorage khi không có kết nối Supabase
    const residents = getStorageItem<Resident[]>('residents', seedResidents);
    const index = residents.findIndex(r => r.id === resident.id);
    if (index >= 0) {
      residents[index] = fullResident;
    } else {
      residents.push(fullResident);
    }
    setStorageItem('residents', residents);
    await appCache.invalidate('residents');
    return fullResident;
  },
  deleteResident: async (id: string): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('residents').delete().eq('id', id);
        if (error) {
          handleDbError('xóa nhân khẩu', error);
          throw new Error(error.message || 'Lỗi khi xóa nhân khẩu trên máy chủ');
        }
      } catch (e: any) {
        console.error('Supabase deleteResident error:', e);
        throw e;
      }
    }
    const residents = getStorageItem<Resident[]>('residents', seedResidents);
    const filtered = residents.filter(r => r.id !== id);
    setStorageItem('residents', filtered);
    await appCache.invalidate('residents');
    return true;
  },
  saveResidentsBulk: async (residents: Resident[]): Promise<boolean> => {
    if (residents.length === 0) return true;
    
    const currentYear = new Date().getFullYear();
    const fullResidents = residents.map(r => {
      const dobYear = new Date(r.dob).getFullYear();
      return {
        ...r,
        is_senior: (currentYear - dobYear) >= 80,
        created_at: r.created_at || new Date().toISOString()
      };
    });

    if (supabase) {
      const uId = await getSessionUserId();
      const wardId = localStorage.getItem('user_ward_id') || undefined;
      const payload = fullResidents.map(r => {
        const { is_senior, ...rest } = r;
        return enrichPayload({
          ...rest,
          user_id: r.user_id || uId,
          ward_id: r.ward_id || wardId,
          household_id: rest.household_id || null
        });
      });
      
      const chunkSize = 100;
      for (let i = 0; i < payload.length; i += chunkSize) {
        const chunk = payload.slice(i, i + chunkSize);
        const { error } = await supabase.from('residents').upsert(chunk);
        if (error) {
          handleDbError('lưu danh sách nhân khẩu (bulk)', error);
          throw new Error(`Không thể lưu nhân khẩu: ${error.message}`);
        }
      }
      await appCache.invalidate('residents');
      return true;
    }

    const currentResidents = getStorageItem<Resident[]>('residents', seedResidents);
    fullResidents.forEach(r => {
      const idx = currentResidents.findIndex(ext => ext.id === r.id);
      if (idx >= 0) currentResidents[idx] = r;
      else currentResidents.push(r);
    });
    setStorageItem('residents', currentResidents);
    await appCache.invalidate('residents');
    return true;
  },
  deleteAllData: async (): Promise<boolean> => {
    if (supabase) {
      const uId = await getSessionUserId();
      try {
        // Xóa residents trước (khóa ngoại) rồi xóa households
        const resDelete = await supabase.from('residents').delete().eq('user_id', uId);
        if (resDelete.error) throw resDelete.error;
        
        const hhDelete = await supabase.from('households').delete().eq('user_id', uId);
        if (hhDelete.error) throw hhDelete.error;
        await appCache.invalidate('');
        return true;
      } catch (e) {
        console.error('Lỗi khi xóa toàn bộ dữ liệu:', e);
        return false;
      }
    }
    setStorageItem('residents', []);
    setStorageItem('households', []);
    await appCache.invalidate('');
    return true;
  },

  // --- Financial Records ---
  getFinancialRecords: async (forceRefresh = false): Promise<FinancialRecord[]> => {
    const tenantFilter = getTenantFilter();
    const cacheKey = `financial_records_${tenantFilter?.field || 'all'}_${tenantFilter?.value || 'all'}`;

    if (!forceRefresh) {
      const freshCached = await appCache.get<FinancialRecord[]>(cacheKey, 30 * 1000);
      if (freshCached && freshCached.length > 0) return freshCached;

      const staleCached = await (appCache as any).getStale?.(cacheKey);
      if (staleCached && staleCached.length > 0) {
        setTimeout(() => {
          db.getFinancialRecords(true).then(fresh => {
            if (fresh && fresh.length > 0) {
              window.dispatchEvent(new CustomEvent('db-changed', { detail: { fromRemote: true, silent: true, table: 'financial_records' } }));
            }
          }).catch(() => {});
        }, 10);
        return staleCached;
      }
    }

    return appCache.dedupe(cacheKey, async () => {
      if (supabase) {
        try {
          const allData = await fetchAllParallel<any>(
            (opts) => {
              let q = supabase!.from('financial_records').select('*', opts).order('created_at', { ascending: true }).order('id', { ascending: true });
              if (tenantFilter) q = q.eq(tenantFilter.field, tenantFilter.value);
              return q;
            }
          );
          const localRecords = getStorageItem<FinancialRecord[]>('financial_records', seedFinancialRecords);
          const localMap = new Map(localRecords.map(r => [r.id, r]));
          const mergedData = allData.map((remote: any) => {
            const local = localMap.get(remote.id);
            let payerName = remote.payer || local?.payer || '';
            if (!payerName && remote.description) {
              const match = remote.description.match(/\[(?:Payer|NguoiNhan|Người nhận|Người nộp):\s*([^\]]+)\]/i);
              if (match) payerName = match[1].trim();
            }
            return { ...remote, payer: payerName };
          });
          if (mergedData.length > 0) {
            await appCache.set(cacheKey, mergedData);
          }
          return mergedData;
        } catch (e) {
          console.error('Supabase getFinancialRecords error, falling back to local storage', e);
        }
      }
      const list = getStorageItem<FinancialRecord[]>('financial_records', seedFinancialRecords);
      return [...list].sort((a, b) => {
        const diff = new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
        if (diff !== 0) return diff;
        return a.id.localeCompare(b.id);
      });
    });
  },
  saveFinancialRecord: async (record: Omit<FinancialRecord, 'created_at'> & { created_at?: string }): Promise<FinancialRecord> => {
    let descriptionWithPayer = record.description || '';
    if (record.payer && record.payer.trim()) {
      descriptionWithPayer = descriptionWithPayer.replace(/\[(?:Payer|NguoiNhan|Người nhận|Người nộp):[^\]]+\]/gi, '').trim();
      descriptionWithPayer += ` [Payer: ${record.payer.trim()}]`;
    }

    const fullRecord: FinancialRecord = {
      ...record,
      description: descriptionWithPayer,
      created_at: record.created_at || new Date().toISOString()
    };

    if (supabase) {
      try {
        const uId = await getSessionUserId();
        const payload = enrichPayload({ ...fullRecord, user_id: uId });
        let { data, error } = await supabase.from('financial_records').upsert(payload).select().single();
        
        // Nếu DB chưa có cột 'payer', tự động lược bỏ 'payer' khi lưu Supabase để tránh lỗi HTTP 400
        if (error && (payload as any).payer !== undefined) {
          const sanitizedPayload = { ...payload };
          delete (sanitizedPayload as any).payer;
          const retryRes = await supabase.from('financial_records').upsert(sanitizedPayload).select().single();
          if (!retryRes.error) {
            data = { ...retryRes.data, payer: fullRecord.payer };
            error = null;
          }
        }

        if (error) handleDbError('lưu bản ghi thu chi', error);
        if (!error && data) {
          const records = getStorageItem<FinancialRecord[]>('financial_records', seedFinancialRecords);
          const index = records.findIndex(r => r.id === record.id);
          if (index >= 0) {
            records[index] = fullRecord;
          } else {
            records.push(fullRecord);
          }
          setStorageItem('financial_records', records);
          await appCache.invalidate('financial_records');
          return {
            ...fullRecord,
            ...data,
            payer: fullRecord.payer
          };
        }
      } catch (e) {
        console.error('Supabase saveFinancialRecord error, saving to local storage', e);
      }
    }
    const records = getStorageItem<FinancialRecord[]>('financial_records', seedFinancialRecords);
    const index = records.findIndex(r => r.id === record.id);
    if (index >= 0) {
      records[index] = fullRecord;
    } else {
      records.push(fullRecord);
    }
    setStorageItem('financial_records', records);
    await appCache.invalidate('financial_records');
    return fullRecord;
  },
  deleteFinancialRecord: async (id: string): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('financial_records').delete().eq('id', id);
        if (error) handleDbError('xóa bản ghi thu chi', error);
        if (!error) {
          await appCache.invalidate('financial_records');
          return true;
        }
      } catch (e) {
        console.error('Supabase deleteFinancialRecord error, falling back to local storage', e);
      }
    }
    const records = getStorageItem<FinancialRecord[]>('financial_records', seedFinancialRecords);
    const filtered = records.filter(r => r.id !== id);
    setStorageItem('financial_records', filtered);
    await appCache.invalidate('financial_records');
    return true;
  },

  // --- Complaints ---
  getComplaints: async (): Promise<Complaint[]> => {
    if (supabase) {
      try {
        let query = supabase.from('complaints').select('*');
        const tenantFilter = getTenantFilter();
        if (tenantFilter) {
          query = query.eq(tenantFilter.field, tenantFilter.value);
        }
        const { data, error } = await query
          .order('created_at', { ascending: true })
          .order('id', { ascending: true });
        if (error) handleDbError('tải danh sách phản ánh', error);
        if (!error && data) return data;
      } catch (e) {
        console.error('Supabase getComplaints error, falling back to local storage', e);
      }
    }
    const list = getStorageItem<Complaint[]>('complaints', seedComplaints);
    return [...list].sort((a, b) => {
      const diff = new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });
  },
  saveComplaint: async (complaint: Omit<Complaint, 'created_at'> & { created_at?: string }): Promise<Complaint> => {
    const fullComplaint: Complaint = {
      ...complaint,
      created_at: complaint.created_at || new Date().toISOString()
    };
    if (supabase) {
      try {
        const uId = await getSessionUserId();
        const payload = enrichPayload({ ...fullComplaint, user_id: uId });
        const { data, error } = await supabase.from('complaints').upsert(payload).select().single();
        if (error) handleDbError('gửi phản ánh', error);
        if (!error && data) return data;
      } catch (e) {
        console.error('Supabase saveComplaint error, saving to local storage', e);
      }
    }
    const complaints = getStorageItem<Complaint[]>('complaints', seedComplaints);
    const index = complaints.findIndex(c => c.id === complaint.id);
    if (index >= 0) {
      complaints[index] = fullComplaint;
    } else {
      complaints.push(fullComplaint);
    }
    setStorageItem('complaints', complaints);
    return fullComplaint;
  },
  deleteComplaint: async (id: string): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('complaints').delete().eq('id', id);
        if (error) {
          handleDbError('xóa phản ánh kiến nghị', error);
          return false;
        }
        return true;
      } catch (e) {
        console.error('Supabase deleteComplaint error, falling back to local storage', e);
      }
    }
    const complaints = getStorageItem<Complaint[]>('complaints', seedComplaints);
    const filtered = complaints.filter(c => c.id !== id);
    setStorageItem('complaints', filtered);
    return true;
  },

  // --- Meetings ---
  getMeetings: async (): Promise<Meeting[]> => {
    if (supabase) {
      try {
        let query = supabase.from('meetings').select('*');
        const tenantFilter = getTenantFilter();
        if (tenantFilter) {
          query = query.eq(tenantFilter.field, tenantFilter.value);
        }
        const { data, error } = await query
          .order('created_at', { ascending: true })
          .order('id', { ascending: true });
        if (error) handleDbError('tải danh sách cuộc họp', error);
        if (!error && data) {
          return data.map((m: any) => {
            // Giải mã loại cuộc họp từ group_id (dạng 'groupId|type')
            // hoặc từ cột type (nếu DB đã có cột này)
            let meetingType: string = m.type || 'general';
            let groupId: string = m.group_id || '';
            if (groupId.includes('|')) {
              const parts = groupId.split('|');
              groupId = parts[0];
              meetingType = parts[1] || 'general';
            }
            return { ...m, group_id: groupId, type: meetingType };
          }) as Meeting[];
        }
      } catch (e) {
        console.error('Supabase getMeetings error, falling back to local storage', e);
      }
    }
    const list = getStorageItem<Meeting[]>('meetings', seedMeetings);
    return [...list].sort((a, b) => {
      const diff = new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });
  },
  saveMeeting: async (meeting: Omit<Meeting, 'created_at'> & { created_at?: string }): Promise<Meeting> => {
    const fullMeeting: Meeting = {
      ...meeting,
      created_at: meeting.created_at || new Date().toISOString()
    };
    if (supabase) {
      try {
        const uId = await getSessionUserId();
        // Gửi trực tiếp cột type và vẫn lưu group_id mã hóa để tương thích ngược
        const meetingType = fullMeeting.type || 'general';
        const encodedGroupId = (fullMeeting.group_id || 'NAM_SAM_SON_01') + '|' + meetingType;
        const payload = enrichPayload({ 
          ...fullMeeting, 
          group_id: encodedGroupId, 
          type: meetingType, 
          user_id: uId 
        });
        const { data, error } = await supabase.from('meetings').upsert(payload).select().single();
        if (error) handleDbError('lưu thông tin cuộc họp', error);
        if (!error && data) return { ...data, type: meetingType || 'general' } as Meeting;
      } catch (e) {
        console.error('Supabase saveMeeting error, saving to local storage', e);
      }
    }
    const meetings = getStorageItem<Meeting[]>('meetings', seedMeetings);
    const index = meetings.findIndex(m => m.id === meeting.id);
    if (index >= 0) {
      meetings[index] = fullMeeting;
    } else {
      meetings.push(fullMeeting);
    }
    setStorageItem('meetings', meetings);
    return fullMeeting;
  },
  deleteMeeting: async (id: string): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('meetings').delete().eq('id', id);
        if (error) handleDbError('xóa thông tin cuộc họp', error);
        if (!error) return true;
      } catch (e) {
        console.error('Supabase deleteMeeting error, falling back to local storage', e);
      }
    }
    const meetings = getStorageItem<Meeting[]>('meetings', seedMeetings);
    const filtered = meetings.filter(m => m.id !== id);
    setStorageItem('meetings', filtered);
    return true;
  },

  // --- Documents ---
  getDocuments: async (): Promise<Document[]> => {
    if (supabase) {
      try {
        // Không dùng .neq('id', 'CONFIG_PIN') vì cột id là UUID, không so sánh được với chuỗi text
        // Thay vào đó lọc bằng JavaScript sau khi nhận dữ liệu
        let query = supabase.from('documents').select('*').order('upload_date', { ascending: false });
        const tenantFilter = getTenantFilter();
        if (tenantFilter) {
          query = query.eq(tenantFilter.field, tenantFilter.value);
        }
        const { data, error } = await query;
        if (error) handleDbError('tải danh sách tài liệu', error);
        if (!error && data) return data.filter((d: any) => d.id !== 'CONFIG_PIN');
      } catch (e) {
        console.error('Supabase getDocuments error, falling back to local storage', e);
      }
    }
    const list = getStorageItem<Document[]>('documents', seedDocuments);
    return list.filter(d => d.id !== 'CONFIG_PIN');
  },
  saveDocument: async (doc: Document): Promise<Document> => {
    if (supabase) {
      try {
        const uId = await getSessionUserId();
        const payload = enrichPayload({ ...doc, user_id: uId });
        const { data, error } = await supabase.from('documents').upsert(payload).select().single();
        if (error) handleDbError('lưu tài liệu', error);
        if (!error && data) return data;
      } catch (e) {
        console.error('Supabase saveDocument error, saving to local storage', e);
      }
    }
    const docs = getStorageItem<Document[]>('documents', seedDocuments);
    const index = docs.findIndex(d => d.id === doc.id);
    if (index >= 0) {
      docs[index] = doc;
    } else {
      docs.unshift(doc); // newest first
    }
    setStorageItem('documents', docs);
    return doc;
  },

  // --- Security Logs ---
  getSecurityLogs: async (): Promise<SecurityLog[]> => {
    if (supabase) {
      try {
        let query = supabase.from('security_logs').select('*').order('date', { ascending: false });
        const tenantFilter = getTenantFilter();
        if (tenantFilter) {
          query = query.eq(tenantFilter.field, tenantFilter.value);
        }
        const { data, error } = await query;
        if (error) handleDbError('tải nhật ký an ninh', error);
        if (!error && data) return data;
      } catch (e) {
        console.error('Supabase getSecurityLogs error, falling back to local storage', e);
      }
    }
    return getStorageItem<SecurityLog[]>('security_logs', seedSecurityLogs);
  },
  saveSecurityLog: async (log: SecurityLog): Promise<SecurityLog> => {
    if (supabase) {
      try {
        const uId = await getSessionUserId();
        const payload = enrichPayload({ ...log, user_id: uId });
        const { data, error } = await supabase.from('security_logs').upsert(payload).select().single();
        if (error) handleDbError('lưu nhật ký an ninh', error);
        if (!error && data) return data;
      } catch (e) {
        console.error('Supabase saveSecurityLog error, saving to local storage', e);
      }
    }
    const logs = getStorageItem<SecurityLog[]>('security_logs', seedSecurityLogs);
    const index = logs.findIndex(s => s.id === log.id);
    if (index >= 0) {
      logs[index] = log;
    } else {
      logs.unshift(log); // newest first
    }
    setStorageItem('security_logs', logs);
    return log;
  },
  deleteSecurityLog: async (id: string): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('security_logs').delete().eq('id', id);
        if (error) {
          handleDbError('xóa nhật ký an ninh', error);
          return false;
        }
        return true;
      } catch (e) {
        console.error('Supabase deleteSecurityLog error, falling back to local storage', e);
      }
    }
    const logs = getStorageItem<SecurityLog[]>('security_logs', seedSecurityLogs);
    const filtered = logs.filter(s => s.id !== id);
    setStorageItem('security_logs', filtered);
    return true;
  },

  // --- Environment Logs ---
  getEnvironmentLogs: async (): Promise<EnvironmentLog[]> => {
    if (supabase) {
      try {
        let query = supabase.from('environment_logs').select('*').order('last_cleaned', { ascending: false });
        const tenantFilter = getTenantFilter();
        if (tenantFilter) {
          query = query.eq(tenantFilter.field, tenantFilter.value);
        }
        const { data, error } = await query;
        if (error) handleDbError('tải nhật ký môi trường', error);
        if (!error && data) return data;
      } catch (e) {
        console.error('Supabase getEnvironmentLogs error, falling back to local storage', e);
      }
    }
    return getStorageItem<EnvironmentLog[]>('environment_logs', seedEnvironmentLogs);
  },
  saveEnvironmentLog: async (log: EnvironmentLog): Promise<EnvironmentLog> => {
    if (supabase) {
      try {
        const uId = await getSessionUserId();
        const payload = enrichPayload({ ...log, user_id: uId });
        const { data, error } = await supabase.from('environment_logs').upsert(payload).select().single();
        if (error) handleDbError('lưu nhật ký môi trường', error);
        if (!error && data) return data;
      } catch (e) {
        console.error('Supabase saveEnvironmentLog error, saving to local storage', e);
      }
    }
    const logs = getStorageItem<EnvironmentLog[]>('environment_logs', seedEnvironmentLogs);
    const index = logs.findIndex(l => l.id === log.id);
    if (index >= 0) {
      logs[index] = log;
    } else {
      logs.push(log);
    }
    setStorageItem('environment_logs', logs);
    return log;
  },
  deleteEnvironmentLog: async (id: string): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('environment_logs').delete().eq('id', id);
        if (error) {
          handleDbError('xóa nhật ký môi trường', error);
          return false;
        }
        return true;
      } catch (e) {
        console.error('Supabase deleteEnvironmentLog error, falling back to local storage', e);
      }
    }
    const logs = getStorageItem<EnvironmentLog[]>('environment_logs', seedEnvironmentLogs);
    const filtered = logs.filter(l => l.id !== id);
    setStorageItem('environment_logs', filtered);
    return true;
  },

  // --- Policy Activities ---
  getActivityPrograms: async (): Promise<PolicyActivity[]> => {
    if (supabase) {
      try {
        let query = supabase.from('policy_activities').select('*').order('date', { ascending: false });
        const tenantFilter = getTenantFilter();
        if (tenantFilter) {
          query = query.eq(tenantFilter.field, tenantFilter.value);
        }
        const { data, error } = await query;
        if (error) handleDbError('tải chương trình chính sách', error);
        if (!error && data) {
          return data.map((item: any) => ({
            id: item.id,
            title: item.title,
            desc: item.description,
            targetGroup: item.target_group,
            date: item.date,
            created_at: item.created_at
          }));
        }
      } catch (e) {
        console.error('Supabase getActivityPrograms error, falling back to local storage', e);
      }
    }
    return getStorageItem<PolicyActivity[]>('policy_activities', seedPolicyActivities);
  },
  saveActivityProgram: async (act: PolicyActivity): Promise<PolicyActivity> => {
    if (supabase) {
      try {
        const uId = await getSessionUserId();
        const dbPayload = enrichPayload({
          id: act.id,
          title: act.title,
          description: act.desc,
          target_group: act.targetGroup,
          date: act.date,
          created_at: act.created_at || new Date().toISOString(),
          user_id: uId
        });
        const { data, error } = await supabase.from('policy_activities').upsert(dbPayload).select().single();
        if (error) handleDbError('lưu chương trình chính sách', error);
        if (!error && data) {
          return {
            id: data.id,
            title: data.title,
            desc: data.description,
            targetGroup: data.target_group,
            date: data.date,
            created_at: data.created_at
          };
        }
      } catch (e) {
        console.error('Supabase saveActivityProgram error, saving to local storage', e);
      }
    }
    const acts = getStorageItem<PolicyActivity[]>('policy_activities', seedPolicyActivities);
    const index = acts.findIndex(a => a.id === act.id);
    if (index >= 0) {
      acts[index] = act;
    } else {
      acts.unshift(act); // newest first
    }
    setStorageItem('policy_activities', acts);
    return act;
  },
  deletePolicyActivity: async (id: string): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('policy_activities').delete().eq('id', id);
        if (error) {
          handleDbError('xóa chương trình chính sách', error);
          return false;
        }
        return true;
      } catch (e) {
        console.error('Supabase deletePolicyActivity error, falling back to local storage', e);
      }
    }
    const acts = getStorageItem<PolicyActivity[]>('policy_activities', seedPolicyActivities);
    const filtered = acts.filter(a => a.id !== id);
    setStorageItem('policy_activities', filtered);
    return true;
  },
  getGroupId: (): string => {
    return localStorage.getItem('group_id') || 'NAM_SAM_SON_01';
  },
  getGuestPin: async (): Promise<string> => {
    const tenantId = localStorage.getItem('guest_tenant_id');
    if (!tenantId) {
      return localStorage.getItem('guest_access_pin') || '1234';
    }
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('app_config')
          .select('value')
          .eq('key', 'guest_pin')
          .eq('user_id', tenantId);
        if (error) throw new Error(error.message);
        if (data && data.length > 0) {
          return data[0].value;
        }
      } catch (e) {
        console.error('Supabase getGuestPin error', e);
      }
    }
    return localStorage.getItem('guest_access_pin') || '1234';
  },
  saveGuestPin: async (pin: string): Promise<void> => {
    localStorage.setItem('guest_access_pin', pin);
    if (!supabase) {
      console.warn('saveGuestPin: supabase la null, chi luu localStorage');
      return;
    }
    const uId = await getSessionUserId();
    const { error } = await supabase
      .from('app_config')
      .upsert({ user_id: uId, key: 'guest_pin', value: pin, updated_at: new Date().toISOString() });
    if (error) {
      throw new Error(`${error.message} (code: ${error.code})`);
    }
    console.log('saveGuestPin: da luu PIN thanh cong vao app_config:', pin);
  },
  getRolePin: async (role: string, tenantId?: string): Promise<string> => {
    const tId = tenantId || localStorage.getItem('guest_tenant_id') || localStorage.getItem('tenant_id');
    const defaultPins: Record<string, string> = { admin: '9999', to_truong: '0000', bi_thu: '1111', mat_tran: '2222', chung: '3333', chi_hoi_phu_nu: '4444', ke_toan: '5555', an_ninh: '6666', thu_quy: '7777' };
    if (!tId) {
      return localStorage.getItem(`role_pin_${role}`) || defaultPins[role];
    }
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('app_config')
          .select('value')
          .eq('key', `role_pin_${role}`)
          .eq('user_id', tId);
        if (!error && data && data.length > 0) {
          return data[0].value;
        }
      } catch (e) {
        console.error(`getRolePin ${role} error`, e);
      }
    }
    return localStorage.getItem(`role_pin_${role}`) || defaultPins[role];
  },
  saveRolePin: async (role: string, pin: string): Promise<void> => {
    localStorage.setItem(`role_pin_${role}`, pin);
    if (!supabase) {
      console.warn(`saveRolePin ${role}: supabase la null`);
      return;
    }
    try {
      const uId = await getSessionUserId();
      const { error } = await supabase
        .from('app_config')
        .upsert({ user_id: uId, key: `role_pin_${role}`, value: pin, updated_at: new Date().toISOString() });
      if (error) throw error;
    } catch (e) {
      console.error(`saveRolePin ${role} error`, e);
    }
  },

  // --- Meeting Minutes ---
  getMeetingMinutes: async (): Promise<MeetingMinutesData[]> => {
    if (supabase) {
      try {
        let query = supabase.from('meeting_minutes').select('*').order('created_at', { ascending: false });
        const tenantFilter = getTenantFilter();
        if (tenantFilter) {
          query = query.eq(tenantFilter.field, tenantFilter.value);
        }
        const { data, error } = await query;
        if (error) handleDbError('tải danh sách biên bản cuộc họp', error);
        if (!error && data) return data;
      } catch (e) {
        console.error('Supabase getMeetingMinutes error, falling back to local storage', e);
      }
    }
    return getStorageItem<MeetingMinutesData[]>('meeting_minutes', []);
  },
  saveMeetingMinutes: async (minutes: MeetingMinutesData): Promise<MeetingMinutesData> => {
    if (supabase) {
      try {
        const uId = await getSessionUserId();
        const payload = enrichPayload({ ...minutes, user_id: uId });
        const { data, error } = await supabase.from('meeting_minutes').upsert(payload).select().single();
        if (error) handleDbError('lưu biên bản cuộc họp', error);
        if (!error && data) return data;
      } catch (e) {
        console.error('Supabase saveMeetingMinutes error, saving to local storage', e);
      }
    }
    const list = getStorageItem<MeetingMinutesData[]>('meeting_minutes', []);
    const index = list.findIndex(m => m.id === minutes.id);
    if (index >= 0) {
      list[index] = minutes;
    } else {
      list.push(minutes);
    }
    setStorageItem('meeting_minutes', list);
    return minutes;
  },
  deleteMeetingMinutes: async (id: string): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('meeting_minutes').delete().eq('id', id);
        if (error) handleDbError('xóa biên bản cuộc họp', error);
        if (!error) return true;
      } catch (e) {
        console.error('Supabase deleteMeetingMinutes error, falling back to local storage', e);
      }
    }
    const list = getStorageItem<MeetingMinutesData[]>('meeting_minutes', []);
    const filtered = list.filter(m => m.id !== id);
    setStorageItem('meeting_minutes', filtered);
    return true;
  },

  // --- Household Funds ---
  getHouseholdFunds: async (forceRefresh = false): Promise<HouseholdFund[]> => {
    const tenantFilter = getTenantFilter();
    const cacheKey = `household_funds_${tenantFilter?.field || 'all'}_${tenantFilter?.value || 'all'}`;

    if (!forceRefresh) {
      const freshCached = await appCache.get<HouseholdFund[]>(cacheKey, 30 * 1000);
      if (freshCached && freshCached.length > 0) return freshCached;

      const staleCached = await (appCache as any).getStale?.(cacheKey);
      if (staleCached && staleCached.length > 0) {
        setTimeout(() => {
          db.getHouseholdFunds(true).then(fresh => {
            if (fresh && fresh.length > 0) {
              window.dispatchEvent(new CustomEvent('db-changed', { detail: { fromRemote: true, silent: true, table: 'household_funds' } }));
            }
          }).catch(() => {});
        }, 10);
        return staleCached;
      }
    }

    return appCache.dedupe(cacheKey, async () => {
      if (supabase) {
        try {
          const allData = await fetchAllParallel<HouseholdFund>(
            (opts) => {
              let q = supabase!.from('household_funds').select('*', opts).order('created_at', { ascending: true }).order('id', { ascending: true });
              if (tenantFilter) q = q.eq(tenantFilter.field, tenantFilter.value);
              return q;
            }
          );
          if (allData.length > 0) {
            await appCache.set(cacheKey, allData);
          }
          return allData;
        } catch (e) {
          console.error('Supabase getHouseholdFunds error, falling back to local storage', e);
        }
      }
      return getStorageItem<HouseholdFund[]>('household_funds', []);
    });
  },
  saveHouseholdFund: async (fund: Omit<HouseholdFund, 'created_at'> & { created_at?: string }): Promise<HouseholdFund> => {
    const fullFund: HouseholdFund = {
      ...fund,
      created_at: fund.created_at || new Date().toISOString()
    };
    if (supabase) {
      try {
        const uId = await getSessionUserId();
        const payload = enrichPayload({ ...fullFund, user_id: uId });
        const { data, error } = await supabase
          .from('household_funds')
          .upsert(payload, { onConflict: 'household_id,year,fund_name' })
          .select()
          .single();
        if (error) handleDbError('lưu biên lai đóng quỹ hộ dân', error);
        if (!error && data) {
          await appCache.invalidate('household_funds');
          return data;
        }
      } catch (e) {
        console.error('Supabase saveHouseholdFund error, saving to local storage', e);
      }
    }
    const list = getStorageItem<HouseholdFund[]>('household_funds', []);
    const index = list.findIndex(f => f.household_id === fund.household_id && f.year === fund.year && f.fund_name === fund.fund_name);
    if (index >= 0) {
      list[index] = fullFund;
    } else {
      list.push(fullFund);
    }
    setStorageItem('household_funds', list);
    await appCache.invalidate('household_funds');
    return fullFund;
  },
  saveHouseholdFundsBatch: async (funds: (Omit<HouseholdFund, 'created_at'> & { created_at?: string })[]): Promise<HouseholdFund[]> => {
    if (!funds || funds.length === 0) return [];
    
    // Khử trùng lặp khóa (household_id + year + fund_name) trước khi gửi lên Supabase
    // để ngăn lỗi PostgreSQL 409: "ON CONFLICT DO UPDATE command cannot affect row a second time"
    const dedupMap = new Map<string, HouseholdFund>();
    funds.forEach(fund => {
      const full: HouseholdFund = {
        ...fund,
        created_at: fund.created_at || new Date().toISOString()
      };
      dedupMap.set(`${full.household_id}_${full.year}_${full.fund_name}`, full);
    });
    const fullFunds = Array.from(dedupMap.values());

    if (supabase) {
      try {
        const uId = await getSessionUserId();
        const payloads = fullFunds.map(f => enrichPayload({ ...f, user_id: uId }));
        const CHUNK_SIZE = 150;
        for (let i = 0; i < payloads.length; i += CHUNK_SIZE) {
          const chunk = payloads.slice(i, i + CHUNK_SIZE);
          const { error } = await supabase
            .from('household_funds')
            .upsert(chunk, { onConflict: 'household_id,year,fund_name' });
          if (error) handleDbError('lưu biên lai đóng quỹ hộ dân hàng loạt', error);
        }
        await appCache.invalidate('household_funds');
        return fullFunds;
      } catch (e) {
        console.error('Supabase saveHouseholdFundsBatch error, saving to local storage', e);
      }
    }
    const list = getStorageItem<HouseholdFund[]>('household_funds', []);
    const map = new Map<string, HouseholdFund>();
    list.forEach(f => map.set(`${f.household_id}_${f.year}_${f.fund_name}`, f));
    fullFunds.forEach(f => map.set(`${f.household_id}_${f.year}_${f.fund_name}`, f));
    const merged = Array.from(map.values());
    setStorageItem('household_funds', merged);
    await appCache.invalidate('household_funds');
    return fullFunds;
  },
  saveFinancialRecordsBatch: async (records: FinancialRecord[]): Promise<boolean> => {
    if (!records || records.length === 0) return true;
    const dedupMap = new Map<string, FinancialRecord>();
    records.forEach(r => dedupMap.set(r.id, r));
    const dedupedRecords = Array.from(dedupMap.values());

    if (supabase) {
      try {
        const uId = await getSessionUserId();
        const payloads = dedupedRecords.map(r => enrichPayload({ ...r, user_id: uId }));
        const CHUNK_SIZE = 150;
        for (let i = 0; i < payloads.length; i += CHUNK_SIZE) {
          const chunk = payloads.slice(i, i + CHUNK_SIZE);
          const { error } = await supabase.from('financial_records').upsert(chunk);
          if (error) handleDbError('lưu phiếu thu chi hàng loạt', error);
        }
        await appCache.invalidate('financial_records');
        return true;
      } catch (e) {
        console.error('Supabase saveFinancialRecordsBatch error, saving to local storage', e);
      }
    }
    const list = getStorageItem<FinancialRecord[]>('financial_records', []);
    const idSet = new Set(records.map(r => r.id));
    const kept = list.filter(r => !idSet.has(r.id));
    setStorageItem('financial_records', [...kept, ...records]);
    await appCache.invalidate('financial_records');
    return true;
  },
  deleteHouseholdFund: async (id: string): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('household_funds').delete().eq('id', id);
        if (error) handleDbError('xóa biên lai đóng quỹ', error);
        if (!error) {
          await appCache.invalidate('household_funds');
          return true;
        }
      } catch (e) {
        console.error('Supabase deleteHouseholdFund error, falling back to local storage', e);
      }
    }
    const list = getStorageItem<HouseholdFund[]>('household_funds', []);
    const filtered = list.filter(f => f.id !== id);
    setStorageItem('household_funds', filtered);
    await appCache.invalidate('household_funds');
    return true;
  },
  deleteHouseholdFundsBatch: async (ids: string[]): Promise<boolean> => {
    if (!ids || ids.length === 0) return true;
    if (supabase) {
      try {
        const { error } = await supabase.from('household_funds').delete().in('id', ids);
        if (error) handleDbError('xóa biên lai đóng quỹ hàng loạt', error);
        await appCache.invalidate('household_funds');
      } catch (e) {
        console.error('Supabase deleteHouseholdFundsBatch error, falling back to local storage', e);
      }
    }
    const idSet = new Set(ids);
    const list = getStorageItem<HouseholdFund[]>('household_funds', []);
    const filtered = list.filter(f => !idSet.has(f.id));
    setStorageItem('household_funds', filtered);
    await appCache.invalidate('household_funds');
    return true;
  },
  deleteHouseholdFundsByYear: async (year: number): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('household_funds').delete().eq('year', year);
        if (error) handleDbError('xóa quỹ theo năm', error);
        await appCache.invalidate('household_funds');
      } catch (e) {
        console.error('Supabase deleteHouseholdFundsByYear error', e);
      }
    }
    const list = getStorageItem<HouseholdFund[]>('household_funds', []);
    const filtered = list.filter(f => Number(f.year) !== year);
    setStorageItem('household_funds', filtered);
    await appCache.invalidate('household_funds');
    return true;
  },
  deleteAutoFinancialRecords: async (): Promise<boolean> => {
    if (supabase) {
      try {
        await supabase.from('financial_records').delete().ilike('description', '%[QUY_%');
        await supabase.from('financial_records').delete().eq('recorded_by', 'Hệ thống tự động');
        await appCache.invalidate('financial_records');
      } catch (e) {
        console.error('Supabase deleteAutoFinancialRecords error', e);
      }
    }
    const list = getStorageItem<FinancialRecord[]>('financial_records', []);
    const filtered = list.filter(r => r.recorded_by !== 'Hệ thống tự động' && !r.description?.includes('[QUY_'));
    setStorageItem('financial_records', filtered);
    await appCache.invalidate('financial_records');
    return true;
  },
  getFundList: (): { name: string; target: number }[] => {
    const stored = localStorage.getItem('fund_list');
    if (stored) {
      try {
        return JSON.parse(stored);
      } catch (e) {
        console.error('Failed to parse fund_list, fallback to default', e);
      }
    }

    const getOldTarget = (key: string, def: number): number => {
      const val = localStorage.getItem(key);
      if (!val) return def;
      const cleaned = val.replace(/\D/g, '');
      return parseInt(cleaned) || def;
    };

    return [
      { name: 'Quỹ Vì người nghèo', target: getOldTarget('target_vi_nguoi_ngheo', 100000) },
      { name: 'Quỹ Đền ơn đáp nghĩa', target: getOldTarget('target_den_on_dap_nghia', 70000) },
      { name: 'Quỹ Khuyến học', target: getOldTarget('target_khuyen_hoc', 50000) },
      { name: 'Quỹ an sinh xã hội', target: getOldTarget('target_an_sinh_xa_hoi', 50000) },
      { name: 'Quỹ văn hóa - thể thao', target: getOldTarget('target_van_hoa_the_thao', 50000) },
      { name: 'Điện, nước, internet, bảo vệ Nhà văn hóa', target: getOldTarget('target_dien_nuoc_nha_van_hoa', 50000) },
      { name: 'Quỹ sinh hoạt đám hiếu', target: getOldTarget('target_dam_hieu', 50000) },
      { name: 'Quỹ Chăm sóc người cao tuổi', target: getOldTarget('target_cham_soc_nguoi_cao_tuoi', 50000) },
      { name: 'Phí vệ sinh môi trường', target: getOldTarget('target_ve_sinh_moi_truong', 200000) }
    ];
  },
  saveFundList: async (funds: { name: string; target: number }[]): Promise<void> => {
    const valueStr = JSON.stringify(funds);
    localStorage.setItem('fund_list', valueStr);
    if (supabase) {
      try {
        const uId = await getSessionUserId();
        if (uId) {
          await supabase.from('app_config').upsert({
            user_id: uId,
            key: 'fund_list',
            value: valueStr,
            updated_at: new Date().toISOString()
          });
        }
      } catch (err) {
        console.error('Failed to sync fund_list to Supabase:', err);
      }
    }
  },
  getWardFundList: (): { name: string; target: number; scope?: 'person' | 'household'; age_range?: string }[] => {
    const DEFAULT_FUNDS = [
      { name: 'Quỹ phòng chống thiên tai', target: 15000, scope: 'person' as const, age_range: 'Nam 18-61, Nữ 18-58 tuổi' },
      { name: 'Quỹ Đền ơn đáp nghĩa', target: 70000, scope: 'person' as const, age_range: 'Nam 18-61, Nữ 18-58 tuổi' },
      { name: 'Quỹ Chăm sóc người cao tuổi', target: 50000, scope: 'household' as const, age_range: 'Hộ gia đình' }
    ];
    const stored = localStorage.getItem('ward_fund_list');
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((item: any) => {
            const cleanName = (item.name || '').replace(/^\[.*?\]\s*/, '').trim();
            const lowerName = cleanName.toLowerCase();
            let defTarget = 50000;
            if (lowerName.includes('thiên tai')) defTarget = 15000;
            else if (lowerName.includes('đền ơn')) defTarget = 70000;

            const isHh = item.scope ? item.scope === 'household' : (lowerName.includes('hộ gia đình') || lowerName.includes('người cao tuổi') || lowerName.includes('cao tuổi'));
            const finalTarget = typeof item.target === 'number' && item.target > 0 ? item.target : defTarget;

            return {
              ...item,
              name: cleanName || item.name,
              target: finalTarget,
              scope: isHh ? 'household' : 'person',
              age_range: item.age_range || ''
            };
          });
        }
      } catch (e) {
        console.error('Failed to parse ward_fund_list, fallback to default', e);
      }
    }
    return DEFAULT_FUNDS;
  },
  saveWardFundList: async (funds: { name: string; target: number; scope?: 'person' | 'household'; age_range?: string }[]): Promise<void> => {
    const cleanedFunds = funds.map(f => ({
      ...f,
      name: (f.name || '').replace(/^\[.*?\]\s*/, '').trim() || f.name
    }));
    const valueStr = JSON.stringify(cleanedFunds);
    localStorage.setItem('ward_fund_list', valueStr);
    if (supabase) {
      try {
        const uId = await getSessionUserId();
        if (uId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uId)) {
          const now = new Date().toISOString();
          await supabase.from('app_config').upsert({
            user_id: uId,
            key: 'ward_fund_list',
            value: valueStr,
            updated_at: now
          }, { onConflict: 'user_id,key' });
        }
      } catch (err) {
        console.error('Failed to sync ward_fund_list to Supabase:', err);
      }
    }
  },
  getOfficialSignatures: (): { id: string; title: string; name: string; signatureUrl: string }[] => {
    const DEFAULT_OFFICIALS = [
      { id: 'to_truong', title: 'Tổ trưởng Tổ dân phố', name: '', signatureUrl: '' },
      { id: 'to_pho', title: 'Tổ phó Tổ dân phố', name: '', signatureUrl: '' },
      { id: 'bi_thu', title: 'Bí thư Chi bộ', name: '', signatureUrl: '' },
      { id: 'mat_tran', title: 'Trưởng ban Công tác Mặt trận', name: '', signatureUrl: '' },
      { id: 'thu_quy', title: 'Thủ quỹ', name: '', signatureUrl: '' },
      { id: 'thu_ky', title: 'Thư ký', name: '', signatureUrl: '' },
      { id: 'thu_ky2', title: 'Thư ký (2)', name: '', signatureUrl: '' },
      { id: 'women', title: 'Chi hội trưởng Phụ nữ', name: '', signatureUrl: '' },
      { id: 'veterans', title: 'Chi hội trưởng Cựu chiến binh', name: '', signatureUrl: '' },
      { id: 'seniors', title: 'Chi hội trưởng Người cao tuổi', name: '', signatureUrl: '' },
      { id: 'youth', title: 'Bí thư Chi đoàn', name: '', signatureUrl: '' },
    ];
    const stored = localStorage.getItem('official_signatures');
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        return DEFAULT_OFFICIALS.map(def => {
          const found = parsed.find((p: any) => p.id === def.id);
          return found ? { ...def, ...found } : def;
        });
      } catch { return DEFAULT_OFFICIALS; }
    }
    return DEFAULT_OFFICIALS;
  },
  saveOfficialSignatures: async (signatures: { id: string; title: string; name: string; signatureUrl: string }[]): Promise<void> => {
    const valueStr = JSON.stringify(signatures);
    localStorage.setItem('official_signatures', valueStr);
    if (supabase) {
      try {
        const uId = await getSessionUserId();
        if (uId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uId)) {
          const now = new Date().toISOString();
          await supabase.from('app_config').upsert({
            user_id: uId,
            key: 'official_signatures',
            value: valueStr,
            updated_at: now
          }, { onConflict: 'user_id,key' });
        }
      } catch (err) {
        console.error('Failed to sync official_signatures to Supabase:', err);
      }
    }
  },
  getPaymentQrConfig: (): any => {
    const raw = localStorage.getItem('payment_qr_config');
    if (raw) {
      try { return JSON.parse(raw); } catch {}
    }
    return null;
  },
  savePaymentQrConfig: async (config: any): Promise<void> => {
    const valueStr = JSON.stringify(config);
    localStorage.setItem('payment_qr_config', valueStr);
    if (supabase) {
      try {
        const uId = await getSessionUserId();
        if (uId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uId)) {
          const now = new Date().toISOString();
          await supabase.from('app_config').upsert({
            user_id: uId,
            key: 'payment_qr_config',
            value: valueStr,
            updated_at: now
          }, { onConflict: 'user_id,key' });
        }
      } catch (err) {
        console.error('Failed to sync payment_qr_config to Supabase:', err);
      }
    }
  },
  getTdpGroupsConfig: (): string[] => {
    const stored = localStorage.getItem('tdp_groups_config') || localStorage.getItem('tdp_groups');
    if (stored) {
      try { return JSON.parse(stored); } catch {}
    }
    return ['Tổ Việt Trung', 'Tổ 4', 'Tổ 5', 'Tổ 6', 'Tổ 7', 'Tổ 8', 'Tổ 9'];
  },
  saveTdpGroupsConfig: async (groups: string[]): Promise<void> => {
    const valueStr = JSON.stringify(groups);
    localStorage.setItem('tdp_groups_config', valueStr);
    localStorage.setItem('tdp_groups', valueStr);
    if (supabase) {
      try {
        const uId = await getSessionUserId();
        if (uId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uId)) {
          const now = new Date().toISOString();
          await supabase.from('app_config').upsert({
            user_id: uId,
            key: 'tdp_groups_config',
            value: valueStr,
            updated_at: now
          }, { onConflict: 'user_id,key' });
        }
      } catch (err) {
        console.error('Failed to sync tdp_groups_config to Supabase:', err);
      }
    }
  },
  syncAppConfigsFromSupabase: async (): Promise<void> => {
    if (!supabase) return;
    try {
      const uId = await getSessionUserId();
      let query = supabase.from('app_config').select('key, value');
      if (uId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uId)) {
        query = query.eq('user_id', uId);
      }

      const { data, error } = await query;
      if (!error && data && data.length > 0) {
        data.forEach(item => {
          if (item.key && item.value) {
            localStorage.setItem(item.key, item.value);
          }
        });
        window.dispatchEvent(new CustomEvent('ward-fund-targets-changed'));
        window.dispatchEvent(new CustomEvent('fund-targets-changed'));
        window.dispatchEvent(new CustomEvent('official-signatures-changed'));
        window.dispatchEvent(new CustomEvent('tdp-groups-changed'));
        window.dispatchEvent(new CustomEvent('leader-stats-visibility-changed'));
        window.dispatchEvent(new CustomEvent('payment-qr-config-changed'));
      }
    } catch (e) {
      console.error('Lỗi đồng bộ app_config từ Supabase:', e);
    }
  },

  // --- Quỹ Người dân / Mạnh thường quân (Độc lập, riêng biệt) ---
  getSponsorRecords: async (): Promise<SponsorRecord[]> => {
    let list: SponsorRecord[] = [];
    const local = localStorage.getItem('sponsors_funds_records');
    if (local) {
      try { list = JSON.parse(local); } catch {}
    }
    if (supabase) {
      try {
        const uId = await getSessionUserId();
        let query = supabase.from('app_config').select('value').eq('key', 'sponsors_funds_data');
        if (uId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uId)) {
          query = query.eq('user_id', uId);
        }
        const { data, error } = await query.maybeSingle();
        if (!error && data?.value) {
          const remoteList = JSON.parse(data.value);
          if (Array.isArray(remoteList)) {
            list = remoteList;
            localStorage.setItem('sponsors_funds_records', JSON.stringify(list));
          }
        }
      } catch (err) {
        console.error('Failed to load sponsors_funds_data from Supabase:', err);
      }
    }
    return list;
  },

  saveSponsorRecord: async (record: Omit<SponsorRecord, 'id' | 'created_at'> & { id?: string; created_at?: string }): Promise<SponsorRecord> => {
    const fullRecord: SponsorRecord = {
      ...record,
      id: record.id || generateUUID(),
      created_at: record.created_at || new Date().toISOString()
    };
    let list: SponsorRecord[] = [];
    const local = localStorage.getItem('sponsors_funds_records');
    if (local) {
      try { list = JSON.parse(local); } catch {}
    }
    const idx = list.findIndex(r => r.id === fullRecord.id);
    if (idx >= 0) {
      list[idx] = fullRecord;
    } else {
      list.unshift(fullRecord);
    }
    const valStr = JSON.stringify(list);
    localStorage.setItem('sponsors_funds_records', valStr);

    if (supabase) {
      try {
        const uId = await getSessionUserId();
        if (uId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uId)) {
          await supabase.from('app_config').upsert({
            user_id: uId,
            key: 'sponsors_funds_data',
            value: valStr,
            updated_at: new Date().toISOString()
          }, { onConflict: 'user_id,key' });
        }
      } catch (err) {
        console.error('Failed to sync sponsors_funds_data to Supabase:', err);
      }
    }
    window.dispatchEvent(new CustomEvent('db-changed'));
    return fullRecord;
  },

  deleteSponsorRecord: async (id: string): Promise<boolean> => {
    let list: SponsorRecord[] = [];
    const local = localStorage.getItem('sponsors_funds_records');
    if (local) {
      try { list = JSON.parse(local); } catch {}
    }
    list = list.filter(r => r.id !== id);
    const valStr = JSON.stringify(list);
    localStorage.setItem('sponsors_funds_records', valStr);

    if (supabase) {
      try {
        const uId = await getSessionUserId();
        if (uId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uId)) {
          await supabase.from('app_config').upsert({
            user_id: uId,
            key: 'sponsors_funds_data',
            value: valStr,
            updated_at: new Date().toISOString()
          }, { onConflict: 'user_id,key' });
        }
      } catch (err) {
        console.error('Failed to sync delete sponsor record to Supabase:', err);
      }
    }
    window.dispatchEvent(new CustomEvent('db-changed'));
    return true;
  },
  getWardFunds: async (year: number, forceRefresh = false): Promise<WardFund[]> => {
    const tenantFilter = getTenantFilter();
    const cacheKey = `ward_funds_${year}_${tenantFilter?.field || 'all'}_${tenantFilter?.value || 'all'}`;

    if (!forceRefresh) {
      const freshCached = await appCache.get<WardFund[]>(cacheKey, 30 * 1000);
      if (freshCached && freshCached.length > 0) return freshCached;

      const staleCached = await (appCache as any).getStale?.(cacheKey);
      if (staleCached && staleCached.length > 0) {
        setTimeout(() => {
          db.getWardFunds(year, true).then(fresh => {
            if (fresh && fresh.length > 0) {
              window.dispatchEvent(new CustomEvent('db-changed', { detail: { fromRemote: true, silent: true, table: 'ward_funds' } }));
            }
          }).catch(() => {});
        }, 10);
        return staleCached;
      }
    }

    return appCache.dedupe(cacheKey, async () => {
      if (supabase) {
        try {
          const allData = await fetchAllParallel<any>(
            (opts) => {
              let q = supabase!.from('ward_funds').select('*', opts).eq('year', year).order('created_at', { ascending: true }).order('id', { ascending: true });
              if (tenantFilter) q = q.eq(tenantFilter.field, tenantFilter.value);
              return q;
            }
          );
          const mapped = allData.map((d: any) => ({
            ...d,
            full_name: (d.full_name || d.household_name || '').trim(),
            household_name: (d.household_name || d.full_name || '').trim()
          }));
          if (mapped.length > 0) {
            await appCache.set(cacheKey, mapped);
          }
          return mapped;
        } catch (e) {
          handleDbError('lấy danh sách quỹ phường', e);
        }
      }
      const list = getStorageItem<WardFund[]>('ward_funds', []);
      const filtered = list.filter(f => f.year === year);
      return [...filtered].sort((a, b) => {
        const diff = new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
        if (diff !== 0) return diff;
        return a.id.localeCompare(b.id);
      });
    });
  },
  saveWardFund: async (fund: Omit<WardFund, 'created_at'> & { created_at?: string }): Promise<WardFund> => {
    const fullFund: WardFund = {
      ...fund,
      created_at: fund.created_at || new Date().toISOString()
    };
    if (supabase) {
      try {
        const uId = await getSessionUserId();
        const payload = enrichPayload({ ...fullFund, user_id: uId });
        const { data, error } = await supabase
          .from('ward_funds')
          .upsert(payload)
          .select()
          .single();
        if (error) throw error;
        await appCache.invalidate('ward_funds');
        return data;
      } catch (e) {
        handleDbError('lưu đóng quỹ phường', e);
      }
    }
    const list = getStorageItem<WardFund[]>('ward_funds', []);
    const idx = list.findIndex(f => f.id === fund.id);
    if (idx >= 0) {
      list[idx] = fullFund;
    } else {
      list.push(fullFund);
    }
    setStorageItem('ward_funds', list);
    await appCache.invalidate('ward_funds');
    return fullFund;
  },
  saveWardFundsBatch: async (funds: WardFund[]): Promise<boolean> => {
    if (supabase) {
      try {
        const uId = await getSessionUserId();
        const payload = funds.map(f => enrichPayload({ ...f, user_id: uId }));
        const { error } = await supabase
          .from('ward_funds')
          .upsert(payload);
        if (error) throw error;
        await appCache.invalidate('ward_funds');
        return true;
      } catch (e) {
        handleDbError('lưu hàng loạt quỹ phường', e);
      }
    }
    const list = getStorageItem<WardFund[]>('ward_funds', []);
    funds.forEach(fund => {
      const idx = list.findIndex(f => f.id === fund.id);
      if (idx >= 0) {
        list[idx] = fund;
      } else {
        list.push(fund);
      }
    });
    setStorageItem('ward_funds', list);
    await appCache.invalidate('ward_funds');
    return true;
  },
  deleteWardFund: async (id: string): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase
          .from('ward_funds')
          .delete()
          .eq('id', id);
        if (error) throw error;
        await appCache.invalidate('ward_funds');
        return true;
      } catch (e) {
        handleDbError('xóa nộp quỹ phường', e);
      }
    }
    const list = getStorageItem<WardFund[]>('ward_funds', []);
    const filtered = list.filter(f => f.id !== id);
    setStorageItem('ward_funds', filtered);
    await appCache.invalidate('ward_funds');
    return true;
  },
  clearWardFunds: async (year: number): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase
          .from('ward_funds')
          .delete()
          .eq('year', year);
        if (error) throw error;
        return true;
      } catch (e) {
        handleDbError('xóa toàn bộ quỹ phường của năm', e);
      }
    }
    const list = getStorageItem<WardFund[]>('ward_funds', []);
    const filtered = list.filter(f => f.year !== year);
    setStorageItem('ward_funds', filtered);
    return true;
  },

  async autoReassignHeadOfHousehold(householdId: string, oldHeadId: string): Promise<Resident | null> {
    const self = this as any;
    const allResidents = await self.getResidents();
    const hhMembers = allResidents.filter((r: any) => r.household_id === householdId);
    
    const cleanRel = (str: string) => {
      return (str || '')
        .normalize('NFC')
        .toLowerCase()
        .trim();
    };

    const eligibleMembers = hhMembers.filter((r: any) => 
      r.id !== oldHeadId && 
      r.status !== 'deceased' && 
      cleanRel(r.relationship_with_head) !== 'thành viên chuyển đi'
    );

    if (eligibleMembers.length === 0) {
      const households = await self.getHouseholds();
      const hh = households.find((h: any) => h.id === householdId);
      if (hh) {
        // Tự động xóa hộ dân ra khỏi danh sách vì không còn ai
        await self.deleteHousehold(householdId);
        console.log(`Đã tự động xóa hộ gia đình ${householdId} do không còn thành viên nào.`);
      }
      return null;
    }

    let newHead = eligibleMembers.find((r: any) => {
      const rel = cleanRel(r.relationship_with_head);
      return rel === 'vợ' || rel === 'chồng';
    });

    if (!newHead) {
      newHead = [...eligibleMembers].sort((a: any, b: any) => {
        const timeA = a.dob ? new Date(a.dob).getTime() : Infinity;
        const timeB = b.dob ? new Date(b.dob).getTime() : Infinity;
        return timeA - timeB;
      })[0];
    }

    if (!newHead) return null;

    const prevRel = cleanRel(newHead.relationship_with_head || 'Con');
    
    newHead.is_head = true;
    newHead.relationship_with_head = 'Chủ hộ';
    
    await self.saveResident(newHead);

    const households = await self.getHouseholds();
    const hh = households.find((h: any) => h.id === householdId);
    if (hh) {
      const nextCode = resolveUniqueHouseholdCodeFromCccd(newHead.cccd, households, hh.id);
      await self.saveHousehold({
        ...hh,
        head_of_household_id: newHead.id,
        household_number: nextCode || hh.household_number
      });
    }

    for (const member of hhMembers) {
      if (member.id === oldHeadId) continue;
      
      let needsUpdate = false;
      let updatedIsHead = member.is_head;
      let updatedRelationship = member.relationship_with_head || 'Thành viên';
      const curRel = cleanRel(updatedRelationship);

      if (member.id === newHead.id) {
        continue;
      } else {
        let newRel = updatedRelationship;
        if (prevRel.includes('con')) {
          if (curRel === 'chủ hộ' || curRel === 'chồng') {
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
          if (curRel === 'chủ hộ') {
            newRel = 'Chồng';
          } else if (curRel.includes('con')) {
            newRel = 'Con';
          } else if (curRel.includes('cháu')) {
            newRel = 'Cháu';
          }
        } else if (prevRel === 'chồng') {
          if (curRel === 'chủ hộ') {
            newRel = 'Vợ';
          } else if (curRel.includes('con')) {
            newRel = 'Con';
          }
        } else if (prevRel.includes('cháu')) {
          if (curRel === 'chủ hộ') {
            newRel = member.gender === 'female' ? 'Bà' : 'Ông';
          }
        } else if (prevRel === 'bố' || prevRel === 'mẹ') {
          if (curRel === 'chủ hộ') {
            newRel = 'Con';
          } else if (curRel === 'mẹ' && prevRel === 'bố') {
            newRel = 'Vợ';
          } else if (curRel === 'bố' && prevRel === 'mẹ') {
            newRel = 'Chồng';
          } else if (curRel === 'anh' || curRel === 'chị' || curRel === 'em') {
            newRel = 'Con';
          }
        } else if (prevRel.includes('em')) {
          if (curRel === 'chủ hộ') {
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
          if (curRel === 'chủ hộ') {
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
        await self.saveResident({
          ...member,
          is_head: updatedIsHead,
          relationship_with_head: updatedRelationship
        });
      }
    }

    return newHead;
  },

  getTreasurerManualNotes: async (): Promise<any[]> => {
    let localNotes: any[] = [];
    try {
      const saved = localStorage.getItem('treasurer_manual_notes');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) localNotes = parsed;
      }
    } catch {
      localNotes = [];
    }

    if (supabase) {
      try {
        const uId = await getSessionUserId();
        // Lấy dữ liệu Sổ tay từ Supabase (ưu tiên uId hiện tại, nếu không có sẽ lấy theo key mặc định)
        let cloudDataStr: string | null = null;
        if (uId) {
          const { data } = await supabase
            .from('app_config')
            .select('value')
            .eq('user_id', uId)
            .eq('key', 'treasurer_manual_notes')
            .maybeSingle();
          if (data && data.value) cloudDataStr = data.value;
        }

        if (!cloudDataStr) {
          const { data } = await supabase
            .from('app_config')
            .select('value')
            .eq('key', 'treasurer_manual_notes')
            .order('updated_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (data && data.value) cloudDataStr = data.value;
        }

        if (cloudDataStr) {
          try {
            const cloudNotes = JSON.parse(cloudDataStr);
            if (Array.isArray(cloudNotes)) {
              // Hợp nhất dữ liệu local và cloud theo ID để đảm bảo không bị mất phiếu thu/chi nào
              const noteMap = new Map<string, any>();
              cloudNotes.forEach(n => { if (n && n.id) noteMap.set(n.id, n); });
              localNotes.forEach(n => { if (n && n.id && !noteMap.has(n.id)) noteMap.set(n.id, n); });

              const mergedNotes = Array.from(noteMap.values()).sort((a, b) => {
                const dateA = new Date(a.date || a.created_at || 0).getTime();
                const dateB = new Date(b.date || b.created_at || 0).getTime();
                return dateB - dateA;
              });

              localStorage.setItem('treasurer_manual_notes', JSON.stringify(mergedNotes));
              return mergedNotes;
            }
          } catch (e) {
            console.error('Failed to parse treasurer_manual_notes JSON:', e);
          }
        }
      } catch (err) {
        console.error('Failed to fetch treasurer_manual_notes from Supabase:', err);
      }
    }
    return localNotes;
  },
  saveTreasurerManualNotes: async (notes: any[]): Promise<void> => {
    const valueStr = JSON.stringify(notes);
    localStorage.setItem('treasurer_manual_notes', valueStr);
    if (supabase) {
      try {
        const uId = (await getSessionUserId()) || 'default_user';
        const now = new Date().toISOString();
        
        // Lưu cho user_id hiện tại
        await supabase.from('app_config').upsert({
          user_id: uId,
          key: 'treasurer_manual_notes',
          value: valueStr,
          updated_at: now
        }, { onConflict: 'user_id,key' });

        // Nếu có user_id riêng, lưu thêm bản ghi dùng chung key để các tài khoản khác trong TDP cùng truy cập được
        if (uId !== 'default_user') {
          await supabase.from('app_config').upsert({
            user_id: 'default_user',
            key: 'treasurer_manual_notes',
            value: valueStr,
            updated_at: now
          }, { onConflict: 'user_id,key' });
        }
      } catch (err) {
        console.error('Failed to sync treasurer_manual_notes to Supabase:', err);
      }
    }
  },

  clearCache: async (prefix = ''): Promise<void> => {
    await appCache.invalidate(prefix);
  },

  // --- Export Full Backup ---
  exportFullBackup: async (): Promise<any> => {
    const currentYear = new Date().getFullYear();
    const [households, residents, financial_records, household_funds, ward_funds] = await Promise.all([
      db.getHouseholds(true),
      db.getResidents(true),
      db.getFinancialRecords(true),
      db.getHouseholdFunds(true),
      db.getWardFunds(currentYear, true)
    ]);

    return {
      version: '2.0',
      exported_at: new Date().toISOString(),
      tdp_name: localStorage.getItem('tdp_name') || 'TDP',
      ward_name: localStorage.getItem('ward_name') || 'Phường',
      counts: {
        households: households.length,
        residents: residents.length,
        financial_records: financial_records.length,
        household_funds: household_funds.length,
        ward_funds: ward_funds.length
      },
      data: {
        households,
        residents,
        financial_records,
        household_funds,
        ward_funds
      }
    };
  },

  // --- Restore Full Backup ---
  restoreFullBackup: async (backupData: any): Promise<{ success: boolean; message: string }> => {
    if (!backupData || !backupData.data) {
      throw new Error('Tệp sao lưu không hợp lệ hoặc thiếu khối dữ liệu (data).');
    }

    const { households, residents, financial_records, household_funds, ward_funds } = backupData.data;

    // 1. Phục hồi danh sách Hộ dân
    if (Array.isArray(households) && households.length > 0) {
      await db.saveHouseholdsBulk(households);
    }

    // 2. Phục hồi danh sách Nhân khẩu
    if (Array.isArray(residents) && residents.length > 0) {
      await db.saveResidentsBulk(residents);
    }

    // 3. Phục hồi Sổ quỹ thu chi
    if (Array.isArray(financial_records) && financial_records.length > 0) {
      await db.saveFinancialRecordsBatch(financial_records);
    }

    // 4. Phục hồi Quỹ hộ dân
    if (Array.isArray(household_funds) && household_funds.length > 0) {
      await db.saveHouseholdFundsBatch(household_funds);
    }

    // 5. Phục hồi Quỹ phường
    if (Array.isArray(ward_funds) && ward_funds.length > 0) {
      await db.saveWardFundsBatch(ward_funds);
    }

    // Làm mới toàn bộ bộ nhớ đệm
    await appCache.invalidate('');
    window.dispatchEvent(new CustomEvent('db-changed'));

    return {
      success: true,
      message: `Đã khôi phục thành công: ${households?.length || 0} hộ dân, ${residents?.length || 0} nhân khẩu, ${financial_records?.length || 0} bản ghi thu chi, ${household_funds?.length || 0} biên lai quỹ hộ!`
    };
  }
};

export const getSqlPatchForMissingTables = (missingTables: string[]): string => {
  const isAll = missingTables.includes('all') || missingTables.length > 3;
  let sql = `-- SQL PATCH CẬP NHẬT CƠ SỞ DỮ LIỆU TỔ DÂN PHỐ\n`;
  sql += `-- Hãy copy đoạn mã này và chạy trong mục SQL Editor trên Supabase Dashboard của bạn.\n\n`;

  // Households
  if (isAll || missingTables.includes('households')) {
    sql += `-- ─── CẬP NHẬT BẢNG HOUSEHOLDS ───\n`;
    sql += `DROP TABLE IF EXISTS households CASCADE;\n\n`;
    sql += `CREATE TABLE households (\n`;
    sql += `    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),\n`;
    sql += `    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),\n`;
    sql += `    household_number TEXT NOT NULL,\n`;
    sql += `    address TEXT NOT NULL,\n`;
    sql += `    head_of_household_id UUID,\n`;
    sql += `    group_id TEXT DEFAULT 'NAM_SAM_SON_01',\n`;
    sql += `    latitude DECIMAL(10, 8),\n`;
    sql += `    longitude DECIMAL(11, 8),\n`;
    sql += `    policy_type TEXT CHECK (policy_type IN ('none', 'poor', 'near_poor', 'policy_family')) DEFAULT 'none',\n`;
    sql += `    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()\n`;
    sql += `);\n\n`;
    sql += `ALTER TABLE households ENABLE ROW LEVEL SECURITY;\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow admin access households" ON households;\n`;
    sql += `CREATE POLICY "Allow admin access households" ON households FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow public read households" ON households;\n`;
    sql += `CREATE POLICY "Allow public read households" ON households FOR SELECT TO anon USING (true);\n\n`;
  }

  // Residents
  if (isAll || missingTables.includes('residents')) {
    sql += `-- ─── CẬP NHẬT BẢNG RESIDENTS ───\n`;
    sql += `DROP TABLE IF EXISTS residents CASCADE;\n\n`;
    sql += `CREATE TABLE residents (\n`;
    sql += `    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),\n`;
    sql += `    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),\n`;
    sql += `    household_id UUID REFERENCES households(id) ON DELETE CASCADE,\n`;
    sql += `    full_name TEXT NOT NULL,\n`;
    sql += `    other_name TEXT,\n`;
    sql += `    gender TEXT CHECK (gender IN ('male', 'female', 'other')),\n`;
    sql += `    dob DATE NOT NULL,\n`;
    sql += `    cccd TEXT,\n`;
    sql += `    phone TEXT,\n`;
    sql += `    occupation TEXT,\n`;
    sql += `    permanent_address TEXT,\n`;
    sql += `    temporary_address TEXT,\n`;
    sql += `    is_head BOOLEAN DEFAULT FALSE,\n`;
    sql += `    relationship_with_head TEXT,\n`;
    sql += `    status TEXT CHECK (status IN ('resident', 'temporary_absent', 'temporary_resident', 'deceased')) DEFAULT 'resident',\n`;
    sql += `    pob TEXT,\n`;
    sql += `    notes TEXT,\n`;
    sql += `    death_date DATE,\n`;
    sql += `    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()\n`;
    sql += `);\n\n`;
    sql += `ALTER TABLE residents ENABLE ROW LEVEL SECURITY;\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow admin access residents" ON residents;\n`;
    sql += `CREATE POLICY "Allow admin access residents" ON residents FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow public read residents" ON residents;\n`;
    sql += `CREATE POLICY "Allow public read residents" ON residents FOR SELECT TO anon USING (true);\n\n`;
  }

  // Financial records
  if (isAll || missingTables.includes('financial_records')) {
    sql += `-- ─── CẬP NHẬT BẢNG FINANCIAL_RECORDS ───\n`;
    sql += `DROP TABLE IF EXISTS financial_records CASCADE;\n\n`;
    sql += `CREATE TABLE financial_records (\n`;
    sql += `    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),\n`;
    sql += `    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),\n`;
    sql += `    group_id TEXT DEFAULT 'NAM_SAM_SON_01',\n`;
    sql += `    type TEXT CHECK (type IN ('income', 'expense')) NOT NULL,\n`;
    sql += `    amount BIGINT NOT NULL,\n`;
    sql += `    category TEXT NOT NULL,\n`;
    sql += `    description TEXT,\n`;
    sql += `    recorded_by TEXT,\n`;
    sql += `    date DATE DEFAULT CURRENT_DATE,\n`;
    sql += `    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()\n`;
    sql += `);\n\n`;
    sql += `ALTER TABLE financial_records ENABLE ROW LEVEL SECURITY;\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow admin access financial_records" ON financial_records;\n`;
    sql += `CREATE POLICY "Allow admin access financial_records" ON financial_records FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow public read financial_records" ON financial_records;\n`;
    sql += `CREATE POLICY "Allow public read financial_records" ON financial_records FOR SELECT TO anon USING (true);\n\n`;
  }

  // Complaints
  if (isAll || missingTables.includes('complaints')) {
    sql += `-- ─── CẬP NHẬT BẢNG COMPLAINTS ───\n`;
    sql += `DROP TABLE IF EXISTS complaints CASCADE;\n\n`;
    sql += `CREATE TABLE complaints (\n`;
    sql += `    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),\n`;
    sql += `    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),\n`;
    sql += `    resident_id TEXT,\n`;
    sql += `    resident_name TEXT NOT NULL,\n`;
    sql += `    content TEXT NOT NULL,\n`;
    sql += `    status TEXT CHECK (status IN ('pending', 'processing', 'resolved', 'rejected')) DEFAULT 'pending',\n`;
    sql += `    response TEXT,\n`;
    sql += `    date DATE DEFAULT CURRENT_DATE,\n`;
    sql += `    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()\n`;
    sql += `);\n\n`;
    sql += `ALTER TABLE complaints ENABLE ROW LEVEL SECURITY;\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow admin access complaints" ON complaints;\n`;
    sql += `CREATE POLICY "Allow admin access complaints" ON complaints FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow public read complaints" ON complaints;\n`;
    sql += `CREATE POLICY "Allow public read complaints" ON complaints FOR SELECT TO anon USING (true);\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow public submit complaint" ON complaints;\n`;
    sql += `CREATE POLICY "Allow public submit complaint" ON complaints FOR INSERT TO anon WITH CHECK (true);\n\n`;
  }

  // Meetings
  if (isAll || missingTables.includes('meetings')) {
    sql += `-- ─── CẬP NHẬT BẢNG MEETINGS ───\n`;
    sql += `DROP TABLE IF EXISTS meetings CASCADE;\n\n`;
    sql += `CREATE TABLE meetings (\n`;
    sql += `    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),\n`;
    sql += `    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),\n`;
    sql += `    group_id TEXT DEFAULT 'NAM_SAM_SON_01',\n`;
    sql += `    title TEXT NOT NULL,\n`;
    sql += `    content TEXT,\n`;
    sql += `    date TIMESTAMP WITH TIME ZONE,\n`;
    sql += `    location TEXT,\n`;
    sql += `    attendance_count INTEGER DEFAULT 0,\n`;
    sql += `    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()\n`;
    sql += `);\n\n`;
    sql += `ALTER TABLE meetings ENABLE ROW LEVEL SECURITY;\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow admin access meetings" ON meetings;\n`;
    sql += `CREATE POLICY "Allow admin access meetings" ON meetings FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow public read meetings" ON meetings;\n`;
    sql += `CREATE POLICY "Allow public read meetings" ON meetings FOR SELECT TO anon USING (true);\n\n`;
  }

  // Documents
  if (isAll || missingTables.includes('documents')) {
    sql += `-- ─── CẬP NHẬT BẢNG DOCUMENTS ───\n`;
    sql += `DROP TABLE IF EXISTS documents CASCADE;\n\n`;
    sql += `CREATE TABLE documents (\n`;
    sql += `    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),\n`;
    sql += `    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),\n`;
    sql += `    group_id TEXT DEFAULT 'NAM_SAM_SON_01',\n`;
    sql += `    title TEXT NOT NULL,\n`;
    sql += `    type TEXT CHECK (type IN ('directive', 'plan', 'report', 'other')) NOT NULL,\n`;
    sql += `    file_url TEXT DEFAULT '#',\n`;
    sql += `    uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()\n`;
    sql += `);\n\n`;
    sql += `ALTER TABLE documents ENABLE ROW LEVEL SECURITY;\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow admin access documents" ON documents;\n`;
    sql += `CREATE POLICY "Allow admin access documents" ON documents FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow public read documents" ON documents;\n`;
    sql += `CREATE POLICY "Allow public read documents" ON documents FOR SELECT TO anon USING (true);\n\n`;
  }

  // Security logs
  if (isAll || missingTables.includes('security_logs')) {
    sql += `-- ─── CẬP NHẬT BẢNG SECURITY_LOGS ───\n`;
    sql += `DROP TABLE IF EXISTS security_logs CASCADE;\n\n`;
    sql += `CREATE TABLE security_logs (\n`;
    sql += `    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),\n`;
    sql += `    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),\n`;
    sql += `    title TEXT NOT NULL,\n`;
    sql += `    description TEXT NOT NULL,\n`;
    sql += `    type TEXT CHECK (type IN ('ok', 'alert')) NOT NULL,\n`;
    sql += `    date DATE DEFAULT CURRENT_DATE,\n`;
    sql += `    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()\n`;
    sql += `);\n\n`;
    sql += `ALTER TABLE security_logs ENABLE ROW LEVEL SECURITY;\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow admin access security_logs" ON security_logs;\n`;
    sql += `CREATE POLICY "Allow admin access security_logs" ON security_logs FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow public read security_logs" ON security_logs;\n`;
    sql += `CREATE POLICY "Allow public read security_logs" ON security_logs FOR SELECT TO anon USING (true);\n\n`;
  }

  // Environment logs
  if (isAll || missingTables.includes('environment_logs')) {
    sql += `-- ─── CẬP NHẬT BẢNG ENVIRONMENT_LOGS ───\n`;
    sql += `DROP TABLE IF EXISTS environment_logs CASCADE;\n\n`;
    sql += `CREATE TABLE environment_logs (\n`;
    sql += `    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),\n`;
    sql += `    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),\n`;
    sql += `    area TEXT NOT NULL,\n`;
    sql += `    status TEXT CHECK (status IN ('ok', 'warning', 'danger')) NOT NULL,\n`;
    sql += `    last_cleaned DATE DEFAULT CURRENT_DATE,\n`;
    sql += `    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()\n`;
    sql += `);\n\n`;
    sql += `ALTER TABLE environment_logs ENABLE ROW LEVEL SECURITY;\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow admin access environment_logs" ON environment_logs;\n`;
    sql += `CREATE POLICY "Allow admin access environment_logs" ON environment_logs FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow public read environment_logs" ON environment_logs;\n`;
    sql += `CREATE POLICY "Allow public read environment_logs" ON environment_logs FOR SELECT TO anon USING (true);\n\n`;
  }

  // Policy activities
  if (isAll || missingTables.includes('policy_activities')) {
    sql += `-- ─── CẬP NHẬT BẢNG POLICY_ACTIVITIES ───\n`;
    sql += `DROP TABLE IF EXISTS policy_activities CASCADE;\n\n`;
    sql += `CREATE TABLE policy_activities (\n`;
    sql += `    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),\n`;
    sql += `    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),\n`;
    sql += `    title TEXT NOT NULL,\n`;
    sql += `    description TEXT NOT NULL,\n`;
    sql += `    target_group TEXT NOT NULL,\n`;
    sql += `    date DATE DEFAULT CURRENT_DATE,\n`;
    sql += `    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()\n`;
    sql += `);\n\n`;
    sql += `ALTER TABLE policy_activities ENABLE ROW LEVEL SECURITY;\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow admin access policy_activities" ON policy_activities;\n`;
    sql += `CREATE POLICY "Allow admin access policy_activities" ON policy_activities FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow public read policy_activities" ON policy_activities;\n`;
    sql += `CREATE POLICY "Allow public read policy_activities" ON policy_activities FOR SELECT TO anon USING (true);\n\n`;
  }

  // App config
  if (isAll || missingTables.includes('app_config')) {
    sql += `-- ─── CẬP NHẬT BẢNG APP_CONFIG ───\n`;
    sql += `DROP TABLE IF EXISTS app_config CASCADE;\n\n`;
    sql += `CREATE TABLE app_config (\n`;
    sql += `    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),\n`;
    sql += `    key TEXT NOT NULL,\n`;
    sql += `    value TEXT NOT NULL,\n`;
    sql += `    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),\n`;
    sql += `    PRIMARY KEY (user_id, key)\n`;
    sql += `);\n\n`;
    sql += `ALTER TABLE app_config ENABLE ROW LEVEL SECURITY;\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow admin access app_config" ON app_config;\n`;
    sql += `CREATE POLICY "Allow admin access app_config" ON app_config FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow public read app_config" ON app_config;\n`;
    sql += `CREATE POLICY "Allow public read app_config" ON app_config FOR SELECT TO authenticated, anon USING (true);\n\n`;
  }

  // Meeting Minutes
  if (isAll || missingTables.includes('meeting_minutes')) {
    sql += `-- ─── CẬP NHẬT BẢNG MEETING_MINUTES ───\n`;
    sql += `DROP TABLE IF EXISTS meeting_minutes CASCADE;\n\n`;
    sql += `CREATE TABLE meeting_minutes (\n`;
    sql += `    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),\n`;
    sql += `    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),\n`;
    sql += `    meeting_id UUID REFERENCES meetings(id) ON DELETE SET NULL,\n`;
    sql += `    title TEXT NOT NULL,\n`;
    sql += `    date DATE NOT NULL,\n`;
    sql += `    time TEXT NOT NULL,\n`;
    sql += `    location TEXT NOT NULL,\n`;
    sql += `    chairman TEXT NOT NULL,\n`;
    sql += `    secretary TEXT NOT NULL,\n`;
    sql += `    attendance INTEGER DEFAULT 0,\n`;
    sql += `    content TEXT NOT NULL,\n`;
    sql += `    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()\n`;
    sql += `);\n\n`;
    sql += `ALTER TABLE meeting_minutes ENABLE ROW LEVEL SECURITY;\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow admin access meeting_minutes" ON meeting_minutes;\n`;
    sql += `CREATE POLICY "Allow admin access meeting_minutes" ON meeting_minutes FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow public read meeting_minutes" ON meeting_minutes;\n`;
    sql += `CREATE POLICY "Allow public read meeting_minutes" ON meeting_minutes FOR SELECT TO anon USING (true);\n\n`;
  }

  // Household Funds
  if (isAll || missingTables.includes('household_funds')) {
    sql += `-- ─── CẬP NHẬT BẢNG HOUSEHOLD_FUNDS ───\n`;
    sql += `DROP TABLE IF EXISTS household_funds CASCADE;\n\n`;
    sql += `CREATE TABLE household_funds (\n`;
    sql += `    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),\n`;
    sql += `    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),\n`;
    sql += `    household_id UUID REFERENCES households(id) ON DELETE CASCADE,\n`;
    sql += `    year INTEGER NOT NULL,\n`;
    sql += `    fund_name TEXT NOT NULL,\n`;
    sql += `    amount BIGINT NOT NULL DEFAULT 0,\n`;
    sql += `    paid_at DATE DEFAULT CURRENT_DATE,\n`;
    sql += `    note TEXT,\n`;
    sql += `    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),\n`;
    sql += `    UNIQUE(household_id, year, fund_name)\n`;
    sql += `);\n\n`;
    sql += `ALTER TABLE household_funds ENABLE ROW LEVEL SECURITY;\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow admin access household_funds" ON household_funds;\n`;
    sql += `CREATE POLICY "Allow admin access household_funds" ON household_funds FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow public read household_funds" ON household_funds;\n`;
    sql += `CREATE POLICY "Allow public read household_funds" ON household_funds FOR SELECT TO anon USING (true);\n\n`;
  }

  // Ward Funds
  if (isAll || missingTables.includes('ward_funds')) {
    sql += `-- ─── CẬP NHẬT BẢNG WARD_FUNDS ───\n`;
    sql += `DROP TABLE IF EXISTS ward_funds CASCADE;\n\n`;
    sql += `CREATE TABLE ward_funds (\n`;
    sql += `    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),\n`;
    sql += `    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),\n`;
    sql += `    year INTEGER NOT NULL,\n`;
    sql += `    full_name TEXT NOT NULL,\n`;
    sql += `    dob TEXT,\n`;
    sql += `    address TEXT,\n`;
    sql += `    contributions JSONB DEFAULT '{}'::jsonb,\n`;
    sql += `    note TEXT,\n`;
    sql += `    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()\n`;
    sql += `);\n\n`;
    sql += `ALTER TABLE ward_funds ENABLE ROW LEVEL SECURITY;\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow admin access ward_funds" ON ward_funds;\n`;
    sql += `CREATE POLICY "Allow admin access ward_funds" ON ward_funds FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);\n\n`;
    sql += `DROP POLICY IF EXISTS "Allow public read ward_funds" ON ward_funds;\n`;
    sql += `CREATE POLICY "Allow public read ward_funds" ON ward_funds FOR SELECT TO anon USING (true);\n\n`;
  }

  // Ward multi-tenancy & keys
  sql += `-- ─── CẬP NHẬT KIẾN TRÚC ĐA PHƯỜNG & KHÓA KÍCH HOẠT ───\n`;
  // 1. Khai báo các bảng trước
  sql += `CREATE TABLE IF NOT EXISTS public.wards (\n`;
  sql += `    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),\n`;
  sql += `    name TEXT NOT NULL,\n`;
  sql += `    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL\n`;
  sql += `);\n\n`;

  sql += `CREATE TABLE IF NOT EXISTS public.profiles (\n`;
  sql += `    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,\n`;
  sql += `    ward_id UUID REFERENCES public.wards(id) ON DELETE SET NULL,\n`;
  sql += `    role TEXT NOT NULL CHECK (role IN ('super_admin', 'ward_admin', 'tdp_leader', 'demo', 'guest')),\n`;
  sql += `    tdp_name TEXT,\n`;
  sql += `    full_name TEXT,\n`;
  sql += `    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL\n`;
  sql += `);\n\n`;

  sql += `CREATE TABLE IF NOT EXISTS public.registration_keys (\n`;
  sql += `    key TEXT PRIMARY KEY,\n`;
  sql += `    ward_id UUID REFERENCES public.wards(id) ON DELETE CASCADE,\n`;
  sql += `    role TEXT NOT NULL CHECK (role IN ('ward_admin', 'tdp_leader')),\n`;
  sql += `    tdp_name TEXT,\n`;
  sql += `    is_used BOOLEAN DEFAULT FALSE,\n`;
  sql += `    used_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,\n`;
  sql += `    expires_at TIMESTAMP WITH TIME ZONE,\n`;
  sql += `    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL\n`;
  sql += `);\n\n`;

  // 2. Bật bảo mật RLS
  sql += `ALTER TABLE public.wards ENABLE ROW LEVEL SECURITY;\n`;
  sql += `ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;\n`;
  sql += `ALTER TABLE public.registration_keys ENABLE ROW LEVEL SECURITY;\n\n`;

  // 3. Khai báo các Policies sau khi các bảng đã tồn tại
  sql += `DROP POLICY IF EXISTS "Allow public select wards" ON public.wards;\n`;
  sql += `CREATE POLICY "Allow public select wards" ON public.wards FOR SELECT TO authenticated, anon USING (true);\n`;
  sql += `DROP POLICY IF EXISTS "Allow admin manage wards" ON public.wards;\n`;
  sql += `CREATE POLICY "Allow admin manage wards" ON public.wards FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = 'super_admin'));\n\n`;

  sql += `DROP POLICY IF EXISTS "Allow select profiles" ON public.profiles;\n`;
  sql += `CREATE POLICY "Allow select profiles" ON public.profiles FOR SELECT TO authenticated, anon USING (true);\n`;
  sql += `DROP POLICY IF EXISTS "Allow manage profiles" ON public.profiles;\n`;
  sql += `DROP POLICY IF EXISTS "Allow insert profiles" ON public.profiles;\n`;
  sql += `CREATE POLICY "Allow insert profiles" ON public.profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = id OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'super_admin'));\n`;
  sql += `DROP POLICY IF EXISTS "Allow update profiles" ON public.profiles;\n`;
  sql += `CREATE POLICY "Allow update profiles" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'super_admin'));\n`;
  sql += `DROP POLICY IF EXISTS "Allow delete profiles" ON public.profiles;\n`;
  sql += `CREATE POLICY "Allow delete profiles" ON public.profiles FOR DELETE TO authenticated USING (auth.uid() = id OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'super_admin'));\n\n`;

  sql += `DROP POLICY IF EXISTS "Allow public select registration_keys" ON public.registration_keys;\n`;
  sql += `CREATE POLICY "Allow public select registration_keys" ON public.registration_keys FOR SELECT TO anon, authenticated USING (true);\n`;
  sql += `DROP POLICY IF EXISTS "Allow manage registration_keys" ON public.registration_keys;\n`;
  sql += `CREATE POLICY "Allow manage registration_keys" ON public.registration_keys FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role IN ('super_admin', 'ward_admin')));\n\n`;

  // Add ward_id columns and policies for all data tables safely
  const dataTables = [
    'households', 'residents', 'financial_records', 'complaints', 
    'meetings', 'documents', 'security_logs', 'environment_logs', 
    'policy_activities', 'meeting_minutes', 'household_funds', 'ward_funds',
    'party_members', 'party_meetings'
  ];
  
  dataTables.forEach(t => {
    sql += `DO $$\n`;
    sql += `BEGIN\n`;
    sql += `    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = '${t}') THEN\n`;
    sql += `        ALTER TABLE public.${t} ADD COLUMN IF NOT EXISTS ward_id UUID REFERENCES public.wards(id) ON DELETE SET NULL;\n`;
    sql += `        DROP POLICY IF EXISTS "Allow ward_admin access ${t}" ON public.${t};\n`;
    sql += `        CREATE POLICY "Allow ward_admin access ${t}" ON public.${t} FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.role = 'ward_admin' AND profiles.ward_id = ${t}.ward_id));\n`;
    sql += `    END IF;\n`;
    sql += `END $$;\n\n`;
  });
  sql += `\n`;

  sql += `-- ─── TRIGGER TỰ ĐỘNG ĐIỀN WARD_ID KHI INSERT ───\n`;
  sql += `CREATE OR REPLACE FUNCTION public.set_row_ward_id()\n`;
  sql += `RETURNS TRIGGER AS $$\n`;
  sql += `BEGIN\n`;
  sql += `    IF NEW.ward_id IS NULL THEN\n`;
  sql += `        SELECT ward_id INTO NEW.ward_id FROM public.profiles WHERE id = NEW.user_id;\n`;
  sql += `    END IF;\n`;
  sql += `    RETURN NEW;\n`;
  sql += `END;\n`;
  sql += `$$ LANGUAGE plpgsql SECURITY DEFINER;\n\n`;

  dataTables.forEach(t => {
    sql += `DO $$\n`;
    sql += `BEGIN\n`;
    sql += `    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = '${t}') THEN\n`;
    sql += `        DROP TRIGGER IF EXISTS tr_set_ward_id_${t} ON public.${t};\n`;
    sql += `        CREATE TRIGGER tr_set_ward_id_${t} BEFORE INSERT ON public.${t} FOR EACH ROW EXECUTE FUNCTION public.set_row_ward_id();\n`;
    sql += `    END IF;\n`;
    sql += `END $$;\n\n`;
  });

  sql += `DO $$\n`;
  sql += `BEGIN\n`;
  sql += `    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'registration_keys') THEN\n`;
  sql += `        ALTER TABLE public.registration_keys ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP WITH TIME ZONE;\n`;
  sql += `    END IF;\n`;
  sql += `END $$;\n\n`;
  
  sql += `-- ─── THÊM PHƯỜNG MẶC ĐỊNH & KHÓA MASTER ───\n`;
  sql += `INSERT INTO public.wards (id, name) VALUES ('00000000-0000-0000-0000-000000000000', 'Quảng Giao') ON CONFLICT (id) DO NOTHING;\n`;
  sql += `INSERT INTO public.registration_keys (key, ward_id, role, tdp_name, is_used) VALUES ('REG-WARD-MASTER-KEY', '00000000-0000-0000-0000-000000000000', 'ward_admin', 'Quản trị Phường', false) ON CONFLICT (key) DO NOTHING;\n\n`;

  return sql;
};

// ═══════════════════════════════════════════════════════════
// MODULE CHI BỘ ĐẢNG — Types & CRUD
// ═══════════════════════════════════════════════════════════

export interface PartyMember {
  id: string;
  user_id?: string;
  resident_id?: string | null;
  full_name: string;
  gender?: 'male' | 'female' | 'other';
  party_code?: string;
  join_date?: string;
  probation_date?: string;
  position: 'secretary' | 'deputy_secretary' | 'member';
  status: 'official' | 'probation' | 'inactive' | 'party_213' | 'deceased';
  is_exempt_party_activities?: boolean;
  // Thu đảng phí - Quy định 01-QĐ/TW 2026
  fee_category?: 'bhxh' | 'pension' | 'no_bhxh_under_retire' | 'no_bhxh_over_retire' | 'student' | 'exempt';
  salary_base?: number;   // Lương làm căn cứ (đ/tháng)
  wage_zone?: 1 | 2 | 3 | 4; // Vùng lương tối thiểu
  notes?: string;
  party_group?: string;
  created_at?: string;
}

export interface PartyMeeting {
  id: string;
  user_id?: string;
  title: string;
  date: string;
  time?: string;
  location?: string;
  content?: string;
  attendance_count: number;
  resolution?: string;
  created_at?: string;
}

export interface PartyEvaluation {
  id: string;
  user_id?: string;
  member_id: string;
  year: number;
  rating: 'excellent' | 'good' | 'average' | 'weak';
  notes?: string;
  created_at?: string;
}

export interface PartyFee {
  id: string;
  user_id?: string;
  member_id: string;
  year: number;
  month: number;
  amount: number;
  paid_at?: string | null;
  note?: string;
}

// LocalStorage seed data cho chi bộ (fallback offline)
const seedPartyMembers: PartyMember[] = [
  { id: 'PM001', full_name: 'Nguyễn Kim Tuyến', party_code: 'DV-0001', join_date: '2005-02-03', probation_date: '2004-02-03', position: 'secretary', status: 'official', notes: 'Bí thư Chi bộ', created_at: new Date().toISOString() },
  { id: 'PM002', full_name: 'Lê Thị Dung', party_code: 'DV-0002', join_date: '2010-05-19', probation_date: '2009-05-19', position: 'deputy_secretary', status: 'official', notes: 'Phó Bí thư Chi bộ', created_at: new Date().toISOString() },
  { id: 'PM003', full_name: 'Trần Văn Cường', party_code: 'DV-0003', join_date: '2018-07-27', probation_date: '2017-07-27', position: 'member', status: 'official', created_at: new Date().toISOString() },
];

const getLocalPartyGenderMap = (): Record<string, 'male' | 'female'> => {
  try {
    const raw = localStorage.getItem('party_member_genders');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const setLocalPartyGenderMap = (map: Record<string, 'male' | 'female'>) => {
  try {
    localStorage.setItem('party_member_genders', JSON.stringify(map));
  } catch { /* ignore */ }
};

const syncPartyGenderMapToCloud = async (map: Record<string, 'male' | 'female'>) => {
  if (!supabase) return;
  try {
    let uId = await getSessionUserId();
    if (!uId) {
      uId = localStorage.getItem('supabase_user_id') || '';
    }
    if (uId) {
      await supabase.from('app_config').upsert({
        user_id: uId,
        key: 'party_member_genders',
        value: JSON.stringify(map),
        updated_at: new Date().toISOString()
      });
    }
  } catch (e) {
    console.warn('Sync party_member_genders error:', e);
  }
};

const getLocalPartyExemptMap = (): Record<string, boolean> => {
  try {
    const raw = localStorage.getItem('party_member_exempt');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const setLocalPartyExemptMap = (map: Record<string, boolean>) => {
  try {
    localStorage.setItem('party_member_exempt', JSON.stringify(map));
  } catch { /* ignore */ }
};

const syncPartyExemptMapToCloud = async (map: Record<string, boolean>) => {
  if (!supabase) return;
  try {
    let uId = await getSessionUserId();
    if (!uId) {
      uId = localStorage.getItem('supabase_user_id') || '';
    }
    if (uId) {
      await supabase.from('app_config').upsert({
        user_id: uId,
        key: 'party_member_exempt',
        value: JSON.stringify(map),
        updated_at: new Date().toISOString()
      });
    }
  } catch (e) {
    console.warn('Sync party_member_exempt error:', e);
  }
};

export const partyDb = {
  // --- Đảng viên ---
  getPartyMembers: async (): Promise<PartyMember[]> => {
    // Dọn 1 lần lỗi cũ tự gán cứng gender='male' hàng loạt trong localStorage
    let localList = getStorageItem<PartyMember[]>('party_members', seedPartyMembers);
    let genderMap = getLocalPartyGenderMap();
    let exemptMap = getLocalPartyExemptMap();
    if (!localStorage.getItem('party_gender_bugfix_v1')) {
      localList = localList.map(m => {
        const explicit = genderMap[m.id] || genderMap[mapToUUID(m.id)];
        return { ...m, gender: explicit || undefined };
      });
      setStorageItem('party_members', localList);
      localStorage.setItem('party_gender_bugfix_v1', 'true');
    }

    if (supabase) {
      try {
        let query = supabase.from('party_members').select('*').order('created_at', { ascending: true });
        let cfgQuery = supabase.from('app_config').select('key, value').in('key', ['party_member_genders', 'party_member_exempt']);
        const tenantFilter = getTenantFilter();
        // Bảng party_members dùng user_id, không có cột ward_id
        if (tenantFilter && tenantFilter.field === 'user_id') {
          query = query.eq('user_id', tenantFilter.value);
          cfgQuery = cfgQuery.eq('user_id', tenantFilter.value);
        }
        const [{ data, error }, { data: cfgData }] = await Promise.all([query, cfgQuery]);
        if (cfgData && cfgData.length > 0) {
          for (const row of cfgData as any[]) {
            try {
              const parsed = JSON.parse(row.value);
              if (parsed && typeof parsed === 'object') {
                if (row.key === 'party_member_genders') {
                  genderMap = { ...genderMap, ...parsed };
                } else if (row.key === 'party_member_exempt') {
                  exemptMap = { ...exemptMap, ...parsed };
                }
              }
            } catch { /* ignore */ }
          }
          setLocalPartyGenderMap(genderMap);
          setLocalPartyExemptMap(exemptMap);
        }

        if (!error && data && data.length > 0) {
          // Kết hợp dữ liệu từ Supabase với giới tính & miễn sinh hoạt đã lưu rõ ràng
          const merged = data.map((remote: any) => {
            const local = localList.find(l => l.id === remote.id || mapToUUID(l.id) === remote.id);
            const explicitGender =
              genderMap[remote.id] ||
              (local?.id ? genderMap[local.id] : undefined) ||
              (remote.gender === 'male' || remote.gender === 'female' ? remote.gender : undefined);
            const explicitExempt =
              exemptMap[remote.id] !== undefined
                ? exemptMap[remote.id]
                : (local?.id && exemptMap[local.id] !== undefined
                    ? exemptMap[local.id]
                    : (local?.is_exempt_party_activities ?? remote.is_exempt_party_activities ?? false));
            return {
              ...remote,
              gender: explicitGender,
              fee_category: local?.fee_category || remote.fee_category || 'bhxh',
              salary_base: local?.salary_base ?? remote.salary_base ?? 0,
              wage_zone: local?.wage_zone ?? remote.wage_zone ?? 3,
              is_exempt_party_activities: explicitExempt,
            };
          });
          setStorageItem('party_members', merged);
          return merged;
        }
      } catch (e) { console.error('getPartyMembers fallback:', e); }
    }
    return localList;
  },
  savePartyMember: async (member: Omit<PartyMember, 'created_at'> & { created_at?: string }): Promise<PartyMember> => {
    const cleanMember = {
      ...member,
      join_date: member.join_date || null,
      probation_date: member.probation_date || null,
    };
    const full: PartyMember = { ...cleanMember, created_at: member.created_at || new Date().toISOString() } as PartyMember;

    // Lưu bản đồ giới tính & miễn sinh hoạt riêng bền vững (cả local + đồng bộ Supabase app_config)
    if (full.gender === 'male' || full.gender === 'female') {
      const genderMap = getLocalPartyGenderMap();
      genderMap[full.id] = full.gender;
      genderMap[mapToUUID(full.id)] = full.gender;
      setLocalPartyGenderMap(genderMap);
      syncPartyGenderMapToCloud(genderMap);
    }
    if (typeof full.is_exempt_party_activities === 'boolean') {
      const exemptMap = getLocalPartyExemptMap();
      exemptMap[full.id] = full.is_exempt_party_activities;
      exemptMap[mapToUUID(full.id)] = full.is_exempt_party_activities;
      setLocalPartyExemptMap(exemptMap);
      syncPartyExemptMapToCloud(exemptMap);
    }

    // Luôn ghi đè cập nhật localStorage trước để không bao giờ mất dữ liệu cục bộ
    const list = getStorageItem<PartyMember[]>('party_members', seedPartyMembers);
    const mappedId = mapToUUID(member.id);
    const idx = list.findIndex(m => m.id === member.id || mapToUUID(m.id) === mappedId);
    if (idx >= 0) list[idx] = full; else list.push(full);
    setStorageItem('party_members', list);

    if (supabase) {
      let uId = await getSessionUserId();
      if (!uId) {
        uId = localStorage.getItem('supabase_user_id') || 'b6986043-87f9-446b-b317-80476fa67a7e';
      }
      try {
        // Chỉ gửi các cột chuẩn tồn tại trong bảng Supabase party_members để tránh lỗi 400
        const safeStatus = ['official', 'probation', 'inactive'].includes(full.status) ? full.status : 'official';
        const safePayload: any = {
          id: mappedId,
          user_id: uId,
          resident_id: full.resident_id ? mapToUUID(full.resident_id) : null,
          full_name: full.full_name,
          party_code: full.party_code || null,
          join_date: full.join_date || null,
          probation_date: full.probation_date || null,
          position: full.position || 'member',
          status: safeStatus,
          notes: full.notes || null,
          created_at: full.created_at || new Date().toISOString(),
        };
        if (full.party_group) safePayload.party_group = full.party_group;
        if (full.gender) safePayload.gender = full.gender;

        const { error } = await supabase.from('party_members').upsert(safePayload).select().maybeSingle();
        if (error) {
          if (error.code === '42703' || error.code === 'PGRST204' || error.message?.includes('column') || error.message?.includes('schema cache')) {
            delete safePayload.party_group;
            delete safePayload.gender;
            await supabase.from('party_members').upsert(safePayload).select().maybeSingle();
          } else {
            console.warn('Supabase savePartyMember fallback note:', error.message);
          }
        }
      } catch (err: any) {
        console.warn('Supabase savePartyMember exception fallback:', err);
      }
    }
    return full;
  },
  savePartyMembersBatch: async (membersList: PartyMember[]): Promise<void> => {
    if (!membersList || membersList.length === 0) return;

    const genderMap = getLocalPartyGenderMap();
    const exemptMap = getLocalPartyExemptMap();
    let genderChanged = false;
    let exemptChanged = false;
    for (const m of membersList) {
      if (m.gender === 'male' || m.gender === 'female') {
        genderMap[m.id] = m.gender;
        genderMap[mapToUUID(m.id)] = m.gender;
        genderChanged = true;
      }
      if (typeof m.is_exempt_party_activities === 'boolean') {
        exemptMap[m.id] = m.is_exempt_party_activities;
        exemptMap[mapToUUID(m.id)] = m.is_exempt_party_activities;
        exemptChanged = true;
      }
    }
    if (genderChanged) {
      setLocalPartyGenderMap(genderMap);
      syncPartyGenderMapToCloud(genderMap);
    }
    if (exemptChanged) {
      setLocalPartyExemptMap(exemptMap);
      syncPartyExemptMapToCloud(exemptMap);
    }

    // 1. Cập nhật localStorage ngay lập tức
    const currentList = getStorageItem<PartyMember[]>('party_members', seedPartyMembers);
    const updatedMap = new Map(currentList.map(m => [mapToUUID(m.id), m]));
    for (const m of membersList) {
      updatedMap.set(mapToUUID(m.id), m);
    }
    const newList = Array.from(updatedMap.values());
    setStorageItem('party_members', newList);

    // 2. Gửi hàng loạt lên Supabase chỉ trong 1 request duy nhất (Bulk Upsert)
    if (supabase) {
      let uId = await getSessionUserId();
      if (!uId) {
        uId = localStorage.getItem('supabase_user_id') || 'b6986043-87f9-446b-b317-80476fa67a7e';
      }
      try {
        const safePayloads = membersList.map(full => {
          const safeStatus = ['official', 'probation', 'inactive'].includes(full.status) ? full.status : 'official';
          const p: any = {
            id: mapToUUID(full.id),
            user_id: uId,
            resident_id: full.resident_id ? mapToUUID(full.resident_id) : null,
            full_name: full.full_name,
            party_code: full.party_code || null,
            join_date: full.join_date || null,
            probation_date: full.probation_date || null,
            position: full.position || 'member',
            status: safeStatus,
            notes: full.notes || null,
            created_at: full.created_at || new Date().toISOString(),
          };
          if (full.party_group) p.party_group = full.party_group;
          if (full.gender) p.gender = full.gender;
          return p;
        });

        for (let i = 0; i < safePayloads.length; i += 100) {
          const chunk = safePayloads.slice(i, i + 100);
          const { error } = await supabase.from('party_members').upsert(chunk);
          if (error && (error.code === '42703' || error.code === 'PGRST204' || error.message?.includes('column') || error.message?.includes('schema cache'))) {
            const strippedChunk = chunk.map(({ party_group, gender, ...rest }: any) => rest);
            await supabase.from('party_members').upsert(strippedChunk);
          }
        }
      } catch (err) {
        console.warn('Supabase savePartyMembersBatch exception fallback:', err);
      }
    }
  },
  deletePartyMember: async (id: string): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('party_members').delete().eq('id', id);
        if (error) handleDbError('xóa đảng viên', error);
        if (!error) return true;
      } catch (e) { console.error('deletePartyMember fallback:', e); }
    }
    const list = getStorageItem<PartyMember[]>('party_members', seedPartyMembers);
    setStorageItem('party_members', list.filter(m => m.id !== id));
    return true;
  },
  clearAllPartyMembers: async (): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('party_members').delete().neq('id', '00000000-0000-0000-0000-000000000000');
        if (error) handleDbError('xóa toàn bộ đảng viên', error);
        if (!error) return true;
      } catch (e) { console.error('clearAllPartyMembers fallback:', e); }
    }
    setStorageItem('party_members', []);
    return true;
  },

  // --- Sinh hoạt Chi bộ ---
  getPartyMeetings: async (): Promise<PartyMeeting[]> => {
    if (supabase) {
      try {
        let query = supabase.from('party_meetings').select('*').order('date', { ascending: false });
        const tenantFilter = getTenantFilter();
        if (tenantFilter && tenantFilter.field === 'user_id') {
          query = query.eq('user_id', tenantFilter.value);
        }
        const { data, error } = await query;
        if (error) {
          const retry = await supabase.from('party_meetings').select('*');
          if (!retry.error && retry.data) return retry.data;
          console.warn('getPartyMeetings error:', error.message);
        }
        if (!error && data) return data;
      } catch (e) { console.error('getPartyMeetings fallback:', e); }
    }
    return getStorageItem<PartyMeeting[]>('party_meetings', []);
  },
  savePartyMeeting: async (meeting: Omit<PartyMeeting, 'created_at'> & { created_at?: string }): Promise<PartyMeeting> => {
    const full: PartyMeeting = { ...meeting, created_at: meeting.created_at || new Date().toISOString() };
    if (supabase) {
      const uId = await getSessionUserId();
      const { data, error } = await supabase.from('party_meetings').upsert({ ...full, user_id: uId }).select().single();
      if (error) { handleDbError('lưu sinh hoạt chi bộ', error); throw new Error(error.message); }
      if (data) return data;
    }
    const list = getStorageItem<PartyMeeting[]>('party_meetings', []);
    const idx = list.findIndex(m => m.id === meeting.id);
    if (idx >= 0) list[idx] = full; else list.push(full);
    setStorageItem('party_meetings', list);
    return full;
  },
  deletePartyMeeting: async (id: string): Promise<boolean> => {
    if (supabase) {
      try {
        const { error } = await supabase.from('party_meetings').delete().eq('id', id);
        if (error) handleDbError('xóa sinh hoạt chi bộ', error);
        if (!error) return true;
      } catch (e) { console.error('deletePartyMeeting fallback:', e); }
    }
    const list = getStorageItem<PartyMeeting[]>('party_meetings', []);
    setStorageItem('party_meetings', list.filter(m => m.id !== id));
    return true;
  },

  // --- Đánh giá Đảng viên ---
  getPartyEvaluations: async (year?: number): Promise<PartyEvaluation[]> => {
    if (supabase) {
      try {
        let q = supabase.from('party_evaluations').select('*');
        if (year) q = q.eq('year', year);
        const tenantFilter = getTenantFilter();
        if (tenantFilter && tenantFilter.field === 'user_id') {
          q = q.eq('user_id', tenantFilter.value);
        }
        const { data, error } = await q;
        if (error) {
          const retry = year ? await supabase.from('party_evaluations').select('*').eq('year', year) : await supabase.from('party_evaluations').select('*');
          if (!retry.error && retry.data) return retry.data;
          console.warn('getPartyEvaluations error:', error.message);
        }
        if (!error && data) return data;
      } catch (e) { console.error('getPartyEvaluations fallback:', e); }
    }
    const all = getStorageItem<PartyEvaluation[]>('party_evaluations', []);
    return year ? all.filter(e => e.year === year) : all;
  },
  savePartyEvaluation: async (ev: Omit<PartyEvaluation, 'created_at'> & { created_at?: string }): Promise<PartyEvaluation> => {
    const full: PartyEvaluation = { ...ev, created_at: ev.created_at || new Date().toISOString() };
    if (supabase) {
      const uId = await getSessionUserId();
      const { data, error } = await supabase.from('party_evaluations').upsert({ ...full, user_id: uId }, { onConflict: 'member_id,year' }).select().single();
      if (error) { handleDbError('lưu đánh giá đảng viên', error); throw new Error(error.message); }
      if (data) return data;
    }
    const list = getStorageItem<PartyEvaluation[]>('party_evaluations', []);
    const idx = list.findIndex(e => e.member_id === ev.member_id && e.year === ev.year);
    if (idx >= 0) list[idx] = full; else list.push(full);
    setStorageItem('party_evaluations', list);
    return full;
  },

  // --- Thu đảng phí ---
  getPartyFees: async (year: number): Promise<PartyFee[]> => {
    if (supabase) {
      try {
        let query = supabase.from('party_fees').select('*').eq('year', year);
        const tenantFilter = getTenantFilter();
        if (tenantFilter && tenantFilter.field === 'user_id') {
          query = query.eq('user_id', tenantFilter.value);
        }
        const { data, error } = await query;
        if (error) {
          const retry = await supabase.from('party_fees').select('*').eq('year', year);
          if (!retry.error && retry.data) return retry.data;
          console.warn('getPartyFees error:', error.message);
        }
        if (!error && data) return data;
      } catch (e) { console.error('getPartyFees fallback:', e); }
    }
    const all = getStorageItem<PartyFee[]>('party_fees', []);
    return all.filter(f => f.year === year);
  },
  savePartyFee: async (fee: Omit<PartyFee, 'id'> & { id?: string }): Promise<PartyFee> => {
    const full: PartyFee = { id: fee.id || generateUUID(), ...fee };
    if (supabase) {
      const uId = await getSessionUserId();
      const { data, error } = await supabase.from('party_fees').upsert({ ...full, user_id: uId }, { onConflict: 'member_id,year,month' }).select().single();
      if (error) { handleDbError('lưu đảng phí', error); throw new Error(error.message); }
      if (data) return data;
    }
    const list = getStorageItem<PartyFee[]>('party_fees', []);
    const idx = list.findIndex(f => f.member_id === fee.member_id && f.year === fee.year && f.month === fee.month);
    if (idx >= 0) list[idx] = full; else list.push(full);
    setStorageItem('party_fees', list);
    return full;
  },

  // --- Lưu trữ vĩnh viễn bản chỉnh sửa phiếu thu vào CSDL (Không bao giờ mất) ---
  saveReceiptCustomization: async (key: string, html: string): Promise<boolean> => {
    try {
      localStorage.setItem(key, html);
    } catch (e) {}

    try {
      const allCustoms = getStorageItem<Record<string, string>>('app_receipt_customizations', {});
      allCustoms[key] = html;
      setStorageItem('app_receipt_customizations', allCustoms);
    } catch (e) {}

    if (supabase) {
      try {
        const uId = await getSessionUserId();
        if (uId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uId)) {
          await supabase.from('app_config').upsert({
            key: `RECEIPT_CUSTOM_${key}`,
            value: html,
            user_id: uId,
            updated_at: new Date().toISOString()
          }, { onConflict: 'user_id,key' });
        }
      } catch (e) {
        console.error('saveReceiptCustomization Supabase sync error:', e);
      }
    }
    return true;
  },

  getReceiptCustomization: async (key: string): Promise<string | null> => {
    try {
      const local = localStorage.getItem(key);
      if (local) return local;
    } catch (e) {}

    try {
      const allCustoms = getStorageItem<Record<string, string>>('app_receipt_customizations', {});
      if (allCustoms[key]) return allCustoms[key];
    } catch (e) {}

    if (supabase) {
      try {
        const uId = await getSessionUserId();
        let query = supabase.from('app_config').select('value').eq('key', `RECEIPT_CUSTOM_${key}`);
        if (uId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uId)) {
          query = query.eq('user_id', uId);
        }
        const { data } = await query.maybeSingle();
        if (data && data.value) {
          try { localStorage.setItem(key, data.value); } catch (e) {}
          return data.value;
        }
      } catch (e) {}
    }
    return null;
  },

  deleteReceiptCustomization: async (key: string): Promise<boolean> => {
    try {
      localStorage.removeItem(key);
    } catch (e) {}

    try {
      const allCustoms = getStorageItem<Record<string, string>>('app_receipt_customizations', {});
      delete allCustoms[key];
      setStorageItem('app_receipt_customizations', allCustoms);
    } catch (e) {}

    if (supabase) {
      try {
        const uId = await getSessionUserId();
        let query = supabase.from('app_config').delete().eq('key', `RECEIPT_CUSTOM_${key}`);
        if (uId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uId)) {
          query = query.eq('user_id', uId);
        }
        await query;
      } catch (e) {}
    }
    return true;
  },

  // --- Lưu trữ vĩnh viễn mẫu thông báo dự kiến thu vào CSDL Supabase ---
  saveNoticeCustomization: async (year: string | number, html: string, fontSize?: string): Promise<boolean> => {
    const htmlKey = `notice_template_html_${year}`;
    const fontKey = `notice_template_fontsize_${year}`;

    try {
      localStorage.setItem(htmlKey, html);
      if (fontSize) localStorage.setItem(fontKey, fontSize);
    } catch (e) {}

    if (supabase) {
      try {
        const uId = await getSessionUserId();
        const records = [
          { key: htmlKey, value: html, user_id: uId, updated_at: new Date().toISOString() }
        ];
        if (fontSize) {
          records.push({ key: fontKey, value: fontSize, user_id: uId, updated_at: new Date().toISOString() });
        }
        await supabase.from('app_config').upsert(records, { onConflict: 'key' });
      } catch (e) {
        console.error('saveNoticeCustomization Supabase sync error:', e);
      }
    }
    return true;
  },

  getNoticeCustomization: async (year: string | number): Promise<{ html: string | null; fontSize: string | null }> => {
    const htmlKey = `notice_template_html_${year}`;
    const fontKey = `notice_template_fontsize_${year}`;
    let html = localStorage.getItem(htmlKey);
    let fontSize = localStorage.getItem(fontKey);

    if (supabase && (!html || !fontSize)) {
      try {
        const { data } = await supabase.from('app_config').select('key, value').in('key', [htmlKey, fontKey]);
        if (data && data.length > 0) {
          data.forEach(item => {
            if (item.key === htmlKey) {
              html = item.value;
              localStorage.setItem(htmlKey, item.value);
            }
            if (item.key === fontKey) {
              fontSize = item.value;
              localStorage.setItem(fontKey, item.value);
            }
          });
        }
      } catch (e) {}
    }
    return { html, fontSize };
  },

  clearCache: async (prefix = ''): Promise<void> => {
    await appCache.invalidate(prefix);
  }
};
