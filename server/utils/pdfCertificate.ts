import fs from 'fs';
import path from 'path';
import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from 'pdf-lib';
import QRCode from 'qrcode';

export interface CertificatePdfMeasurementRow {
  function_name?: string | null;
  parameter_name: string;
  unit: string;
  direction?: string | null;
  nominal_value: string | null;
  reference_value: string | null;
  indicated_value: string | null;
  as_found_indicated?: string | null;
  as_left_indicated?: string | null;
  error_as_found?: number | null;
  correction_as_found?: number | null;
  error_as_left?: number | null;
  lower_limit?: number | null;
  upper_limit?: number | null;
  pass_fail_as_found?: string | null;
  pass_fail_as_left?: string | null;
  expanded_uncertainty?: number | null;
  notes: string | null;
}

export interface CertificatePdfStandardRow {
  name: string;
  asset_tag?: string | null;
  serial_number?: string | null;
  certificate_number?: string | null;
  traceability_source?: string | null;
  next_due_date?: string | null;
}

export interface CertificatePdfUncertaintyRow {
  source_name: string;
  uncertainty_type: string;
  distribution: string;
  half_width_value: number;
  divisor: number;
  sensitivity_coeff: number;
  standard_uncertainty: number | null;
  percent_contribution?: number | null;
}

export interface CertificatePdfLayout {
  showLogo?: boolean;
  showEnvironmental?: boolean;
  showReferenceStandards?: boolean;
  showAsFound?: boolean;
  showAsLeft?: boolean;
  showUncertainty?: boolean;
  showUncertaintyBudget?: boolean;
  showSignatures?: boolean;
  showQrVerification?: boolean;
  headerTitle?: string;
  headerSubtitle?: string;
  uncertaintyStatement?: string;
  disclaimer?: string;
}

export interface CertificatePdfInput {
  documentReference: string;
  revisionNumber?: number;
  revisionReason?: string | null;
  workOrderReference: string;
  companyName?: string;
  labDivision?: string;
  labAddress?: string;
  labContact?: string;
  customerName: string;
  customerAddress?: string | null;
  customerContact?: string | null;
  instrumentName: string;
  assetTag: string;
  serialNumber: string;
  manufacturer: string;
  model: string;
  measurementRange?: string | null;
  accuracyClass?: string | null;
  resolution?: string | null;
  location?: string | null;
  procedureReference?: string | null;
  calibrationDate?: string | null;
  dueDate?: string | null;
  issuedAtIso: string;
  technicianName?: string | null;
  qaReviewerName: string;
  authorizedSignatoryName?: string | null;
  authorizedSignatoryTitle?: string | null;
  environmental?: {
    tempC?: number | null;
    rhPct?: number | null;
    pressureHpa?: number | null;
    notes?: string | null;
  };
  asFoundSummary?: string | null;
  asLeftSummary?: string | null;
  adjustmentPerformed?: boolean;
  adjustmentNotes?: string | null;
  referenceStandards?: CertificatePdfStandardRow[];
  measurements: CertificatePdfMeasurementRow[];
  uncertaintyBudget?: CertificatePdfUncertaintyRow[];
  combinedUncertainty?: number | null;
  expandedUncertainty?: number | null;
  coverageFactorK?: number | null;
  effectiveDof?: number | null;
  uncertaintyUnit?: string | null;
  verificationUrl: string;
  layout?: CertificatePdfLayout;
}

const NAVY = rgb(0.043, 0.169, 0.282); // #0B2B48
const RED = rgb(0.851, 0.125, 0.078); // #D92014
const TAUPE = rgb(0.459, 0.431, 0.384); // #756E62
const SLATE = rgb(0.28, 0.33, 0.39);
const BORDER = rgb(0.84, 0.86, 0.89);
const SURFACE = rgb(0.957, 0.965, 0.973);
const PASS_GREEN = rgb(0.04, 0.47, 0.30);
const FAIL_RED = rgb(0.75, 0.10, 0.08);
const MARGINAL_AMBER = rgb(0.68, 0.41, 0.02);

function safeText(value: unknown, fallback = '—'): string {
  if (value === null || value === undefined) return fallback;
  const str = String(value).replace(/[^\x20-\x7E]/g, ' ').trim();
  return str || fallback;
}

function fmtNum(value: number | null | undefined, maxDecimals = 4): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const rounded = Math.round(value * 10 ** maxDecimals) / 10 ** maxDecimals;
  return String(rounded);
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = safeText(text, '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function statusColor(status: string | null | undefined) {
  if (status === 'pass') return PASS_GREEN;
  if (status === 'fail') return FAIL_RED;
  if (status === 'marginal') return MARGINAL_AMBER;
  return TAUPE;
}

function statusLabel(status: string | null | undefined): string {
  if (!status || status === 'unrated') return 'UNRATED';
  return status.toUpperCase();
}

/**
 * Generates an enterprise multi-page A4 calibration certificate PDF using real
 * database records and embedded SHA-256 QR verification token.
 * Zero invented compliance claims, tolerances, or fabricated readings.
 */
export async function generateCertificatePdf(input: CertificatePdfInput): Promise<Uint8Array> {
  const layout: Required<CertificatePdfLayout> = {
    showLogo: input.layout?.showLogo ?? true,
    showEnvironmental: input.layout?.showEnvironmental ?? true,
    showReferenceStandards: input.layout?.showReferenceStandards ?? true,
    showAsFound: input.layout?.showAsFound ?? true,
    showAsLeft: input.layout?.showAsLeft ?? true,
    showUncertainty: input.layout?.showUncertainty ?? true,
    showUncertaintyBudget: input.layout?.showUncertaintyBudget ?? true,
    showSignatures: input.layout?.showSignatures ?? true,
    showQrVerification: input.layout?.showQrVerification ?? true,
    headerTitle: input.layout?.headerTitle || input.companyName || 'Dorar Tammam Contracting EST',
    headerSubtitle:
      input.layout?.headerSubtitle || input.labDivision || 'Calibration Laboratory',
    uncertaintyStatement:
      input.layout?.uncertaintyStatement ||
      'Reported expanded uncertainty is computed from user-entered Type A and Type B standard uncertainty components multiplied by the stated coverage factor k.',
    disclaimer:
      input.layout?.disclaimer ||
      'Results relate only to the items calibrated under the recorded environmental conditions. Conformity declarations apply strictly to tolerance limits explicitly recorded on this certificate.',
  };

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`Calibration Certificate ${safeText(input.documentReference)}`);
  pdfDoc.setAuthor(safeText(layout.headerTitle));
  pdfDoc.setSubject(`Calibration Record for ${safeText(input.instrumentName)}`);

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const marginX = 36;
  const contentWidth = pageWidth - marginX * 2;
  const footerReserve = 42;

  // Attempt to embed company logo if present
  let logoImage: Awaited<ReturnType<typeof pdfDoc.embedJpg>> | null = null;
  if (layout.showLogo) {
    const logoPath = path.resolve(
      process.cwd(),
      'public/assets/aistudio/WhatsApp_Image_2026-12-23_at_11.03.12_AM_6b5482de.jpeg'
    );
    if (fs.existsSync(logoPath)) {
      try {
        logoImage = await pdfDoc.embedJpg(fs.readFileSync(logoPath));
      } catch {
        logoImage = null;
      }
    }
  }

  const qrImage = layout.showQrVerification
    ? await (async () => {
        const qrDataUrl = await QRCode.toDataURL(input.verificationUrl, {
          margin: 1,
          width: 180,
          color: { dark: '#0B2B48', light: '#FFFFFF' },
        });
        const qrBytes = Buffer.from(qrDataUrl.split(',')[1], 'base64');
        return pdfDoc.embedPng(qrBytes);
      })()
    : null;

  const pages: PDFPage[] = [];

  const drawRunningHeader = (page: PDFPage, isFirstPage: boolean) => {
    const bandHeight = isFirstPage ? 78 : 50;
    page.drawRectangle({ x: 0, y: pageHeight - bandHeight, width: pageWidth, height: bandHeight, color: NAVY });
    page.drawRectangle({ x: 0, y: pageHeight - bandHeight - 3, width: pageWidth, height: 3, color: RED });

    let textX = marginX;
    if (logoImage && isFirstPage) {
      page.drawRectangle({ x: marginX, y: pageHeight - 64, width: 108, height: 48, color: rgb(1, 1, 1) });
      const dims = logoImage.scaleToFit(100, 42);
      page.drawImage(logoImage, {
        x: marginX + (108 - dims.width) / 2,
        y: pageHeight - 64 + (48 - dims.height) / 2,
        width: dims.width,
        height: dims.height,
      });
      textX = marginX + 120;
    }

    page.drawText(safeText(layout.headerTitle).toUpperCase().slice(0, 46), {
      x: textX,
      y: pageHeight - (isFirstPage ? 31 : 22),
      size: isFirstPage ? 13 : 10,
      font: fontBold,
      color: rgb(1, 1, 1),
    });

    page.drawText(safeText(layout.headerSubtitle).slice(0, 62), {
      x: textX,
      y: pageHeight - (isFirstPage ? 46 : 36),
      size: isFirstPage ? 9 : 8,
      font: fontRegular,
      color: rgb(0.84, 0.87, 0.91),
    });

    if (isFirstPage) {
      const addressLine = [input.labAddress || 'Riyadh, Saudi Arabia', input.labContact]
        .filter(Boolean)
        .join('  |  ');
      page.drawText(safeText(addressLine).slice(0, 74), {
        x: textX,
        y: pageHeight - 60,
        size: 7.5,
        font: fontRegular,
        color: rgb(0.72, 0.78, 0.84),
      });
    }

    // Right badge
    const rev = Number(input.revisionNumber ?? 1);
    const certLabel = `CERT: ${safeText(input.documentReference).slice(0, 22)}`;
    const certWidth = fontBold.widthOfTextAtSize(certLabel, 8.5);
    page.drawText(certLabel, {
      x: pageWidth - marginX - certWidth,
      y: pageHeight - (isFirstPage ? 28 : 22),
      size: 8.5,
      font: fontBold,
      color: rgb(1, 1, 1),
    });
    const revLabel = `REV ${rev}`;
    const revWidth = fontBold.widthOfTextAtSize(revLabel, 7.5);
    page.drawText(revLabel, {
      x: pageWidth - marginX - revWidth,
      y: pageHeight - (isFirstPage ? 42 : 35),
      size: 7.5,
      font: fontBold,
      color: rgb(0.98, 0.76, 0.74),
    });
  };

  const addPage = (isFirst = false): { page: PDFPage; y: number } => {
    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    pages.push(page);
    drawRunningHeader(page, isFirst);
    return { page, y: pageHeight - (isFirst ? 98 : 68) };
  };

  const drawSectionTitle = (page: PDFPage, y: number, title: string): number => {
    page.drawRectangle({ x: marginX, y: y - 14, width: 3, height: 12, color: RED });
    page.drawText(title, {
      x: marginX + 9,
      y: y - 11,
      size: 9,
      font: fontBold,
      color: NAVY,
    });
    page.drawLine({
      start: { x: marginX, y: y - 18 },
      end: { x: pageWidth - marginX, y: y - 18 },
      thickness: 0.75,
      color: BORDER,
    });
    return y - 26;
  };

  const drawFieldGrid = (
    page: PDFPage,
    startY: number,
    fields: Array<[string, string]>,
    cols = 2
  ): number => {
    const colWidth = contentWidth / cols;
    const rowHeight = 25;
    let y = startY;
    for (let i = 0; i < fields.length; i += cols) {
      for (let c = 0; c < cols; c++) {
        const entry = fields[i + c];
        if (!entry) continue;
        const x = marginX + c * colWidth;
        page.drawText(safeText(entry[0]).toUpperCase(), {
          x: x + 2,
          y,
          size: 6.5,
          font: fontBold,
          color: TAUPE,
        });
        page.drawText(safeText(entry[1]).slice(0, cols === 2 ? 44 : 28), {
          x: x + 2,
          y: y - 10,
          size: 8.5,
          font: fontRegular,
          color: NAVY,
        });
      }
      y -= rowHeight;
    }
    return y;
  };

  // ==================== PAGE 1: SUMMARY & METADATA ====================
  let { page, y } = addPage(true);

  const issuedDate = safeText(input.issuedAtIso).slice(0, 10);
  const calDate = input.calibrationDate ? safeText(input.calibrationDate).slice(0, 10) : issuedDate;
  const dueDate = input.dueDate ? safeText(input.dueDate).slice(0, 10) : '—';

  // Top key metadata bar
  page.drawRectangle({
    x: marginX,
    y: y - 36,
    width: contentWidth,
    height: 36,
    color: SURFACE,
    borderColor: BORDER,
    borderWidth: 0.75,
  });
  const topMeta: Array<[string, string, number]> = [
    ['CERTIFICATE NO.', safeText(input.documentReference), marginX + 10],
    ['REVISION', `Rev ${Number(input.revisionNumber ?? 1)}`, marginX + 145],
    ['WORK ORDER', safeText(input.workOrderReference), marginX + 205],
    ['CAL DATE', calDate, marginX + 320],
    ['NEXT DUE', dueDate, marginX + 392],
    ['ISSUED', issuedDate, marginX + 462],
  ];
  for (const [k, v, mx] of topMeta) {
    page.drawText(k, { x: mx, y: y - 13, size: 6.2, font: fontBold, color: TAUPE });
    page.drawText(safeText(v).slice(0, 20), { x: mx, y: y - 26, size: 8.2, font: fontBold, color: NAVY });
  }
  y -= 48;

  if (input.revisionReason) {
    page.drawText(`Revision Note: ${safeText(input.revisionReason).slice(0, 100)}`, {
      x: marginX,
      y,
      size: 7.5,
      font: fontRegular,
      color: FAIL_RED,
    });
    y -= 14;
  }

  // Title banner
  page.drawText('CALIBRATION CERTIFICATE', {
    x: marginX,
    y: y - 10,
    size: 13.5,
    font: fontBold,
    color: NAVY,
  });
  const afText = `As-Found: ${statusLabel(input.asFoundSummary)}`;
  const alText = `As-Left: ${statusLabel(input.asLeftSummary)}`;
  page.drawText(afText, {
    x: pageWidth - marginX - 185,
    y: y - 9,
    size: 8,
    font: fontBold,
    color: statusColor(input.asFoundSummary),
  });
  page.drawText(alText, {
    x: pageWidth - marginX - 88,
    y: y - 9,
    size: 8,
    font: fontBold,
    color: statusColor(input.asLeftSummary),
  });
  y -= 24;

  // Customer & Instrument Details
  y = drawSectionTitle(page, y, 'CUSTOMER & UNIT UNDER TEST (UUT)');
  y = drawFieldGrid(
    page,
    y,
    [
      ['Customer Organization', input.customerName],
      ['Instrument / Description', input.instrumentName],
      ['Customer Address', input.customerAddress || '—'],
      ['Asset Tag / ID', input.assetTag || '—'],
      ['Customer Contact', input.customerContact || '—'],
      ['Manufacturer / Model', [input.manufacturer, input.model].filter(Boolean).join(' / ') || '—'],
      ['Site Location', input.location || '—'],
      ['Serial Number', input.serialNumber || '—'],
      ['Procedure Reference', input.procedureReference || '—'],
      ['Range / Accuracy / Res.', [input.measurementRange, input.accuracyClass, input.resolution].filter(Boolean).join('  |  ') || '—'],
    ],
    2
  );

  // Environmental Conditions
  if (layout.showEnvironmental) {
    y -= 4;
    y = drawSectionTitle(page, y, 'ENVIRONMENTAL CONDITIONS');
    const env = input.environmental || {};
    y = drawFieldGrid(
      page,
      y,
      [
        ['Ambient Temperature', env.tempC !== null && env.tempC !== undefined ? `${env.tempC} deg C` : 'Not recorded'],
        ['Relative Humidity', env.rhPct !== null && env.rhPct !== undefined ? `${env.rhPct} %RH` : 'Not recorded'],
        ['Barometric Pressure', env.pressureHpa !== null && env.pressureHpa !== undefined ? `${env.pressureHpa} hPa` : 'Not recorded'],
      ],
      3
    );
    if (env.notes) {
      page.drawText(`Notes: ${safeText(env.notes).slice(0, 100)}`, {
        x: marginX + 2,
        y: y + 2,
        size: 7.5,
        font: fontRegular,
        color: SLATE,
      });
      y -= 10;
    }
  }

  // Reference Standards Used
  if (layout.showReferenceStandards) {
    y -= 4;
    y = drawSectionTitle(page, y, 'TRACEABLE REFERENCE STANDARDS USED');
    const standards = input.referenceStandards || [];
    const stdCols = [
      { label: 'Standard / Equipment', x: marginX + 5, w: 165 },
      { label: 'Asset / Serial', x: marginX + 172, w: 100 },
      { label: 'Cert. Number', x: marginX + 274, w: 98 },
      { label: 'Traceability Source', x: marginX + 374, w: 94 },
      { label: 'Due Date', x: marginX + 470, w: 50 },
    ];
    page.drawRectangle({ x: marginX, y: y - 16, width: contentWidth, height: 16, color: NAVY });
    for (const c of stdCols) {
      page.drawText(c.label, { x: c.x, y: y - 11, size: 7, font: fontBold, color: rgb(1, 1, 1) });
    }
    y -= 16;

    if (standards.length === 0) {
      page.drawRectangle({ x: marginX, y: y - 18, width: contentWidth, height: 18, borderColor: BORDER, borderWidth: 0.5 });
      page.drawText('No reference standards linked to this work order record.', {
        x: marginX + 6,
        y: y - 12,
        size: 7.5,
        font: fontRegular,
        color: TAUPE,
      });
      y -= 22;
    } else {
      for (let i = 0; i < standards.length; i++) {
        const s = standards[i];
        if (y - 18 < footerReserve + 180) {
          ({ page, y } = addPage(false));
        }
        if (i % 2 === 1) {
          page.drawRectangle({ x: marginX, y: y - 17, width: contentWidth, height: 17, color: SURFACE });
        }
        page.drawRectangle({ x: marginX, y: y - 17, width: contentWidth, height: 17, borderColor: BORDER, borderWidth: 0.4 });
        page.drawText(safeText(s.name).slice(0, 32), { x: stdCols[0].x, y: y - 11, size: 7.2, font: fontRegular, color: NAVY });
        page.drawText(safeText([s.asset_tag, s.serial_number].filter(Boolean).join(' / ')).slice(0, 20), { x: stdCols[1].x, y: y - 11, size: 7, font: fontRegular, color: SLATE });
        page.drawText(safeText(s.certificate_number).slice(0, 18), { x: stdCols[2].x, y: y - 11, size: 7, font: fontRegular, color: NAVY });
        page.drawText(safeText(s.traceability_source).slice(0, 18), { x: stdCols[3].x, y: y - 11, size: 7, font: fontRegular, color: SLATE });
        page.drawText(safeText(s.next_due_date).slice(0, 10), { x: stdCols[4].x, y: y - 11, size: 7, font: fontRegular, color: NAVY });
        y -= 17;
      }
      y -= 6;
    }
  }

  // Adjustments & Uncertainty Summary on Page 1
  if (input.adjustmentPerformed || input.adjustmentNotes) {
    y -= 2;
    page.drawText(`Adjustment Performed: ${input.adjustmentPerformed ? 'YES' : 'NO'}${input.adjustmentNotes ? `  —  ${safeText(input.adjustmentNotes).slice(0, 90)}` : ''}`, {
      x: marginX,
      y: y - 6,
      size: 7.5,
      font: fontBold,
      color: NAVY,
    });
    y -= 18;
  }

  if (layout.showUncertainty) {
    y = drawSectionTitle(page, y, 'STATEMENT OF UNCERTAINTY & CONFORMITY');
    const uncLines = wrapText(layout.uncertaintyStatement, fontRegular, 7.6, contentWidth - 4);
    for (const ln of uncLines.slice(0, 4)) {
      page.drawText(ln, { x: marginX + 2, y, size: 7.6, font: fontRegular, color: SLATE });
      y -= 10;
    }
    if (input.expandedUncertainty !== null && input.expandedUncertainty !== undefined) {
      const summaryLine = `Combined uc: ${fmtNum(input.combinedUncertainty, 5)} ${safeText(input.uncertaintyUnit, '')}   |   Coverage Factor k: ${fmtNum(input.coverageFactorK ?? 2, 2)}   |   Expanded Uncertainty U: +/- ${fmtNum(input.expandedUncertainty, 5)} ${safeText(input.uncertaintyUnit, '')}${input.effectiveDof ? `   |   v_eff: ${input.effectiveDof}` : ''}`;
      page.drawRectangle({ x: marginX, y: y - 16, width: contentWidth, height: 18, color: SURFACE, borderColor: BORDER, borderWidth: 0.6 });
      page.drawText(summaryLine.slice(0, 108), { x: marginX + 8, y: y - 10, size: 7.5, font: fontBold, color: NAVY });
      y -= 24;
    }
    const discLines = wrapText(layout.disclaimer, fontRegular, 7.1, contentWidth - 4);
    for (const ln of discLines.slice(0, 3)) {
      page.drawText(ln, { x: marginX + 2, y, size: 7.1, font: fontRegular, color: TAUPE });
      y -= 9;
    }
  }

  // Bottom block of Page 1: Signatures + QR Verification
  const bottomBoxY = 56;
  if (layout.showSignatures || layout.showQrVerification) {
    page.drawLine({
      start: { x: marginX, y: bottomBoxY + 98 },
      end: { x: pageWidth - marginX, y: bottomBoxY + 98 },
      thickness: 0.75,
      color: BORDER,
    });

    if (layout.showSignatures) {
      page.drawText('CALIBRATED BY (TECHNICIAN)', { x: marginX, y: bottomBoxY + 80, size: 6.5, font: fontBold, color: TAUPE });
      page.drawLine({ start: { x: marginX, y: bottomBoxY + 42 }, end: { x: marginX + 165, y: bottomBoxY + 42 }, thickness: 0.75, color: NAVY });
      page.drawText(safeText(input.technicianName || 'Assigned Laboratory Technician').slice(0, 34), {
        x: marginX,
        y: bottomBoxY + 30,
        size: 8,
        font: fontBold,
        color: NAVY,
      });
      page.drawText(`Date: ${calDate}`, { x: marginX, y: bottomBoxY + 18, size: 7, font: fontRegular, color: TAUPE });

      page.drawText('APPROVED / AUTHORIZED SIGNATORY', { x: marginX + 190, y: bottomBoxY + 80, size: 6.5, font: fontBold, color: TAUPE });
      page.drawLine({ start: { x: marginX + 190, y: bottomBoxY + 42 }, end: { x: marginX + 370, y: bottomBoxY + 42 }, thickness: 0.75, color: NAVY });
      page.drawText(safeText(input.authorizedSignatoryName || input.qaReviewerName).slice(0, 36), {
        x: marginX + 190,
        y: bottomBoxY + 30,
        size: 8,
        font: fontBold,
        color: NAVY,
      });
      page.drawText(safeText(input.authorizedSignatoryTitle || 'Quality Assurance Reviewer').slice(0, 40), {
        x: marginX + 190,
        y: bottomBoxY + 18,
        size: 7,
        font: fontRegular,
        color: TAUPE,
      });
    }

    if (qrImage) {
      const qrSize = 74;
      const qrX = pageWidth - marginX - qrSize;
      page.drawRectangle({ x: qrX - 3, y: bottomBoxY + 12, width: qrSize + 6, height: qrSize + 6, borderColor: BORDER, borderWidth: 0.75 });
      page.drawImage(qrImage, { x: qrX, y: bottomBoxY + 15, width: qrSize, height: qrSize });
      page.drawText('SCAN TO VERIFY', { x: qrX + 6, y: bottomBoxY + 4, size: 6.2, font: fontBold, color: NAVY });
    }
  }

  // ==================== PAGE 2+: MULTI-FUNCTION MEASUREMENTS ====================
  ({ page, y } = addPage(false));
  y = drawSectionTitle(page, y, 'CALIBRATION MEASUREMENT RESULTS');

  const drawMeasHeader = (pg: PDFPage, curY: number): number => {
    pg.drawRectangle({ x: marginX, y: curY - 18, width: contentWidth, height: 18, color: NAVY });
    const cols: Array<{ label: string; x: number }> = [
      { label: 'Parameter / Point', x: marginX + 4 },
      { label: 'Nominal', x: marginX + 114 },
      { label: 'Ref.', x: marginX + 162 },
    ];
    if (layout.showAsFound) {
      cols.push({ label: 'As-Found', x: marginX + 210 });
      cols.push({ label: 'AF Err', x: marginX + 258 });
      cols.push({ label: 'AF Sts', x: marginX + 300 });
    }
    if (layout.showAsLeft) {
      cols.push({ label: 'As-Left', x: marginX + 344 });
      cols.push({ label: 'AL Err', x: marginX + 392 });
      cols.push({ label: 'AL Sts', x: marginX + 436 });
    }
    cols.push({ label: 'Limits', x: marginX + 476 });
    for (const c of cols) {
      pg.drawText(c.label, { x: c.x, y: curY - 12, size: 6.6, font: fontBold, color: rgb(1, 1, 1) });
    }
    return curY - 18;
  };

  if (input.measurements.length === 0) {
    y = drawMeasHeader(page, y);
    page.drawRectangle({ x: marginX, y: y - 20, width: contentWidth, height: 20, borderColor: BORDER, borderWidth: 0.5 });
    page.drawText('No calibration measurement points were recorded for this work order.', {
      x: marginX + 6,
      y: y - 13,
      size: 8,
      font: fontRegular,
      color: TAUPE,
    });
    y -= 26;
  } else {
    // Group by function_name while preserving order
    const groups = new Map<string, CertificatePdfMeasurementRow[]>();
    for (const row of input.measurements) {
      const key = safeText(row.function_name, 'General Measurements');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(row);
    }

    for (const [groupName, rows] of groups.entries()) {
      if (y - 46 < footerReserve) {
        ({ page, y } = addPage(false));
      }
      page.drawRectangle({ x: marginX, y: y - 15, width: contentWidth, height: 15, color: SURFACE });
      page.drawText(`FUNCTION: ${groupName.toUpperCase()} (${rows.length} pts)`, {
        x: marginX + 6,
        y: y - 10,
        size: 7.4,
        font: fontBold,
        color: NAVY,
      });
      y -= 16;
      y = drawMeasHeader(page, y);

      rows.forEach((r, idx) => {
        if (y - 18 < footerReserve) {
          ({ page, y } = addPage(false));
          page.drawText(`FUNCTION (CONT.): ${groupName.toUpperCase()}`, {
            x: marginX + 2,
            y: y - 6,
            size: 7.2,
            font: fontBold,
            color: TAUPE,
          });
          y -= 12;
          y = drawMeasHeader(page, y);
        }

        const rowY = y - 17;
        if (idx % 2 === 1) {
          page.drawRectangle({ x: marginX, y: rowY, width: contentWidth, height: 17, color: SURFACE });
        }
        page.drawRectangle({ x: marginX, y: rowY, width: contentWidth, height: 17, borderColor: BORDER, borderWidth: 0.4 });

        const label = [r.parameter_name, r.unit ? `(${r.unit})` : ''].filter(Boolean).join(' ');
        page.drawText(safeText(label).slice(0, 22), { x: marginX + 4, y: rowY + 6, size: 6.8, font: fontRegular, color: NAVY });
        page.drawText(safeText(r.nominal_value).slice(0, 9), { x: marginX + 114, y: rowY + 6, size: 6.8, font: fontRegular, color: NAVY });
        page.drawText(safeText(r.reference_value).slice(0, 9), { x: marginX + 162, y: rowY + 6, size: 6.8, font: fontRegular, color: NAVY });

        if (layout.showAsFound) {
          page.drawText(safeText(r.as_found_indicated ?? r.indicated_value).slice(0, 9), { x: marginX + 210, y: rowY + 6, size: 6.8, font: fontRegular, color: NAVY });
          page.drawText(fmtNum(r.error_as_found, 4).slice(0, 8), { x: marginX + 258, y: rowY + 6, size: 6.8, font: fontRegular, color: NAVY });
          page.drawText(statusLabel(r.pass_fail_as_found).slice(0, 7), { x: marginX + 300, y: rowY + 6, size: 6.2, font: fontBold, color: statusColor(r.pass_fail_as_found) });
        }
        if (layout.showAsLeft) {
          page.drawText(safeText(r.as_left_indicated).slice(0, 9), { x: marginX + 344, y: rowY + 6, size: 6.8, font: fontRegular, color: NAVY });
          page.drawText(fmtNum(r.error_as_left, 4).slice(0, 8), { x: marginX + 392, y: rowY + 6, size: 6.8, font: fontRegular, color: NAVY });
          page.drawText(statusLabel(r.pass_fail_as_left).slice(0, 7), { x: marginX + 436, y: rowY + 6, size: 6.2, font: fontBold, color: statusColor(r.pass_fail_as_left) });
        }
        const limStr =
          r.lower_limit !== null && r.lower_limit !== undefined && r.upper_limit !== null && r.upper_limit !== undefined
            ? `${fmtNum(r.lower_limit, 2)}..${fmtNum(r.upper_limit, 2)}`
            : '—';
        page.drawText(limStr.slice(0, 12), { x: marginX + 476, y: rowY + 6, size: 6.2, font: fontRegular, color: TAUPE });
        y = rowY;
      });
      y -= 12;
    }
  }

  // ==================== OPTIONAL UNCERTAINTY BUDGET TABLE ====================
  if (layout.showUncertaintyBudget && input.uncertaintyBudget && input.uncertaintyBudget.length > 0) {
    if (y - 90 < footerReserve) {
      ({ page, y } = addPage(false));
    }
    y = drawSectionTitle(page, y, 'GUM MEASUREMENT UNCERTAINTY BUDGET');
    const uCols = [
      { label: 'Source Component', x: marginX + 5 },
      { label: 'Type', x: marginX + 188 },
      { label: 'Distribution', x: marginX + 225 },
      { label: 'Value (a)', x: marginX + 296 },
      { label: 'Divisor', x: marginX + 348 },
      { label: 'ci', x: marginX + 392 },
      { label: 'u(i)', x: marginX + 426 },
      { label: 'Contrib %', x: marginX + 476 },
    ];
    page.drawRectangle({ x: marginX, y: y - 16, width: contentWidth, height: 16, color: NAVY });
    for (const c of uCols) {
      page.drawText(c.label, { x: c.x, y: y - 11, size: 6.6, font: fontBold, color: rgb(1, 1, 1) });
    }
    y -= 16;
    input.uncertaintyBudget.forEach((row, idx) => {
      if (y - 17 < footerReserve) {
        ({ page, y } = addPage(false));
      }
      const rowY = y - 16;
      if (idx % 2 === 1) {
        page.drawRectangle({ x: marginX, y: rowY, width: contentWidth, height: 16, color: SURFACE });
      }
      page.drawRectangle({ x: marginX, y: rowY, width: contentWidth, height: 16, borderColor: BORDER, borderWidth: 0.4 });
      page.drawText(safeText(row.source_name).slice(0, 34), { x: uCols[0].x, y: rowY + 5, size: 6.8, font: fontRegular, color: NAVY });
      page.drawText(safeText(row.uncertainty_type), { x: uCols[1].x, y: rowY + 5, size: 6.8, font: fontBold, color: NAVY });
      page.drawText(safeText(row.distribution).slice(0, 12), { x: uCols[2].x, y: rowY + 5, size: 6.8, font: fontRegular, color: SLATE });
      page.drawText(fmtNum(row.half_width_value, 4), { x: uCols[3].x, y: rowY + 5, size: 6.8, font: fontRegular, color: NAVY });
      page.drawText(fmtNum(row.divisor, 3), { x: uCols[4].x, y: rowY + 5, size: 6.8, font: fontRegular, color: NAVY });
      page.drawText(fmtNum(row.sensitivity_coeff, 3), { x: uCols[5].x, y: rowY + 5, size: 6.8, font: fontRegular, color: NAVY });
      page.drawText(fmtNum(row.standard_uncertainty, 5), { x: uCols[6].x, y: rowY + 5, size: 6.8, font: fontRegular, color: NAVY });
      page.drawText(row.percent_contribution !== null && row.percent_contribution !== undefined ? `${fmtNum(row.percent_contribution, 1)}%` : '—', {
        x: uCols[7].x,
        y: rowY + 5,
        size: 6.8,
        font: fontRegular,
        color: SLATE,
      });
      y = rowY;
    });
  }

  // Stamp consistent footers + "Page X of Y" on EVERY page
  const totalPages = pages.length;
  pages.forEach((pg, index) => {
    pg.drawLine({
      start: { x: marginX, y: 28 },
      end: { x: pageWidth - marginX, y: 28 },
      thickness: 0.5,
      color: BORDER,
    });
    pg.drawText(
      `Certificate ${safeText(input.documentReference)}  |  Rev ${Number(input.revisionNumber ?? 1)}  |  ${safeText(layout.headerTitle)}`,
      { x: marginX, y: 16, size: 6.8, font: fontRegular, color: TAUPE }
    );
    const pageLabel = `Page ${index + 1} of ${totalPages}`;
    const pWidth = fontBold.widthOfTextAtSize(pageLabel, 7);
    pg.drawText(pageLabel, {
      x: pageWidth - marginX - pWidth,
      y: 16,
      size: 7,
      font: fontBold,
      color: NAVY,
    });
  });

  return pdfDoc.save();
}
