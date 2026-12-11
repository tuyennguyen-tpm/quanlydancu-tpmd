import React, { useRef, useState } from 'react';
import {
  formatVietnameseDateLine,
  getRegimeConfig,
  type AdminDocumentData,
  type WatermarkConfig,
} from './docRegimes';

interface AdminDocPreviewProps {
  doc: AdminDocumentData;
  watermark: WatermarkConfig;
}

export const AdminDocPreview: React.FC<AdminDocPreviewProps> = ({ doc, watermark }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState<number>(85);

  const cfg = getRegimeConfig(doc.regime);
  const dateLine = formatVietnameseDateLine(doc.location, doc.issueDate);
  const isLandscape = doc.orientation === 'landscape';
  const paperWidthPx = isLandscape ? 1122 : 794; // 297mm / 210mm at 96dpi
  const paperMinHeightPx = isLandscape ? 794 : 1122;
  const leftPct = Math.min(70, Math.max(30, doc.headerSplitPercent || 48));
  const rightPct = 100 - leftPct;
  const cleanRecs = doc.recipients.map((r) => r.trim()).filter(Boolean);

  const fitWidth = () => {
    const cw = containerRef.current?.clientWidth || 820;
    const next = Math.max(40, Math.min(140, Math.floor(((cw - 48) / paperWidthPx) * 100)));
    setZoom(next);
  };

  const fitPage = () => {
    const cw = containerRef.current?.clientWidth || 820;
    const ch = containerRef.current?.clientHeight || 720;
    const zW = ((cw - 48) / paperWidthPx) * 100;
    const zH = ((ch - 88) / paperMinHeightPx) * 100;
    setZoom(Math.max(35, Math.min(130, Math.floor(Math.min(zW, zH)))));
  };

  const renderWatermarkOverlay = () => {
    if (!watermark.enabled) return null;
    const angle = watermark.layout === 'horizontal' ? 0 : watermark.rotation;
    const opacity = Math.max(0, Math.min(100, watermark.opacity)) / 100;

    if (watermark.layout === 'repeat') {
      return (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            overflow: 'hidden',
            pointerEvents: 'none',
            zIndex: 0,
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gridTemplateRows: 'repeat(4, 1fr)',
            alignItems: 'center',
            justifyItems: 'center',
            opacity,
          }}
        >
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} style={{ transform: `rotate(${angle}deg)`, whiteSpace: 'nowrap' }}>
              {watermark.mode === 'logo' && watermark.logoUrl ? (
                <img src={watermark.logoUrl} alt="WM" style={{ maxWidth: '110px', maxHeight: '110px' }} />
              ) : (
                <span
                  style={{
                    fontFamily: `'${watermark.font}', serif`,
                    fontSize: `${Math.max(16, Math.round(watermark.fontSize * 0.45))}pt`,
                    color: watermark.color,
                    fontWeight: watermark.bold ? 700 : 400,
                  }}
                >
                  {watermark.text}
                </span>
              )}
            </div>
          ))}
        </div>
      );
    }

    return (
      <div
        style={{
          position: 'absolute',
          left: `${watermark.posX}%`,
          top: `${watermark.posY}%`,
          transform: `translate(-50%, -50%) rotate(${angle}deg)`,
          opacity,
          pointerEvents: 'none',
          zIndex: 0,
          whiteSpace: 'nowrap',
        }}
      >
        {watermark.mode === 'logo' && watermark.logoUrl ? (
          <img src={watermark.logoUrl} alt="Watermark" style={{ maxWidth: '280px', maxHeight: '280px' }} />
        ) : (
          <span
            style={{
              fontFamily: `'${watermark.font}', serif`,
              fontSize: `${watermark.fontSize}pt`,
              color: watermark.color,
              fontWeight: watermark.bold ? 700 : 400,
            }}
          >
            {watermark.text}
          </span>
        )}
      </div>
    );
  };

  return (
    <div
      ref={containerRef}
      style={{
        flex: 1,
        background: '#e5e7eb',
        position: 'relative',
        overflow: 'auto',
        padding: '24px 20px 80px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
      }}
    >
      {/* Scaled A4 Sheet */}
      <div
        style={{
          width: `${Math.round((paperWidthPx * zoom) / 100)}px`,
          minHeight: `${Math.round((paperMinHeightPx * zoom) / 100)}px`,
          position: 'relative',
          flexShrink: 0,
        }}
      >
        <div
          className="nd30-paper"
          style={{
            width: `${paperWidthPx}px`,
            minHeight: `${paperMinHeightPx}px`,
            transform: `scale(${zoom / 100})`,
            transformOrigin: 'top left',
            background: '#ffffff',
            boxShadow: '0 10px 30px rgba(15, 23, 42, 0.16), 0 1px 3px rgba(15, 23, 42, 0.08)',
            padding: '75px 57px 75px 113px', // NĐ 30: top 20mm, right 15mm, bottom 20mm, left 30mm
            boxSizing: 'border-box',
            fontFamily: "'Times New Roman', Times, serif",
            fontSize: '14pt',
            lineHeight: 1.45,
            color: '#000000',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {renderWatermarkOverlay()}

          <div style={{ position: 'relative', zIndex: 1 }}>
            {/* HEADER */}
            {cfg.isPersonalPetition ? (
              <div style={{ textAlign: 'center', marginBottom: '18px' }}>
                <div style={{ fontSize: '13pt', fontWeight: 700 }}>{cfg.quocHieu}</div>
                <div style={{ fontSize: '14pt', fontWeight: 700 }}>{cfg.tieuNgu}</div>
                <div style={{ width: '170px', borderBottom: '1.5px solid #000', margin: '3px auto 0' }} />
              </div>
            ) : cfg.isContract ? (
              doc.showPartyAHeader && doc.partyA.unitName ? (
                <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '14px' }}>
                  <tbody>
                    <tr>
                      <td style={{ width: '45%', textAlign: 'center', verticalAlign: 'top' }}>
                        <div style={{ fontSize: '12pt', fontWeight: 700 }}>{doc.partyA.unitName.toUpperCase()}</div>
                        <div style={{ width: '40%', borderBottom: '1px solid #000', margin: '3px auto' }} />
                        <div style={{ fontSize: '12pt', marginTop: '4px' }}>Số: {doc.fullDocNumber}</div>
                      </td>
                      <td style={{ width: '55%', textAlign: 'center', verticalAlign: 'top' }}>
                        <div style={{ fontSize: '12pt', fontWeight: 700 }}>{cfg.quocHieu}</div>
                        <div style={{ fontSize: '13pt', fontWeight: 700 }}>{cfg.tieuNgu}</div>
                        <div style={{ width: '52%', borderBottom: '1px solid #000', margin: '3px auto' }} />
                        <div style={{ fontSize: '13pt', fontStyle: 'italic', textAlign: 'right', marginTop: '8px' }}>
                          {dateLine}
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              ) : (
                <div style={{ textAlign: 'center', marginBottom: '14px' }}>
                  <div style={{ fontSize: '13pt', fontWeight: 700 }}>{cfg.quocHieu}</div>
                  <div style={{ fontSize: '14pt', fontWeight: 700 }}>{cfg.tieuNgu}</div>
                  <div style={{ width: '170px', borderBottom: '1.5px solid #000', margin: '3px auto' }} />
                  <div style={{ fontSize: '13pt', fontStyle: 'italic', textAlign: 'right', marginTop: '8px' }}>
                    {dateLine}
                  </div>
                </div>
              )
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '14px' }}>
                <tbody>
                  <tr>
                    <td style={{ width: `${leftPct}%`, textAlign: 'center', verticalAlign: 'top', paddingRight: '8px' }}>
                      {doc.parentAgency && <div style={{ fontSize: '12pt' }}>{doc.parentAgency.toUpperCase()}</div>}
                      <div style={{ fontSize: '12pt', fontWeight: 700 }}>
                        {(doc.issuingAgency || 'TÊN CƠ QUAN BAN HÀNH').toUpperCase()}
                      </div>
                      {cfg.hasStarUnderAgency ? (
                        <div style={{ fontSize: '13pt', fontWeight: 700, lineHeight: 1.1 }}>*</div>
                      ) : (
                        <div style={{ width: '38%', borderBottom: '1px solid #000', margin: '3px auto' }} />
                      )}
                      {doc.fullDocNumber && (
                        <div style={{ fontSize: '13pt', marginTop: '4px' }}>{doc.fullDocNumber}</div>
                      )}
                    </td>
                    <td style={{ width: `${rightPct}%`, textAlign: 'center', verticalAlign: 'top', paddingLeft: '8px' }}>
                      <div style={{ fontSize: '12pt', fontWeight: 700 }}>{cfg.quocHieu}</div>
                      {cfg.tieuNgu && (
                        <>
                          <div style={{ fontSize: '13pt', fontWeight: 700 }}>{cfg.tieuNgu}</div>
                          <div style={{ width: '54%', borderBottom: '1px solid #000', margin: '3px auto' }} />
                        </>
                      )}
                      <div style={{ fontSize: '13pt', fontStyle: 'italic', textAlign: 'right', marginTop: '8px' }}>
                        {dateLine}
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            )}

            {/* TITLE & ABSTRACT */}
            {doc.docType === 'Công văn' && !cfg.isPersonalPetition ? (
              doc.abstract && (
                <div style={{ fontSize: '12pt', marginBottom: '14px', maxWidth: '55%' }}>
                  {doc.abstract}
                </div>
              )
            ) : (
              <div style={{ textAlign: 'center', margin: '18px 0 12px' }}>
                <div style={{ fontSize: '14pt', fontWeight: 700 }}>{doc.docType.toUpperCase()}</div>
                {doc.abstract && (
                  <div style={{ fontSize: '14pt', fontWeight: 700, marginTop: '2px' }}>{doc.abstract}</div>
                )}
                {!cfg.isContract && !cfg.isPersonalPetition && (
                  <div style={{ width: '160px', borderBottom: '1px solid #000', margin: '6px auto 0' }} />
                )}
              </div>
            )}

            {/* KÍNH GỬI (for Personal Petition) */}
            {cfg.isPersonalPetition && doc.kinhGui && (
              <div style={{ textAlign: 'center', fontWeight: 700, marginBottom: '14px' }}>
                Kính gửi: {doc.kinhGui}
              </div>
            )}

            {/* CONTRACT PARTY A / B */}
            {cfg.isContract && (
              <div style={{ marginBottom: '12px', fontSize: '13.5pt' }}>
                <div style={{ fontWeight: 700 }}>
                  BÊN A: {doc.partyA.unitName || '......................................................'}
                </div>
                {doc.partyA.address && <div>Địa chỉ: {doc.partyA.address}</div>}
                {(doc.partyA.taxCode || doc.partyA.phone) && (
                  <div>
                    {doc.partyA.taxCode ? `Mã số thuế: ${doc.partyA.taxCode}` : ''}
                    {doc.partyA.taxCode && doc.partyA.phone ? ' — ' : ''}
                    {doc.partyA.phone ? `Điện thoại: ${doc.partyA.phone}` : ''}
                  </div>
                )}
                {doc.partyA.representative && (
                  <div>
                    Đại diện: <strong>{doc.partyA.representative}</strong>
                    {doc.partyA.position ? ` — Chức vụ: ${doc.partyA.position}` : ''}
                  </div>
                )}

                <div style={{ fontWeight: 700, marginTop: '8px' }}>
                  BÊN B: {doc.partyB.unitName || '......................................................'}
                </div>
                {doc.partyB.address && <div>Địa chỉ: {doc.partyB.address}</div>}
                {(doc.partyB.taxCode || doc.partyB.phone) && (
                  <div>
                    {doc.partyB.taxCode ? `Mã số thuế: ${doc.partyB.taxCode}` : ''}
                    {doc.partyB.taxCode && doc.partyB.phone ? ' — ' : ''}
                    {doc.partyB.phone ? `Điện thoại: ${doc.partyB.phone}` : ''}
                  </div>
                )}
                {doc.partyB.representative && (
                  <div>
                    Đại diện: <strong>{doc.partyB.representative}</strong>
                    {doc.partyB.position ? ` — Chức vụ: ${doc.partyB.position}` : ''}
                  </div>
                )}
              </div>
            )}

            {/* BODY HTML */}
            <div
              className="nd30-body-preview"
              dangerouslySetInnerHTML={{ __html: doc.bodyHtml }}
            />

            {/* FOOTER & SIGNATURES */}
            {cfg.isContract ? (
              <table style={{ width: '100%', marginTop: '24px', borderCollapse: 'collapse' }}>
                <tbody>
                  <tr>
                    <td style={{ width: '50%', textAlign: 'center', verticalAlign: 'top' }}>
                      <div style={{ fontWeight: 700 }}>ĐẠI DIỆN BÊN A</div>
                      <div style={{ fontSize: '12pt', fontStyle: 'italic' }}>(Ký, ghi rõ họ tên và đóng dấu)</div>
                      <div style={{ marginTop: '68px', fontWeight: 700 }}>{doc.partyA.representative}</div>
                    </td>
                    <td style={{ width: '50%', textAlign: 'center', verticalAlign: 'top' }}>
                      <div style={{ fontWeight: 700 }}>ĐẠI DIỆN BÊN B</div>
                      <div style={{ fontSize: '12pt', fontStyle: 'italic' }}>(Ký, ghi rõ họ tên và đóng dấu)</div>
                      <div style={{ marginTop: '68px', fontWeight: 700 }}>{doc.partyB.representative}</div>
                    </td>
                  </tr>
                </tbody>
              </table>
            ) : cfg.isPersonalPetition ? (
              <table style={{ width: '100%', marginTop: '22px', borderCollapse: 'collapse' }}>
                <tbody>
                  <tr>
                    <td style={{ width: '45%' }} />
                    <td style={{ width: '55%', textAlign: 'center', verticalAlign: 'top' }}>
                      <div style={{ fontStyle: 'italic', fontSize: '13pt' }}>{dateLine}</div>
                      <div style={{ fontWeight: 700, marginTop: '4px' }}>NGƯỜI LÀM ĐƠN</div>
                      <div style={{ fontSize: '12pt', fontStyle: 'italic' }}>(Ký và ghi rõ họ tên)</div>
                      <div style={{ marginTop: '62px', fontWeight: 700 }}>{doc.signerName}</div>
                    </td>
                  </tr>
                </tbody>
              </table>
            ) : (
              <table style={{ width: '100%', marginTop: '22px', borderCollapse: 'collapse' }}>
                <tbody>
                  <tr>
                    <td style={{ width: '48%', verticalAlign: 'top', fontSize: '11pt', lineHeight: 1.35 }}>
                      {cleanRecs.length > 0 && (
                        <>
                          <div style={{ fontWeight: 700, fontStyle: 'italic', fontSize: '12pt' }}>Nơi nhận:</div>
                          {cleanRecs.map((rec, idx) => (
                            <div key={idx}>
                              - {rec.replace(/[;.\s]+$/, '')}
                              {idx === cleanRecs.length - 1 ? '.' : ';'}
                            </div>
                          ))}
                        </>
                      )}
                    </td>
                    <td style={{ width: '52%', textAlign: 'center', verticalAlign: 'top' }}>
                      {doc.signerAuthority && (
                        <div style={{ fontWeight: 700 }}>{doc.signerAuthority.toUpperCase()}</div>
                      )}
                      {doc.signerTitle && (
                        <div style={{ fontWeight: 700 }}>{doc.signerTitle.toUpperCase()}</div>
                      )}
                      <div style={{ marginTop: '72px', fontWeight: 700 }}>{doc.signerName}</div>
                    </td>
                  </tr>
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* Floating Bottom Zoom Pill */}
      <div
        style={{
          position: 'sticky',
          bottom: '12px',
          marginTop: '18px',
          background: 'rgba(15, 23, 42, 0.9)',
          color: '#ffffff',
          borderRadius: '999px',
          padding: '6px 14px',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          fontSize: '0.78rem',
          fontWeight: 600,
          boxShadow: '0 8px 24px rgba(15, 23, 42, 0.3)',
          zIndex: 20,
        }}
      >
        <span style={{ color: '#cbd5e1' }}>Bản xem trước</span>
        <span style={{ opacity: 0.3 }}>|</span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(40, z - 10))}
          style={{ background: 'rgba(255,255,255,0.14)', border: 'none', color: '#fff', width: '24px', height: '24px', borderRadius: '6px', cursor: 'pointer', fontWeight: 800 }}
          title="Thu nhỏ"
        >
          −
        </button>
        <span style={{ minWidth: '40px', textAlign: 'center' }}>{zoom}%</span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(150, z + 10))}
          style={{ background: 'rgba(255,255,255,0.14)', border: 'none', color: '#fff', width: '24px', height: '24px', borderRadius: '6px', cursor: 'pointer', fontWeight: 800 }}
          title="Phóng to"
        >
          +
        </button>
        <span style={{ opacity: 0.3 }}>|</span>
        <button
          type="button"
          onClick={fitPage}
          style={{ background: 'transparent', border: 'none', color: '#e2e8f0', cursor: 'pointer', fontSize: '0.76rem', fontWeight: 600 }}
        >
          Vừa trang
        </button>
        <button
          type="button"
          onClick={fitWidth}
          style={{ background: 'transparent', border: 'none', color: '#e2e8f0', cursor: 'pointer', fontSize: '0.76rem', fontWeight: 600 }}
        >
          Vừa chiều rộng
        </button>
      </div>

      <style>{`
        .nd30-body-preview p {
          margin: 0 0 8px 0;
          text-align: justify;
          text-indent: 38px;
        }
        .nd30-body-preview p[style*="text-align: center"],
        .nd30-body-preview p[style*="text-align:center"] {
          text-indent: 0;
        }
        .nd30-body-preview table {
          width: 100%;
          border-collapse: collapse;
          margin: 8px 0;
          font-size: 12.5pt;
        }
        .nd30-body-preview th, .nd30-body-preview td {
          border: 1px solid #000;
          padding: 4px 6px;
        }
      `}</style>
    </div>
  );
};
