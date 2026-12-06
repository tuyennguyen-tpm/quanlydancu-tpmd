import ExcelJS from 'exceljs';

export type AITaskExportType = 'qa' | 'word' | 'excel' | 'both';

export interface ParsedMarkdownTable {
  title?: string;
  headers: string[];
  rows: string[][];
}

export interface AITaskClassification {
  taskType: AITaskExportType;
  suggestedTitle: string;
  autoExportFormat: 'word' | 'excel' | null;
}

/**
 * Kiểm tra xem văn bản có chứa bảng Markdown (| col | col |) hay không
 */
export function hasMarkdownTable(content: string): boolean {
  const lines = content.split('\n').map(l => l.trim());
  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i].includes('|') && /^\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      return true;
    }
  }
  return false;
}

/**
 * Tách toàn bộ bảng Markdown từ câu trả lời của AI
 */
export function parseMarkdownTables(content: string): ParsedMarkdownTable[] {
  const lines = content.split('\n');
  const tables: ParsedMarkdownTable[] = [];

  const splitRow = (line: string): string[] => {
    let trimmed = line.trim();
    if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
    if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
    return trimmed.split('|').map(cell => cell.replace(/\*\*/g, '').replace(/`/g, '').trim());
  };

  let i = 0;
  let lastHeading = '';
  while (i < lines.length) {
    const line = lines[i].trim();

    if (/^#{1,4}\s+/.test(line)) {
      lastHeading = line.replace(/^#{1,4}\s+/, '').replace(/\*\*/g, '').trim();
    } else if (/^\*\*[^*]+\*\*$/.test(line) && line.length < 100) {
      lastHeading = line.replace(/\*\*/g, '').trim();
    }

    if (
      i + 1 < lines.length &&
      line.includes('|') &&
      /^\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1].trim())
    ) {
      const headers = splitRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length) {
        const rowLine = lines[i].trim();
        if (!rowLine || !rowLine.includes('|')) break;
        if (/^\|?[\s:-]+\|[\s|:-]*$/.test(rowLine)) {
          i++;
          continue;
        }
        const cells = splitRow(rowLine);
        if (cells.some(c => c !== '')) {
          // Chuẩn hóa số cột cho khớp header
          while (cells.length < headers.length) cells.push('');
          rows.push(cells.slice(0, headers.length));
        }
        i++;
      }
      if (headers.length >= 2 && rows.length > 0) {
        tables.push({
          title: lastHeading || undefined,
          headers,
          rows
        });
      }
      continue;
    }
    i++;
  }

  return tables;
}

/**
 * Chuyển chuỗi tiếng Việt có dấu thành tên file không dấu, ngắn gọn, hợp lệ
 */
export function toSafeFileName(rawTitle: string, fallback = 'Tai_lieu_AI'): string {
  const noDiacritics = rawTitle
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9\s_-]/g, ' ')
    .trim()
    .replace(/\s+/g, '_');
  const trimmed = noDiacritics.slice(0, 60).replace(/^_+|_+$/g, '');
  return trimmed || fallback;
}

/**
 * Gợi ý tiêu đề công việc từ yêu cầu người dùng hoặc nội dung AI soạn thảo
 */
export function suggestTaskTitle(userPrompt: string, aiContent: string = ''): string {
  const docHeadingPatterns = [
    /(BÁO CÁO[^\n]{0,80})/i,
    /(THÔNG BÁO[^\n]{0,80})/i,
    /(BIÊN BẢN[^\n]{0,80})/i,
    /(KẾ HOẠCH[^\n]{0,80})/i,
    /(TỜ TRÌNH[^\n]{0,80})/i,
    /(GIẤY MỜI[^\n]{0,80})/i,
    /(NGHỊ QUYẾT[^\n]{0,80})/i,
    /(QUYẾT ĐỊNH[^\n]{0,80})/i,
    /(DANH SÁCH[^\n]{0,80})/i,
    /(BẢNG TỔNG HỢP[^\n]{0,80})/i,
    /(BẢNG KÊ[^\n]{0,80})/i,
    /(DỰ TOÁN[^\n]{0,80})/i,
    /(LỊCH TRỰC[^\n]{0,80})/i,
    /(THƯ NGỎ[^\n]{0,80})/i,
    /(ĐƠN XIN[^\n]{0,80})/i,
    /(BẢNG PHÂN CÔNG[^\n]{0,80})/i,
    /(CÔNG VĂN[^\n]{0,80})/i
  ];

  // 1. Ưu tiên lấy tiêu đề Markdown (# ...) hoặc dòng tiêu đề hành chính trong nội dung AI
  if (aiContent) {
    const lines = aiContent.split('\n').map(l => l.replace(/[#*`]/g, '').trim()).filter(Boolean);
    for (const line of lines.slice(0, 12)) {
      if (line.toUpperCase().includes('CỘNG HÒA XÃ HỘI') || line.toUpperCase().includes('ĐỘC LẬP') || line.startsWith('---')) {
        continue;
      }
      for (const pat of docHeadingPatterns) {
        const m = line.match(pat);
        if (m && m[1].trim().length >= 6) {
          return m[1].trim().slice(0, 70);
        }
      }
    }
  }

  // 2. Lấy từ yêu cầu của người dùng (lược bỏ từ lệnh đầu câu)
  const cleanedPrompt = userPrompt
    .replace(/^(hãy|giúp tôi|giúp anh|viết giúp|soạn giúp|làm giúp|tạo giúp|viết|soạn thảo|soạn|làm|tạo|lập)\s+/i, '')
    .replace(/\s*(rồi|và|sau đó)?\s*(xuất|tải|lưu)\s*(file|phai|tệp)?\s*(word|docx|excel|exel|xlsx).*$/i, '')
    .trim();

  if (cleanedPrompt.length >= 4) {
    return cleanedPrompt.slice(0, 70);
  }

  return 'Tai_lieu_cong_viec';
}

/**
 * Phân loại tự động: Hỏi đáp thường / Văn bản Word / Bảng biểu Excel / Cả hai
 */
export function classifyAITask(userPrompt: string, aiContent: string = ''): AITaskClassification {
  const q = userPrompt.toLowerCase();
  const c = aiContent.toLowerCase();

  const wantsExplicitExcel = /\b(excel|exel|xlsx|trang tính|bảng tính)\b/i.test(q);
  const wantsExplicitWord = /\b(word|docx|doc)\b/i.test(q);
  const wantsExplicitExport = /(xuất|tải|lưu|tạo)\s*(file|phai|tệp|bản)?\s*(word|docx|excel|exel|xlsx)/i.test(q) ||
    /(xuất|tải)\s*(word|excel|exel)/i.test(q);

  const isTableTask =
    wantsExplicitExcel ||
    /(bảng tổng hợp|bảng kê|bảng thu chi|bảng điểm|bảng phân công|bảng theo dõi|lập bảng|tạo bảng|danh sách|dự toán|lịch trực|lịch công tác|thống kê dạng bảng|biểu mẫu số liệu)/i.test(q) ||
    hasMarkdownTable(aiContent);

  const isDocTask =
    wantsExplicitWord ||
    /(soạn|viết|làm|tạo|lập)\s+(văn bản|báo cáo|thông báo|biên bản|giấy mời|thư mời|tờ trình|kế hoạch|nghị quyết|công văn|quyết định|thư ngỏ|đơn|bài phát biểu|diễn văn|bản kiểm điểm|cam kết|hợp đồng)/i.test(q) ||
    /(văn bản|báo cáo|biên bản|thông báo|giấy mời|tờ trình|kế hoạch|nghị quyết|công văn|quyết định|thư ngỏ|bài phát biểu)/i.test(q) ||
    c.includes('cộng hòa xã hội chủ nghĩa việt nam') ||
    c.includes('kính gửi:') ||
    c.includes('người lập') ||
    c.includes('tổ trưởng dân phố');

  let taskType: AITaskExportType = 'qa';
  if (isTableTask && isDocTask) {
    taskType = 'both';
  } else if (isTableTask) {
    taskType = 'excel';
  } else if (isDocTask) {
    taskType = 'word';
  }

  let autoExportFormat: 'word' | 'excel' | null = null;
  if (wantsExplicitExport) {
    if (wantsExplicitExcel && !wantsExplicitWord) autoExportFormat = 'excel';
    else if (wantsExplicitWord && !wantsExplicitExcel) autoExportFormat = 'word';
    else if (wantsExplicitExcel && wantsExplicitWord) autoExportFormat = isTableTask ? 'excel' : 'word';
    else autoExportFormat = taskType === 'excel' ? 'excel' : 'word';
  }

  return {
    taskType,
    suggestedTitle: suggestTaskTitle(userPrompt, aiContent),
    autoExportFormat
  };
}

/**
 * Xuất nội dung bảng biểu / báo cáo AI ra tệp Excel (.xlsx) chuyên nghiệp bằng ExcelJS
 */
export async function exportTextToExcelXlsx(
  rawContent: string,
  docTitle?: string,
  userPrompt?: string
): Promise<boolean> {
  try {
    const displayTitle = (docTitle || suggestTaskTitle(userPrompt || '', rawContent) || 'Bao_cao_AI').trim();
    const safeName = toSafeFileName(displayTitle, 'Bao_cao_AI');
    const tdpName = localStorage.getItem('tdp_name') || 'Quảng Giao';
    const wardName = localStorage.getItem('ward_name') || 'Phường Nam Sầm Sơn';
    const today = new Date();
    const dateSlug = `${String(today.getDate()).padStart(2, '0')}${String(today.getMonth() + 1).padStart(2, '0')}${today.getFullYear()}`;
    const dateDisplay = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Trợ lý AI - Hệ thống Quản lý TDP';
    workbook.created = today;

    const tables = parseMarkdownTables(rawContent);

    if (tables.length > 0) {
      tables.forEach((tbl, idx) => {
        const sheetBase = tbl.title
          ? toSafeFileName(tbl.title, `Bang_${idx + 1}`).slice(0, 28)
          : (tables.length === 1 ? 'Du_lieu' : `Bang_${idx + 1}`);
        const ws = workbook.addWorksheet(sheetBase);
        const colCount = Math.max(tbl.headers.length, 3);
        const lastColLetter = ws.getColumn(colCount).letter;

        // Dòng 1: Tên đơn vị
        ws.mergeCells(`A1:${lastColLetter}1`);
        const orgCell = ws.getCell('A1');
        orgCell.value = `TỔ DÂN PHỐ ${tdpName.toUpperCase()} - ${wardName.toUpperCase()}`;
        orgCell.font = { name: 'Times New Roman', size: 11, bold: true, color: { argb: 'FF1E3A8A' } };
        orgCell.alignment = { horizontal: 'center', vertical: 'middle' };
        ws.getRow(1).height = 22;

        // Dòng 2: Tiêu đề công việc
        ws.mergeCells(`A2:${lastColLetter}2`);
        const titleCell = ws.getCell('A2');
        titleCell.value = (tbl.title || displayTitle).toUpperCase();
        titleCell.font = { name: 'Times New Roman', size: 14, bold: true, color: { argb: 'FF0F172A' } };
        titleCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        ws.getRow(2).height = 28;

        // Dòng 3: Ngày xuất
        ws.mergeCells(`A3:${lastColLetter}3`);
        const subCell = ws.getCell('A3');
        subCell.value = `Ngày lập: ${dateDisplay}  |  Tổng số dòng dữ liệu: ${tbl.rows.length}`;
        subCell.font = { name: 'Times New Roman', size: 10, italic: true, color: { argb: 'FF475569' } };
        subCell.alignment = { horizontal: 'center', vertical: 'middle' };
        ws.getRow(3).height = 20;

        ws.getRow(4).height = 8;

        // Dòng 5: Header bảng
        const headerRow = ws.getRow(5);
        headerRow.values = tbl.headers;
        headerRow.height = 26;
        headerRow.eachCell((cell) => {
          cell.font = { name: 'Times New Roman', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
          cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
          };
        });

        // Dữ liệu từng hàng
        tbl.rows.forEach((rowVals, rIdx) => {
          const excelRow = ws.getRow(6 + rIdx);
          excelRow.values = rowVals.map(val => {
            const cleanNum = val.replace(/[.,\s]/g, '');
            if (/^\d+$/.test(cleanNum) && cleanNum.length <= 12 && !val.startsWith('0')) {
              return Number(cleanNum);
            }
            return val;
          });
          excelRow.height = 22;
          const isZebra = rIdx % 2 === 1;
          excelRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
            cell.font = { name: 'Times New Roman', size: 11, color: { argb: 'FF1E293B' } };
            if (isZebra) {
              cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
            }
            const isNumber = typeof cell.value === 'number';
            const headerLower = (tbl.headers[colNumber - 1] || '').toLowerCase();
            const isStt = headerLower === 'stt' || headerLower === 'tt' || colNumber === 1 && isNumber && (cell.value as number) < 10000;
            cell.alignment = {
              horizontal: isStt ? 'center' : isNumber ? 'right' : 'left',
              vertical: 'middle',
              wrapText: true
            };
            if (isNumber && !isStt) {
              cell.numFmt = '#,##0';
            }
            cell.border = {
              top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
            };
          });
        });

        // Tự động giãn độ rộng cột
        tbl.headers.forEach((h, cIdx) => {
          const col = ws.getColumn(cIdx + 1);
          const maxLen = Math.max(
            h.length + 4,
            ...tbl.rows.map(r => String(r[cIdx] || '').length + 3)
          );
          col.width = Math.min(Math.max(maxLen, 10), 46);
        });
      });
    } else {
      // Không có bảng Markdown → chuyển đổi văn bản/báo cáo/danh sách thành bảng có cấu trúc STT | Mục / Nội dung | Chi tiết
      const ws = workbook.addWorksheet('Noi_dung_bao_cao');
      ws.mergeCells('A1:C1');
      ws.getCell('A1').value = `TỔ DÂN PHỐ ${tdpName.toUpperCase()} - ${wardName.toUpperCase()}`;
      ws.getCell('A1').font = { name: 'Times New Roman', size: 11, bold: true, color: { argb: 'FF1E3A8A' } };
      ws.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(1).height = 22;

      ws.mergeCells('A2:C2');
      ws.getCell('A2').value = displayTitle.toUpperCase();
      ws.getCell('A2').font = { name: 'Times New Roman', size: 14, bold: true, color: { argb: 'FF0F172A' } };
      ws.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      ws.getRow(2).height = 28;

      ws.mergeCells('A3:C3');
      ws.getCell('A3').value = `Ngày xuất: ${dateDisplay}`;
      ws.getCell('A3').font = { name: 'Times New Roman', size: 10, italic: true, color: { argb: 'FF475569' } };
      ws.getCell('A3').alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(3).height = 20;

      const headerRow = ws.getRow(5);
      headerRow.values = ['STT', 'Hạng mục / Tiêu đề', 'Nội dung chi tiết'];
      headerRow.height = 26;
      headerRow.eachCell((cell) => {
        cell.font = { name: 'Times New Roman', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF047857' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
        };
      });

      const cleanLines = rawContent
        .split('\n')
        .map(l => l.replace(/[#*`]/g, '').trim())
        .filter(l => l && l !== '---' && l !== '***' && !/^-{3,}$/.test(l));

      let stt = 1;
      cleanLines.forEach((line, idx) => {
        const colonIdx = line.indexOf(':');
        let label = '';
        let detail = line;
        if (colonIdx > 0 && colonIdx < 45) {
          label = line.slice(0, colonIdx).replace(/^[-•\d.)\s]+/, '').trim();
          detail = line.slice(colonIdx + 1).trim();
        } else {
          label = `Mục ${stt}`;
          detail = line.replace(/^[-•]\s*/, '').trim();
        }

        const r = ws.getRow(6 + idx);
        r.values = [stt++, label, detail];
        r.height = Math.max(22, Math.ceil(detail.length / 65) * 18);
        r.eachCell((cell, colNumber) => {
          cell.font = { name: 'Times New Roman', size: 11, color: { argb: 'FF1E293B' }, bold: colNumber === 2 };
          cell.alignment = {
            horizontal: colNumber === 1 ? 'center' : 'left',
            vertical: 'middle',
            wrapText: true
          };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
            right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
          };
        });
      });

      ws.getColumn(1).width = 8;
      ws.getColumn(2).width = 30;
      ws.getColumn(3).width = 72;
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}_${dateSlug}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  } catch (err) {
    console.error('[Export Excel Error]:', err);
    return false;
  }
}
