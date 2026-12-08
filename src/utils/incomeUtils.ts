import type { Household, IncomeLevel } from '../types';

export interface IncomeLevelMeta {
  value: IncomeLevel;
  label: string;
  shortLabel: string;
  hint: string;
  color: string;
  bg: string;
  border: string;
}

export const INCOME_LEVELS: IncomeLevelMeta[] = [
  {
    value: 'good',
    label: 'Thu nhập tốt',
    shortLabel: 'Thu nhập tốt',
    hint: 'Kinh tế dư dả, thu nhập/kinh doanh cao (nội bộ TDP)',
    color: '#047857',
    bg: '#ecfdf5',
    border: '#a7f3d0',
  },
  {
    value: 'fair',
    label: 'Thu nhập khá',
    shortLabel: 'Thu nhập khá',
    hint: 'Công việc ổn định, nhà kiên cố, có tích lũy (nội bộ TDP)',
    color: '#1d4ed8',
    bg: '#eff6ff',
    border: '#bfdbfe',
  },
  {
    value: 'average',
    label: 'Thu nhập bình quân',
    shortLabel: 'Bình quân',
    hint: 'Đủ trang trải sinh hoạt cơ bản, mức trung bình địa phương',
    color: '#475569',
    bg: '#f8fafc',
    border: '#cbd5e1',
  },
  {
    value: 'near_poor',
    label: 'Hộ cận nghèo',
    shortLabel: 'Cận nghèo',
    hint: 'Theo chuẩn nghèo đa chiều Nhà nước (NĐ 351/2025/NĐ-CP)',
    color: '#c2410c',
    bg: '#fff7ed',
    border: '#fed7aa',
  },
  {
    value: 'poor',
    label: 'Hộ nghèo',
    shortLabel: 'Hộ nghèo',
    hint: 'Theo chuẩn nghèo đa chiều Nhà nước (NĐ 351/2025/NĐ-CP)',
    color: '#b91c1c',
    bg: '#fef2f2',
    border: '#fecaca',
  },
];

export const INCOME_LEVEL_MAP: Record<IncomeLevel, IncomeLevelMeta> = INCOME_LEVELS.reduce(
  (acc, item) => {
    acc[item.value] = item;
    return acc;
  },
  {} as Record<IncomeLevel, IncomeLevelMeta>
);

/**
 * Lấy mức thu nhập hiệu lực của hộ:
 * - Ưu tiên giá trị income_level đã chọn
 * - Nếu chưa chọn, tự động đồng bộ từ policy_type nếu là Hộ nghèo / Cận nghèo
 */
export const getEffectiveIncomeLevel = (
  h: Pick<Household, 'income_level' | 'policy_type'>
): IncomeLevel | '' => {
  if (h.income_level) return h.income_level;
  if (h.policy_type === 'poor') return 'poor';
  if (h.policy_type === 'near_poor') return 'near_poor';
  return '';
};

export const getIncomeLevelLabel = (level?: IncomeLevel | ''): string => {
  if (!level) return 'Chưa phân loại';
  return INCOME_LEVEL_MAP[level]?.label || 'Chưa phân loại';
};

export const formatIncomeVND = (amount?: number): string => {
  if (!amount || isNaN(amount) || amount <= 0) return '';
  return `${new Intl.NumberFormat('vi-VN').format(amount)} đ/người/tháng`;
};
