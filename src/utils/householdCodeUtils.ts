import type { Household, Resident } from '../types';

/**
 * Tạo mã hộ khẩu theo chuẩn: HK- + 6 số cuối CCCD (VD: 038065001234 -> HK-001234).
 * Trả về null nếu CCCD chưa đủ 6 chữ số.
 */
export const formatHouseholdCodeFromCccd = (cccd?: string): string | null => {
  if (!cccd) return null;
  const digits = String(cccd).replace(/\D/g, '');
  if (digits.length < 6) return null;
  return `HK-${digits.slice(-6)}`;
};

/**
 * Sinh mã HK-6 số cuối CCCD và tự động đảm bảo không trùng với bất kỳ hộ nào khác trong danh sách.
 * Trả về null nếu CCCD chưa đủ 6 chữ số (lúc đó giữ nguyên mã hộ cũ).
 */
export const resolveUniqueHouseholdCodeFromCccd = (
  cccd: string | undefined,
  allHouseholds: Household[],
  excludeHouseholdId?: string
): string | null => {
  const baseCode = formatHouseholdCodeFromCccd(cccd);
  if (!baseCode) return null;

  const used = new Set<string>();
  allHouseholds.forEach((h) => {
    if (excludeHouseholdId && h.id === excludeHouseholdId) return;
    if (h.household_number) {
      used.add(h.household_number.trim().toUpperCase());
    }
  });

  let finalCode = baseCode;
  let suffix = 2;
  while (used.has(finalCode.toUpperCase())) {
    finalCode = `${baseCode}-${suffix}`;
    suffix++;
  }
  return finalCode;
};

/**
 * Chuẩn hóa hàng loạt số hộ khẩu (household_number) sang dạng HK- + 6 số cuối CCCD chủ hộ.
 * - Ưu tiên CCCD của Chủ hộ (head_of_household_id -> is_head -> thành viên đầu tiên có CCCD >= 6 số)
 * - Tránh trùng mã bằng cách thêm hậu tố -2, -3... nếu hiếm gặp trùng 6 số cuối
 * - Hộ chưa có CCCD giữ nguyên mã hiện tại (không làm mất hay trống dữ liệu)
 */
export const computeStandardizedHouseholdNumbers = (
  households: Household[],
  residents: Resident[]
): {
  changedHouseholds: Household[];
  changedCount: number;
  skippedNoCccdCount: number;
} => {
  const resById = new Map<string, Resident>();
  const membersByHh = new Map<string, Resident[]>();

  residents.forEach((r) => {
    resById.set(r.id, r);
    if (!membersByHh.has(r.household_id)) {
      membersByHh.set(r.household_id, []);
    }
    membersByHh.get(r.household_id)!.push(r);
  });

  const usedCodes = new Set<string>();
  const changedHouseholds: Household[] = [];
  let skippedNoCccdCount = 0;

  // Giữ trước mã của những hộ không có CCCD để tránh bị trùng
  const resolvedBaseCode = new Map<string, string | null>();
  households.forEach((h) => {
    const members = membersByHh.get(h.id) || [];
    const activeMembers = members.filter((m) => m.status !== 'deceased' && m.status !== 'moved_out');

    const headById = h.head_of_household_id ? resById.get(h.head_of_household_id) : undefined;
    const headByFlag = activeMembers.find((m) => m.is_head) || members.find((m) => m.is_head);

    let code =
      formatHouseholdCodeFromCccd(headById?.cccd) ||
      formatHouseholdCodeFromCccd(headByFlag?.cccd);

    if (!code) {
      const anyWithCccd = activeMembers.find((m) => formatHouseholdCodeFromCccd(m.cccd)) ||
        members.find((m) => formatHouseholdCodeFromCccd(m.cccd));
      code = formatHouseholdCodeFromCccd(anyWithCccd?.cccd);
    }

    resolvedBaseCode.set(h.id, code);
    if (!code && h.household_number) {
      usedCodes.add(h.household_number.trim().toUpperCase());
    }
  });

  households.forEach((h) => {
    const baseCode = resolvedBaseCode.get(h.id);
    if (!baseCode) {
      skippedNoCccdCount++;
      return;
    }

    let finalCode = baseCode;
    let suffix = 2;
    while (usedCodes.has(finalCode.toUpperCase())) {
      finalCode = `${baseCode}-${suffix}`;
      suffix++;
    }
    usedCodes.add(finalCode.toUpperCase());

    if ((h.household_number || '').trim() !== finalCode) {
      changedHouseholds.push({
        ...h,
        household_number: finalCode,
      });
    }
  });

  return {
    changedHouseholds,
    changedCount: changedHouseholds.length,
    skippedNoCccdCount,
  };
};
