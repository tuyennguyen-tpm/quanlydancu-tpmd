export type RegimeId =
  | 'hanh_chinh'
  | 'dang'
  | 'doan'
  | 'mat_tran'
  | 'hop_dong'
  | 'don_ca_nhan';

export interface DocTypeDef {
  name: string;
  code: string;
}

export interface RegimeConfig {
  id: RegimeId;
  label: string;
  badge: string;
  quocHieu: string;
  tieuNgu: string;
  hasStarUnderAgency?: boolean;
  isContract?: boolean;
  isPersonalPetition?: boolean;
  types: DocTypeDef[];
}

export interface PartyInfo {
  unitName: string;
  address: string;
  taxCode: string;
  phone: string;
  representative: string;
  position: string;
}

export interface WatermarkConfig {
  enabled: boolean;
  mode: 'text' | 'logo';
  text: string;
  logoUrl: string;
  font: string;
  color: string;
  bold: boolean;
  fontSize: number;
  layout: 'horizontal' | 'diagonal' | 'repeat';
  opacity: number;
  rotation: number;
  posX: number;
  posY: number;
  pageRange: 'all' | 'first' | 'from2' | 'custom';
  customPages: string;
}

export interface AgencyProfile {
  id: string;
  name: string;
  parentAgency: string;
  issuingAgency: string;
  unitCode: string;
  location: string;
  signerAuthority: string;
  signerTitle: string;
  signerName: string;
}

export interface AdminDocumentData {
  id: string;
  title: string;
  updatedAt: string;
  regime: RegimeId;
  docType: string;
  parentAgency: string;
  issuingAgency: string;
  seqNumber: string;
  unitCode: string;
  fullDocNumber: string;
  autoComposeNumber: boolean;
  location: string;
  issueDate: string; // YYYY-MM-DD
  orientation: 'portrait' | 'landscape';
  headerSplitPercent: number; // 0-100, default 50
  abstract: string; // Trích yếu
  bodyHtml: string;
  signerAuthority: string; // TM. / KT. ...
  signerTitle: string;
  signerName: string;
  recipients: string[];
  // Contract specific
  partyA: PartyInfo;
  partyB: PartyInfo;
  showPartyAHeader: boolean;
  // Personal petition specific
  kinhGui: string;
}

export const DEFAULT_WATERMARK: WatermarkConfig = {
  enabled: false,
  mode: 'text',
  text: 'BẢN NHÁP',
  logoUrl: '',
  font: 'Times New Roman',
  color: '#94a3b8',
  bold: true,
  fontSize: 64,
  layout: 'diagonal',
  opacity: 22,
  rotation: 315,
  posX: 50,
  posY: 50,
  pageRange: 'all',
  customPages: '1',
};

export const REGIMES: RegimeConfig[] = [
  {
    id: 'hanh_chinh',
    label: 'Hành chính (NĐ 30/2020)',
    badge: 'Chuẩn Nghị định 30',
    quocHieu: 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM',
    tieuNgu: 'Độc lập - Tự do - Hạnh phúc',
    types: [
      { name: 'Nghị quyết', code: 'NQ' },
      { name: 'Quyết định', code: 'QĐ' },
      { name: 'Chỉ thị', code: 'CT' },
      { name: 'Quy chế', code: 'QC' },
      { name: 'Quy định', code: 'QyĐ' },
      { name: 'Thông cáo', code: 'TC' },
      { name: 'Thông báo', code: 'TB' },
      { name: 'Hướng dẫn', code: 'HD' },
      { name: 'Chương trình', code: 'CTr' },
      { name: 'Kế hoạch', code: 'KH' },
      { name: 'Phương án', code: 'PA' },
      { name: 'Đề án', code: 'ĐA' },
      { name: 'Dự án', code: 'DA' },
      { name: 'Báo cáo', code: 'BC' },
      { name: 'Biên bản', code: 'BB' },
      { name: 'Tờ trình', code: 'TTr' },
      { name: 'Hợp đồng', code: 'HĐ' },
      { name: 'Công văn', code: '' },
      { name: 'Công điện', code: 'CĐ' },
      { name: 'Bản ghi nhớ', code: 'BGN' },
      { name: 'Bản thỏa thuận', code: 'BTT' },
      { name: 'Giấy ủy quyền', code: 'GUQ' },
      { name: 'Giấy mời', code: 'GM' },
      { name: 'Giấy giới thiệu', code: 'GGT' },
      { name: 'Giấy nghỉ phép', code: 'GNP' },
      { name: 'Phiếu gửi', code: 'PG' },
      { name: 'Phiếu chuyển', code: 'PC' },
      { name: 'Phiếu báo', code: 'PB' },
      { name: 'Thư công', code: 'TC' },
    ],
  },
  {
    id: 'dang',
    label: 'Đảng (HD 05-HD/VPTW)',
    badge: 'Chuẩn Đảng (HD 05/2026)',
    quocHieu: 'ĐẢNG CỘNG SẢN VIỆT NAM',
    tieuNgu: '',
    hasStarUnderAgency: true,
    types: [
      { name: 'Nghị quyết', code: 'NQ' },
      { name: 'Quyết định', code: 'QĐ' },
      { name: 'Chỉ thị', code: 'CT' },
      { name: 'Kết luận', code: 'KL' },
      { name: 'Quy chế', code: 'QC' },
      { name: 'Quy định', code: 'QĐ' },
      { name: 'Thông tri', code: 'TT' },
      { name: 'Hướng dẫn', code: 'HD' },
      { name: 'Thông báo', code: 'TB' },
      { name: 'Thông cáo', code: 'TC' },
      { name: 'Tuyên bố', code: 'TB' },
      { name: 'Lời kêu gọi', code: 'LKG' },
      { name: 'Báo cáo', code: 'BC' },
      { name: 'Kế hoạch', code: 'KH' },
      { name: 'Quy hoạch', code: 'QH' },
      { name: 'Chiến lược', code: 'CL' },
      { name: 'Chương trình', code: 'CTr' },
      { name: 'Đề án', code: 'ĐA' },
      { name: 'Phương án', code: 'PA' },
      { name: 'Dự án', code: 'DA' },
      { name: 'Tờ trình', code: 'TTr' },
      { name: 'Công văn', code: 'CV' },
      { name: 'Biên bản', code: 'BB' },
      { name: 'Giấy giới thiệu', code: 'GGT' },
      { name: 'Giấy chứng nhận', code: 'GCN' },
      { name: 'Giấy đi đường', code: 'GĐĐ' },
      { name: 'Giấy nghỉ phép', code: 'GNP' },
      { name: 'Giấy mời', code: 'GM' },
      { name: 'Phiếu chuyển', code: 'PC' },
      { name: 'Phiếu gửi', code: 'PG' },
    ],
  },
  {
    id: 'doan',
    label: 'Đoàn (HD 29-HD/TWĐTN-VP)',
    badge: 'Chuẩn Đoàn (HD 29)',
    quocHieu: 'ĐOÀN TNCS HỒ CHÍ MINH',
    tieuNgu: '',
    types: [
      { name: 'Nghị quyết', code: 'NQ' },
      { name: 'Quyết định', code: 'QĐ' },
      { name: 'Chương trình', code: 'CTr' },
      { name: 'Kế hoạch', code: 'KH' },
      { name: 'Báo cáo', code: 'BC' },
      { name: 'Tờ trình', code: 'TTr' },
      { name: 'Thông báo', code: 'TB' },
      { name: 'Công văn', code: 'CV' },
      { name: 'Hướng dẫn', code: 'HD' },
    ],
  },
  {
    id: 'mat_tran',
    label: 'Mặt trận (QĐ 207/2025)',
    badge: 'Chuẩn Mặt trận (QĐ 207)',
    quocHieu: 'ỦY BAN MTTQ VIỆT NAM',
    tieuNgu: '',
    types: [
      { name: 'Nghị quyết', code: 'NQ' },
      { name: 'Quyết định', code: 'QĐ' },
      { name: 'Thông tri', code: 'TT' },
      { name: 'Hướng dẫn', code: 'HD' },
      { name: 'Báo cáo', code: 'BC' },
      { name: 'Chương trình', code: 'CTr' },
      { name: 'Kế hoạch', code: 'KH' },
      { name: 'Lời kêu gọi', code: 'LKG' },
    ],
  },
  {
    id: 'hop_dong',
    label: 'Hợp đồng (Kinh tế - Dân sự)',
    badge: 'Chuẩn Hợp đồng',
    quocHieu: 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM',
    tieuNgu: 'Độc lập - Tự do - Hạnh phúc',
    isContract: true,
    types: [
      { name: 'Hợp đồng kinh tế', code: 'HĐKT' },
      { name: 'Hợp đồng lao động', code: 'HĐLĐ' },
      { name: 'Hợp đồng dịch vụ', code: 'HĐDV' },
      { name: 'Hợp đồng mua bán hàng hóa', code: 'HĐMB' },
      { name: 'Hợp đồng thuê nhà/văn phòng', code: 'HĐT' },
      { name: 'Hợp đồng thuê khoán', code: 'HĐTK' },
      { name: 'Hợp đồng hợp tác kinh doanh (BCC)', code: 'HĐHT' },
      { name: 'Hợp đồng chuyển nhượng quyền sử dụng đất', code: 'HĐCN' },
      { name: 'Hợp đồng đặt cọc', code: 'HĐĐC' },
      { name: 'Hợp đồng ủy quyền', code: 'HĐUQ' },
      { name: 'Hợp đồng vay tài sản', code: 'HĐV' },
      { name: 'Hợp đồng tặng cho tài sản', code: 'HĐTC' },
      { name: 'Hợp đồng gia công', code: 'HĐGC' },
      { name: 'Hợp đồng vận chuyển', code: 'HĐVC' },
      { name: 'Hợp đồng bảo hiểm', code: 'HĐBH' },
      { name: 'Hợp đồng xây dựng', code: 'HĐXD' },
      { name: 'Thỏa thuận hợp tác', code: 'TTHT' },
      { name: 'Thỏa thuận bảo mật (NDA)', code: 'NDA' },
      { name: 'Biên bản thanh lý hợp đồng', code: 'BBTL' },
      { name: 'Phụ lục hợp đồng', code: 'PLHĐ' },
    ],
  },
  {
    id: 'don_ca_nhan',
    label: 'Đơn & biểu mẫu cá nhân',
    badge: 'Đơn & Biểu mẫu',
    quocHieu: 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM',
    tieuNgu: 'Độc lập - Tự do - Hạnh phúc',
    isPersonalPetition: true,
    types: [
      { name: 'Đơn đề nghị', code: '' },
      { name: 'Đơn xin phép', code: '' },
      { name: 'Đơn kiến nghị', code: '' },
      { name: 'Đơn xin nghỉ việc', code: '' },
      { name: 'Đơn xin nghỉ phép', code: '' },
      { name: 'Bản giải trình', code: '' },
      { name: 'Bản tường trình', code: '' },
      { name: 'Bản cam kết', code: '' },
    ],
  },
];

export const getRegimeConfig = (id: RegimeId): RegimeConfig =>
  REGIMES.find((r) => r.id === id) || REGIMES[0];

export const composeDocNumber = (
  regime: RegimeId,
  docType: string,
  seqNumber: string,
  unitCode: string,
  issueDate?: string
): string => {
  const cfg = getRegimeConfig(regime);
  const typeDef = cfg.types.find((t) => t.name === docType);
  const code = typeDef?.code || '';
  const seq = (seqNumber || '01').trim();
  const unit = (unitCode || 'TDPQG').trim();
  const year = (issueDate || new Date().toISOString().slice(0, 10)).slice(0, 4);

  if (regime === 'don_ca_nhan') return '';
  if (regime === 'hop_dong') {
    return `${seq}/${year}/${code || 'HĐKT'}-${unit}`;
  }
  if (regime === 'dang') {
    return `Số ${seq}${code ? `-${code}` : ''}/${unit}`;
  }
  if (regime === 'doan') {
    return `Số: ${seq}${code ? `-${code}` : ''}/${unit}`;
  }
  if (regime === 'mat_tran') {
    return `Số: ${seq}/${code ? `${code}-` : ''}${unit}`;
  }
  // hanh_chinh (NĐ 30/2020)
  if (!code) {
    // Công văn: Số: 01/TDPQG
    return `Số: ${seq}/${unit}`;
  }
  return `Số: ${seq}/${code}-${unit}`;
};

export const formatVietnameseDateLine = (location: string, isoDate: string): string => {
  const loc = (location || 'Nam Sầm Sơn').trim();
  const d = isoDate ? new Date(`${isoDate}T00:00:00`) : new Date();
  if (isNaN(d.getTime())) {
    return `${loc}, ngày ..... tháng ..... năm ${new Date().getFullYear()}`;
  }
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${loc}, ngày ${day} tháng ${month} năm ${year}`;
};

export interface FormatCheckIssue {
  level: 'error' | 'warning';
  message: string;
}

export const checkDocumentFormat = (doc: AdminDocumentData): FormatCheckIssue[] => {
  const issues: FormatCheckIssue[] = [];
  const cfg = getRegimeConfig(doc.regime);

  if (!cfg.isPersonalPetition && !cfg.isContract) {
    if (!doc.issuingAgency.trim()) {
      issues.push({ level: 'error', message: 'Thiếu Tên cơ quan, tổ chức ban hành văn bản.' });
    }
    if (!doc.fullDocNumber.trim()) {
      issues.push({ level: 'error', message: 'Thiếu Số và ký hiệu văn bản.' });
    } else if (doc.regime === 'dang' && doc.fullDocNumber.includes(':')) {
      issues.push({
        level: 'warning',
        message: 'Theo HD 05-HD/VPTW (văn bản Đảng), "Số" không có dấu hai chấm (VD: Số 01-NQ/CB).',
      });
    } else if (doc.regime === 'hanh_chinh' && !doc.fullDocNumber.startsWith('Số:')) {
      issues.push({
        level: 'warning',
        message: 'Theo NĐ 30/2020/NĐ-CP, số văn bản hành chính bắt đầu bằng "Số:" (VD: Số: 01/QĐ-TDPQG).',
      });
    }
  }

  if (cfg.isContract) {
    if (!doc.partyA.unitName.trim()) {
      issues.push({ level: 'error', message: 'Thiếu tên Đơn vị / Cá nhân Bên A.' });
    }
    if (!doc.partyB.unitName.trim()) {
      issues.push({ level: 'error', message: 'Thiếu tên Đơn vị / Cá nhân Bên B.' });
    }
  }

  if (!doc.location.trim()) {
    issues.push({ level: 'warning', message: 'Chưa nhập Địa danh ban hành văn bản.' });
  }
  if (!doc.issueDate) {
    issues.push({ level: 'warning', message: 'Chưa chọn Ngày ban hành văn bản.' });
  }
  if (!doc.abstract.trim() && !cfg.isContract) {
    issues.push({ level: 'error', message: 'Thiếu Trích yếu nội dung văn bản.' });
  }

  const plainBody = doc.bodyHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (plainBody.length < 15) {
    issues.push({ level: 'error', message: 'Nội dung văn bản quá ngắn hoặc đang để trống.' });
  }

  if (!cfg.isContract && !doc.signerName.trim()) {
    issues.push({ level: 'warning', message: 'Chưa nhập Họ và tên người ký.' });
  }
  if (!cfg.isPersonalPetition && !cfg.isContract && doc.recipients.filter((r) => r.trim()).length === 0) {
    issues.push({ level: 'warning', message: 'Chưa có danh sách Nơi nhận (bắt buộc theo NĐ 30/2020).' });
  }

  return issues;
};

export const getDefaultAgencyProfiles = (): AgencyProfile[] => {
  const leaderName =
    (typeof window !== 'undefined' && localStorage.getItem('leader_name')) || 'Nguyễn Kim Tuyến';
  return [
    {
      id: 'tdp-quang-giao',
      name: 'Tổ dân phố Quảng Giao (Hành chính)',
      parentAgency: 'UBND PHƯỜNG NAM SẦM SƠN',
      issuingAgency: 'TỔ DÂN PHỐ QUẢNG GIAO',
      unitCode: 'TDPQG',
      location: 'Nam Sầm Sơn',
      signerAuthority: '',
      signerTitle: 'TỔ TRƯỞNG',
      signerName: leaderName,
    },
    {
      id: 'chi-bo-quang-giao',
      name: 'Chi bộ TDP Quảng Giao (Đảng)',
      parentAgency: 'ĐẢNG ỦY PHƯỜNG NAM SẦM SƠN',
      issuingAgency: 'CHI BỘ TDP QUẢNG GIAO',
      unitCode: 'CBQG',
      location: 'Nam Sầm Sơn',
      signerAuthority: 'T/M CHI BỘ',
      signerTitle: 'BÍ THƯ',
      signerName: leaderName,
    },
    {
      id: 'mat-tran-quang-giao',
      name: 'Ban Công tác Mặt trận TDP Quảng Giao',
      parentAgency: 'ỦY BAN MTTQ PHƯỜNG NAM SẦM SƠN',
      issuingAgency: 'BAN CÔNG TÁC MẶT TRẬN TDP QUẢNG GIAO',
      unitCode: 'BCTMT-QG',
      location: 'Nam Sầm Sơn',
      signerAuthority: 'TM. BAN CÔNG TÁC MẶT TRẬN',
      signerTitle: 'TRƯỞNG BAN',
      signerName: '',
    },
  ];
};

export const createDefaultDocument = (): AdminDocumentData => {
  const leaderName =
    (typeof window !== 'undefined' && localStorage.getItem('leader_name')) || 'Nguyễn Kim Tuyến';
  const today = new Date().toISOString().slice(0, 10);
  return {
    id: `doc-${Date.now()}`,
    title: 'Thông báo mới',
    updatedAt: new Date().toISOString(),
    regime: 'hanh_chinh',
    docType: 'Thông báo',
    parentAgency: 'UBND PHƯỜNG NAM SẦM SƠN',
    issuingAgency: 'TỔ DÂN PHỐ QUẢNG GIAO',
    seqNumber: '01',
    unitCode: 'TDPQG',
    fullDocNumber: 'Số: 01/TB-TDPQG',
    autoComposeNumber: true,
    location: 'Nam Sầm Sơn',
    issueDate: today,
    orientation: 'portrait',
    headerSplitPercent: 48,
    abstract: 'Về việc triển khai nhiệm vụ công tác tại Tổ dân phố Quảng Giao',
    bodyHtml:
      '<p>Thực hiện kế hoạch công tác của UBND phường Nam Sầm Sơn và Ban điều hành Tổ dân phố Quảng Giao, Tổ dân phố trân trọng thông báo tới toàn thể nhân dân các nội dung sau:</p><p><strong>1. Nội dung triển khai:</strong> Đề nghị các hộ gia đình nghiêm túc thực hiện công tác vệ sinh môi trường, đảm bảo an ninh trật tự và tham gia đầy đủ các hoạt động chung của khu dân cư.</p><p><strong>2. Thời gian thực hiện:</strong> Kể từ ngày ban hành thông báo này.</p><p>Đề nghị các ông, bà Tổ trưởng tổ tự quản và đại diện các hộ gia đình quan tâm phối hợp thực hiện nghiêm túc./.</p>',
    signerAuthority: '',
    signerTitle: 'TỔ TRƯỞNG',
    signerName: leaderName,
    recipients: [
      'UBND phường Nam Sầm Sơn (để b/c)',
      'Các Tổ tự quản TDP Quảng Giao (để t/h)',
      'Lưu: VT',
    ],
    partyA: {
      unitName: 'TỔ DÂN PHỐ QUẢNG GIAO',
      address: 'TDP Quảng Giao, phường Nam Sầm Sơn, tỉnh Thanh Hóa',
      taxCode: '',
      phone: '',
      representative: leaderName,
      position: 'Tổ trưởng',
    },
    partyB: {
      unitName: '',
      address: '',
      taxCode: '',
      phone: '',
      representative: '',
      position: '',
    },
    showPartyAHeader: true,
    kinhGui: 'UBND phường Nam Sầm Sơn',
  };
};
