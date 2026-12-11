import type { RegimeId } from './docRegimes';

export type TemplateTab = 'all' | 'hanh_chinh' | 'dang' | 'bieu_mau' | 'favorites' | 'recent';

export interface TemplateField {
  key: string;
  label: string;
  defaultValue: string;
}

export interface DocTemplateItem {
  id: string;
  title: string;
  category: string;
  tabGroup: 'hanh_chinh' | 'dang' | 'bieu_mau';
  regime: RegimeId;
  docType: string;
  orientation: 'portrait' | 'landscape';
  legalBasis: string;
  abstractTemplate: string;
  bodyTemplate: string;
  fields: TemplateField[];
  defaultRecipients?: string[];
  kinhGui?: string;
}

const makeStandardBody = (docType: string, intro: string, section1: string, section2: string, closing: string) =>
  `<p>${intro}</p><p><strong>1. ${section1}:</strong> {{noi_dung_1}}</p><p><strong>2. ${section2}:</strong> {{noi_dung_2}}</p><p>${closing} (${docType})./.</p>`;

const makeDecisionBody = (subject: string) =>
  `<p><em>Căn cứ Luật Tổ chức chính quyền địa phương;</em></p>` +
  `<p><em>Căn cứ chức năng, nhiệm vụ và quyền hạn của {{co_quan}};</em></p>` +
  `<p><em>Xét đề nghị của {{nguoi_de_nghi}},</em></p>` +
  `<p style="text-align:center;"><strong>QUYẾT ĐỊNH:</strong></p>` +
  `<p><strong>Điều 1.</strong> ${subject}: {{noi_dung_chinh}}.</p>` +
  `<p><strong>Điều 2.</strong> Giao {{don_vi_thuc_hien}} chịu trách nhiệm tổ chức triển khai thực hiện Quyết định này.</p>` +
  `<p><strong>Điều 3.</strong> Quyết định này có hiệu lực kể từ ngày ký. Các ông (bà) có tên tại Điều 1 và Điều 2 chịu trách nhiệm thi hành Quyết định này./.</p>`;

const makeTableHtml = (headers: string[], sampleRows: string[][]) => {
  const ths = headers.map((h) => `<th style="border:1px solid #000;padding:5px;text-align:center;">${h}</th>`).join('');
  const trs = sampleRows
    .map(
      (row) =>
        `<tr>${row.map((c, idx) => `<td style="border:1px solid #000;padding:5px;text-align:${idx === 0 ? 'center' : 'left'};">${c}</td>`).join('')}</tr>`
    )
    .join('');
  return `<table style="width:100%;border-collapse:collapse;margin:8px 0;"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`;
};

const makePetitionBody = (title: string, reasonLabel: string) =>
  `<p>Tôi tên là: <strong>{{ho_ten}}</strong> &nbsp;&nbsp;&nbsp; Sinh ngày: {{ngay_sinh}}</p>` +
  `<p>Số CCCD: {{cccd}} &nbsp;&nbsp;&nbsp; Địa chỉ thường trú: {{dia_chi}}</p>` +
  `<p>Điện thoại liên hệ: {{dien_thoai}}</p>` +
  `<p>Tôi làm ${title.toLowerCase()} này kính trình Quý cơ quan xem xét giải quyết nội dung sau:</p>` +
  `<p><strong>${reasonLabel}:</strong> {{ly_do}}</p>` +
  `<p>Tôi xin cam đoan những nội dung trình bày trên là đúng sự thật và xin hoàn toàn chịu trách nhiệm trước pháp luật. Kính mong Quý cơ quan xem xét, tạo điều kiện giải quyết.</p>` +
  `<p>Tôi xin chân thành cảm ơn!</p>`;

const COMMON_FIELDS: TemplateField[] = [
  { key: 'chu_de', label: 'Chủ đề / Nội dung chính', defaultValue: 'công tác năm 2026 tại Tổ dân phố Quảng Giao' },
  { key: 'noi_dung_1', label: 'Nội dung mục 1', defaultValue: 'Triển khai đồng bộ các nhiệm vụ trọng tâm theo kế hoạch đã đề ra.' },
  { key: 'noi_dung_2', label: 'Nội dung mục 2', defaultValue: 'Các bộ phận, tổ tự quản và hộ gia đình phối hợp thực hiện nghiêm túc, đúng tiến độ.' },
];

const DECISION_FIELDS: TemplateField[] = [
  { key: 'co_quan', label: 'Cơ quan ban hành', defaultValue: 'Tổ dân phố Quảng Giao' },
  { key: 'nguoi_de_nghi', label: 'Bộ phận / Người đề nghị', defaultValue: 'Ban điều hành Tổ dân phố' },
  { key: 'noi_dung_chinh', label: 'Nội dung quyết định', defaultValue: 'Ban hành nội dung theo đề nghị và thực tế địa bàn' },
  { key: 'don_vi_thuc_hien', label: 'Đơn vị thực hiện', defaultValue: 'các Tổ tự quản và cá nhân có liên quan' },
];

const PETITION_FIELDS: TemplateField[] = [
  { key: 'ho_ten', label: 'Họ và tên người làm đơn', defaultValue: 'Nguyễn Văn A' },
  { key: 'ngay_sinh', label: 'Ngày sinh', defaultValue: '01/01/1980' },
  { key: 'cccd', label: 'Số CCCD', defaultValue: '038080001234' },
  { key: 'dia_chi', label: 'Địa chỉ thường trú', defaultValue: 'TDP Quảng Giao, phường Nam Sầm Sơn, tỉnh Thanh Hóa' },
  { key: 'dien_thoai', label: 'Số điện thoại', defaultValue: '0912345678' },
  { key: 'ly_do', label: 'Lý do / Nội dung trình bày', defaultValue: 'Đề nghị xác nhận thông tin cư trú / giải quyết công việc cá nhân.' },
];

export const DOC_TEMPLATES: DocTemplateItem[] = [
  // 1. Hành chính · Quyết định & Quy định (5)
  {
    id: 'hc-nghi-quyet',
    title: 'Nghị quyết (cá biệt)',
    category: 'Hành chính · Quyết định & Quy định',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Nghị quyết',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Về việc {{chu_de}}',
    bodyTemplate: makeStandardBody('Nghị quyết', 'Căn cứ kết quả biểu quyết tại hội nghị toàn thể về {{chu_de}}, thống nhất quyết nghị:', 'Mục tiêu và chỉ tiêu', 'Tổ chức thực hiện', 'Nghị quyết này đã được thông qua và có hiệu lực kể từ ngày ký'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-quyet-dinh',
    title: 'Quyết định (cá biệt)',
    category: 'Hành chính · Quyết định & Quy định',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Quyết định',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Về việc {{noi_dung_chinh}}',
    bodyTemplate: makeDecisionBody('Phê duyệt và ban hành'),
    fields: DECISION_FIELDS,
  },
  {
    id: 'hc-chi-thi',
    title: 'Chỉ thị',
    category: 'Hành chính · Quyết định & Quy định',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Chỉ thị',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Về việc tăng cường {{chu_de}}',
    bodyTemplate: makeStandardBody('Chỉ thị', 'Nhằm nâng cao hiệu quả {{chu_de}}, yêu cầu các đơn vị và cá nhân nghiêm túc thực hiện:', 'Nhiệm vụ trọng tâm', 'Trách nhiệm thi hành', 'Yêu cầu các bộ phận liên quan khẩn trương tổ chức thực hiện'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-quy-che',
    title: 'Quy chế',
    category: 'Hành chính · Quyết định & Quy định',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Quy chế',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Quy chế hoạt động {{chu_de}}',
    bodyTemplate:
      '<p style="text-align:center;"><strong>Chương I: QUY ĐỊNH CHUNG</strong></p>' +
      '<p><strong>Điều 1. Phạm vi điều chỉnh:</strong> Quy chế này quy định về {{chu_de}}.</p>' +
      '<p><strong>Điều 2. Nguyên tắc hoạt động:</strong> {{noi_dung_1}}</p>' +
      '<p style="text-align:center;"><strong>Chương II: TỔ CHỨC THỰC HIỆN</strong></p>' +
      '<p><strong>Điều 3. Trách nhiệm thi hành:</strong> {{noi_dung_2}}./.</p>',
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-quy-dinh',
    title: 'Quy định',
    category: 'Hành chính · Quyết định & Quy định',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Quy định',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Quy định về {{chu_de}}',
    bodyTemplate: makeStandardBody('Quy định', 'Nhằm chuẩn hóa quy trình thực hiện {{chu_de}}, nay ban hành Quy định gồm các nội dung:', 'Quy định chung', 'Quy định cụ thể và chế tài', 'Các cá nhân, hộ gia đình nghiêm túc chấp hành'),
    fields: COMMON_FIELDS,
  },

  // 2. Hành chính · Thông tin & Giao dịch (6)
  {
    id: 'hc-thong-cao',
    title: 'Thông cáo',
    category: 'Hành chính · Thông tin & Giao dịch',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Thông cáo',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Về {{chu_de}}',
    bodyTemplate: makeStandardBody('Thông cáo', 'Ban điều hành xin thông cáo rộng rãi tới toàn thể nhân dân về {{chu_de}}:', 'Thông tin chính thức', 'Khuyến nghị và liên hệ', 'Trân trọng thông cáo tới toàn thể nhân dân được biết'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-thong-bao',
    title: 'Thông báo',
    category: 'Hành chính · Thông tin & Giao dịch',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Thông báo',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Về việc {{chu_de}}',
    bodyTemplate: makeStandardBody('Thông báo', 'Thực hiện kế hoạch công tác của đơn vị, xin thông báo về {{chu_de}} như sau:', 'Nội dung thông báo', 'Thời gian và địa điểm thực hiện', 'Đề nghị các bộ phận và bà con nhân dân nghiêm túc phối hợp thực hiện'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-huong-dan',
    title: 'Hướng dẫn',
    category: 'Hành chính · Thông tin & Giao dịch',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Hướng dẫn',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Hướng dẫn thực hiện {{chu_de}}',
    bodyTemplate: makeStandardBody('Hướng dẫn', 'Để thống nhất cách thức triển khai {{chu_de}}, xin hướng dẫn cụ thể như sau:', 'Quy trình và biểu mẫu thực hiện', 'Lưu ý và chế độ báo cáo', 'Trong quá trình thực hiện nếu có vướng mắc đề nghị phản ánh kịp thời để giải quyết'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-cong-van',
    title: 'Công văn',
    category: 'Hành chính · Thông tin & Giao dịch',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Công văn',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'V/v {{chu_de}}',
    bodyTemplate:
      '<p style="text-align:center;">Kính gửi: <strong>UBND phường Nam Sầm Sơn</strong></p>' +
      '<p>Thực hiện nhiệm vụ được giao về {{chu_de}}, Tổ dân phố Quảng Giao xin trao đổi và đề nghị như sau:</p>' +
      '<p>1. {{noi_dung_1}}</p><p>2. {{noi_dung_2}}</p>' +
      '<p>Kính mong Quý cơ quan quan tâm xem xét, phối hợp chỉ đạo. Trân trọng cảm ơn!./.</p>',
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-cong-dien',
    title: 'Công điện',
    category: 'Hành chính · Thông tin & Giao dịch',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Công điện',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Về việc khẩn trương triển khai {{chu_de}}',
    bodyTemplate: makeStandardBody('Công điện', 'Trước tình hình khẩn cấp liên quan đến {{chu_de}}, yêu cầu các tổ tự quản và lực lượng tại chỗ:', 'Biện pháp ứng phó khẩn cấp', 'Chế độ trực và báo cáo nhanh', 'Yêu cầu triển khai ngay lập tức và báo cáo kết quả hàng ngày'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-thu-cong',
    title: 'Thư công',
    category: 'Hành chính · Thông tin & Giao dịch',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Thư công',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Thư cảm ơn / Thư ngỏ về {{chu_de}}',
    bodyTemplate: makeStandardBody('Thư công', 'Kính gửi Quý cơ quan, đơn vị và toàn thể bà con nhân dân! Nhân dịp {{chu_de}}, chúng tôi trân trọng gửi lời chào thân ái:', 'Lời tri ân và ghi nhận', 'Mong muốn đồng hành thời gian tới', 'Kính chúc Quý vị sức khỏe, hạnh phúc và thành công'),
    fields: COMMON_FIELDS,
  },

  // 3. Hành chính · Kế hoạch & Chương trình (5)
  {
    id: 'hc-chuong-trinh',
    title: 'Chương trình',
    category: 'Hành chính · Kế hoạch & Chương trình',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Chương trình',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Chương trình công tác về {{chu_de}}',
    bodyTemplate: makeStandardBody('Chương trình', 'Thực hiện phương hướng nhiệm vụ trọng tâm, xây dựng Chương trình {{chu_de}} như sau:', 'Mục tiêu và nội dung chương trình', 'Lộ trình và phân công thực hiện', 'Đề nghị các bộ phận căn cứ Chương trình này tổ chức thực hiện hiệu quả'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-ke-hoach',
    title: 'Kế hoạch',
    category: 'Hành chính · Kế hoạch & Chương trình',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Kế hoạch',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Kế hoạch triển khai {{chu_de}}',
    bodyTemplate: makeStandardBody('Kế hoạch', 'Nhằm thực hiện tốt {{chu_de}}, đơn vị xây dựng Kế hoạch triển khai cụ thể:', 'Mục đích, yêu cầu và nội dung', 'Tiến độ, kinh phí và tổ chức thực hiện', 'Trên đây là Kế hoạch triển khai, đề nghị các thành viên nghiêm túc thực hiện'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-phuong-an',
    title: 'Phương án',
    category: 'Hành chính · Kế hoạch & Chương trình',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Phương án',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Phương án tổ chức {{chu_de}}',
    bodyTemplate: makeStandardBody('Phương án', 'Căn cứ điều kiện thực tế địa bàn, xây dựng Phương án {{chu_de}}:', 'Hiện trạng và giải pháp kỹ thuật', 'Nguồn lực và phương án dự phòng', 'Phương án này là căn cứ để các tổ tự quản triển khai thực hiện'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-de-an',
    title: 'Đề án',
    category: 'Hành chính · Kế hoạch & Chương trình',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Đề án',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Đề án {{chu_de}}',
    bodyTemplate: makeStandardBody('Đề án', 'Xuất phát từ nhu cầu thực tiễn, xây dựng Đề án {{chu_de}} với các phần chính:', 'Sự cần thiết, mục tiêu và giải pháp', 'Dự toán kinh phí và hiệu quả dự kiến', 'Kính trình cấp có thẩm quyền xem xét phê duyệt Đề án'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-du-an',
    title: 'Dự án',
    category: 'Hành chính · Kế hoạch & Chương trình',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Dự án',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Dự án {{chu_de}}',
    bodyTemplate: makeStandardBody('Dự án', 'Hồ sơ đề xuất Dự án {{chu_de}} gồm các nội dung chủ yếu:', 'Quy mô, địa điểm và hạng mục đầu tư', 'Tổng mức đầu tư và tiến độ thực hiện', 'Đề nghị cơ quan có thẩm quyền thẩm định và phê duyệt'),
    fields: COMMON_FIELDS,
  },

  // 4. Hành chính · Báo cáo & Tờ trình (3)
  {
    id: 'hc-bao-cao',
    title: 'Báo cáo',
    category: 'Hành chính · Báo cáo & Tờ trình',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Báo cáo',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Báo cáo kết quả thực hiện {{chu_de}}',
    bodyTemplate: makeStandardBody('Báo cáo', 'Thực hiện chế độ thông tin báo cáo, Tổ dân phố Quảng Giao báo cáo kết quả {{chu_de}}:', 'Kết quả đạt được và tồn tại hạn chế', 'Phương hướng, nhiệm vụ và kiến nghị', 'Trên đây là Báo cáo kết quả thực hiện, kính trình cấp trên xem xét, chỉ đạo'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-bien-ban',
    title: 'Biên bản',
    category: 'Hành chính · Báo cáo & Tờ trình',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Biên bản',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Biên bản {{chu_de}}',
    bodyTemplate:
      '<p>Hôm nay, vào lúc 19 giờ 30 phút, tại Nhà văn hóa Tổ dân phố Quảng Giao, tiến hành lập Biên bản về việc {{chu_de}}.</p>' +
      '<p><strong>I. Thành phần tham dự:</strong> Chủ trì: Tổ trưởng TDP; Thư ký và đại diện các hộ gia đình.</p>' +
      '<p><strong>II. Nội dung diễn biến:</strong> {{noi_dung_1}}</p>' +
      '<p><strong>III. Kết luận thống nhất:</strong> {{noi_dung_2}}</p>' +
      '<p>Biên bản kết thúc vào lúc 21 giờ 00 phút cùng ngày, đã được đọc lại cho mọi người cùng nghe và nhất trí thông qua./.</p>',
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-to-trinh',
    title: 'Tờ trình',
    category: 'Hành chính · Báo cáo & Tờ trình',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Tờ trình',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Về việc đề nghị phê duyệt {{chu_de}}',
    bodyTemplate:
      '<p style="text-align:center;">Kính gửi: <strong>UBND phường Nam Sầm Sơn</strong></p>' +
      '<p>Căn cứ tình hình thực tế địa bàn, Tổ dân phố Quảng Giao kính trình UBND phường xem xét phê duyệt {{chu_de}}:</p>' +
      '<p><strong>1. Sự cần thiết và cơ sở đề xuất:</strong> {{noi_dung_1}}</p>' +
      '<p><strong>2. Nội dung đề nghị phê duyệt:</strong> {{noi_dung_2}}</p>' +
      '<p>Kính mong UBND phường quan tâm xem xét, sớm phê duyệt để Tổ dân phố có cơ sở triển khai thực hiện./.</p>',
    fields: COMMON_FIELDS,
  },

  // 5. Hành chính · Thỏa thuận (3)
  {
    id: 'hc-hop-dong-dv',
    title: 'Hợp đồng (dịch vụ)',
    category: 'Hành chính · Thỏa thuận',
    tabGroup: 'hanh_chinh',
    regime: 'hop_dong',
    docType: 'Hợp đồng dịch vụ',
    orientation: 'portrait',
    legalBasis: 'Bộ luật Dân sự 2015',
    abstractTemplate: 'Hợp đồng cung cấp dịch vụ {{chu_de}}',
    bodyTemplate:
      '<p><strong>Điều 1. Nội dung dịch vụ:</strong> Bên B đồng ý cung cấp dịch vụ {{chu_de}} theo yêu cầu của Bên A: {{noi_dung_1}}</p>' +
      '<p><strong>Điều 2. Giá trị hợp đồng và thanh toán:</strong> {{noi_dung_2}}</p>' +
      '<p><strong>Điều 3. Quyền và nghĩa vụ của các bên:</strong> Hai bên cam kết thực hiện đúng các điều khoản đã thỏa thuận. Hợp đồng được lập thành 02 bản có giá trị pháp lý như nhau, mỗi bên giữ 01 bản./.</p>',
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-ban-ghi-nho',
    title: 'Bản ghi nhớ',
    category: 'Hành chính · Thỏa thuận',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Bản ghi nhớ',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Bản ghi nhớ hợp tác về {{chu_de}}',
    bodyTemplate: makeStandardBody('Bản ghi nhớ', 'Trên tinh thần hợp tác và thống nhất, các bên cùng ghi nhận các nội dung về {{chu_de}}:', 'Nội dung hợp tác', 'Trách nhiệm phối hợp', 'Bản ghi nhớ được lập thành 02 bản có giá trị như nhau'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-ban-thoa-thuan',
    title: 'Bản thỏa thuận',
    category: 'Hành chính · Thỏa thuận',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Bản thỏa thuận',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Bản thỏa thuận về {{chu_de}}',
    bodyTemplate: makeStandardBody('Bản thỏa thuận', 'Các bên tham gia tự nguyện thống nhất ký kết Bản thỏa thuận về {{chu_de}}:', 'Nội dung thỏa thuận', 'Cam kết thực hiện', 'Hai bên cam kết tuân thủ đúng các nội dung đã thỏa thuận'),
    fields: COMMON_FIELDS,
  },

  // 6. Hành chính · Giấy tờ hành chính (7)
  {
    id: 'hc-giay-uy-quyen',
    title: 'Giấy ủy quyền',
    category: 'Hành chính · Giấy tờ hành chính',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Giấy ủy quyền',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Về việc ủy quyền {{chu_de}}',
    bodyTemplate: makeStandardBody('Giấy ủy quyền', 'Nay ủy quyền cho ông/bà có tên dưới đây thay mặt thực hiện {{chu_de}}:', 'Phạm vi ủy quyền', 'Thời hạn ủy quyền', 'Người được ủy quyền chịu trách nhiệm trước pháp luật trong phạm vi được ủy quyền'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-giay-moi',
    title: 'Giấy mời',
    category: 'Hành chính · Giấy tờ hành chính',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Giấy mời',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Trân trọng kính mời tham dự {{chu_de}}',
    bodyTemplate:
      '<p>Tổ dân phố Quảng Giao trân trọng kính mời: <strong>Đại diện các hộ gia đình / Quý đại biểu</strong></p>' +
      '<p>Tới dự buổi: <strong>{{chu_de}}</strong>.</p>' +
      '<p><strong>1. Thời gian & Địa điểm:</strong> {{noi_dung_1}}</p>' +
      '<p><strong>2. Nội dung chương trình:</strong> {{noi_dung_2}}</p>' +
      '<p>Sự hiện diện của Quý đại biểu là niềm vinh hạnh góp phần vào thành công của hội nghị. Trân trọng kính mời!./.</p>',
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-giay-gioi-thieu',
    title: 'Giấy giới thiệu',
    category: 'Hành chính · Giấy tờ hành chính',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Giấy giới thiệu',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Giới thiệu cán bộ liên hệ công tác về {{chu_de}}',
    bodyTemplate: makeStandardBody('Giấy giới thiệu', 'Trân trọng giới thiệu ông/bà là cán bộ của đơn vị đến liên hệ công tác về {{chu_de}}:', 'Nội dung liên hệ', 'Thời hạn giá trị', 'Đề nghị Quý cơ quan tạo điều kiện giúp đỡ hoàn thành nhiệm vụ'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-giay-nghi-phep',
    title: 'Giấy nghỉ phép',
    category: 'Hành chính · Giấy tờ hành chính',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Giấy nghỉ phép',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Cấp Giấy nghỉ phép cho cán bộ về {{chu_de}}',
    bodyTemplate: makeStandardBody('Giấy nghỉ phép', 'Xét đơn xin nghỉ phép, đồng ý cấp Giấy nghỉ phép cho cán bộ:', 'Thời gian và địa điểm nghỉ phép', 'Bàn giao công việc', 'Hết thời hạn nghỉ phép đề nghị quay lại làm việc đúng quy định'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-phieu-gui',
    title: 'Phiếu gửi',
    category: 'Hành chính · Giấy tờ hành chính',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Phiếu gửi',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Phiếu gửi hồ sơ, tài liệu {{chu_de}}',
    bodyTemplate: makeStandardBody('Phiếu gửi', 'Đơn vị gửi kèm theo Phiếu này các tài liệu liên quan đến {{chu_de}}:', 'Danh mục tài liệu gửi kèm', 'Yêu cầu xác nhận', 'Đề nghị đơn vị nhận kiểm tra và xác nhận vào phần lưu'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-phieu-chuyen',
    title: 'Phiếu chuyển',
    category: 'Hành chính · Giấy tờ hành chính',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Phiếu chuyển',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Chuyển đơn thư / hồ sơ về {{chu_de}}',
    bodyTemplate: makeStandardBody('Phiếu chuyển', 'Căn cứ thẩm quyền giải quyết, chuyển hồ sơ liên quan đến {{chu_de}} tới Quý cơ quan:', 'Tóm tắt nội dung hồ sơ', 'Đề nghị giải quyết', 'Đề nghị Quý cơ quan xem xét giải quyết theo quy định và thông báo kết quả'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-phieu-bao',
    title: 'Phiếu báo',
    category: 'Hành chính · Giấy tờ hành chính',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Phiếu báo',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Phiếu báo về {{chu_de}}',
    bodyTemplate: makeStandardBody('Phiếu báo', 'Xin thông báo ngắn gọn về {{chu_de}}:', 'Nội dung báo tin', 'Ghi chú bổ sung', 'Trân trọng báo để các bộ phận liên quan được biết'),
    fields: COMMON_FIELDS,
  },

  // 7. Biểu mẫu thực tế · Đơn từ cá nhân (6)
  {
    id: 'bm-don-de-nghi',
    title: 'Đơn đề nghị',
    category: 'Biểu mẫu thực tế · Đơn từ cá nhân',
    tabGroup: 'bieu_mau',
    regime: 'don_ca_nhan',
    docType: 'Đơn đề nghị',
    orientation: 'portrait',
    legalBasis: 'Biểu mẫu hành chính thông dụng',
    abstractTemplate: 'Về việc đề nghị xem xét giải quyết công việc cá nhân',
    bodyTemplate: makePetitionBody('Đơn đề nghị', 'Nội dung đề nghị'),
    fields: PETITION_FIELDS,
    kinhGui: 'UBND phường Nam Sầm Sơn / Tổ dân phố Quảng Giao',
  },
  {
    id: 'bm-don-xin-phep',
    title: 'Đơn xin phép',
    category: 'Biểu mẫu thực tế · Đơn từ cá nhân',
    tabGroup: 'bieu_mau',
    regime: 'don_ca_nhan',
    docType: 'Đơn xin phép',
    orientation: 'portrait',
    legalBasis: 'Biểu mẫu hành chính thông dụng',
    abstractTemplate: 'Về việc xin phép thực hiện công việc cá nhân',
    bodyTemplate: makePetitionBody('Đơn xin phép', 'Nội dung và lý do xin phép'),
    fields: PETITION_FIELDS,
    kinhGui: 'UBND phường Nam Sầm Sơn',
  },
  {
    id: 'bm-don-kien-nghi',
    title: 'Đơn kiến nghị',
    category: 'Biểu mẫu thực tế · Đơn từ cá nhân',
    tabGroup: 'bieu_mau',
    regime: 'don_ca_nhan',
    docType: 'Đơn kiến nghị',
    orientation: 'portrait',
    legalBasis: 'Luật Tiếp công dân & Biểu mẫu thông dụng',
    abstractTemplate: 'Về việc kiến nghị phản ánh vấn đề dân sinh',
    bodyTemplate: makePetitionBody('Đơn kiến nghị', 'Nội dung kiến nghị, phản ánh'),
    fields: PETITION_FIELDS,
    kinhGui: 'UBND phường Nam Sầm Sơn',
  },
  {
    id: 'bm-giai-trinh',
    title: 'Văn bản giải trình (cá nhân)',
    category: 'Biểu mẫu thực tế · Đơn từ cá nhân',
    tabGroup: 'bieu_mau',
    regime: 'don_ca_nhan',
    docType: 'Bản giải trình',
    orientation: 'portrait',
    legalBasis: 'Biểu mẫu hành chính thông dụng',
    abstractTemplate: 'Về việc giải trình sự việc liên quan',
    bodyTemplate: makePetitionBody('Bản giải trình', 'Nội dung giải trình chi tiết'),
    fields: PETITION_FIELDS,
    kinhGui: 'UBND phường Nam Sầm Sơn',
  },
  {
    id: 'bm-tuong-trinh',
    title: 'Bản tường trình',
    category: 'Biểu mẫu thực tế · Đơn từ cá nhân',
    tabGroup: 'bieu_mau',
    regime: 'don_ca_nhan',
    docType: 'Bản tường trình',
    orientation: 'portrait',
    legalBasis: 'Biểu mẫu hành chính thông dụng',
    abstractTemplate: 'Về việc tường trình diễn biến sự việc',
    bodyTemplate: makePetitionBody('Bản tường trình', 'Diễn biến sự việc tường trình'),
    fields: PETITION_FIELDS,
    kinhGui: 'Công an phường / Tổ dân phố Quảng Giao',
  },
  {
    id: 'bm-cam-ket',
    title: 'Bản cam kết',
    category: 'Biểu mẫu thực tế · Đơn từ cá nhân',
    tabGroup: 'bieu_mau',
    regime: 'don_ca_nhan',
    docType: 'Bản cam kết',
    orientation: 'portrait',
    legalBasis: 'Biểu mẫu hành chính thông dụng',
    abstractTemplate: 'Về việc cam kết chấp hành quy định địa phương',
    bodyTemplate: makePetitionBody('Bản cam kết', 'Nội dung cam kết thực hiện'),
    fields: PETITION_FIELDS,
    kinhGui: 'UBND phường Nam Sầm Sơn / Tổ dân phố Quảng Giao',
  },

  // 8. Biểu mẫu thực tế · Nhân sự (7)
  {
    id: 'bm-nghi-viec',
    title: 'Đơn xin nghỉ việc',
    category: 'Biểu mẫu thực tế · Nhân sự',
    tabGroup: 'bieu_mau',
    regime: 'don_ca_nhan',
    docType: 'Đơn xin nghỉ việc',
    orientation: 'portrait',
    legalBasis: 'Bộ luật Lao động 2019',
    abstractTemplate: 'Về việc xin chấm dứt hợp đồng / nghỉ việc',
    bodyTemplate: makePetitionBody('Đơn xin nghỉ việc', 'Lý do xin nghỉ việc và kế hoạch bàn giao'),
    fields: PETITION_FIELDS,
    kinhGui: 'Ban Lãnh đạo cơ quan / đơn vị',
  },
  {
    id: 'bm-nghi-phep-cn',
    title: 'Đơn xin nghỉ phép',
    category: 'Biểu mẫu thực tế · Nhân sự',
    tabGroup: 'bieu_mau',
    regime: 'don_ca_nhan',
    docType: 'Đơn xin nghỉ phép',
    orientation: 'portrait',
    legalBasis: 'Bộ luật Lao động 2019',
    abstractTemplate: 'Về việc xin nghỉ phép năm / việc riêng',
    bodyTemplate: makePetitionBody('Đơn xin nghỉ phép', 'Thời gian nghỉ và lý do'),
    fields: PETITION_FIELDS,
    kinhGui: 'Thủ trưởng đơn vị',
  },
  {
    id: 'bm-qd-bo-nhiem',
    title: 'Quyết định bổ nhiệm',
    category: 'Biểu mẫu thực tế · Nhân sự',
    tabGroup: 'bieu_mau',
    regime: 'hanh_chinh',
    docType: 'Quyết định',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Về việc bổ nhiệm {{noi_dung_chinh}}',
    bodyTemplate: makeDecisionBody('Bổ nhiệm chức vụ công tác'),
    fields: DECISION_FIELDS,
  },
  {
    id: 'bm-qd-mien-nhiem',
    title: 'Quyết định miễn nhiệm',
    category: 'Biểu mẫu thực tế · Nhân sự',
    tabGroup: 'bieu_mau',
    regime: 'hanh_chinh',
    docType: 'Quyết định',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Về việc miễn nhiệm {{noi_dung_chinh}}',
    bodyTemplate: makeDecisionBody('Miễn nhiệm chức vụ công tác'),
    fields: DECISION_FIELDS,
  },
  {
    id: 'bm-qd-khen-thuong',
    title: 'Quyết định khen thưởng',
    category: 'Biểu mẫu thực tế · Nhân sự',
    tabGroup: 'bieu_mau',
    regime: 'hanh_chinh',
    docType: 'Quyết định',
    orientation: 'portrait',
    legalBasis: 'Luật Thi đua, Khen thưởng & NĐ 30/2020',
    abstractTemplate: 'Về việc khen thưởng tập thể, cá nhân tiêu biểu {{noi_dung_chinh}}',
    bodyTemplate: makeDecisionBody('Tặng Giấy khen và phần thưởng cho tập thể, cá nhân có thành tích xuất sắc'),
    fields: DECISION_FIELDS,
  },
  {
    id: 'bm-qd-ky-luat',
    title: 'Quyết định kỷ luật',
    category: 'Biểu mẫu thực tế · Nhân sự',
    tabGroup: 'bieu_mau',
    regime: 'hanh_chinh',
    docType: 'Quyết định',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Về việc xử lý kỷ luật {{noi_dung_chinh}}',
    bodyTemplate: makeDecisionBody('Áp dụng hình thức kỷ luật theo quy định'),
    fields: DECISION_FIELDS,
  },
  {
    id: 'bm-hd-lao-dong',
    title: 'Hợp đồng lao động',
    category: 'Biểu mẫu thực tế · Nhân sự',
    tabGroup: 'bieu_mau',
    regime: 'hop_dong',
    docType: 'Hợp đồng lao động',
    orientation: 'portrait',
    legalBasis: 'Bộ luật Lao động 2019',
    abstractTemplate: 'Hợp đồng lao động về {{chu_de}}',
    bodyTemplate:
      '<p><strong>Điều 1. Công việc và địa điểm làm việc:</strong> {{chu_de}} – {{noi_dung_1}}</p>' +
      '<p><strong>Điều 2. Tiền lương, phụ cấp và thời giờ làm việc:</strong> {{noi_dung_2}}</p>' +
      '<p><strong>Điều 3. Quyền lợi và nghĩa vụ của người lao động và người sử dụng lao động:</strong> Thực hiện theo đúng Bộ luật Lao động hiện hành./.</p>',
    fields: COMMON_FIELDS,
  },

  // 9. Biểu mẫu thực tế · Biên bản (3)
  {
    id: 'bm-bb-hop',
    title: 'Biên bản họp',
    category: 'Biểu mẫu thực tế · Biên bản',
    tabGroup: 'bieu_mau',
    regime: 'hanh_chinh',
    docType: 'Biên bản',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Biên bản cuộc họp {{chu_de}}',
    bodyTemplate:
      '<p><strong>I. Thời gian, địa điểm:</strong> Hồi 19h30 tại Nhà văn hóa Tổ dân phố Quảng Giao.</p>' +
      '<p><strong>II. Nội dung cuộc họp:</strong> {{noi_dung_1}}</p>' +
      '<p><strong>III. Biểu quyết và kết luận:</strong> {{noi_dung_2}}./.</p>',
    fields: COMMON_FIELDS,
  },
  {
    id: 'bm-bb-ban-giao',
    title: 'Biên bản bàn giao',
    category: 'Biểu mẫu thực tế · Biên bản',
    tabGroup: 'bieu_mau',
    regime: 'hanh_chinh',
    docType: 'Biên bản',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Biên bản bàn giao hồ sơ, tài sản {{chu_de}}',
    bodyTemplate:
      '<p>Hôm nay, Bên giao và Bên nhận cùng lập Biên bản bàn giao {{chu_de}}:</p>' +
      makeTableHtml(['STT', 'Tên hồ sơ / Tài sản', 'Số lượng', 'Tình trạng'], [
        ['1', 'Hồ sơ quản lý dân cư & sổ sách', '01 bộ', 'Đầy đủ'],
        ['2', 'Trang thiết bị nhà văn hóa', '01 bộ', 'Hoạt động tốt'],
      ]) +
      '<p><strong>Ghi chú bàn giao:</strong> {{noi_dung_1}} {{noi_dung_2}}./.</p>',
    fields: COMMON_FIELDS,
  },
  {
    id: 'bm-bb-nghiem-thu',
    title: 'Biên bản nghiệm thu',
    category: 'Biểu mẫu thực tế · Biên bản',
    tabGroup: 'bieu_mau',
    regime: 'hanh_chinh',
    docType: 'Biên bản',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Biên bản nghiệm thu hoàn thành {{chu_de}}',
    bodyTemplate: makeStandardBody('Biên bản nghiệm thu', 'Hội đồng nghiệm thu tiến hành kiểm tra, đánh giá khối lượng hoàn thành {{chu_de}}:', 'Kết quả kiểm tra chất lượng & khối lượng', 'Kết luận nghiệm thu', 'Các bên thống nhất ký tên xác nhận nghiệm thu đưa vào sử dụng'),
    fields: COMMON_FIELDS,
  },

  // 10. Biểu mẫu thực tế · Báo cáo (2)
  {
    id: 'bm-bc-cong-viec',
    title: 'Báo cáo công việc',
    category: 'Biểu mẫu thực tế · Báo cáo',
    tabGroup: 'bieu_mau',
    regime: 'hanh_chinh',
    docType: 'Báo cáo',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Báo cáo tiến độ công việc {{chu_de}}',
    bodyTemplate: makeStandardBody('Báo cáo công việc', 'Báo cáo tình hình triển khai công việc {{chu_de}}:', 'Các đầu việc đã hoàn thành', 'Khó khăn, vướng mắc và đề xuất', 'Kính báo cáo cấp trên nắm bắt và cho ý kiến chỉ đạo'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'bm-bc-tong-ket-nam',
    title: 'Báo cáo tổng kết năm',
    category: 'Biểu mẫu thực tế · Báo cáo',
    tabGroup: 'bieu_mau',
    regime: 'hanh_chinh',
    docType: 'Báo cáo',
    orientation: 'portrait',
    legalBasis: 'Nghị định 30/2020/NĐ-CP',
    abstractTemplate: 'Báo cáo tổng kết công tác năm và phương hướng nhiệm vụ {{chu_de}}',
    bodyTemplate: makeStandardBody('Báo cáo tổng kết năm', 'Đánh giá toàn diện kết quả thực hiện nhiệm vụ phát triển kinh tế - xã hội, an ninh quốc phòng năm qua ({{chu_de}}):', 'Phần I: Kết quả đạt được trên các lĩnh vực', 'Phần II: Phương hướng, chỉ tiêu nhiệm vụ năm tới', 'Tổ dân phố Quảng Giao trân trọng báo cáo'),
    fields: COMMON_FIELDS,
  },

  // 11. Biểu mẫu thực tế · Giáo dục (2)
  {
    id: 'bm-gd-hop-phu-huynh',
    title: 'Biên bản họp phụ huynh học sinh',
    category: 'Biểu mẫu thực tế · Giáo dục',
    tabGroup: 'bieu_mau',
    regime: 'hanh_chinh',
    docType: 'Biên bản',
    orientation: 'portrait',
    legalBasis: 'Biểu mẫu ngành Giáo dục',
    abstractTemplate: 'Biên bản họp cha mẹ học sinh {{chu_de}}',
    bodyTemplate: makeStandardBody('Biên bản họp phụ huynh', 'Tại phòng học lớp, tổ chức cuộc họp cha mẹ học sinh về {{chu_de}}:', 'Báo cáo tình hình học tập và rèn luyện của lớp', 'Ý kiến đóng góp và thống nhất của phụ huynh', 'Biên bản được thông qua trước toàn thể phụ huynh tham dự'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'bm-gd-ke-hoach-cn',
    title: 'Kế hoạch chủ nhiệm lớp',
    category: 'Biểu mẫu thực tế · Giáo dục',
    tabGroup: 'bieu_mau',
    regime: 'hanh_chinh',
    docType: 'Kế hoạch',
    orientation: 'portrait',
    legalBasis: 'Biểu mẫu ngành Giáo dục',
    abstractTemplate: 'Kế hoạch công tác chủ nhiệm năm học {{chu_de}}',
    bodyTemplate: makeStandardBody('Kế hoạch chủ nhiệm', 'Xây dựng Kế hoạch công tác chủ nhiệm lớp {{chu_de}}:', 'Đặc điểm tình hình và chỉ tiêu phấn đấu', 'Biện pháp giáo dục và phối hợp gia đình - nhà trường', 'Kính trình Ban Giám hiệu phê duyệt'),
    fields: COMMON_FIELDS,
  },

  // 12. Biểu mẫu thực tế · Doanh nghiệp (1)
  {
    id: 'bm-dn-thanh-lap-phong',
    title: 'Quyết định thành lập phòng/bộ phận',
    category: 'Biểu mẫu thực tế · Doanh nghiệp',
    tabGroup: 'bieu_mau',
    regime: 'hanh_chinh',
    docType: 'Quyết định',
    orientation: 'portrait',
    legalBasis: 'Luật Doanh nghiệp & NĐ 30/2020',
    abstractTemplate: 'Về việc thành lập bộ phận {{noi_dung_chinh}}',
    bodyTemplate: makeDecisionBody('Thành lập bộ phận chuyên môn trực thuộc đơn vị'),
    fields: DECISION_FIELDS,
  },

  // 13. Hành chính · Khổ ngang (Bảng, biểu) (5)
  {
    id: 'hc-ngang-lich-cong-tac',
    title: 'Lịch công tác tuần',
    category: 'Hành chính · Khổ ngang (Bảng, biểu)',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Thông báo',
    orientation: 'landscape',
    legalBasis: 'Nghị định 30/2020/NĐ-CP (A4 Ngang)',
    abstractTemplate: 'Lịch công tác tuần {{chu_de}}',
    bodyTemplate:
      '<p>Thông báo lịch công tác trọng tâm trong tuần ({{chu_de}}):</p>' +
      makeTableHtml(['Thứ / Ngày', 'Buổi sáng', 'Buổi chiều', 'Thành phần', 'Địa điểm'], [
        ['Thứ Hai', 'Giao ban Ban điều hành TDP', 'Kiểm tra vệ sinh môi trường', 'Ban điều hành', 'Nhà văn hóa TDP'],
        ['Thứ Tư', 'Cập nhật CSDL dân cư', 'Họp tổ tự quản', 'Các Tổ trưởng', 'Nhà văn hóa TDP'],
        ['Thứ Sáu', 'Tiếp công dân, xác nhận giấy tờ', 'Tổng hợp báo cáo phường', 'Tổ trưởng TDP', 'Nhà văn hóa TDP'],
      ]) +
      '<p>{{noi_dung_1}}./.</p>',
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-ngang-ke-hoach-phan-cong',
    title: 'Kế hoạch (bảng phân công nhiệm vụ)',
    category: 'Hành chính · Khổ ngang (Bảng, biểu)',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Kế hoạch',
    orientation: 'landscape',
    legalBasis: 'Nghị định 30/2020/NĐ-CP (A4 Ngang)',
    abstractTemplate: 'Phân công nhiệm vụ triển khai {{chu_de}}',
    bodyTemplate:
      '<p>Bảng phân công nhiệm vụ cụ thể thực hiện {{chu_de}}:</p>' +
      makeTableHtml(['STT', 'Nội dung công việc', 'Đơn vị / Người chủ trì', 'Phối hợp', 'Thời hạn', 'Sản phẩm đầu ra'], [
        ['1', '{{noi_dung_1}}', 'Tổ trưởng TDP', 'Các tổ tự quản', 'Quý I', 'Báo cáo kết quả'],
        ['2', '{{noi_dung_2}}', 'Ban Mặt trận', 'Chi hội đoàn thể', 'Quý II', 'Biên bản hoàn thành'],
      ]),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-ngang-bao-cao-chi-tieu',
    title: 'Báo cáo số liệu chỉ tiêu',
    category: 'Hành chính · Khổ ngang (Bảng, biểu)',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Báo cáo',
    orientation: 'landscape',
    legalBasis: 'Nghị định 30/2020/NĐ-CP (A4 Ngang)',
    abstractTemplate: 'Báo cáo tổng hợp số liệu chỉ tiêu {{chu_de}}',
    bodyTemplate:
      '<p>Tổng hợp số liệu chỉ tiêu thực hiện {{chu_de}}:</p>' +
      makeTableHtml(['STT', 'Tên chỉ tiêu', 'Đơn vị tính', 'Kế hoạch', 'Thực hiện', 'Tỷ lệ (%)', 'Ghi chú'], [
        ['1', 'Tỷ lệ gia đình văn hóa', '%', '95%', '96%', '101%', 'Vượt chỉ tiêu'],
        ['2', 'Tỷ lệ hộ tham gia quỹ phúc lợi', '%', '100%', '98%', '98%', 'Đang hoàn thiện'],
      ]) +
      '<p>{{noi_dung_1}}./.</p>',
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-ngang-tong-hop-y-kien',
    title: 'Bảng tổng hợp ý kiến góp ý',
    category: 'Hành chính · Khổ ngang (Bảng, biểu)',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Báo cáo',
    orientation: 'landscape',
    legalBasis: 'Nghị định 30/2020/NĐ-CP (A4 Ngang)',
    abstractTemplate: 'Bảng tổng hợp tiếp thu, giải trình ý kiến góp ý về {{chu_de}}',
    bodyTemplate:
      '<p>Tổng hợp các ý kiến góp ý đối với {{chu_de}}:</p>' +
      makeTableHtml(['STT', 'Đơn vị / Cá nhân góp ý', 'Nội dung góp ý', 'Tiếp thu / Giải trình', 'Ghi chú'], [
        ['1', 'Tổ tự quản số 4', '{{noi_dung_1}}', 'Tiếp thu bổ sung', 'Đã cập nhật'],
        ['2', 'Tổ tự quản số 5', '{{noi_dung_2}}', 'Giải trình rõ', 'Thống nhất'],
      ]),
    fields: COMMON_FIELDS,
  },
  {
    id: 'hc-ngang-danh-sach-kem-qd',
    title: 'Danh sách kèm theo quyết định',
    category: 'Hành chính · Khổ ngang (Bảng, biểu)',
    tabGroup: 'hanh_chinh',
    regime: 'hanh_chinh',
    docType: 'Quyết định',
    orientation: 'landscape',
    legalBasis: 'Nghị định 30/2020/NĐ-CP (A4 Ngang)',
    abstractTemplate: 'Danh sách kèm theo Quyết định về {{chu_de}}',
    bodyTemplate:
      '<p><em>(Ban hành kèm theo Quyết định về {{chu_de}})</em></p>' +
      makeTableHtml(['STT', 'Họ và tên', 'Năm sinh', 'Số CCCD', 'Địa chỉ / Tổ', 'Nội dung hưởng / Nhiệm vụ', 'Ghi chú'], [
        ['1', 'Nguyễn Văn A', '1975', '038075001122', 'Tổ Việt Trung', '{{noi_dung_1}}', ''],
        ['2', 'Trần Thị B', '1982', '038182003344', 'Tổ 4', '{{noi_dung_2}}', ''],
      ]),
    fields: COMMON_FIELDS,
  },

  // 14. Biểu mẫu thực tế · Khổ ngang (Bảng, biểu) (3)
  {
    id: 'bm-ngang-khen-thuong',
    title: 'Danh sách đề nghị khen thưởng',
    category: 'Biểu mẫu thực tế · Khổ ngang (Bảng, biểu)',
    tabGroup: 'bieu_mau',
    regime: 'hanh_chinh',
    docType: 'Tờ trình',
    orientation: 'landscape',
    legalBasis: 'Luật Thi đua, Khen thưởng (A4 Ngang)',
    abstractTemplate: 'Danh sách đề nghị khen thưởng {{chu_de}}',
    bodyTemplate:
      '<p>Kính trình Hội đồng Thi đua - Khen thưởng xem xét khen thưởng các tập thể, cá nhân sau ({{chu_de}}):</p>' +
      makeTableHtml(['STT', 'Họ và tên / Tập thể', 'Chức vụ / Tổ', 'Tóm tắt thành tích', 'Hình thức đề nghị', 'Ghi chú'], [
        ['1', 'Tập thể Tổ Việt Trung', 'Tổ tự quản', 'Hoàn thành xuất sắc phong trào', 'Giấy khen UBND phường', ''],
        ['2', 'Nguyễn Văn A', 'Công dân tiêu biểu', 'Tích cực đóng góp cộng đồng', 'Giấy khen UBND phường', ''],
      ]),
    fields: COMMON_FIELDS,
  },
  {
    id: 'bm-ngang-cham-cong',
    title: 'Bảng chấm công (tổng hợp)',
    category: 'Biểu mẫu thực tế · Khổ ngang (Bảng, biểu)',
    tabGroup: 'bieu_mau',
    regime: 'hanh_chinh',
    docType: 'Báo cáo',
    orientation: 'landscape',
    legalBasis: 'Biểu mẫu quản trị nhân sự (A4 Ngang)',
    abstractTemplate: 'Bảng chấm công tổng hợp {{chu_de}}',
    bodyTemplate:
      '<p>Bảng tổng hợp ngày công trực / làm việc ({{chu_de}}):</p>' +
      makeTableHtml(['STT', 'Họ và tên', 'Chức vụ', 'Ngày công chuẩn', 'Ngày công thực tế', 'Nghỉ phép', 'Ký xác nhận'], [
        ['1', 'Nguyễn Văn A', 'Tổ bảo vệ ANTT', '22', '22', '0', ''],
        ['2', 'Lê Văn B', 'Tổ bảo vệ ANTT', '22', '21', '1', ''],
      ]),
    fields: COMMON_FIELDS,
  },
  {
    id: 'bm-ngang-thoi-khoa-bieu',
    title: 'Thời khóa biểu',
    category: 'Biểu mẫu thực tế · Khổ ngang (Bảng, biểu)',
    tabGroup: 'bieu_mau',
    regime: 'hanh_chinh',
    docType: 'Thông báo',
    orientation: 'landscape',
    legalBasis: 'Biểu mẫu lịch trình (A4 Ngang)',
    abstractTemplate: 'Thời khóa biểu / Lịch sinh hoạt {{chu_de}}',
    bodyTemplate:
      makeTableHtml(['Buổi / Tiết', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'], [
        ['Sáng', 'Sinh hoạt chung', 'Lớp tập huấn', 'Tiếp dân', 'Kiểm tra địa bàn', 'Tổng hợp', 'Vệ sinh môi trường'],
        ['Chiều', 'Chuyên môn', 'Chuyên môn', 'Họp tổ', 'Chuyên môn', 'Báo cáo tuần', 'Nghỉ'],
      ]),
    fields: COMMON_FIELDS,
  },

  // 15. Văn bản Đảng (HD 05-HD/VPTW) (10)
  {
    id: 'dang-nghi-quyet',
    title: 'Nghị quyết (Đảng)',
    category: 'Văn bản Đảng (HD 05-HD/VPTW)',
    tabGroup: 'dang',
    regime: 'dang',
    docType: 'Nghị quyết',
    orientation: 'portrait',
    legalBasis: 'Hướng dẫn 05-HD/VPTW',
    abstractTemplate: 'Về lãnh đạo thực hiện {{chu_de}}',
    bodyTemplate: makeStandardBody('Nghị quyết Chi bộ', 'Căn cứ Điều lệ Đảng Cộng sản Việt Nam và Nghị quyết Đảng ủy phường, Chi bộ thảo luận và quyết nghị về {{chu_de}}:', 'Đánh giá tình hình và mục tiêu lãnh đạo', 'Nhiệm vụ, giải pháp chủ yếu và phân công đảng viên', 'Nghị quyết này được phổ biến tới toàn thể đảng viên trong Chi bộ để tổ chức thực hiện'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'dang-quyet-dinh',
    title: 'Quyết định (Đảng)',
    category: 'Văn bản Đảng (HD 05-HD/VPTW)',
    tabGroup: 'dang',
    regime: 'dang',
    docType: 'Quyết định',
    orientation: 'portrait',
    legalBasis: 'Hướng dẫn 05-HD/VPTW',
    abstractTemplate: 'Về việc {{noi_dung_chinh}}',
    bodyTemplate: makeDecisionBody('Quyết định công tác tổ chức xây dựng Đảng'),
    fields: DECISION_FIELDS,
  },
  {
    id: 'dang-ket-luan',
    title: 'Kết luận',
    category: 'Văn bản Đảng (HD 05-HD/VPTW)',
    tabGroup: 'dang',
    regime: 'dang',
    docType: 'Kết luận',
    orientation: 'portrait',
    legalBasis: 'Hướng dẫn 05-HD/VPTW',
    abstractTemplate: 'Kết luận Hội nghị Chi bộ về {{chu_de}}',
    bodyTemplate: makeStandardBody('Kết luận', 'Tại hội nghị định kỳ, sau khi nghe báo cáo và thảo luận về {{chu_de}}, Chi ủy kết luận:', 'Những kết quả thống nhất đánh giá', 'Nhiệm vụ trọng tâm cần tập trung chỉ đạo', 'Yêu cầu các tổ đảng và đảng viên nghiêm túc quán triệt thực hiện'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'dang-thong-tri',
    title: 'Thông tri',
    category: 'Văn bản Đảng (HD 05-HD/VPTW)',
    tabGroup: 'dang',
    regime: 'dang',
    docType: 'Thông tri',
    orientation: 'portrait',
    legalBasis: 'Hướng dẫn 05-HD/VPTW',
    abstractTemplate: 'Về việc hướng dẫn thực hiện {{chu_de}}',
    bodyTemplate: makeStandardBody('Thông tri', 'Để triển khai thống nhất chỉ đạo của cấp ủy cấp trên về {{chu_de}}, xin thông tri:', 'Nội dung cần tập trung triển khai', 'Tiến độ và chế độ báo cáo cấp ủy', 'Đề nghị các bộ phận liên quan nghiêm túc thực hiện'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'dang-tuyen-bo',
    title: 'Tuyên bố',
    category: 'Văn bản Đảng (HD 05-HD/VPTW)',
    tabGroup: 'dang',
    regime: 'dang',
    docType: 'Tuyên bố',
    orientation: 'portrait',
    legalBasis: 'Hướng dẫn 05-HD/VPTW',
    abstractTemplate: 'Tuyên bố về {{chu_de}}',
    bodyTemplate: makeStandardBody('Tuyên bố', 'Thể hiện quan điểm chính thức về {{chu_de}}:', 'Lập trường và quan điểm thống nhất', 'Khẳng định quyết tâm hành động', 'Trân trọng tuyên bố rộng rãi'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'dang-loi-keu-goi',
    title: 'Lời kêu gọi',
    category: 'Văn bản Đảng (HD 05-HD/VPTW)',
    tabGroup: 'dang',
    regime: 'dang',
    docType: 'Lời kêu gọi',
    orientation: 'portrait',
    legalBasis: 'Hướng dẫn 05-HD/VPTW',
    abstractTemplate: 'Lời kêu gọi toàn thể cán bộ, đảng viên và nhân dân hưởng ứng {{chu_de}}',
    bodyTemplate: makeStandardBody('Lời kêu gọi', 'Thưa toàn thể cán bộ, đảng viên và bà con nhân dân Tổ dân phố Quảng Giao! Phát huy truyền thống đoàn kết, kêu gọi toàn thể nhân dân hưởng ứng {{chu_de}}:', 'Ý nghĩa phong trào thi đua', 'Hành động thiết thực của mỗi gia đình', 'Hãy cùng chung tay xây dựng Tổ dân phố Quảng Giao ngày càng giàu đẹp, văn minh'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'dang-quy-hoach',
    title: 'Quy hoạch (cán bộ)',
    category: 'Văn bản Đảng (HD 05-HD/VPTW)',
    tabGroup: 'dang',
    regime: 'dang',
    docType: 'Quy hoạch',
    orientation: 'portrait',
    legalBasis: 'Hướng dẫn 05-HD/VPTW',
    abstractTemplate: 'Quy hoạch cấp ủy, cán bộ nguồn {{chu_de}}',
    bodyTemplate: makeStandardBody('Quy hoạch cán bộ', 'Căn cứ tiêu chuẩn cán bộ và quy trình công tác quy hoạch {{chu_de}}:', 'Tiêu chuẩn, cơ cấu và số lượng quy hoạch', 'Kế hoạch đào tạo, bồi dưỡng cán bộ nguồn', 'Báo cáo cấp ủy cấp trên thẩm định, phê duyệt'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'dang-chien-luoc',
    title: 'Chiến lược',
    category: 'Văn bản Đảng (HD 05-HD/VPTW)',
    tabGroup: 'dang',
    regime: 'dang',
    docType: 'Chiến lược',
    orientation: 'portrait',
    legalBasis: 'Hướng dẫn 05-HD/VPTW',
    abstractTemplate: 'Chiến lược phát triển {{chu_de}}',
    bodyTemplate: makeStandardBody('Chiến lược', 'Xác định tầm nhìn dài hạn đối với {{chu_de}}:', 'Quan điểm chỉ đạo và mục tiêu chiến lược', 'Các khâu đột phá và giải pháp tổng thể', 'Tổ chức quán triệt và cụ thể hóa thành kế hoạch hàng năm'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'dang-giay-chung-nhan',
    title: 'Giấy chứng nhận',
    category: 'Văn bản Đảng (HD 05-HD/VPTW)',
    tabGroup: 'dang',
    regime: 'dang',
    docType: 'Giấy chứng nhận',
    orientation: 'portrait',
    legalBasis: 'Hướng dẫn 05-HD/VPTW',
    abstractTemplate: 'Chứng nhận đảng viên / thành tích {{chu_de}}',
    bodyTemplate: makeStandardBody('Giấy chứng nhận', 'Chứng nhận đồng chí có tên dưới đây đã hoàn thành {{chu_de}}:', 'Thông tin đồng chí được chứng nhận', 'Nội dung xác nhận', 'Giấy chứng nhận này có giá trị theo quy định hiện hành'),
    fields: COMMON_FIELDS,
  },
  {
    id: 'dang-giay-di-duong',
    title: 'Giấy đi đường',
    category: 'Văn bản Đảng (HD 05-HD/VPTW)',
    tabGroup: 'dang',
    regime: 'dang',
    docType: 'Giấy đi đường',
    orientation: 'portrait',
    legalBasis: 'Hướng dẫn 05-HD/VPTW',
    abstractTemplate: 'Cấp Giấy đi đường công tác về {{chu_de}}',
    bodyTemplate: makeStandardBody('Giấy đi đường', 'Cấp Giấy đi đường cho đồng chí cán bộ đi công tác về {{chu_de}}:', 'Nơi đến và thời gian công tác', 'Xác nhận của cơ quan nơi đến', 'Đề nghị các cơ quan liên quan tạo điều kiện thuận lợi'),
    fields: COMMON_FIELDS,
  },
];

export const fillTemplateText = (
  raw: string,
  values: Record<string, string>,
  fields: TemplateField[],
  fillDefaultsForEmpty: boolean
): string => {
  let out = raw;
  for (const f of fields) {
    const val = (values[f.key] || '').trim();
    const replacement = val || (fillDefaultsForEmpty ? f.defaultValue : `[${f.label}]`);
    out = out.split(`{{${f.key}}}`).join(replacement);
  }
  return out;
};
