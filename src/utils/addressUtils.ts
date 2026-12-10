export const DEFAULT_ADMIN_ADDRESS = 'TDP Quảng Giao, phường Nam Sầm Sơn';

const normalizeForCompare = (str: string): string =>
  (str || '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/**
 * Nối Địa chỉ nhà (Số nhà, Ngách, Ngõ, Đường) với Địa chỉ hành chính mặc định.
 * Tự động tránh nối trùng nếu địa chỉ nhà đã có sẵn phần đuôi hành chính.
 */
export const combineFullAddress = (streetPart: string, adminPart: string): string => {
  const street = (streetPart || '').trim().replace(/[,\s]+$/, '');
  const admin = (adminPart || '').trim().replace(/^[,\s]+/, '');

  if (!street) return admin;
  if (!admin) return street;

  const streetNorm = normalizeForCompare(street);
  const adminNorm = normalizeForCompare(admin);

  if (streetNorm === adminNorm || streetNorm.endsWith(adminNorm)) {
    return street;
  }

  return `${street}, ${admin}`;
};

/**
 * Tách địa chỉ đầy đủ thành 2 phần khi mở khung Chỉnh sửa hộ dân:
 * - Nếu đã có đuôi hành chính (VD: "..., TDP Quảng Giao, phường Nam Sầm Sơn, tỉnh Thanh Hóa") -> tách đúng 2 phần.
 * - Nếu chỉ mới có Số nhà / Đường (chưa có đuôi hành chính) -> giữ nguyên Số nhà / Đường và điền sẵn đuôi mặc định.
 */
export const splitFullAddress = (
  fullAddress: string,
  defaultAdmin: string = DEFAULT_ADMIN_ADDRESS
): { streetPart: string; adminPart: string } => {
  const raw = (fullAddress || '').trim();
  if (!raw) {
    return { streetPart: '', adminPart: defaultAdmin };
  }

  const rawNorm = normalizeForCompare(raw);
  const defaultNorm = normalizeForCompare(defaultAdmin);

  // Trường hợp địa chỉ chỉ có đúng phần hành chính mặc định hoặc 1 chuỗi hành chính (chưa có số nhà/đường)
  const standaloneAdminRegex =
    /^(?:TDP|Tổ dân phố|Thôn|Khu phố)\s+[^,]+(?:,\s*(?:phường|xã|thị trấn)\s+[^,]+)?(?:,\s*(?:tỉnh|thành phố|TP\.?)\s+[^,]+)?$/i;
  if (rawNorm === defaultNorm || standaloneAdminRegex.test(raw)) {
    return { streetPart: '', adminPart: raw };
  }

  // Trường hợp kết thúc bằng đúng phần hành chính mặc định
  const defaultRegex = new RegExp(
    `(?:,\\s*|\\s+)(${defaultAdmin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})$`,
    'i'
  );
  const exactMatch = raw.match(defaultRegex);
  if (exactMatch && exactMatch.index !== undefined) {
    return {
      streetPart: raw.slice(0, exactMatch.index).trim().replace(/[,\s]+$/, ''),
      adminPart: exactMatch[1].trim(),
    };
  }

  // Trường hợp có đuôi hành chính đã được chỉnh sửa trước đó (bắt đầu từ ", TDP " hoặc ", Tổ dân phố " hoặc ", Phường " hoặc ", Xã ")
  const customAdminRegex = /,\s*((?:TDP|Tổ dân phố|Thôn|Khu phố)\s+[^,]+(?:,\s*(?:phường|xã|thị trấn)\s+[^,]+)?(?:,\s*(?:tỉnh|thành phố|TP\.?)\s+[^,]+)?)$/i;
  const customMatch = raw.match(customAdminRegex);
  if (customMatch && customMatch.index !== undefined) {
    return {
      streetPart: raw.slice(0, customMatch.index).trim().replace(/[,\s]+$/, ''),
      adminPart: customMatch[1].trim(),
    };
  }

  // Trường hợp hộ cũ chỉ mới có Số nhà / Ngõ / Đường -> điền sẵn hành chính mặc định để nối khi lưu
  return {
    streetPart: raw,
    adminPart: defaultAdmin,
  };
};

/**
 * Kiểm tra hộ đã có phần địa chỉ chi tiết (Số nhà / Ngõ / Đường) hay chưa.
 * Trả về false nếu địa chỉ đang trống HOẶC mới chỉ có đuôi hành chính mặc định.
 */
export const hasStreetAddress = (
  fullAddress: string,
  defaultAdmin: string = DEFAULT_ADMIN_ADDRESS
): boolean => {
  return Boolean(splitFullAddress(fullAddress, defaultAdmin).streetPart.trim());
};

