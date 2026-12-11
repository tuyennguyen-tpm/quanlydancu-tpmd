import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
  formatVietnameseDateLine,
  getRegimeConfig,
  type AdminDocumentData,
  type WatermarkConfig,
} from './docRegimes';

const NO_BORDER = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
} as const;

const THIN_BORDER = {
  top: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  left: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  right: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
} as const;

const MM_TO_TWIP = 56.6929;

const extractInlineRuns = (node: Node, style: { bold?: boolean; italics?: boolean; underline?: boolean } = {}): TextRun[] => {
  const runs: TextRun[] = [];
  if (node.nodeType === Node.TEXT_NODE) {
    const txt = node.textContent || '';
    if (txt) {
      runs.push(
        new TextRun({
          text: txt,
          font: 'Times New Roman',
          size: 28, // 14pt
          bold: style.bold,
          italics: style.italics,
          underline: style.underline ? {} : undefined,
        })
      );
    }
    return runs;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return runs;

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') {
    runs.push(new TextRun({ text: '', break: 1 }));
    return runs;
  }
  const nextStyle = {
    bold: style.bold || tag === 'b' || tag === 'strong',
    italics: style.italics || tag === 'i' || tag === 'em',
    underline: style.underline || tag === 'u',
  };
  el.childNodes.forEach((child) => {
    runs.push(...extractInlineRuns(child, nextStyle));
  });
  return runs;
};

const htmlToDocxBlocks = (html: string): (Paragraph | Table)[] => {
  const blocks: (Paragraph | Table)[] = [];
  if (typeof window === 'undefined' || !html.trim()) return blocks;

  const container = document.createElement('div');
  container.innerHTML = html;

  const parseAlignment = (el: HTMLElement) => {
    const ta = (el.style?.textAlign || '').toLowerCase();
    if (ta === 'center') return AlignmentType.CENTER;
    if (ta === 'right') return AlignmentType.RIGHT;
    if (ta === 'left') return AlignmentType.LEFT;
    return AlignmentType.JUSTIFIED;
  };

  const processNode = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = (node.textContent || '').trim();
      if (txt) {
        blocks.push(
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 120, line: 276 },
            indent: { firstLine: Math.round(10 * MM_TO_TWIP) },
            children: [new TextRun({ text: txt, font: 'Times New Roman', size: 28 })],
          })
        );
      }
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'table') {
      const trNodes = Array.from(el.querySelectorAll('tr'));
      if (trNodes.length === 0) return;
      const rows = trNodes.map((tr) => {
        const cells = Array.from(tr.children).filter(
          (c) => c.tagName.toLowerCase() === 'td' || c.tagName.toLowerCase() === 'th'
        ) as HTMLElement[];
        return new TableRow({
          children: cells.map((cell) => {
            const isTh = cell.tagName.toLowerCase() === 'th';
            const runs = extractInlineRuns(cell, { bold: isTh });
            return new TableCell({
              borders: THIN_BORDER,
              margins: { top: 80, bottom: 80, left: 100, right: 100 },
              children: [
                new Paragraph({
                  alignment: isTh ? AlignmentType.CENTER : parseAlignment(cell),
                  spacing: { after: 40, line: 240 },
                  children: runs.length > 0 ? runs : [new TextRun({ text: '', font: 'Times New Roman', size: 26 })],
                }),
              ],
            });
          }),
        });
      });
      blocks.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows,
        })
      );
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      Array.from(el.children).forEach((li, idx) => {
        const prefix = tag === 'ol' ? `${idx + 1}. ` : '- ';
        const runs = extractInlineRuns(li);
        blocks.push(
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 100, line: 276 },
            indent: { left: Math.round(10 * MM_TO_TWIP) },
            children: [
              new TextRun({ text: prefix, font: 'Times New Roman', size: 28 }),
              ...runs,
            ],
          })
        );
      });
      return;
    }

    if (tag === 'p' || tag === 'div' || tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'blockquote') {
      // If div wraps child block elements, recurse
      if (
        tag === 'div' &&
        Array.from(el.children).some((c) => ['p', 'div', 'table', 'ul', 'ol'].includes(c.tagName.toLowerCase()))
      ) {
        el.childNodes.forEach(processNode);
        return;
      }
      const alignment = parseAlignment(el);
      const runs = extractInlineRuns(el, { bold: tag === 'h1' || tag === 'h2' || tag === 'h3' });
      if (runs.length === 0) return;
      blocks.push(
        new Paragraph({
          alignment,
          spacing: { after: 120, line: 276 },
          indent: alignment === AlignmentType.JUSTIFIED ? { firstLine: Math.round(10 * MM_TO_TWIP) } : undefined,
          children: runs,
        })
      );
      return;
    }

    el.childNodes.forEach(processNode);
  };

  container.childNodes.forEach(processNode);
  return blocks;
};

export const exportAdminDocToDocx = async (doc: AdminDocumentData): Promise<void> => {
  const cfg = getRegimeConfig(doc.regime);
  const dateLine = formatVietnameseDateLine(doc.location, doc.issueDate);
  const children: (Paragraph | Table)[] = [];

  // 1. HEADER SECTION
  if (cfg.isPersonalPetition) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [new TextRun({ text: cfg.quocHieu, font: 'Times New Roman', size: 26, bold: true })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 },
        children: [new TextRun({ text: cfg.tieuNgu, font: 'Times New Roman', size: 28, bold: true, underline: {} })],
      })
    );
  } else if (cfg.isContract) {
    if (doc.showPartyAHeader && doc.partyA.unitName.trim()) {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 45, type: WidthType.PERCENTAGE },
                  borders: NO_BORDER,
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [new TextRun({ text: doc.partyA.unitName.toUpperCase(), font: 'Times New Roman', size: 24, bold: true })],
                    }),
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { before: 60 },
                      children: [new TextRun({ text: `Số: ${doc.fullDocNumber}`, font: 'Times New Roman', size: 24 })],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 55, type: WidthType.PERCENTAGE },
                  borders: NO_BORDER,
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [new TextRun({ text: cfg.quocHieu, font: 'Times New Roman', size: 24, bold: true })],
                    }),
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [new TextRun({ text: cfg.tieuNgu, font: 'Times New Roman', size: 26, bold: true, underline: {} })],
                    }),
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      spacing: { before: 80 },
                      children: [new TextRun({ text: dateLine, font: 'Times New Roman', size: 26, italics: true })],
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      );
    } else {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [new TextRun({ text: cfg.quocHieu, font: 'Times New Roman', size: 26, bold: true })],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 120 },
          children: [new TextRun({ text: cfg.tieuNgu, font: 'Times New Roman', size: 28, bold: true, underline: {} })],
        }),
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          spacing: { after: 120 },
          children: [new TextRun({ text: dateLine, font: 'Times New Roman', size: 26, italics: true })],
        })
      );
    }
  } else {
    // Standard 2-column official header (NĐ 30 / Đảng / Đoàn / Mặt trận)
    const leftPct = Math.min(70, Math.max(30, doc.headerSplitPercent || 48));
    const rightPct = 100 - leftPct;
    const leftChildren: Paragraph[] = [];
    if (doc.parentAgency.trim()) {
      leftChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 20 },
          children: [new TextRun({ text: doc.parentAgency.toUpperCase(), font: 'Times New Roman', size: 24 })],
        })
      );
    }
    leftChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 20 },
        children: [
          new TextRun({
            text: (doc.issuingAgency || 'TÊN CƠ QUAN').toUpperCase(),
            font: 'Times New Roman',
            size: 24,
            bold: true,
          }),
        ],
      })
    );
    if (cfg.hasStarUnderAgency) {
      leftChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 40 },
          children: [new TextRun({ text: '*', font: 'Times New Roman', size: 24, bold: true })],
        })
      );
    }
    if (doc.fullDocNumber.trim()) {
      leftChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 40 },
          children: [new TextRun({ text: doc.fullDocNumber, font: 'Times New Roman', size: 26 })],
        })
      );
    }

    const rightChildren: Paragraph[] = [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 20 },
        children: [new TextRun({ text: cfg.quocHieu, font: 'Times New Roman', size: 24, bold: true })],
      }),
    ];
    if (cfg.tieuNgu) {
      rightChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 40 },
          children: [new TextRun({ text: cfg.tieuNgu, font: 'Times New Roman', size: 26, bold: true, underline: {} })],
        })
      );
    }
    rightChildren.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 80 },
        children: [new TextRun({ text: dateLine, font: 'Times New Roman', size: 26, italics: true })],
      })
    );

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({ width: { size: leftPct, type: WidthType.PERCENTAGE }, borders: NO_BORDER, children: leftChildren }),
              new TableCell({ width: { size: rightPct, type: WidthType.PERCENTAGE }, borders: NO_BORDER, children: rightChildren }),
            ],
          }),
        ],
      })
    );
  }

  // 2. TITLE & ABSTRACT
  const isOfficialLetter = doc.docType === 'Công văn';
  if (isOfficialLetter && doc.regime !== 'don_ca_nhan') {
    if (doc.abstract.trim()) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.LEFT,
          spacing: { before: 120, after: 160 },
          children: [new TextRun({ text: doc.abstract, font: 'Times New Roman', size: 24 })],
        })
      );
    }
  } else {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 220, after: 60 },
        children: [new TextRun({ text: doc.docType.toUpperCase(), font: 'Times New Roman', size: 28, bold: true })],
      })
    );
    if (doc.abstract.trim()) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 180 },
          children: [new TextRun({ text: doc.abstract, font: 'Times New Roman', size: 28, bold: true })],
        })
      );
    }
  }

  if (cfg.isPersonalPetition && doc.kinhGui.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 160 },
        children: [
          new TextRun({ text: 'Kính gửi: ', font: 'Times New Roman', size: 28, bold: true }),
          new TextRun({ text: doc.kinhGui, font: 'Times New Roman', size: 28, bold: true }),
        ],
      })
    );
  }

  // Contract Party A & Party B block
  if (cfg.isContract) {
    const addParty = (label: string, p: AdminDocumentData['partyA']) => {
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 40 },
          children: [new TextRun({ text: `${label}: ${p.unitName || '........................................'}`, font: 'Times New Roman', size: 28, bold: true })],
        })
      );
      if (p.address) {
        children.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [new TextRun({ text: `Địa chỉ: ${p.address}`, font: 'Times New Roman', size: 28 })],
          })
        );
      }
      if (p.taxCode || p.phone) {
        children.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: `${p.taxCode ? `Mã số thuế: ${p.taxCode}` : ''}${p.taxCode && p.phone ? '   |   ' : ''}${p.phone ? `Điện thoại: ${p.phone}` : ''}`,
                font: 'Times New Roman',
                size: 28,
              }),
            ],
          })
        );
      }
      if (p.representative) {
        children.push(
          new Paragraph({
            spacing: { after: 80 },
            children: [
              new TextRun({
                text: `Đại diện: ${p.representative}${p.position ? ` — Chức vụ: ${p.position}` : ''}`,
                font: 'Times New Roman',
                size: 28,
              }),
            ],
          })
        );
      }
    };
    addParty('BÊN A', doc.partyA);
    addParty('BÊN B', doc.partyB);
  }

  // 3. BODY CONTENT
  children.push(...htmlToDocxBlocks(doc.bodyHtml));

  // 4. FOOTER / SIGNATURES
  if (cfg.isContract) {
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                borders: NO_BORDER,
                children: [
                  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 240 }, children: [new TextRun({ text: 'ĐẠI DIỆN BÊN A', font: 'Times New Roman', size: 28, bold: true })] }),
                  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: '(Ký, ghi rõ họ tên và đóng dấu)', font: 'Times New Roman', size: 24, italics: true })] }),
                  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 900 }, children: [new TextRun({ text: doc.partyA.representative || '', font: 'Times New Roman', size: 28, bold: true })] }),
                ],
              }),
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                borders: NO_BORDER,
                children: [
                  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 240 }, children: [new TextRun({ text: 'ĐẠI DIỆN BÊN B', font: 'Times New Roman', size: 28, bold: true })] }),
                  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: '(Ký, ghi rõ họ tên và đóng dấu)', font: 'Times New Roman', size: 24, italics: true })] }),
                  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 900 }, children: [new TextRun({ text: doc.partyB.representative || '', font: 'Times New Roman', size: 28, bold: true })] }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  } else if (cfg.isPersonalPetition) {
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({ width: { size: 45, type: WidthType.PERCENTAGE }, borders: NO_BORDER, children: [new Paragraph({ children: [] })] }),
              new TableCell({
                width: { size: 55, type: WidthType.PERCENTAGE },
                borders: NO_BORDER,
                children: [
                  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 200 }, children: [new TextRun({ text: dateLine, font: 'Times New Roman', size: 26, italics: true })] }),
                  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60 }, children: [new TextRun({ text: 'NGƯỜI LÀM ĐƠN', font: 'Times New Roman', size: 28, bold: true })] }),
                  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: '(Ký và ghi rõ họ tên)', font: 'Times New Roman', size: 24, italics: true })] }),
                  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 800 }, children: [new TextRun({ text: doc.signerName || '', font: 'Times New Roman', size: 28, bold: true })] }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  } else {
    const cleanRecipients = doc.recipients.map((r) => r.trim()).filter(Boolean);
    const recipientParagraphs: Paragraph[] = [];
    if (cleanRecipients.length > 0) {
      recipientParagraphs.push(
        new Paragraph({
          spacing: { before: 180, after: 40 },
          children: [new TextRun({ text: 'Nơi nhận:', font: 'Times New Roman', size: 24, bold: true, italics: true })],
        })
      );
      cleanRecipients.forEach((rec, i) => {
        const isLast = i === cleanRecipients.length - 1;
        const clean = rec.replace(/[;.\s]+$/, '');
        recipientParagraphs.push(
          new Paragraph({
            spacing: { after: 20 },
            children: [new TextRun({ text: `- ${clean}${isLast ? '.' : ';'}`, font: 'Times New Roman', size: 22 })],
          })
        );
      });
    }

    const signerParagraphs: Paragraph[] = [];
    if (doc.signerAuthority.trim()) {
      signerParagraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 180, after: 20 },
          children: [new TextRun({ text: doc.signerAuthority.toUpperCase(), font: 'Times New Roman', size: 28, bold: true })],
        })
      );
    }
    if (doc.signerTitle.trim()) {
      signerParagraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: doc.signerAuthority.trim() ? 0 : 180, after: 20 },
          children: [new TextRun({ text: doc.signerTitle.toUpperCase(), font: 'Times New Roman', size: 28, bold: true })],
        })
      );
    }
    signerParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 900 },
        children: [new TextRun({ text: doc.signerName || '', font: 'Times New Roman', size: 28, bold: true })],
      })
    );

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 48, type: WidthType.PERCENTAGE },
                borders: NO_BORDER,
                children: recipientParagraphs.length > 0 ? recipientParagraphs : [new Paragraph({ children: [] })],
              }),
              new TableCell({
                width: { size: 52, type: WidthType.PERCENTAGE },
                borders: NO_BORDER,
                children: signerParagraphs,
              }),
            ],
          }),
        ],
      })
    );
  }

  const isLandscape = doc.orientation === 'landscape';
  const wordDoc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              orientation: isLandscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
              width: Math.round((isLandscape ? 297 : 210) * MM_TO_TWIP),
              height: Math.round((isLandscape ? 210 : 297) * MM_TO_TWIP),
            },
            margin: {
              top: Math.round(20 * MM_TO_TWIP),
              bottom: Math.round(20 * MM_TO_TWIP),
              left: Math.round(30 * MM_TO_TWIP),
              right: Math.round(15 * MM_TO_TWIP),
            },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(wordDoc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (doc.title || doc.docType || 'VanBanHanhChinh')
    .replace(/[\\/:*?"<>|]/g, '')
    .trim()
    .slice(0, 60);
  a.href = url;
  a.download = `${safeName}.docx`;
  a.click();
  URL.revokeObjectURL(url);
};

export const printAdminDocPdf = (doc: AdminDocumentData, watermark: WatermarkConfig) => {
  const cfg = getRegimeConfig(doc.regime);
  const dateLine = formatVietnameseDateLine(doc.location, doc.issueDate);
  const isLandscape = doc.orientation === 'landscape';
  const leftPct = Math.min(70, Math.max(30, doc.headerSplitPercent || 48));
  const rightPct = 100 - leftPct;

  const wmHtml = watermark.enabled
    ? `<div style="position:fixed;left:${watermark.posX}%;top:${watermark.posY}%;transform:translate(-50%,-50%) rotate(${watermark.layout === 'horizontal' ? 0 : watermark.rotation}deg);opacity:${watermark.opacity / 100};pointer-events:none;z-index:0;white-space:nowrap;">
        ${
          watermark.mode === 'logo' && watermark.logoUrl
            ? `<img src="${watermark.logoUrl}" style="max-width:260px;max-height:260px;" />`
            : `<span style="font-family:'${watermark.font}',serif;font-size:${watermark.fontSize}pt;color:${watermark.color};font-weight:${watermark.bold ? 'bold' : 'normal'};">${watermark.text}</span>`
        }
      </div>`
    : '';

  const headerHtml = cfg.isPersonalPetition
    ? `<div style="text-align:center;margin-bottom:14pt;">
        <div style="font-size:13pt;font-weight:bold;">${cfg.quocHieu}</div>
        <div style="font-size:14pt;font-weight:bold;text-decoration:underline;text-underline-offset:4px;">${cfg.tieuNgu}</div>
      </div>`
    : cfg.isContract
    ? doc.showPartyAHeader && doc.partyA.unitName
      ? `<table style="width:100%;border-collapse:collapse;margin-bottom:12pt;"><tr>
          <td style="width:45%;text-align:center;vertical-align:top;">
            <div style="font-size:12pt;font-weight:bold;">${doc.partyA.unitName.toUpperCase()}</div>
            <div style="font-size:12pt;margin-top:4pt;">Số: ${doc.fullDocNumber}</div>
          </td>
          <td style="width:55%;text-align:center;vertical-align:top;">
            <div style="font-size:12pt;font-weight:bold;">${cfg.quocHieu}</div>
            <div style="font-size:13pt;font-weight:bold;text-decoration:underline;text-underline-offset:4px;">${cfg.tieuNgu}</div>
            <div style="font-size:13pt;font-style:italic;text-align:right;margin-top:8pt;">${dateLine}</div>
          </td>
        </tr></table>`
      : `<div style="text-align:center;margin-bottom:10pt;">
          <div style="font-size:13pt;font-weight:bold;">${cfg.quocHieu}</div>
          <div style="font-size:14pt;font-weight:bold;text-decoration:underline;text-underline-offset:4px;">${cfg.tieuNgu}</div>
          <div style="font-size:13pt;font-style:italic;text-align:right;margin-top:8pt;">${dateLine}</div>
        </div>`
    : `<table style="width:100%;border-collapse:collapse;margin-bottom:12pt;"><tr>
        <td style="width:${leftPct}%;text-align:center;vertical-align:top;">
          ${doc.parentAgency ? `<div style="font-size:12pt;">${doc.parentAgency.toUpperCase()}</div>` : ''}
          <div style="font-size:12pt;font-weight:bold;">${(doc.issuingAgency || '').toUpperCase()}</div>
          ${cfg.hasStarUnderAgency ? `<div style="font-size:12pt;font-weight:bold;">*</div>` : `<div style="width:38%;border-bottom:1px solid #000;margin:3pt auto;"></div>`}
          <div style="font-size:13pt;margin-top:4pt;">${doc.fullDocNumber}</div>
        </td>
        <td style="width:${rightPct}%;text-align:center;vertical-align:top;">
          <div style="font-size:12pt;font-weight:bold;">${cfg.quocHieu}</div>
          ${cfg.tieuNgu ? `<div style="font-size:13pt;font-weight:bold;">${cfg.tieuNgu}</div><div style="width:52%;border-bottom:1px solid #000;margin:3pt auto;"></div>` : ''}
          <div style="font-size:13pt;font-style:italic;text-align:right;margin-top:8pt;">${dateLine}</div>
        </td>
      </tr></table>`;

  const cleanRecs = doc.recipients.map((r) => r.trim()).filter(Boolean);
  const footerHtml = cfg.isContract
    ? `<table style="width:100%;margin-top:20pt;"><tr>
        <td style="width:50%;text-align:center;vertical-align:top;">
          <div style="font-weight:bold;">ĐẠI DIỆN BÊN A</div>
          <div style="font-size:12pt;font-style:italic;">(Ký, ghi rõ họ tên và đóng dấu)</div>
          <div style="margin-top:60pt;font-weight:bold;">${doc.partyA.representative || ''}</div>
        </td>
        <td style="width:50%;text-align:center;vertical-align:top;">
          <div style="font-weight:bold;">ĐẠI DIỆN BÊN B</div>
          <div style="font-size:12pt;font-style:italic;">(Ký, ghi rõ họ tên và đóng dấu)</div>
          <div style="margin-top:60pt;font-weight:bold;">${doc.partyB.representative || ''}</div>
        </td>
      </tr></table>`
    : cfg.isPersonalPetition
    ? `<table style="width:100%;margin-top:18pt;"><tr>
        <td style="width:45%;"></td>
        <td style="width:55%;text-align:center;">
          <div style="font-style:italic;font-size:13pt;">${dateLine}</div>
          <div style="font-weight:bold;margin-top:4pt;">NGƯỜI LÀM ĐƠN</div>
          <div style="font-size:12pt;font-style:italic;">(Ký và ghi rõ họ tên)</div>
          <div style="margin-top:55pt;font-weight:bold;">${doc.signerName || ''}</div>
        </td>
      </tr></table>`
    : `<table style="width:100%;margin-top:16pt;"><tr>
        <td style="width:48%;vertical-align:top;font-size:11pt;line-height:1.35;">
          ${
            cleanRecs.length > 0
              ? `<div style="font-weight:bold;font-style:italic;font-size:12pt;">Nơi nhận:</div>` +
                cleanRecs
                  .map((r, i) => `<div>- ${r.replace(/[;.\s]+$/, '')}${i === cleanRecs.length - 1 ? '.' : ';'}</div>`)
                  .join('')
              : ''
          }
        </td>
        <td style="width:52%;text-align:center;vertical-align:top;">
          ${doc.signerAuthority ? `<div style="font-weight:bold;">${doc.signerAuthority.toUpperCase()}</div>` : ''}
          ${doc.signerTitle ? `<div style="font-weight:bold;">${doc.signerTitle.toUpperCase()}</div>` : ''}
          <div style="margin-top:62pt;font-weight:bold;">${doc.signerName || ''}</div>
        </td>
      </tr></table>`;

  const w = window.open('', '_blank', 'width=960,height=800');
  if (!w) return;
  w.document.write(`<!DOCTYPE html>
  <html lang="vi">
  <head>
    <meta charset="utf-8" />
    <title>${doc.title || doc.docType}</title>
    <style>
      @page { size: A4 ${isLandscape ? 'landscape' : 'portrait'}; margin: 20mm 15mm 20mm 30mm; }
      body { font-family: 'Times New Roman', Times, serif; font-size: 14pt; line-height: 1.45; color: #000; margin: 0; }
      p { margin: 0 0 6pt 0; text-align: justify; text-indent: 10mm; }
      p[style*="text-align: center"], p[style*="text-align:center"] { text-indent: 0; }
      table { border-collapse: collapse; }
    </style>
  </head>
  <body>
    ${wmHtml}
    <div style="position:relative;z-index:1;">
      ${headerHtml}
      ${
        doc.docType === 'Công văn' && !cfg.isPersonalPetition
          ? doc.abstract ? `<div style="font-size:12pt;margin:8pt 0 12pt 0;">${doc.abstract}</div>` : ''
          : `<div style="text-align:center;margin:14pt 0 10pt 0;">
              <div style="font-size:14pt;font-weight:bold;">${doc.docType.toUpperCase()}</div>
              ${doc.abstract ? `<div style="font-size:14pt;font-weight:bold;margin-top:2pt;">${doc.abstract}</div>` : ''}
            </div>`
      }
      ${cfg.isPersonalPetition && doc.kinhGui ? `<div style="text-align:center;font-weight:bold;margin-bottom:12pt;">Kính gửi: ${doc.kinhGui}</div>` : ''}
      ${
        cfg.isContract
          ? `<div style="margin-bottom:10pt;">
              <div><strong>BÊN A: ${doc.partyA.unitName || '................................'}</strong></div>
              ${doc.partyA.address ? `<div>Địa chỉ: ${doc.partyA.address}</div>` : ''}
              ${doc.partyA.representative ? `<div>Đại diện: ${doc.partyA.representative}${doc.partyA.position ? ` — Chức vụ: ${doc.partyA.position}` : ''}</div>` : ''}
              <div style="margin-top:6pt;"><strong>BÊN B: ${doc.partyB.unitName || '................................'}</strong></div>
              ${doc.partyB.address ? `<div>Địa chỉ: ${doc.partyB.address}</div>` : ''}
              ${doc.partyB.representative ? `<div>Đại diện: ${doc.partyB.representative}${doc.partyB.position ? ` — Chức vụ: ${doc.partyB.position}` : ''}</div>` : ''}
            </div>`
          : ''
      }
      <div>${doc.bodyHtml}</div>
      ${footerHtml}
    </div>
    <script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };</script>
  </body>
  </html>`);
  w.document.close();
};
