import {
  Document,
  Paragraph,
  TextRun,
  AlignmentType,
  Packer,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  convertInchesToTwip
} from 'docx';

/**
 * Xuất nội dung văn bản bất kỳ ra tệp Word (.docx) chuẩn thể thức văn bản hành chính Việt Nam.
 * Tự động căn chỉnh lề (Trái 3cm, Phải 2cm, Trên 2.5cm, Dưới 2cm), font Times New Roman,
 * Giãn dòng 1.5, tiêu đề căn giữa in đậm, chữ ký chuẩn.
 */
export async function exportTextToWordDocx(rawContent: string, docTitle?: string): Promise<boolean> {
  try {
    const title = docTitle || 'Van_ban_hanh_chinh';
    const lines = rawContent.split('\n');
    const children: (Paragraph | Table)[] = [];

    // Helper tách **in đậm** trong dòng thành mảng TextRun chuẩn
    const buildRuns = (text: string, baseBold = false, size = 26): TextRun[] => {
      const parts = text.split(/(\*\*[^*]+\*\*)/g);
      return parts
        .filter(p => p !== '')
        .map(part => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return new TextRun({ text: part.slice(2, -2), font: 'Times New Roman', size, bold: true });
          }
          return new TextRun({ text: part, font: 'Times New Roman', size, bold: baseBold });
        });
    };

    // Header Quốc hiệu Tiêu ngữ nếu văn bản chưa có
    const hasQuocHieu = lines.some(l => l.toUpperCase().includes('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM'));
    if (!hasQuocHieu) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({ text: 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', bold: true, size: 24, font: 'Times New Roman' }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({ text: 'Độc lập - Tự do - Hạnh phúc', bold: true, size: 26, font: 'Times New Roman' }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({ text: '-------------------', bold: true, size: 20, font: 'Times New Roman' }),
          ],
        }),
        new Paragraph({
          children: [new TextRun({ text: '' })],
          spacing: { after: 180 },
        })
      );
    }

    const splitMdRow = (line: string): string[] => {
      let t = line.trim();
      if (t.startsWith('|')) t = t.slice(1);
      if (t.endsWith('|')) t = t.slice(0, -1);
      return t.split('|').map(c => c.replace(/\*\*/g, '').replace(/`/g, '').trim());
    };

    // Xử lý từng dòng nội dung (hỗ trợ cả bảng Markdown -> Word Table)
    let i = 0;
    while (i < lines.length) {
      const trimmed = lines[i].trim();
      if (!trimmed) {
        children.push(new Paragraph({ children: [new TextRun({ text: '' })], spacing: { after: 120 } }));
        i++;
        continue;
      }

      // Phát hiện bảng Markdown
      if (
        i + 1 < lines.length &&
        trimmed.includes('|') &&
        /^\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1].trim())
      ) {
        const headers = splitMdRow(trimmed);
        const bodyRows: string[][] = [];
        i += 2;
        while (i < lines.length) {
          const rLine = lines[i].trim();
          if (!rLine || !rLine.includes('|')) break;
          if (/^\|?[\s:-]+\|[\s|:-]*$/.test(rLine)) { i++; continue; }
          const cells = splitMdRow(rLine);
          while (cells.length < headers.length) cells.push('');
          bodyRows.push(cells.slice(0, headers.length));
          i++;
        }

        const thinBorder = { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' };
        const cellBorders = { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder };

        const tableRows: TableRow[] = [
          new TableRow({
            tableHeader: true,
            children: headers.map(h => new TableCell({
              borders: cellBorders,
              shading: { fill: 'E2E8F0' },
              children: [new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 60, after: 60 },
                children: [new TextRun({ text: h, bold: true, font: 'Times New Roman', size: 22 })]
              })]
            }))
          }),
          ...bodyRows.map(row => new TableRow({
            children: row.map(cellText => new TableCell({
              borders: cellBorders,
              children: [new Paragraph({
                spacing: { before: 40, after: 40 },
                children: [new TextRun({ text: cellText, font: 'Times New Roman', size: 22 })]
              })]
            }))
          }))
        ];

        children.push(new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: tableRows
        }));
        children.push(new Paragraph({ children: [new TextRun({ text: '' })], spacing: { after: 100 } }));
        continue;
      }

      // Xử lý tiêu đề markdown
      if (trimmed.startsWith('# ') || trimmed.startsWith('## ') || trimmed.startsWith('### ')) {
        const hText = trimmed.replace(/^#+\s*/, '').replace(/\*\*/g, '');
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 200, after: 160 },
            children: [
              new TextRun({
                text: hText,
                bold: true,
                size: 28,
                font: 'Times New Roman'
              })
            ]
          })
        );
        i++;
        continue;
      }

      // Gạch ngang phân cách
      if (trimmed === '---' || trimmed === '***') {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: '------------------------', font: 'Times New Roman', color: '888888' })],
            spacing: { before: 120, after: 120 }
          })
        );
        i++;
        continue;
      }

      // Dòng in đậm hoặc danh sách
      const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('* ') || /^\d+\./.test(trimmed);
      const isWholeBold = trimmed.startsWith('**') && trimmed.endsWith('**') && trimmed.indexOf('**', 2) === trimmed.length - 2;
      const cleanText = isWholeBold ? trimmed.slice(2, -2) : trimmed;
      const forceBold = isWholeBold || trimmed.toLowerCase().startsWith('kính gửi') || trimmed.toLowerCase().startsWith('căn cứ');

      children.push(
        new Paragraph({
          alignment: isWholeBold ? AlignmentType.CENTER : AlignmentType.JUSTIFIED,
          indent: isBullet ? { left: convertInchesToTwip(0.3) } : undefined,
          spacing: { line: 360, after: 100 }, // Giãn dòng 1.5
          children: buildRuns(cleanText, forceBold, 26)
        })
      );
      i++;
    }

    // Chữ ký cuối trang nếu chưa có
    const hasSignature = lines.some(l => l.includes('(Ký') || l.includes('Ký, ghi rõ') || l.includes('Người lập') || l.includes('Đại diện') || l.includes('Tổ trưởng') || l.includes('Bí thư'));
    if (!hasSignature) {
      const today = new Date();
      const dateStr = `Ngày ${today.getDate()} tháng ${today.getMonth() + 1} năm ${today.getFullYear()}`;

      children.push(
        new Paragraph({ children: [new TextRun({ text: '' })], spacing: { before: 240 } }),
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [
            new TextRun({ text: dateStr, italics: true, size: 24, font: 'Times New Roman' })
          ]
        }),
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [
            new TextRun({ text: 'NGƯỜI LẬP BIỂU / ĐẠI DIỆN      ', bold: true, size: 26, font: 'Times New Roman' })
          ],
          spacing: { after: 500 }
        }),
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [
            new TextRun({ text: '(Ký, ghi rõ họ tên)      ', italics: true, size: 24, font: 'Times New Roman' })
          ]
        })
      );
    }

    // Tạo document Word
    const doc = new Document({
      sections: [{
        properties: {
          page: {
            margin: {
              top: convertInchesToTwip(0.98),    // 2.5cm
              bottom: convertInchesToTwip(0.79), // 2.0cm
              left: convertInchesToTwip(1.18),   // 3.0cm
              right: convertInchesToTwip(0.79)   // 2.0cm
            }
          }
        },
        children
      }]
    });

    const blob = await Packer.toBlob(doc);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const today = new Date();
    const dateSlug = `${String(today.getDate()).padStart(2, '0')}${String(today.getMonth() + 1).padStart(2, '0')}${today.getFullYear()}`;
    const cleanFileName = title
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'Van_ban_AI';
    a.download = `${cleanFileName}_${dateSlug}.docx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  } catch (err) {
    console.warn('[Docx generation error, fallback to HTML .doc]:', err);
    return exportTextToWordDoc(rawContent, docTitle);
  }
}

/**
 * Fallback xuất Word định dạng .doc qua HTML Blob (tương thích 100% mọi máy, không cần thư viện ngoài)
 */
export function exportTextToWordDoc(content: string, docTitle?: string): boolean {
  try {
    const title = docTitle || 'Van_ban_Kim_Tuyen';
    const lines = content.split('\n');

    const htmlBody = lines.map(line => {
      const trimmed = line.trim();
      if (!trimmed) return '<p style="margin:6pt 0;">&nbsp;</p>';
      if (trimmed.startsWith('# ')) return `<h1 style="text-align:center;font-size:16pt;font-weight:bold;margin:12pt 0;">${trimmed.slice(2)}</h1>`;
      if (trimmed.startsWith('## ')) return `<h2 style="text-align:center;font-size:14pt;font-weight:bold;margin:10pt 0;">${trimmed.slice(3)}</h2>`;
      if (trimmed.startsWith('### ')) return `<h3 style="font-size:13pt;font-weight:bold;margin:8pt 0;">${trimmed.slice(4)}</h3>`;
      if (trimmed === '---') return '<hr style="border:none;border-top:1px solid #999;margin:12pt 0;"/>';
      return `<p style="margin:4pt 0;text-align:justify;line-height:1.5;">${trimmed}</p>`;
    }).join('\n');

    const fullHtml = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8">
<title>${title}</title>
<style>
@page {
  size: A4;
  margin: 2.5cm 2.0cm 2.0cm 3.0cm;
}
body {
  font-family: 'Times New Roman', serif;
  font-size: 13pt;
  line-height: 1.5;
  color: #000;
}
</style>
</head>
<body>
${htmlBody}
</body>
</html>`;

    const blob = new Blob(['\ufeff', fullHtml], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const cleanFileName = title.replace(/[^a-zA-Z0-9_\u00C0-\u024F\u1EA0-\u1EF9]/g, '_');
    a.download = `${cleanFileName}_${Date.now()}.doc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  } catch (err) {
    console.error('[Export Word Error]:', err);
    return false;
  }
}
