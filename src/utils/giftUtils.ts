import type { GiftRecord, Household } from '../types';

export const GIFT_OCCASION_PRESETS: string[] = [
  'Tết Nguyên Đán',
  'Ngày 27/7',
  'Mạnh thường quân',
  'Hỗ trợ khó khăn',
  'Quỹ Vì người nghèo',
  'Mừng thọ / Người cao tuổi',
  'Trung thu / Thiếu nhi',
  'Đột xuất / Thiên tai',
];

export const getGiftHistory = (h?: Pick<Household, 'gift_history'> | null): GiftRecord[] => {
  if (!h || !Array.isArray(h.gift_history)) return [];
  return h.gift_history;
};

export const getGiftsByYear = (
  h?: Pick<Household, 'gift_history'> | null,
  year: number = new Date().getFullYear()
): GiftRecord[] => {
  const yearPrefix = String(year);
  return getGiftHistory(h)
    .filter(g => (g.date || '').startsWith(yearPrefix))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
};

export const getGiftCountInYear = (
  h?: Pick<Household, 'gift_history'> | null,
  year: number = new Date().getFullYear()
): number => {
  return getGiftsByYear(h, year).length;
};

export const getTotalGiftValueInYear = (
  h?: Pick<Household, 'gift_history'> | null,
  year: number = new Date().getFullYear()
): number => {
  return getGiftsByYear(h, year).reduce((sum, g) => sum + (g.value && g.value > 0 ? g.value : 0), 0);
};

export const getGiftYears = (h?: Pick<Household, 'gift_history'> | null): number[] => {
  const years = new Set<number>();
  years.add(new Date().getFullYear());
  getGiftHistory(h).forEach(g => {
    const y = parseInt((g.date || '').slice(0, 4), 10);
    if (!isNaN(y) && y >= 2000 && y <= 2100) years.add(y);
  });
  return Array.from(years).sort((a, b) => b - a);
};
