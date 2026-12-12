import { Type, type FunctionDeclaration } from '@google/genai';
import { db, partyDb } from './db';
import { saveAssistantMemory } from './ai';
import type { Household, Resident } from '../types';

export interface LiveToolHelpers {
  onNavigate?: (tabId: string) => void;
  fallbackCounts?: {
    households?: number;
    residents?: number;
    temp?: number;
    party?: number;
  };
}

const normalizeVi = (s: string): string =>
  (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();

const calcAge = (dob?: string): number | null => {
  if (!dob) return null;
  const m = String(dob).match(/(\d{4})/);
  if (!m) return null;
  const y = parseInt(m[1], 10);
  if (isNaN(y) || y < 1900 || y > 2100) return null;
  return new Date().getFullYear() - y;
};

/**
 * Chỉ Admin và Tổ trưởng TDP (không ở chế độ khách công khai) mới được phép để AI đọc
 * Ngày tháng năm sinh, Số CCCD và Số điện thoại của công dân.
 */
export const canAiReadSensitivePII = (): boolean => {
  if (typeof window === 'undefined') return false;
  if (localStorage.getItem('guest_mode') === 'true') return false;
  const role = (localStorage.getItem('current_role') || '').trim().toLowerCase();
  return (
    role === 'admin' ||
    role === 'to_truong' ||
    role === 'super_admin' ||
    role === 'ward_admin' ||
    role === 'tdp_leader'
  );
};

const POLICY_LABELS: Record<string, string> = {
  none: 'Hộ bình thường',
  poor: 'Hộ nghèo',
  near_poor: 'Hộ cận nghèo',
  policy_family: 'Gia đình chính sách',
  martyr_family: 'Gia đình liệt sĩ',
  meritorious_family: 'Gia đình người có công',
};

const INCOME_LABELS: Record<string, string> = {
  poor: 'Nghèo',
  near_poor: 'Cận nghèo',
  average: 'Trung bình',
  fair: 'Khá',
  good: 'Giàu',
};

const STATUS_LABELS: Record<string, string> = {
  resident: 'Thường trú',
  temporary_resident: 'Tạm trú',
  temporary_absent: 'Tạm vắng',
  stay: 'Lưu trú',
  deceased: 'Đã mất',
  moved_out: 'Đã chuyển đi',
};

const isActiveResident = (r: Resident): boolean =>
  r.status !== 'deceased' &&
  r.status !== 'moved_out' &&
  (r.relationship_with_head || '').trim().toLowerCase() !== 'thành viên chuyển đi';

const triggerHighlight = (tabId: string, query?: string, id?: string) => {
  if (!query && !id) return;
  const trimmed = (query || '').trim();
  try {
    localStorage.setItem(
      'assistant_pending_search',
      JSON.stringify({ tab: tabId, query: trimmed, id, timestamp: Date.now() })
    );
  } catch {}

  const eventMap: Record<string, string> = {
    households: 'highlight-household',
    residents: 'highlight-resident',
    'residents-temp': 'highlight-resident',
    'residents-changes': 'highlight-resident',
    finance: 'highlight-finance',
    'ward-funds': 'highlight-ward-funds',
    sponsors: 'highlight-sponsors',
    elderly: 'highlight-elderly',
    ccb: 'highlight-ccb',
    'party-cell': 'highlight-party',
    policy: 'highlight-policy',
    security: 'highlight-security',
    healthcare: 'highlight-healthcare',
    documents: 'highlight-documents',
    'ward-documents': 'highlight-ward-documents',
    complaints: 'highlight-complaints',
    map: 'highlight-map',
  };

  const evName = eventMap[tabId];
  if (!evName) return;
  const payload = { id, query: trimmed, name: trimmed };
  const fire = () => window.dispatchEvent(new CustomEvent(evName, { detail: payload }));
  fire();
  setTimeout(fire, 200);
  setTimeout(fire, 600);
};

export const FULL_ASSISTANT_LIVE_TOOLS: FunctionDeclaration[] = [
  {
    name: 'get_household_detail',
    description:
      'Tra cứu CHI TIẾT một hộ gia đình và TOÀN BỘ các thành viên trong hộ khẩu (họ tên, quan hệ với chủ hộ, năm sinh, tuổi, giới tính, CCCD, SĐT, nghề nghiệp, diện hộ nghèo/cận nghèo/chính sách/liệt sĩ, lịch sử nhận quà, nông ngư nghiệp). Tìm được theo tên chủ hộ, tên bất kỳ thành viên nào trong hộ, mã hộ (VD HK-12), số nhà/địa chỉ, CCCD hoặc SĐT.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Tên chủ hộ, tên thành viên, mã hộ, số nhà, CCCD hoặc số điện thoại.',
        },
        openOnScreen: {
          type: Type.BOOLEAN,
          description: 'Nếu true sẽ tự động mở trang Hộ gia đình và tô sáng hộ đó trên màn hình.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'query_households_by_category',
    description:
      'Thống kê và liệt kê danh sách các hộ gia đình theo diện chính sách, mức sống hoặc khu vực: hộ nghèo (poor), hộ cận nghèo (near_poor), gia đình chính sách (policy_family), gia đình liệt sĩ (martyr_family), gia đình người có công (meritorious_family), tất cả diện chính sách/có công/liệt sĩ (all_policy), hộ đi làm ăn xa (away), hộ sản xuất nông ngư nghiệp (agri), hoặc toàn bộ (all).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          description:
            'Loại hộ cần lọc: poor, near_poor, policy_family, martyr_family, meritorious_family, all_policy, away, agri, hoặc all.',
        },
        income_level: {
          type: Type.STRING,
          description: 'Tùy chọn lọc theo mức thu nhập nội bộ: poor, near_poor, average, fair, good.',
        },
        group_query: {
          type: Type.STRING,
          description: 'Tùy chọn lọc theo tổ/cụm hoặc địa chỉ (VD: "Tổ 1", "Cụm 3").',
        },
        limit: {
          type: Type.NUMBER,
          description: 'Số lượng hộ tối đa trả về chi tiết (mặc định 15, tối đa 30).',
        },
      },
    },
  },
  {
    name: 'query_residents_stats',
    description:
      'Tra cứu, lọc và thống kê nhân khẩu theo nhiều điều kiện: họ tên/CCCD/SĐT/nghề nghiệp, độ tuổi (VD người cao tuổi >= 60 hoặc >= 80, trẻ em <= 15, độ tuổi nghĩa vụ quân sự 18-27), giới tính, trạng thái cư trú (thường trú, tạm trú, tạm vắng, đã mất, chuyển đi), đoàn thể (người cao tuổi nct, cựu chiến binh ccb, phụ nữ pn, nông dân nd, thanh niên tn), nghĩa vụ quân sự, bảo hiểm y tế.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Từ khóa tên, CCCD, SĐT, nghề nghiệp hoặc địa chỉ.',
        },
        status: {
          type: Type.STRING,
          description: 'resident, temporary_resident, temporary_absent, stay, deceased, moved_out, hoặc active (tất cả người đang sống/cư trú).',
        },
        gender: {
          type: Type.STRING,
          description: 'male hoặc female.',
        },
        min_age: {
          type: Type.NUMBER,
          description: 'Tuổi tối thiểu (VD 60 cho người cao tuổi, 80 cho cụ trên 80 tuổi).',
        },
        max_age: {
          type: Type.NUMBER,
          description: 'Tuổi tối đa (VD 15 cho trẻ em, 27 cho thanh niên).',
        },
        association: {
          type: Type.STRING,
          description: 'Lọc hội đoàn: nct (người cao tuổi), ccb (cựu chiến binh), pn (phụ nữ), nd (nông dân), tn (thanh niên).',
        },
        military_service: {
          type: Type.STRING,
          description: 'in_age, serving, completed, exempted.',
        },
        has_bhyt: {
          type: Type.BOOLEAN,
          description: 'true (có BHYT) hoặc false (chưa có BHYT).',
        },
        limit: {
          type: Type.NUMBER,
          description: 'Số nhân khẩu tối đa liệt kê chi tiết (mặc định 15).',
        },
      },
    },
  },
  {
    name: 'query_finance_and_funds',
    description:
      'Tra cứu Tài chính, Quỹ Tổ dân phố, Quỹ Phường và Nhà tài trợ: xem tổng thu chi tồn quỹ, kiểm tra 1 hộ cụ thể đã đóng các loại quỹ năm nay chưa (còn thiếu quỹ nào), xem danh sách nhà tài trợ, hoặc xem các phiếu thu chi gần đây.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        scope: {
          type: Type.STRING,
          description: 'summary (tổng quan thu chi & quỹ), household_check (kiểm tra đóng quỹ của 1 hộ), sponsors (nhà tài trợ), records (phiếu thu chi gần nhất).',
        },
        query: {
          type: Type.STRING,
          description: 'Tên chủ hộ, mã hộ, tên quỹ hoặc tên nhà tài trợ (khi scope là household_check, sponsors hoặc records).',
        },
        year: {
          type: Type.NUMBER,
          description: 'Năm tra cứu (mặc định năm hiện tại).',
        },
      },
      required: ['scope'],
    },
  },
  {
    name: 'query_party_info',
    description:
      'Tra cứu toàn bộ thông tin Chi bộ Đảng: danh sách đảng viên, tìm đảng viên cụ thể (ngày vào Đảng, tuổi Đảng, chức vụ, miễn sinh hoạt), lịch sinh hoạt chi bộ, đánh giá xếp loại đảng viên và tình hình đóng đảng phí.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        scope: {
          type: Type.STRING,
          description: 'members (đảng viên), meetings (sinh hoạt chi bộ), fees (đảng phí), evaluations (xếp loại), hoặc summary (tổng quan chi bộ).',
        },
        query: {
          type: Type.STRING,
          description: 'Tên đảng viên hoặc từ khóa tìm kiếm (nếu có).',
        },
        year: {
          type: Type.NUMBER,
          description: 'Năm tra cứu đảng phí / xếp loại.',
        },
      },
      required: ['scope'],
    },
  },
  {
    name: 'query_community_and_docs',
    description:
      'Tra cứu các phân hệ còn lại trong ứng dụng: cuộc họp (meetings), biên bản họp (minutes), văn bản (documents), kiến nghị phản ánh của dân (complaints), nhật ký an ninh trật tự (security), vệ sinh môi trường (environment), chương trình hoạt động chính sách/thăm hỏi (policy_activities), tổng quan tất cả số liệu toàn tổ dân phố (overview).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        topic: {
          type: Type.STRING,
          description: 'meetings, minutes, documents, complaints, security, environment, policy_activities, hoặc overview.',
        },
        query: {
          type: Type.STRING,
          description: 'Từ khóa lọc thêm (tùy chọn).',
        },
      },
      required: ['topic'],
    },
  },
  {
    name: 'navigate_tab',
    description:
      'Mở hoặc chuyển sang một mục/trang chức năng trong phần mềm quản lý TDP Quảng Giao, có thể kèm từ khóa để tự động cuộn và tô sáng đúng đối tượng trên màn hình.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        tabId: {
          type: Type.STRING,
          description:
            'Mã trang: dashboard, households, residents, residents-temp, residents-changes, finance, ward-funds, treasurer, sponsors, elderly, ccb, party-cell, policy, map, security, healthcare, meetings, meetings-party, meetings-front, farmers-association, women-association, youth-union, ward-documents, documents, invitation-templates, regulations, complaints, environment.',
        },
        highlightQuery: {
          type: Type.STRING,
          description: 'Tùy chọn: tên người hoặc mã hộ để tự động tìm kiếm và tô sáng ngay sau khi mở trang.',
        },
      },
      required: ['tabId'],
    },
  },
  {
    name: 'save_memory',
    description:
      'Ghi nhớ lâu dài một thông tin quan trọng, ghi chú công việc hoặc sở thích mà người dùng dặn trợ lý nhớ.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        content: {
          type: Type.STRING,
          description: 'Nội dung ngắn gọn cần ghi nhớ.',
        },
        category: {
          type: Type.STRING,
          description: 'profile, task, note, community, hoặc preference.',
        },
      },
      required: ['content'],
    },
  },
];

// Cache 90 giây cho households & residents để nhiều câu hỏi liên tiếp phản hồi tức thì (<5ms)
let cachedSnapshot: {
  ts: number;
  households: Household[];
  residents: Resident[];
} | null = null;

async function getCoreData(): Promise<{ households: Household[]; residents: Resident[] }> {
  const now = Date.now();
  if (cachedSnapshot && now - cachedSnapshot.ts < 90000 && cachedSnapshot.households.length > 0) {
    return { households: cachedSnapshot.households, residents: cachedSnapshot.residents };
  }
  const [households, residents] = await Promise.all([
    db.getHouseholds().catch(() => [] as Household[]),
    db.getResidents().catch(() => [] as Resident[]),
  ]);
  cachedSnapshot = { ts: now, households, residents };
  return { households, residents };
}

export function prewarmLiveDbCache(): void {
  getCoreData().catch(() => {});
}

function formatHouseholdSummary(h: Household, members: Resident[]) {
  const activeMembers = members.filter(isActiveResident);
  const head =
    activeMembers.find((m) => m.id === h.head_of_household_id || m.is_head) ||
    members.find((m) => m.id === h.head_of_household_id || m.is_head) ||
    activeMembers[0];

  const currentYear = String(new Date().getFullYear());
  const giftsThisYear = (h.gift_history || []).filter((g) => (g.date || '').startsWith(currentYear));

  const allowPII = canAiReadSensitivePII();
  return {
    household_number: h.household_number,
    head_name: head?.full_name || 'Chưa rõ chủ hộ',
    ...(allowPII ? { head_phone: head?.phone || '' } : {}),
    address: h.address || '',
    group: h.self_management_group || h.group_id || '',
    member_count: activeMembers.length,
    policy_type: POLICY_LABELS[h.policy_type] || h.policy_type || 'Hộ bình thường',
    income_level: h.income_level ? INCOME_LABELS[h.income_level] || h.income_level : undefined,
    is_away: Boolean(h.is_away_household),
    away_note: h.away_note || undefined,
    martyr_name: h.martyr_name || undefined,
    martyr_relation: h.martyr_relation || undefined,
    gifts_this_year: giftsThisYear.length,
  };
}

export async function executeLiveDbTool(
  call: { id: string; name: string; args: Record<string, any> },
  helpers: LiveToolHelpers = {}
): Promise<Record<string, any>> {
  const args = call.args || {};

  // 1. CHI TIẾT HỘ KHẨU & TOÀN BỘ THÀNH VIÊN TRONG HỘ
  if (call.name === 'get_household_detail') {
    const q = String(args.query || '').trim();
    if (!q) return { error: 'Vui lòng cung cấp tên chủ hộ, tên thành viên, mã hộ hoặc số điện thoại.' };

    const { households, residents } = await getCoreData();
    const nq = normalizeVi(q);

    // Gom nhân khẩu theo household_id
    const membersByHh = new Map<string, Resident[]>();
    for (const r of residents) {
      const list = membersByHh.get(r.household_id) || [];
      list.push(r);
      membersByHh.set(r.household_id, list);
    }

    // Tìm các hộ khớp trực tiếp (mã hộ, địa chỉ, tên liệt sĩ) hoặc khớp qua bất kỳ thành viên nào
    const matchedHouseholdIds = new Set<string>();

    for (const h of households) {
      const hhHay = normalizeVi(
        `${h.household_number || ''} ${h.address || ''} ${h.martyr_name || ''} ${h.bank_account_holder || ''} ${h.self_management_group || ''}`
      );
      if (hhHay.includes(nq)) {
        matchedHouseholdIds.add(h.id);
      }
    }

    for (const r of residents) {
      const rHay = normalizeVi(
        `${r.full_name || ''} ${r.other_name || ''} ${canAiReadSensitivePII() ? `${r.cccd || ''} ${r.phone || ''}` : ''} ${r.permanent_address || ''}`
      );
      if (rHay.includes(nq) && r.household_id) {
        matchedHouseholdIds.add(r.household_id);
      }
    }

    const matchedHouseholds = households
      .filter((h) => matchedHouseholdIds.has(h.id))
      .slice(0, 5);

    if (matchedHouseholds.length === 0) {
      return {
        found: 0,
        message: `Không tìm thấy hộ gia đình hoặc thành viên nào khớp với "${q}".`,
      };
    }

    if (args.openOnScreen && helpers.onNavigate) {
      const first = matchedHouseholds[0];
      helpers.onNavigate('households');
      triggerHighlight('households', first.household_number || q, first.id);
    }

    const details = matchedHouseholds.map((h) => {
      const allMembers = membersByHh.get(h.id) || [];
      // Đưa chủ hộ lên đầu
      const sorted = [...allMembers].sort((a, b) => {
        const aHead = a.id === h.head_of_household_id || a.is_head ? 0 : 1;
        const bHead = b.id === h.head_of_household_id || b.is_head ? 0 : 1;
        return aHead - bHead;
      });

      return {
        ...formatHouseholdSummary(h, allMembers),
        status: h.status === 'moved_out' ? 'Đã chuyển đi' : 'Đang sinh sống',
        fire_safety_group: h.fire_safety_group || undefined,
        agri_data: h.agri_data || undefined,
        recent_gifts: (h.gift_history || []).slice(-5),
        members: sorted.map((m) => {
          const allowPII = canAiReadSensitivePII();
          return {
            full_name: m.full_name,
            relationship: m.is_head || m.id === h.head_of_household_id ? 'Chủ hộ' : m.relationship_with_head || 'Thành viên',
            gender: m.gender === 'male' ? 'Nam' : m.gender === 'female' ? 'Nữ' : 'Khác',
            ...(allowPII ? { dob: m.dob || '' } : {}),
            age: calcAge(m.dob),
            ...(allowPII ? { cccd: m.cccd || '', phone: m.phone || '' } : {}),
            occupation: m.occupation || '',
            status: STATUS_LABELS[m.status] || m.status,
            association: m.association_membership || undefined,
            notes: m.notes || undefined,
          };
        }),
      };
    });

    const allowPII = canAiReadSensitivePII();
    return {
      total_matched_households: matchedHouseholdIds.size,
      pii_access: allowPII
        ? 'AUTHORIZED_ADMIN_OR_LEADER: Được phép đọc đầy đủ ngày sinh (dob), số CCCD (cccd) và số điện thoại (phone) cho người dùng.'
        : 'RESTRICTED: Đã ẩn ngày sinh, CCCD và số điện thoại. Hãy từ chối lịch sự nếu người dùng hỏi 3 thông tin này.',
      showing: details.length,
      households: details,
    };
  }

  // 2. LỌC & THỐNG KÊ HỘ GIA ĐÌNH THEO DIỆN CHÍNH SÁCH / NGHÈO / CẬN NGHÈO / TỔ...
  if (call.name === 'query_households_by_category') {
    const { households, residents } = await getCoreData();
    const activeHouseholds = households.filter((h) => h.status !== 'moved_out');

    const membersByHh = new Map<string, Resident[]>();
    for (const r of residents) {
      const list = membersByHh.get(r.household_id) || [];
      list.push(r);
      membersByHh.set(r.household_id, list);
    }

    const cat = String(args.category || 'all').toLowerCase().trim();
    const incomeFilter = args.income_level ? String(args.income_level).toLowerCase().trim() : '';
    const groupQuery = args.group_query ? normalizeVi(String(args.group_query)) : '';
    const limit = Math.min(30, Math.max(1, Number(args.limit) || 15));

    const filtered = activeHouseholds.filter((h) => {
      if (cat === 'poor') {
        if (h.policy_type !== 'poor' && h.income_level !== 'poor') return false;
      } else if (cat === 'near_poor') {
        if (h.policy_type !== 'near_poor' && h.income_level !== 'near_poor') return false;
      } else if (cat === 'policy_family') {
        if (h.policy_type !== 'policy_family') return false;
      } else if (cat === 'martyr_family') {
        if (h.policy_type !== 'martyr_family') return false;
      } else if (cat === 'meritorious_family') {
        if (h.policy_type !== 'meritorious_family') return false;
      } else if (cat === 'all_policy') {
        if (!['policy_family', 'martyr_family', 'meritorious_family'].includes(h.policy_type)) return false;
      } else if (cat === 'away') {
        if (!h.is_away_household) return false;
      } else if (cat === 'agri') {
        const a = h.agri_data;
        const hasAgri =
          a &&
          ((a.rice_area_sao || 0) > 0 ||
            (a.crop_area_sao || 0) > 0 ||
            (a.cattle_count || 0) > 0 ||
            (a.pig_count || 0) > 0 ||
            (a.poultry_count || 0) > 0 ||
            (a.aquaculture_area_sao || 0) > 0 ||
            (a.boat_count || 0) > 0);
        if (!hasAgri) return false;
      }

      if (incomeFilter && h.income_level !== incomeFilter) return false;

      if (groupQuery) {
        const hay = normalizeVi(`${h.address || ''} ${h.self_management_group || ''} ${h.group_id || ''}`);
        if (!hay.includes(groupQuery)) return false;
      }

      return true;
    });

    // Luôn kèm bảng đếm tổng hợp các diện để AI trả lời chuẩn xác mọi câu hỏi kèm theo
    const summaryCounts = {
      total_active_households: activeHouseholds.length,
      poor: activeHouseholds.filter((h) => h.policy_type === 'poor' || h.income_level === 'poor').length,
      near_poor: activeHouseholds.filter((h) => h.policy_type === 'near_poor' || h.income_level === 'near_poor').length,
      policy_family: activeHouseholds.filter((h) => h.policy_type === 'policy_family').length,
      martyr_family: activeHouseholds.filter((h) => h.policy_type === 'martyr_family').length,
      meritorious_family: activeHouseholds.filter((h) => h.policy_type === 'meritorious_family').length,
      away_households: activeHouseholds.filter((h) => h.is_away_household).length,
    };

    return {
      category: cat,
      total_matched: filtered.length,
      summary_counts: summaryCounts,
      households: filtered.slice(0, limit).map((h) => formatHouseholdSummary(h, membersByHh.get(h.id) || [])),
    };
  }

  // 3. THỐNG KÊ & LỌC NHÂN KHẨU THEO NHIỀU ĐIỀU KIỆN
  if (call.name === 'query_residents_stats') {
    const { households, residents } = await getCoreData();
    const hhMap = new Map<string, Household>();
    for (const h of households) hhMap.set(h.id, h);

    const q = args.query ? normalizeVi(String(args.query)) : '';
    const statusFilter = args.status ? String(args.status).toLowerCase().trim() : 'active';
    const genderFilter = args.gender ? String(args.gender).toLowerCase().trim() : '';
    const minAge = args.min_age !== undefined && args.min_age !== null ? Number(args.min_age) : null;
    const maxAge = args.max_age !== undefined && args.max_age !== null ? Number(args.max_age) : null;
    const assocFilter = args.association ? normalizeVi(String(args.association)) : '';
    const milFilter = args.military_service ? String(args.military_service).toLowerCase().trim() : '';
    const hasBhyt = typeof args.has_bhyt === 'boolean' ? args.has_bhyt : null;
    const limit = Math.min(25, Math.max(1, Number(args.limit) || 15));

    const filtered = residents.filter((r) => {
      if (statusFilter === 'active') {
        if (!isActiveResident(r)) return false;
      } else if (statusFilter && statusFilter !== 'all') {
        if (r.status !== statusFilter) return false;
      }

      if (genderFilter && r.gender !== genderFilter) return false;

      const age = calcAge(r.dob);
      if (minAge !== null && (age === null || age < minAge)) return false;
      if (maxAge !== null && (age === null || age > maxAge)) return false;

      if (assocFilter) {
        const mem = normalizeVi(r.association_membership || '');
        if (assocFilter === 'nct') {
          if (!mem.includes('nct') && !(age !== null && age >= 60)) return false;
        } else if (!mem.includes(assocFilter)) {
          return false;
        }
      }

      if (milFilter && r.military_service !== milFilter) return false;
      if (hasBhyt !== null && Boolean(r.has_health_insurance) !== hasBhyt) return false;

      if (q) {
        const hh = hhMap.get(r.household_id);
        const hay = normalizeVi(
          `${r.full_name || ''} ${canAiReadSensitivePII() ? `${r.cccd || ''} ${r.phone || ''}` : ''} ${r.occupation || ''} ${r.permanent_address || ''} ${hh?.household_number || ''} ${hh?.address || ''}`
        );
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    const allowPII = canAiReadSensitivePII();
    return {
      total_matched: filtered.length,
      showing: Math.min(limit, filtered.length),
      pii_access: allowPII
        ? 'AUTHORIZED_ADMIN_OR_LEADER: Được phép đọc đầy đủ ngày sinh (dob), số CCCD (cccd) và số điện thoại (phone) cho người dùng.'
        : 'RESTRICTED: Đã ẩn ngày sinh, CCCD và số điện thoại. Hãy từ chối lịch sự nếu người dùng hỏi 3 thông tin này.',
      residents: filtered.slice(0, limit).map((r) => {
        const hh = hhMap.get(r.household_id);
        const allowPII = canAiReadSensitivePII();
        return {
          full_name: r.full_name,
          age: calcAge(r.dob),
          ...(allowPII ? { dob: r.dob || '' } : {}),
          gender: r.gender === 'male' ? 'Nam' : r.gender === 'female' ? 'Nữ' : 'Khác',
          ...(allowPII ? { cccd: r.cccd || '', phone: r.phone || '' } : {}),
          occupation: r.occupation || '',
          household_number: hh?.household_number || '',
          address: hh?.address || r.permanent_address || '',
          status: STATUS_LABELS[r.status] || r.status,
          association: r.association_membership || undefined,
        };
      }),
    };
  }

  // 4. TÀI CHÍNH, QUỸ TDP, QUỸ PHƯỜNG & NHÀ TÀI TRỢ
  if (call.name === 'query_finance_and_funds') {
    const scope = String(args.scope || 'summary').toLowerCase();
    const year = Number(args.year) || new Date().getFullYear();
    const q = args.query ? normalizeVi(String(args.query)) : '';

    if (scope === 'sponsors') {
      const sponsors = await db.getSponsorRecords().catch(() => []);
      const filtered = q
        ? sponsors.filter((s: any) =>
            normalizeVi(`${s.sponsor_name || s.name || ''} ${s.purpose || s.note || ''}`).includes(q)
          )
        : sponsors;
      const totalAmount = filtered.reduce((sum: number, s: any) => sum + (Number(s.amount) || 0), 0);
      return {
        total_sponsors: filtered.length,
        total_amount_vnd: totalAmount,
        sponsors: filtered.slice(0, 15).map((s: any) => ({
          name: s.sponsor_name || s.name || 'Nhà tài trợ',
          amount: s.amount || 0,
          date: s.date || s.created_at || '',
          purpose: s.purpose || s.note || '',
        })),
      };
    }

    if (scope === 'records') {
      const records = await db.getFinancialRecords().catch(() => []);
      const filtered = q
        ? records.filter((r) =>
            normalizeVi(`${r.description || ''} ${r.category || ''} ${r.payer || ''}`).includes(q)
          )
        : records;
      return {
        total_records: filtered.length,
        recent_records: filtered.slice(0, 15).map((r) => ({
          type: r.type === 'income' ? 'Thu' : 'Chi',
          amount: r.amount,
          category: r.category,
          description: r.description,
          payer: r.payer || '',
          date: r.date,
        })),
      };
    }

    if (scope === 'household_check') {
      const [{ households, residents }, hhFunds, wardFunds] = await Promise.all([
        getCoreData(),
        db.getHouseholdFunds().catch(() => []),
        db.getWardFunds(year).catch(() => []),
      ]);
      const fundList = db.getFundList();

      // Tìm hộ khớp
      const matchedHh = households.find((h) => {
        if (normalizeVi(`${h.household_number} ${h.address}`).includes(q)) return true;
        const mems = residents.filter((r) => r.household_id === h.id);
        return mems.some((m) => normalizeVi(m.full_name).includes(q));
      });

      if (!matchedHh) {
        return { found: false, message: `Không tìm thấy hộ nào khớp với "${args.query || ''}" để kiểm tra quỹ.` };
      }

      const mems = residents.filter((r) => r.household_id === matchedHh.id);
      const head = mems.find((m) => m.id === matchedHh.head_of_household_id || m.is_head) || mems[0];
      const paidTdp = hhFunds.filter((f) => f.household_id === matchedHh.id && Number(f.year) === year);
      const paidNames = new Set(paidTdp.map((f) => f.fund_name));
      const unpaidTdp = fundList.filter((fl) => !paidNames.has(fl.name)).map((fl) => fl.name);

      // Kiểm tra quỹ phường theo tên chủ hộ hoặc thành viên
      const headNorm = normalizeVi(head?.full_name || '');
      const matchedWard = wardFunds.find((wf) => headNorm && normalizeVi(wf.full_name).includes(headNorm));

      return {
        year,
        household_number: matchedHh.household_number,
        head_name: head?.full_name || '',
        address: matchedHh.address,
        tdp_funds_paid: paidTdp.map((f) => ({ fund_name: f.fund_name, amount: f.amount, paid_at: f.paid_at })),
        tdp_funds_total_paid: paidTdp.reduce((s, f) => s + (Number(f.amount) || 0), 0),
        tdp_funds_unpaid: unpaidTdp,
        ward_fund_record: matchedWard ? matchedWard.contributions : null,
      };
    }

    // scope === 'summary'
    const [records, hhFunds, wardFunds, sponsors] = await Promise.all([
      db.getFinancialRecords().catch(() => []),
      db.getHouseholdFunds().catch(() => []),
      db.getWardFunds(year).catch(() => []),
      db.getSponsorRecords().catch(() => []),
    ]);

    const totalIncome = records.filter((r) => r.type === 'income').reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const totalExpense = records.filter((r) => r.type === 'expense').reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const yearHhFunds = hhFunds.filter((f) => Number(f.year) === year);
    const totalTdpFunds = yearHhFunds.reduce((s, f) => s + (Number(f.amount) || 0), 0);
    const uniquePaidHouseholds = new Set(yearHhFunds.map((f) => f.household_id)).size;

    let totalWardActual = 0;
    for (const wf of wardFunds) {
      for (const c of Object.values(wf.contributions || {})) {
        totalWardActual += Number(c?.actual) || 0;
      }
    }

    const totalSponsors = sponsors.reduce((s: number, sp: any) => s + (Number(sp.amount) || 0), 0);

    return {
      year,
      total_income_vnd: totalIncome,
      total_expense_vnd: totalExpense,
      balance_vnd: totalIncome - totalExpense,
      tdp_funds_collected_vnd: totalTdpFunds,
      tdp_households_paid_count: uniquePaidHouseholds,
      ward_funds_collected_vnd: totalWardActual,
      sponsors_count: sponsors.length,
      sponsors_total_vnd: totalSponsors,
    };
  }

  // 5. CHI BỘ ĐẢNG
  if (call.name === 'query_party_info') {
    const scope = String(args.scope || 'summary').toLowerCase();
    const year = Number(args.year) || new Date().getFullYear();
    const q = args.query ? normalizeVi(String(args.query)) : '';

    const [members, meetings, fees] = await Promise.all([
      partyDb.getPartyMembers().catch(() => []),
      partyDb.getPartyMeetings().catch(() => []),
      partyDb.getPartyFees(year).catch(() => []),
    ]);

    if (scope === 'meetings') {
      return {
        total_meetings: meetings.length,
        recent_meetings: meetings.slice(0, 10).map((m: any) => ({
          title: m.title || m.topic || 'Sinh hoạt chi bộ',
          date: m.date || m.meeting_date || '',
          location: m.location || '',
          attendance: m.attendance_count || m.attendees_count || 0,
          summary: (m.content || m.summary || '').slice(0, 200),
        })),
      };
    }

    if (scope === 'fees') {
      const totalFees = fees.reduce((s: number, f: any) => s + (Number(f.amount) || 0), 0);
      return {
        year,
        total_records: fees.length,
        total_fees_vnd: totalFees,
        sample: fees.slice(0, 12),
      };
    }

    if (scope === 'evaluations') {
      const evals = await partyDb.getPartyEvaluations(year).catch(() => []);
      return { year, total_evaluations: evals.length, evaluations: evals.slice(0, 15) };
    }

    const filteredMembers = q
      ? members.filter((m: any) =>
          normalizeVi(`${m.full_name || ''} ${m.position || ''} ${m.party_card_number || ''}`).includes(q)
        )
      : members;

    return {
      total_party_members: members.length,
      matched_count: filteredMembers.length,
      recent_meetings_count: meetings.length,
      members: filteredMembers.slice(0, 15).map((m: any) => {
        const allowPII = canAiReadSensitivePII();
        return {
          full_name: m.full_name,
          ...(allowPII ? { dob: m.dob || '' } : {}),
          position: m.position || m.role || 'Đảng viên',
          join_date: m.join_date || m.party_join_date || '',
          official_date: m.official_date || '',
          status: m.status || 'active',
          ...(allowPII ? { phone: m.phone || '' } : {}),
        };
      }),
    };
  }

  // 6. CUỘC HỌP, BIÊN BẢN, VĂN BẢN, KIẾN NGHỊ, AN NINH, MÔI TRƯỜNG, CHÍNH SÁCH, TỔNG QUAN
  if (call.name === 'query_community_and_docs') {
    const topic = String(args.topic || 'overview').toLowerCase();
    const q = args.query ? normalizeVi(String(args.query)) : '';

    if (topic === 'overview') {
      const [{ households, residents }, partyMembers, complaints, meetings] = await Promise.all([
        getCoreData(),
        partyDb.getPartyMembers().catch(() => []),
        db.getComplaints().catch(() => []),
        db.getMeetings().catch(() => []),
      ]);
      const activeH = households.filter((h) => h.status !== 'moved_out');
      const activeR = residents.filter(isActiveResident);
      return {
        total_households: activeH.length || helpers.fallbackCounts?.households || 0,
        total_residents: activeR.length || helpers.fallbackCounts?.residents || 0,
        male_residents: activeR.filter((r) => r.gender === 'male').length,
        female_residents: activeR.filter((r) => r.gender === 'female').length,
        seniors_60_plus: activeR.filter((r) => {
          const a = calcAge(r.dob);
          return a !== null && a >= 60;
        }).length,
        temporary_residents: residents.filter((r) => r.status === 'temporary_resident').length,
        temporary_absent: residents.filter((r) => r.status === 'temporary_absent').length,
        poor_households: activeH.filter((h) => h.policy_type === 'poor' || h.income_level === 'poor').length,
        near_poor_households: activeH.filter((h) => h.policy_type === 'near_poor' || h.income_level === 'near_poor').length,
        policy_households: activeH.filter((h) => ['policy_family', 'martyr_family', 'meritorious_family'].includes(h.policy_type)).length,
        martyr_households: activeH.filter((h) => h.policy_type === 'martyr_family').length,
        meritorious_households: activeH.filter((h) => h.policy_type === 'meritorious_family').length,
        away_households: activeH.filter((h) => h.is_away_household).length,
        party_members: partyMembers.length || helpers.fallbackCounts?.party || 0,
        pending_complaints: complaints.filter((c) => c.status === 'pending' || c.status === 'processing').length,
        total_meetings: meetings.length,
      };
    }

    if (topic === 'meetings') {
      const list = await db.getMeetings().catch(() => []);
      const filtered = q ? list.filter((m) => normalizeVi(`${m.title} ${m.content} ${m.location}`).includes(q)) : list;
      return {
        total: filtered.length,
        meetings: filtered.slice(0, 10).map((m) => ({
          title: m.title,
          date: m.date,
          location: m.location,
          attendance_count: m.attendance_count,
          content: (m.content || '').slice(0, 180),
        })),
      };
    }

    if (topic === 'minutes') {
      const list = await db.getMeetingMinutes().catch(() => []);
      const filtered = q ? list.filter((m) => normalizeVi(`${m.title} ${m.content} ${m.chairman}`).includes(q)) : list;
      return {
        total: filtered.length,
        minutes: filtered.slice(0, 8).map((m) => ({
          title: m.title,
          date: m.date,
          chairman: m.chairman,
          attendance: m.attendance,
          content: (m.content || '').slice(0, 220),
        })),
      };
    }

    if (topic === 'documents') {
      const list = await db.getDocuments().catch(() => []);
      const filtered = q ? list.filter((d) => normalizeVi(`${d.title} ${d.type}`).includes(q)) : list;
      return {
        total: filtered.length,
        documents: filtered.slice(0, 12).map((d) => ({
          title: d.title,
          type: d.type,
          uploaded_at: d.uploaded_at,
        })),
      };
    }

    if (topic === 'complaints') {
      const list = await db.getComplaints().catch(() => []);
      const filtered = q ? list.filter((c) => normalizeVi(`${c.resident_name} ${c.content} ${c.response || ''}`).includes(q)) : list;
      return {
        total: filtered.length,
        pending: filtered.filter((c) => c.status === 'pending' || c.status === 'processing').length,
        complaints: filtered.slice(0, 12).map((c) => ({
          resident_name: c.resident_name,
          content: c.content,
          status: c.status,
          response: c.response || '',
          date: c.date,
        })),
      };
    }

    if (topic === 'security') {
      const list = await db.getSecurityLogs().catch(() => []);
      return { total: list.length, logs: list.slice(0, 10) };
    }

    if (topic === 'environment') {
      const list = await db.getEnvironmentLogs().catch(() => []);
      return { total: list.length, logs: list.slice(0, 10) };
    }

    if (topic === 'policy_activities') {
      const list = await db.getActivityPrograms().catch(() => []);
      return { total: list.length, activities: list.slice(0, 12) };
    }

    return { error: `Không hỗ trợ chủ đề: ${topic}` };
  }

  // 7. CHUYỂN TAB & TÔ SÁNG
  if (call.name === 'navigate_tab') {
    const tabId = String(args.tabId || '').trim();
    const highlightQuery = args.highlightQuery ? String(args.highlightQuery).trim() : '';
    if (tabId && helpers.onNavigate) {
      helpers.onNavigate(tabId);
      if (highlightQuery) {
        triggerHighlight(tabId, highlightQuery);
      }
      return { success: true, navigated_to: tabId, highlighted: highlightQuery || undefined };
    }
    return { success: false, message: 'Không xác định được trang cần mở.' };
  }

  // 8. LƯU KÝ ỨC
  if (call.name === 'save_memory') {
    const content = String(args.content || '').trim();
    const rawCat = String(args.category || 'note');
    const category = (['profile', 'task', 'note', 'community', 'preference'].includes(rawCat)
      ? rawCat
      : 'note') as 'profile' | 'task' | 'note' | 'community' | 'preference';
    if (content) {
      saveAssistantMemory({ category, content });
      return { success: true, saved: content };
    }
    return { success: false, message: 'Nội dung ghi nhớ trống.' };
  }

  return { error: `Unknown tool: ${call.name}` };
}
