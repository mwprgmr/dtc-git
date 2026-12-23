import fs from 'fs';
import path from 'path';
import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from 'pdf-lib';
import QRCode from 'qrcode';

export interface CertificatePdfMeasurementRow {
  function_name?: string | null;
  range_label?: string | null;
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
  correction_as_left?: number | null;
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
  calibration_date?: string | null;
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
  decisionRule?: string;
  uncertaintyStatement?: string;
  certificationStatement?: string;
  stabilityStatement?: string;
  disclaimer?: string;
}

export interface CertificatePdfInput {
  documentReference: string;
  revisionNumber?: number;
  revisionReason?: string | null;
  formCode?: string | null;
  formRevision?: string | null;
  formEffectiveDate?: string | null;
  workOrderReference: string;
  companyName?: string | null;
  labDivision?: string | null;
  labAddress?: string | null;
  labPhone?: string | null;
  labFax?: string | null;
  labEmail?: string | null;
  labWebsite?: string | null;
  labCrNumber?: string | null;
  labVatNumber?: string | null;
  labMainOfficeAddress?: string | null;
  labContact?: string | null;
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
  receivedCondition?: string | null;
  calibrationIntervalMonths?: number | null;
  procedureReference?: string | null;
  calibrationDate?: string | null;
  dueDate?: string | null;
  issuedAtIso: string;
  technicianName?: string | null;
  qaReviewerName: string;
  qaApprovedAtIso?: string | null;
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
  decisionRuleText?: string | null;
  referenceStandards?: CertificatePdfStandardRow[];
  measurements: CertificatePdfMeasurementRow[];
  uncertaintyBudget?: CertificatePdfUncertaintyRow[];
  combinedUncertainty?: number | null;
  expandedUncertainty?: number | null;
  coverageFactorK?: number | null;
  effectiveDof?: number | null;
  uncertaintyUnit?: string | null;
  verificationUrl: string;
  verificationCodeHint?: string | null;
  layout?: CertificatePdfLayout;
}

// Restrained printable A4 palette inspired by official DTC-TC-006/F02 certificate
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN_X = 36;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 523.28 pt
const FOOTER_Y = 44;

const INK = rgb(0.11, 0.13, 0.16);
const NAVY = rgb(0.043, 0.169, 0.282); // #0B2B48
const GOLD_TITLE = rgb(0.616, 0.486, 0.220); // #9D7C38
const GOLD_LINE = rgb(0.76, 0.67, 0.47);
const GOLD_WASH = rgb(0.955, 0.935, 0.885);
const CORNER_ROSE = rgb(0.84, 0.72, 0.71);
const GRAY_HEADER = rgb(0.875, 0.882, 0.894); // Signature strip / table header
const GRAY_BAND = rgb(0.945, 0.949, 0.957);
const BORDER = rgb(0.68, 0.70, 0.73);
const BORDER_LIGHT = rgb(0.83, 0.85, 0.87);
const MUTED = rgb(0.36, 0.37, 0.39);
const PASS_GREEN = rgb(0.04, 0.46, 0.27);
const FAIL_RED = rgb(0.72, 0.09, 0.07);
const MARGINAL_AMBER = rgb(0.66, 0.38, 0.02);

function safeText(value: unknown, fallback = '—'): string {
  if (value === null || value === undefined) return fallback;
  const normalized = String(value)
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2126|\u03A9/g, 'Ohm')
    .replace(/\u00B5|\u03BC/g, 'u')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u00D7/g, 'x')
    .replace(/\u2212/g, '-')
    .replace(/[^\x20-\x7E\xB0\xB1]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return normalized || fallback;
}

function fmtNum(value: number | null | undefined, maxDecimals = 4): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  if (Math.abs(value) > 0 && Math.abs(value) < 0.001) return value.toExponential(3).toUpperCase();
  return value.toFixed(maxDecimals).replace(/\.?0+$/, '') || '0';
}

function fmtSciOrFixed(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A';
  if (Math.abs(value) === 0) return '0';
  if (Math.abs(value) < 1) return value.toExponential(3).toUpperCase();
  return value.toFixed(4).replace(/\.?0+$/, '');
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function fmtLongDate(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return 'Not recorded';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoOrDate.trim());
  if (!match) return safeText(isoOrDate, 'Not recorded');
  const y = match[1];
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12) return safeText(isoOrDate);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const clean = safeText(text, '');
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
        current = word;
      } else {
        let chunk = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, fontSize) > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function clipText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string {
  const clean = safeText(text, '-');
  if (font.widthOfTextAtSize(clean, fontSize) <= maxWidth) return clean;
  let out = clean;
  while (out.length > 1 && font.widthOfTextAtSize(`${out}...`, fontSize) > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}...`;
}

function drawCentered(page: PDFPage, text: string, x: number, y: number, w: number, font: PDFFont, size: number, color = INK) {
  const str = clipText(text, font, size, w - 4);
  const tw = font.widthOfTextAtSize(str, size);
  page.drawText(str, { x: x + (w - tw) / 2, y, size, font, color });
}

function drawRight(page: PDFPage, text: string, rightX: number, y: number, font: PDFFont, size: number, color = INK) {
  const str = safeText(text, '');
  const tw = font.widthOfTextAtSize(str, size);
  page.drawText(str, { x: rightX - tw, y, size, font, color });
}

function statusColor(status: string | null | undefined) {
  const s = (status || '').toLowerCase();
  if (s === 'pass') return PASS_GREEN;
  if (s === 'fail') return FAIL_RED;
  if (s === 'marginal') return MARGINAL_AMBER;
  return MUTED;
}

function statusText(status: string | null | undefined): string {
  const s = (status || '').toLowerCase();
  if (s === 'pass') return 'PASS';
  if (s === 'fail') return 'FAIL';
  if (s === 'marginal') return 'MARGINAL';
  return 'N/A';
}

function loadLogoBytes(): Uint8Array | null {
  const candidates = [
    path.resolve(process.cwd(), 'public/assets/aistudio/WhatsApp_Image_2026-12-23_at_11.03.12_AM_6b5482de.jpeg'),
    path.resolve(process.cwd(), 'dist/assets/aistudio/WhatsApp_Image_2026-12-23_at_11.03.12_AM_6b5482de.jpeg'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return new Uint8Array(fs.readFileSync(candidate));
      }
    } catch {
      // Ignore unreadable candidates
    }
  }
  return null;
}

function computeOverallStatus(input: CertificatePdfInput): string {
  const al = (input.asLeftSummary || '').toLowerCase();
  const af = (input.asFoundSummary || '').toLowerCase();
  if (al === 'pass' || al === 'fail' || al === 'marginal') return al;
  if (af === 'pass' || af === 'fail' || af === 'marginal') return af;
  const statuses = input.measurements.map((m) => (m.pass_fail_as_left || m.pass_fail_as_found || '').toLowerCase());
  if (statuses.includes('fail')) return 'fail';
  if (statuses.includes('marginal')) return 'marginal';
  if (statuses.includes('pass')) return 'pass';
  return 'unrated';
}

function computeAsFoundAsLeftLabel(input: CertificatePdfInput): string {
  const hasAf = input.measurements.some((m) => Boolean(m.as_found_indicated || m.indicated_value));
  const hasAl = input.measurements.some((m) => Boolean(m.as_left_indicated));
  if (input.adjustmentPerformed || (hasAf && hasAl)) return 'as found / as left';
  if (hasAf) return 'as found';
  if (hasAl) return 'as left';
  return 'Not recorded';
}

export async function generateCertificatePdf(input: CertificatePdfInput): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`Calibration Certificate ${safeText(input.documentReference)}`);
  pdfDoc.setAuthor(safeText(input.companyName, 'Dorar Tammam Contracting EST'));
  pdfDoc.setSubject(`Certificate of Calibration - ${safeText(input.instrumentName)}`);
  pdfDoc.setCreator('DTC Calibration Management System');

  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const serifBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const serifItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);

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
    headerSubtitle: input.layout?.headerSubtitle || input.labDivision || 'Calibration Laboratory',
    decisionRule:
      input.layout?.decisionRule ||
      input.decisionRuleText ||
      'Simple acceptance: a measurement point is classified PASS when the reading falls within the specified lower and upper tolerance limits without guardband unless otherwise stated.',
    uncertaintyStatement:
      input.layout?.uncertaintyStatement ||
      'The expanded uncertainty of measurement is obtained by multiplying the combined standard uncertainty by the stated coverage factor k, corresponding to a confidence level of approximately 95.45% for a normal distribution.',
    certificationStatement:
      input.layout?.certificationStatement ||
      'Dorar Tammam Contracting Est. hereby certifies that the item identified above has been calibrated at the specified calibration points using reference standards with documented metrological traceability to SI units. Calibration results, associated data, and any special conditions apply strictly to the item as calibrated under the recorded environmental conditions.',
    stabilityStatement:
      input.layout?.stabilityStatement ||
      'The readings given are the results at the time of calibration and do not carry implication regarding the long-term stability of the UUT.',
    disclaimer:
      input.layout?.disclaimer ||
      'The results concern only the objects specified in this certificate. Any alterations, deletions, or strike-throughs on this certificate will invalidate it.',
  };

  const formCode = safeText(input.formCode, 'DTC-TC-006/F02');
  const formRev = safeText(input.formRevision, '00');
  const revisionNumber = input.revisionNumber ?? 1;
  const certNumber = safeText(input.documentReference);

  let logoImage: Awaited<ReturnType<typeof pdfDoc.embedJpg>> | null = null;
  if (layout.showLogo) {
    const logoBytes = loadLogoBytes();
    if (logoBytes) {
      try {
        logoImage = await pdfDoc.embedJpg(logoBytes);
      } catch {
        logoImage = null;
      }
    }
  }

  let qrImage: Awaited<ReturnType<typeof pdfDoc.embedPng>> | null = null;
  if (layout.showQrVerification && input.verificationUrl) {
    try {
      const qrPng = await QRCode.toBuffer(input.verificationUrl, {
        type: 'png',
        margin: 1,
        width: 240,
        errorCorrectionLevel: 'M',
        color: { dark: '#0B2B48', light: '#FFFFFF' },
      });
      qrImage = await pdfDoc.embedPng(qrPng);
    } catch {
      qrImage = null;
    }
  }

  const pages: PDFPage[] = [];

  // Build footer lines strictly from configured real lab settings (never invent CR/VAT/phone)
  const footerLine1Parts: string[] = [safeText(layout.headerTitle)];
  if (input.labAddress) footerLine1Parts.push(safeText(input.labAddress));
  if (input.labEmail) footerLine1Parts.push(`Email: ${safeText(input.labEmail)}`);
  else if (input.labContact) footerLine1Parts.push(safeText(input.labContact));
  const footerLine1 = footerLine1Parts.join(' - ');

  const footerLine2Parts: string[] = [];
  if (input.labCrNumber) footerLine2Parts.push(`CR: ${safeText(input.labCrNumber)}`);
  if (input.labVatNumber) footerLine2Parts.push(`VAT: ${safeText(input.labVatNumber)}`);
  if (input.labPhone) footerLine2Parts.push(`Tel: ${safeText(input.labPhone)}`);
  if (input.labFax) footerLine2Parts.push(`Fax: ${safeText(input.labFax)}`);
  if (input.labMainOfficeAddress) footerLine2Parts.push(`Main Office: ${safeText(input.labMainOfficeAddress)}`);
  if (!footerLine2Parts.length && input.labWebsite) footerLine2Parts.push(safeText(input.labWebsite));
  const footerLine2 = footerLine2Parts.join('  |  ');

  function drawSubtleFrame(page: PDFPage) {
    // Subtle top diagonal gold accent lines (toner-friendly on white A4)
    for (let i = 0; i < 6; i += 1) {
      page.drawLine({
        start: { x: 0, y: PAGE_H - 12 - i * 7 },
        end: { x: 165 - i * 18, y: PAGE_H },
        thickness: 1.8,
        color: GOLD_WASH,
      });
      page.drawLine({
        start: { x: PAGE_W - 185 + i * 18, y: PAGE_H },
        end: { x: PAGE_W, y: PAGE_H - 18 - i * 7 },
        thickness: 1.8,
        color: GOLD_WASH,
      });
    }

    // Restrained corner brackets echoing DTC-TC-006/F02 printed stationery
    // Left top bracket
    page.drawRectangle({ x: 8, y: PAGE_H - 120, width: 6, height: 85, color: CORNER_ROSE, opacity: 0.4 });
    // Right subtle geometric border accent
    page.drawRectangle({ x: PAGE_W - 16, y: PAGE_H - 220, width: 6, height: 140, color: GOLD_WASH });
    // Bottom left corner mark
    page.drawRectangle({ x: 12, y: 12, width: 5, height: 95, color: CORNER_ROSE, opacity: 0.45 });
    page.drawLine({ start: { x: 12, y: 12 }, end: { x: 96, y: 12 }, thickness: 2, color: GOLD_LINE, opacity: 0.6 });
    page.drawLine({ start: { x: PAGE_W - 96, y: 12 }, end: { x: PAGE_W - 12, y: 12 }, thickness: 2, color: GOLD_LINE, opacity: 0.6 });
    page.drawLine({ start: { x: PAGE_W - 12, y: 12 }, end: { x: PAGE_W - 12, y: 78 }, thickness: 2, color: GOLD_LINE, opacity: 0.6 });
  }

  function drawHeaderAndFooter(page: PDFPage, isContinuation: boolean): number {
    drawSubtleFrame(page);

    // Top-left form control code (DTC-TC-006/F02)
    page.drawText(`${formCode}`, { x: MARGIN_X, y: PAGE_H - 96, size: 7.5, font: fontBold, color: NAVY });
    page.drawText(`Rev ${formRev}${revisionNumber > 1 ? ` · Cert Rev ${revisionNumber}` : ''}`, {
      x: MARGIN_X,
      y: PAGE_H - 106,
      size: 6.5,
      font,
      color: MUTED,
    });

    // Centered official DTC logo
    if (logoImage) {
      const dims = logoImage.scale(1);
      const maxH = 54;
      const maxW = 140;
      const scale = Math.min(maxW / dims.width, maxH / dims.height);
      const lw = dims.width * scale;
      const lh = dims.height * scale;
      page.drawImage(logoImage, {
        x: (PAGE_W - lw) / 2,
        y: PAGE_H - 72,
        width: lw,
        height: lh,
      });
    } else {
      drawCentered(page, layout.headerTitle.toUpperCase(), 140, PAGE_H - 48, PAGE_W - 280, serifBold, 14, NAVY);
      drawCentered(page, layout.headerSubtitle, 140, PAGE_H - 62, PAGE_W - 280, font, 8, MUTED);
    }

    // Top-right CAL Badge Box (matching DTC 26 10 34)
    const calBoxW = 104;
    const calBoxH = 68;
    const calBoxX = PAGE_W - MARGIN_X - calBoxW;
    const calBoxY = PAGE_H - 82;
    page.drawRectangle({
      x: calBoxX,
      y: calBoxY,
      width: calBoxW,
      height: calBoxH,
      color: rgb(1, 1, 1),
      borderColor: GOLD_LINE,
      borderWidth: 1,
    });
    // Cert ref bar inside CAL box
    page.drawRectangle({
      x: calBoxX,
      y: calBoxY + calBoxH - 16,
      width: calBoxW,
      height: 16,
      color: GRAY_BAND,
      borderColor: GOLD_LINE,
      borderWidth: 0.7,
    });
    drawCentered(page, certNumber, calBoxX + 2, calBoxY + calBoxH - 11.5, calBoxW - 4, fontBold, 7.2, INK);
    // Large "CAL" watermark heading
    drawCentered(page, 'CAL', calBoxX, calBoxY + 26, calBoxW, font, 24, MUTED);
    page.drawLine({
      start: { x: calBoxX + 6, y: calBoxY + 20 },
      end: { x: calBoxX + calBoxW - 6, y: calBoxY + 20 },
      thickness: 0.6,
      color: BORDER_LIGHT,
    });
    page.drawText('Next Cal:', { x: calBoxX + 6, y: calBoxY + 12, size: 5.8, font: fontBold, color: MUTED });
    drawCentered(
      page,
      input.dueDate ? fmtLongDate(input.dueDate) : 'N/A',
      calBoxX + 2,
      calBoxY + 4,
      calBoxW - 4,
      font,
      6.4,
      INK
    );

    // Classic serif title: CERTIFICATE OF CALIBRATION
    const titleY = PAGE_H - 114;
    drawCentered(page, 'CERTIFICATE OF CALIBRATION', MARGIN_X, titleY, CONTENT_W, serifBold, 21, GOLD_TITLE);
    // Subtle decorative underline rule
    page.drawLine({
      start: { x: MARGIN_X + 70, y: titleY - 5 },
      end: { x: PAGE_W - MARGIN_X - 70, y: titleY - 5 },
      thickness: 0.75,
      color: GOLD_LINE,
    });

    // Right-aligned "Page Number : X of N" box (placeholder filled in second pass)
    const pBoxW = 148;
    const pBoxX = PAGE_W - MARGIN_X - pBoxW;
    const pBoxY = titleY - 26;
    page.drawRectangle({
      x: pBoxX,
      y: pBoxY,
      width: pBoxW,
      height: 16,
      borderColor: BORDER,
      borderWidth: 0.8,
      color: rgb(1, 1, 1),
    });
    page.drawText('Page Number :', { x: pBoxX + 8, y: pBoxY + 4.8, size: 7.5, font: fontBold, color: INK });

    // Thin divider below header band
    const topContentY = pBoxY - 12;

    if (isContinuation) {
      // Compact 4-field identity bar on Page 2+ (exact pattern from DTC 26 10 34 pages 2 & 3)
      const barY = topContentY - 28;
      page.drawRectangle({
        x: MARGIN_X,
        y: barY,
        width: CONTENT_W,
        height: 28,
        color: rgb(1, 1, 1),
        borderColor: BORDER_LIGHT,
        borderWidth: 0.6,
      });
      const drawIdPair = (x: number, y: number, label: string, val: string, valW: number) => {
        page.drawText(label, { x, y, size: 7.8, font: fontBold, color: INK });
        page.drawText(clipText(val, fontBold, 7.8, valW), { x: x + 88, y, size: 7.8, font: fontBold, color: NAVY });
      };
      drawIdPair(MARGIN_X + 8, barY + 16, 'Certificate Number :', certNumber, 155);
      drawIdPair(MARGIN_X + 8, barY + 5, 'Serial No. :', safeText(input.serialNumber, 'N/A'), 155);
      drawIdPair(MARGIN_X + 276, barY + 16, 'Calibration Date :', fmtLongDate(input.calibrationDate), 145);
      drawIdPair(MARGIN_X + 276, barY + 5, 'Due Date :', input.dueDate ? fmtLongDate(input.dueDate) : 'Not recorded', 145);
      return barY - 14;
    }

    return topContentY;
  }

  function drawFooter(page: PDFPage, pageIdx: number, totalPages: number) {
    // Fill Page Number : X of N inside header box
    const titleY = PAGE_H - 114;
    const pBoxW = 148;
    const pBoxX = PAGE_W - MARGIN_X - pBoxW;
    const pBoxY = titleY - 26;
    drawRight(page, `${pageIdx + 1} of ${totalPages}`, pBoxX + pBoxW - 10, pBoxY + 4.8, fontBold, 7.5, INK);

    // Subtle footer divider line
    page.drawLine({
      start: { x: MARGIN_X, y: FOOTER_Y },
      end: { x: PAGE_W - MARGIN_X, y: FOOTER_Y },
      thickness: 0.7,
      color: GOLD_LINE,
    });

    // Official DTC contact / legal footer lines (only populated fields)
    drawCentered(page, footerLine1, MARGIN_X, FOOTER_Y - 12, CONTENT_W, fontBold, 6.8, INK);
    if (footerLine2) {
      drawCentered(page, footerLine2, MARGIN_X, FOOTER_Y - 22, CONTENT_W, font, 6.2, MUTED);
    }
    const controlLine = `${formCode} (Rev ${formRev})${input.formEffectiveDate ? ` | Effective: ${safeText(input.formEffectiveDate)}` : ''} | Controlled Electronic Copy`;
    drawCentered(page, controlLine, MARGIN_X, FOOTER_Y - 31, CONTENT_W, font, 5.7, MUTED);
  }

  function newPage(isContinuation: boolean): { page: PDFPage; y: number } {
    const page = pdfDoc.addPage([PAGE_W, PAGE_H]);
    pages.push(page);
    const y = drawHeaderAndFooter(page, isContinuation);
    return { page, y };
  }

  // ============================================================================
  // PAGE 1 OF N: DTC-TC-006/F02 CERTIFICATE COVER & SIGNATURES
  // ============================================================================
  const { page: p1, y: p1StartY } = newPage(false);
  let y = p1StartY;

  const overallStatus = computeOverallStatus(input);
  const overallLabel = overallStatus === 'unrated' ? 'UNRATED' : overallStatus.toUpperCase();
  const afAlLabel = computeAsFoundAsLeftLabel(input);

  // Two-column Identification Metadata Grid (matching DTC 26 10 34 Page 1)
  const leftColX = MARGIN_X;
  const leftColW = 266;
  const rightColX = MARGIN_X + leftColW + 12;
  const rightColW = CONTENT_W - leftColW - 12;

  const drawMetaRow = (
    page: PDFPage,
    x: number,
    currY: number,
    label: string,
    value: string,
    labelW: number,
    valW: number,
    opts?: { boldVal?: boolean; valColor?: ReturnType<typeof rgb> }
  ): number => {
    drawRight(page, `${label} :`, x + labelW, currY, fontBold, 7.6, INK);
    const lines = wrapText(value, opts?.boldVal ? fontBold : font, 7.6, valW).slice(0, 2);
    if (!lines.length) {
      page.drawText('N/A', { x: x + labelW + 6, y: currY, size: 7.6, font, color: MUTED });
      return 12.2;
    }
    lines.forEach((line, idx) => {
      page.drawText(line, {
        x: x + labelW + 6,
        y: currY - idx * 9.5,
        size: 7.6,
        font: opts?.boldVal ? fontBold : font,
        color: opts?.valColor || INK,
      });
    });
    return Math.max(12.2, lines.length * 9.8 + 2);
  };

  let ly = y;
  ly -= drawMetaRow(p1, leftColX, ly, 'Certificate Number', certNumber, 102, leftColW - 108, { boldVal: true, valColor: NAVY });
  if (revisionNumber > 1) {
    ly -= drawMetaRow(p1, leftColX, ly, 'Revision', `Rev ${revisionNumber}${input.revisionReason ? ` (${safeText(input.revisionReason)})` : ''}`, 102, leftColW - 108);
  }
  ly -= drawMetaRow(p1, leftColX, ly, 'Customer Name', safeText(input.customerName), 102, leftColW - 108, { boldVal: true });
  ly -= drawMetaRow(p1, leftColX, ly, 'Customer Address', safeText(input.customerAddress, 'Not recorded'), 102, leftColW - 108);
  ly -= drawMetaRow(p1, leftColX, ly, 'Calibration Location', safeText(input.location, safeText(input.labAddress, 'DTC Calibration Lab Riyadh')), 102, leftColW - 108);
  ly -= drawMetaRow(p1, leftColX, ly, 'Test Item Name', safeText(input.instrumentName), 102, leftColW - 108, { boldVal: true });
  ly -= drawMetaRow(p1, leftColX, ly, 'Manufacturer', safeText(input.manufacturer, 'Not specified'), 102, leftColW - 108);
  ly -= drawMetaRow(p1, leftColX, ly, 'Model', safeText(input.model, 'Not specified'), 102, leftColW - 108);
  ly -= drawMetaRow(p1, leftColX, ly, 'Serial No.', safeText(input.serialNumber, 'N/A'), 102, leftColW - 108, { boldVal: true });
  ly -= drawMetaRow(p1, leftColX, ly, 'Calibration Date', fmtLongDate(input.calibrationDate), 102, leftColW - 108);
  ly -= drawMetaRow(p1, leftColX, ly, 'Due Date', input.dueDate ? fmtLongDate(input.dueDate) : 'Not recorded', 102, leftColW - 108);
  ly -= drawMetaRow(p1, leftColX, ly, 'as found / as Left', afAlLabel, 102, leftColW - 108);
  ly -= drawMetaRow(p1, leftColX, ly, 'Calibration Status', overallLabel, 102, leftColW - 108, {
    boldVal: true,
    valColor: statusColor(overallStatus),
  });
  ly -= drawMetaRow(p1, leftColX, ly, 'Work Order Ref.', safeText(input.workOrderReference), 102, leftColW - 108);

  let ry = y - 12;
  ry -= drawMetaRow(p1, rightColX, ry, 'Item Conditions on Receipt', safeText(input.receivedCondition, 'Not recorded'), 118, rightColW - 124);
  ry -= drawMetaRow(p1, rightColX, ry, 'Specifications (Range)', safeText(input.measurementRange, 'Per Manufacturer Spec'), 118, rightColW - 124);
  ry -= drawMetaRow(p1, rightColX, ry, 'Resolution', safeText(input.resolution, 'Per Manufacturer Spec'), 118, rightColW - 124);
  ry -= drawMetaRow(p1, rightColX, ry, 'ID #', safeText(input.assetTag, 'N/A'), 118, rightColW - 124, { boldVal: true });
  ry -= drawMetaRow(p1, rightColX, ry, 'Issue Date', fmtLongDate(input.issuedAtIso), 118, rightColW - 124);

  if (layout.showEnvironmental) {
    ry -= 14;
    const envTitle = 'ENVIRONMENTAL CONDITION';
    p1.drawText(envTitle, { x: rightColX + 12, y: ry, size: 7.8, font: fontBold, color: NAVY });
    const envTW = fontBold.widthOfTextAtSize(envTitle, 7.8);
    p1.drawLine({ start: { x: rightColX + 12, y: ry - 1.5 }, end: { x: rightColX + 12 + envTW, y: ry - 1.5 }, thickness: 0.7, color: NAVY });
    ry -= 14;
    const tempStr = input.environmental?.tempC !== null && input.environmental?.tempC !== undefined
      ? `${input.environmental.tempC} °C`
      : 'Not recorded';
    const rhStr = input.environmental?.rhPct !== null && input.environmental?.rhPct !== undefined
      ? `${input.environmental.rhPct} %RH`
      : 'Not recorded';
    ry -= drawMetaRow(p1, rightColX, ry, 'Ambient Temperature', tempStr, 118, rightColW - 124, { boldVal: true });
    ry -= drawMetaRow(p1, rightColX, ry, 'Relative Humidity', rhStr, 118, rightColW - 124, { boldVal: true });
    if (input.environmental?.pressureHpa !== null && input.environmental?.pressureHpa !== undefined) {
      ry -= drawMetaRow(p1, rightColX, ry, 'Barometric Pressure', `${input.environmental.pressureHpa} hPa`, 118, rightColW - 124, { boldVal: true });
    }
    if (input.environmental?.notes) {
      ry -= drawMetaRow(p1, rightColX, ry, 'Condition Notes', safeText(input.environmental.notes), 118, rightColW - 124);
    }
  }

  y = Math.min(ly, ry) - 10;

  // Bordered 2-Column Narrative Box (exact visual rhythm of DTC 26 10 34 Page 1)
  const narrativeW = 266;
  const narrativeH = 228;
  const narrativeY = y - narrativeH;

  // Left bordered box: Certification Statement + Measurement Method(s) + Result summary + Interval
  p1.drawRectangle({
    x: MARGIN_X,
    y: narrativeY,
    width: narrativeW,
    height: narrativeH,
    borderColor: BORDER,
    borderWidth: 0.9,
    color: rgb(1, 1, 1),
  });

  let nly = y - 14;
  for (const line of wrapText(layout.certificationStatement, font, 7.6, narrativeW - 16)) {
    p1.drawText(line, { x: MARGIN_X + 8, y: nly, size: 7.6, font, color: INK });
    nly -= 10.2;
  }

  nly -= 8;
  const mmTitle = 'Measurement Method(s)';
  p1.drawText(mmTitle, { x: MARGIN_X + 8, y: nly, size: 7.8, font: fontBold, color: NAVY });
  p1.drawLine({
    start: { x: MARGIN_X + 8, y: nly - 1.5 },
    end: { x: MARGIN_X + 8 + fontBold.widthOfTextAtSize(mmTitle, 7.8), y: nly - 1.5 },
    thickness: 0.65,
    color: NAVY,
  });
  nly -= 12;
  const methods: string[] = [];
  if (input.procedureReference) methods.push(safeText(input.procedureReference));
  methods.push(`${formCode} Rev No.${formRev}`);
  for (const m of methods) {
    p1.drawText(clipText(`- ${m}`, font, 7.4, narrativeW - 22), { x: MARGIN_X + 16, y: nly, size: 7.4, font, color: INK });
    nly -= 10;
  }

  nly -= 5;
  const statusSummaryLine =
    overallStatus === 'pass'
      ? '* Calibration Status/Result: PASS — All evaluated measurement errors were within the specified tolerance limits.'
      : overallStatus === 'fail'
        ? '* Calibration Status/Result: FAIL — One or more evaluated measurement points exceeded the specified tolerance limits.'
        : overallStatus === 'marginal'
          ? '* Calibration Status/Result: MARGINAL — Guardband evaluation indicates one or more points near tolerance limits.'
          : '* Calibration Status/Result: UNRATED — Tolerance limits were not specified for conformity declaration.';
  for (const line of wrapText(statusSummaryLine, font, 7.1, narrativeW - 16)) {
    p1.drawText(line, { x: MARGIN_X + 8, y: nly, size: 7.1, font, color: overallStatus === 'fail' ? FAIL_RED : INK });
    nly -= 9.4;
  }

  nly -= 4;
  for (const line of wrapText(`* Decision Rule: ${layout.decisionRule}`, font, 6.9, narrativeW - 16).slice(0, 4)) {
    p1.drawText(line, { x: MARGIN_X + 8, y: nly, size: 6.9, font, color: MUTED });
    nly -= 9.0;
  }

  if (input.calibrationIntervalMonths && input.calibrationIntervalMonths > 0) {
    nly -= 4;
    for (const line of wrapText(
      `* According to the recorded calibration cycle, the next calibration is scheduled after ${input.calibrationIntervalMonths} month(s) of calibration date.`,
      font,
      7.0,
      narrativeW - 16
    )) {
      p1.drawText(line, { x: MARGIN_X + 8, y: nly, size: 7.0, font, color: INK });
      nly -= 9.2;
    }
  }

  // Right column narrative (Test Summary, ACCURACY, Correction, Mean value, Expanded uncertainty)
  const nrX = MARGIN_X + narrativeW + 14;
  const nrW = CONTENT_W - narrativeW - 14;
  let nry = y - 14;

  p1.drawText('Test Summary:', { x: nrX, y: nry, size: 7.7, font: fontBold, color: NAVY });
  const tsVal = `The ${safeText(input.instrumentName)} was calibrated against traceable reference standards using documented test points.`;
  for (const line of wrapText(tsVal, font, 7.4, nrW).slice(0, 3)) {
    nry -= 9.8;
    p1.drawText(line, { x: nrX, y: nry, size: 7.4, font, color: INK });
  }

  nry -= 14;
  const accHeading = 'ACCURACY';
  p1.drawText(accHeading, { x: nrX, y: nry, size: 7.7, font: fontBold, color: NAVY });
  p1.drawLine({
    start: { x: nrX, y: nry - 1.5 },
    end: { x: nrX + fontBold.widthOfTextAtSize(accHeading, 7.7), y: nry - 1.5 },
    thickness: 0.65,
    color: NAVY,
  });
  nry -= 10;
  p1.drawText(clipText(safeText(input.accuracyClass, 'Per manufacturer specifications.'), font, 7.4, nrW), {
    x: nrX,
    y: nry,
    size: 7.4,
    font,
    color: INK,
  });

  nry -= 14;
  for (const line of wrapText('Correction: It is the amount needed to adjust a measurement back to nominal value = (STD reading - UUC reading).', font, 7.2, nrW)) {
    p1.drawText(line, { x: nrX, y: nry, size: 7.2, font, color: INK });
    nry -= 9.5;
  }

  nry -= 6;
  for (const line of wrapText('Error: Deviation of the unit under calibration from the reference standard = (UUC reading - STD reading).', font, 7.2, nrW)) {
    p1.drawText(line, { x: nrX, y: nry, size: 7.2, font, color: INK });
    nry -= 9.5;
  }

  if (layout.showUncertainty) {
    nry -= 6;
    const hasUnc =
      (input.expandedUncertainty !== null && input.expandedUncertainty !== undefined) ||
      input.measurements.some((m) => m.expanded_uncertainty !== null && m.expanded_uncertainty !== undefined);
    const uncNote = hasUnc
      ? `${layout.uncertaintyStatement} (Coverage factor k = ${fmtNum(input.coverageFactorK ?? 2, 2)}${input.expandedUncertainty !== null && input.expandedUncertainty !== undefined ? `; budget U = ±${fmtSciOrFixed(input.expandedUncertainty)} ${safeText(input.uncertaintyUnit, '')}` : ''}).`
      : 'Measurement uncertainty: Not recorded on this work order. Refer to approved laboratory SOP where required.';
    for (const line of wrapText(uncNote, font, 7.1, nrW).slice(0, 6)) {
      p1.drawText(line, { x: nrX, y: nry, size: 7.1, font, color: INK });
      nry -= 9.3;
    }
  }

  y = narrativeY - 12;

  // NOTE & STABILITY row
  const nsLeftW = narrativeW;
  p1.drawText('NOTE:', { x: MARGIN_X, y, size: 7.8, font: fontBold, color: NAVY });
  p1.drawText('STABILITY:', { x: nrX, y, size: 7.8, font: fontBold, color: NAVY });
  y -= 10.5;
  let noteY = y;
  for (const line of wrapText(layout.disclaimer, font, 7.0, nsLeftW).slice(0, 4)) {
    p1.drawText(line, { x: MARGIN_X, y: noteY, size: 7.0, font, color: INK });
    noteY -= 9.2;
  }
  p1.drawText('The certificate is valid only when issued by authorized QA approval.', {
    x: MARGIN_X,
    y: noteY,
    size: 6.7,
    font: serifItalic,
    color: MUTED,
  });
  let stabY = y;
  for (const line of wrapText(layout.stabilityStatement, font, 7.0, nrW).slice(0, 4)) {
    p1.drawText(line, { x: nrX, y: stabY, size: 7.0, font, color: INK });
    stabY -= 9.2;
  }
  y = Math.min(noteY, stabY) - 18;

  // Signature Strip (gray header bar echoing DTC 26 10 34 — no forged scanned signature!)
  if (layout.showSignatures) {
    const stripH = 16;
    p1.drawRectangle({
      x: MARGIN_X,
      y: y - stripH,
      width: CONTENT_W,
      height: stripH,
      color: GRAY_HEADER,
      borderColor: BORDER,
      borderWidth: 0.6,
    });
    const halfW = CONTENT_W / 2;
    p1.drawText('Approval by', { x: MARGIN_X + 34, y: y - 11, size: 7.8, font: fontBold, color: INK });
    p1.drawText('Stamp', { x: MARGIN_X + 150, y: y - 11, size: 7.8, font: fontBold, color: INK });
    p1.drawLine({ start: { x: MARGIN_X + halfW, y: y - stripH }, end: { x: MARGIN_X + halfW, y }, thickness: 0.6, color: BORDER });
    p1.drawText('Calibrated By', { x: MARGIN_X + halfW + 30, y: y - 11, size: 7.8, font: fontBold, color: INK });
    p1.drawText('Stamp', { x: MARGIN_X + halfW + 150, y: y - 11, size: 7.8, font: fontBold, color: INK });

    const boxH = 66;
    const boxY = y - stripH - boxH;
    p1.drawRectangle({
      x: MARGIN_X,
      y: boxY,
      width: halfW,
      height: boxH,
      borderColor: BORDER_LIGHT,
      borderWidth: 0.6,
      color: rgb(1, 1, 1),
    });
    p1.drawRectangle({
      x: MARGIN_X + halfW,
      y: boxY,
      width: halfW,
      height: boxH,
      borderColor: BORDER_LIGHT,
      borderWidth: 0.6,
      color: rgb(1, 1, 1),
    });

    // Left: QA / Authorized Signatory
    p1.drawText(clipText(safeText(input.authorizedSignatoryName, input.qaReviewerName), fontBold, 8.2, 130), {
      x: MARGIN_X + 10,
      y: boxY + 46,
      size: 8.2,
      font: fontBold,
      color: NAVY,
    });
    p1.drawText(clipText(safeText(input.authorizedSignatoryTitle, 'Quality Assurance Reviewer'), font, 7.0, 130), {
      x: MARGIN_X + 10,
      y: boxY + 35,
      size: 7.0,
      font,
      color: MUTED,
    });
    p1.drawText(`QA Reviewer: ${clipText(safeText(input.qaReviewerName), font, 6.5, 130)}`, {
      x: MARGIN_X + 10,
      y: boxY + 23,
      size: 6.5,
      font,
      color: MUTED,
    });
    p1.drawText(`Date: ${fmtLongDate(input.qaApprovedAtIso || input.issuedAtIso)}`, {
      x: MARGIN_X + 10,
      y: boxY + 11,
      size: 6.8,
      font,
      color: INK,
    });
    // Clean dashed official stamp placeholder area
    p1.drawRectangle({
      x: MARGIN_X + 150,
      y: boxY + 10,
      width: 96,
      height: 46,
      borderColor: BORDER_LIGHT,
      borderWidth: 0.6,
      borderDashArray: [3, 2],
    });
    drawCentered(p1, 'OFFICIAL STAMP', MARGIN_X + 150, boxY + 29, 96, font, 5.8, MUTED);

    // Right: Calibration Technician
    const tx = MARGIN_X + halfW;
    p1.drawText(clipText(safeText(input.technicianName, 'Not assigned'), fontBold, 8.2, 130), {
      x: tx + 10,
      y: boxY + 46,
      size: 8.2,
      font: fontBold,
      color: NAVY,
    });
    p1.drawText('Calibration Technician', { x: tx + 10, y: boxY + 35, size: 7.0, font, color: MUTED });
    p1.drawText(`Date: ${fmtLongDate(input.calibrationDate)}`, { x: tx + 10, y: boxY + 11, size: 6.8, font, color: INK });
    p1.drawRectangle({
      x: tx + 150,
      y: boxY + 10,
      width: 96,
      height: 46,
      borderColor: BORDER_LIGHT,
      borderWidth: 0.6,
      borderDashArray: [3, 2],
    });
    drawCentered(p1, 'CALIBRATION STAMP', tx + 150, boxY + 29, 96, font, 5.8, MUTED);

    y = boxY - 12;
  }

  // Compact QR Verification Bar (never exposes private storage paths or sensitive data)
  if (layout.showQrVerification) {
    const qrStripH = 54;
    const qrStripY = Math.max(FOOTER_Y + 10, y - qrStripH);
    p1.drawRectangle({
      x: MARGIN_X,
      y: qrStripY,
      width: CONTENT_W,
      height: qrStripH,
      color: GRAY_BAND,
      borderColor: BORDER_LIGHT,
      borderWidth: 0.6,
    });
    if (qrImage) {
      p1.drawImage(qrImage, { x: MARGIN_X + 8, y: qrStripY + 5, width: 44, height: 44 });
    }
    p1.drawText('DIGITAL CERTIFICATE VERIFICATION', {
      x: MARGIN_X + 60,
      y: qrStripY + 36,
      size: 7.4,
      font: fontBold,
      color: NAVY,
    });
    p1.drawText(
      `Scan the QR code to confirm authenticity, revision, and active/revoked status in the DTC Registry.${input.verificationCodeHint ? ` Ref code: ${safeText(input.verificationCodeHint)}` : ''}`,
      {
        x: MARGIN_X + 60,
        y: qrStripY + 24,
        size: 6.5,
        font,
        color: MUTED,
      }
    );
    p1.drawText(clipText(input.verificationUrl, font, 6.2, CONTENT_W - 72), {
      x: MARGIN_X + 60,
      y: qrStripY + 12,
      size: 6.2,
      font,
      color: NAVY,
    });
  }

  // ============================================================================
  // PAGE 2+ OF N: TEST RESULT (GROUPED MULTI-FUNCTION TABLE, AUTO-PAGINATED)
  // ============================================================================
  const { page: firstResPage, y: firstResY } = newPage(true);
  let rPage = firstResPage;
  let ryPos = firstResY;

  const drawSectionTitle = (page: PDFPage, text: string, currY: number): number => {
    drawCentered(page, text, MARGIN_X, currY, CONTENT_W, fontBold, 9.6, INK);
    const tw = fontBold.widthOfTextAtSize(text, 9.6);
    page.drawLine({
      start: { x: (PAGE_W - tw) / 2, y: currY - 2 },
      end: { x: (PAGE_W + tw) / 2, y: currY - 2 },
      thickness: 0.75,
      color: INK,
    });
    return currY - 16;
  };

  ryPos = drawSectionTitle(rPage, 'TEST RESULT', ryPos);

  // Define dynamic columns totaling CONTENT_W (523.28 pt)
  interface ColDef {
    key: string;
    label: string;
    sublabel?: string;
    width: number;
    align?: 'left' | 'center' | 'right';
  }

  const baseCols: ColDef[] = [
    { key: 'fn', label: 'Function', width: 78, align: 'center' },
    { key: 'range', label: 'Range', width: 50, align: 'center' },
    { key: 'setpoint', label: 'SetPoint', width: 42, align: 'right' },
    { key: 'unit', label: 'Unit', width: 30, align: 'center' },
    { key: 'ref', label: 'Ref.', width: 42, align: 'right' },
  ];
  if (layout.showAsFound) {
    baseCols.push(
      { key: 'af', label: 'As-Found', width: 44, align: 'right' },
      { key: 'afErr', label: 'AF Err.', width: 38, align: 'right' }
    );
  }
  if (layout.showAsLeft) {
    baseCols.push(
      { key: 'al', label: 'Mean/As-Left', sublabel: '(UUC)', width: 50, align: 'right' },
      { key: 'corr', label: 'Correction', width: 43, align: 'right' }
    );
  }
  baseCols.push(
    { key: 'll', label: 'Lower', sublabel: 'Limit', width: 38, align: 'right' },
    { key: 'ul', label: 'Upper', sublabel: 'Limit', width: 38, align: 'right' }
  );
  if (layout.showUncertainty) {
    baseCols.push({ key: 'unc', label: 'Exp. Unc.', sublabel: `(k=${fmtNum(input.coverageFactorK ?? 2, 1)}) ±`, width: 48, align: 'center' });
  }
  baseCols.push({ key: 'result', label: 'Result', width: 38, align: 'center' });

  // Scale widths proportionally to exact CONTENT_W
  const rawTotal = baseCols.reduce((sum, c) => sum + c.width, 0);
  const cols = baseCols.map((c) => ({ ...c, width: (c.width / rawTotal) * CONTENT_W }));

  const headerH = 28;
  const rowH = 16.5;

  const drawResultsTableHeader = (page: PDFPage, currY: number): number => {
    let cx = MARGIN_X;
    for (const c of cols) {
      page.drawRectangle({
        x: cx,
        y: currY - headerH,
        width: c.width,
        height: headerH,
        color: GRAY_HEADER,
        borderColor: BORDER,
        borderWidth: 0.6,
      });
      if (c.sublabel) {
        drawCentered(page, c.label, cx, currY - 11.5, c.width, fontBold, 6.2, INK);
        drawCentered(page, c.sublabel, cx, currY - 21, c.width, font, 5.6, MUTED);
      } else {
        drawCentered(page, c.label, cx, currY - 16.5, c.width, fontBold, 6.4, INK);
      }
      cx += c.width;
    }
    return currY - headerH;
  };

  ryPos = drawResultsTableHeader(rPage, ryPos);

  if (input.measurements.length === 0) {
    rPage.drawRectangle({
      x: MARGIN_X,
      y: ryPos - 26,
      width: CONTENT_W,
      height: 26,
      borderColor: BORDER,
      borderWidth: 0.6,
      color: rgb(1, 1, 1),
    });
    drawCentered(rPage, 'No calibration measurement readings recorded.', MARGIN_X, ryPos - 16, CONTENT_W, font, 7.6, MUTED);
    ryPos -= 32;
  } else {
    // Group consecutive rows by function_name so each group renders cleanly like DTC 26 10 34
    const groups: Array<{ name: string; rows: CertificatePdfMeasurementRow[] }> = [];
    for (const row of input.measurements) {
      const fnName = safeText(row.function_name, 'General Measurements');
      const last = groups[groups.length - 1];
      if (last && last.name === fnName) {
        last.rows.push(row);
      } else {
        groups.push({ name: fnName, rows: [row] });
      }
    }

    for (const group of groups) {
      let groupStartIdx = 0;
      while (groupStartIdx < group.rows.length) {
        const availableRows = Math.floor((ryPos - (FOOTER_Y + 28)) / rowH);
        if (availableRows < 1) {
          const next = newPage(true);
          rPage = next.page;
          ryPos = drawSectionTitle(rPage, 'TEST RESULT (CONTINUED)', next.y);
          ryPos = drawResultsTableHeader(rPage, ryPos);
          continue;
        }
        const chunk = group.rows.slice(groupStartIdx, groupStartIdx + availableRows);
        const chunkTopY = ryPos;
        const chunkH = chunk.length * rowH;

        chunk.forEach((m, idx) => {
          const rowTop = chunkTopY - idx * rowH;
          const rowBottom = rowTop - rowH;
          const bg = idx % 2 === 1 ? GRAY_BAND : rgb(1, 1, 1);
          const afReading = m.as_found_indicated ?? m.indicated_value ?? null;
          const alReading = m.as_left_indicated ?? null;
          const displayMean = alReading ?? afReading;
          const corrVal =
            m.correction_as_left !== null && m.correction_as_left !== undefined
              ? m.correction_as_left
              : m.correction_as_found;
          const rowStatus = m.pass_fail_as_left && m.pass_fail_as_left !== 'unrated'
            ? m.pass_fail_as_left
            : m.pass_fail_as_found;

          const valMap: Record<string, string> = {
            fn: '',
            range: safeText(m.range_label, '-'),
            setpoint: safeText(m.nominal_value, safeText(m.parameter_name, '-')),
            unit: safeText(m.unit, '-'),
            ref: safeText(m.reference_value, '-'),
            af: afReading ? safeText(afReading) : 'N/A',
            afErr: m.error_as_found !== null && m.error_as_found !== undefined ? fmtNum(m.error_as_found, 4) : 'N/A',
            al: displayMean ? safeText(displayMean) : 'N/A',
            corr: corrVal !== null && corrVal !== undefined ? fmtNum(corrVal, 4) : 'N/A',
            ll: m.lower_limit !== null && m.lower_limit !== undefined ? fmtNum(m.lower_limit, 4) : 'N/A',
            ul: m.upper_limit !== null && m.upper_limit !== undefined ? fmtNum(m.upper_limit, 4) : 'N/A',
            unc: m.expanded_uncertainty !== null && m.expanded_uncertainty !== undefined ? fmtSciOrFixed(m.expanded_uncertainty) : 'N/A',
            result: statusText(rowStatus),
          };

          let cx = MARGIN_X;
          for (const c of cols) {
            if (c.key === 'fn') {
              // Drawn once across merged group height below
              cx += c.width;
              continue;
            }
            rPage.drawRectangle({
              x: cx,
              y: rowBottom,
              width: c.width,
              height: rowH,
              color: bg,
              borderColor: BORDER_LIGHT,
              borderWidth: 0.5,
            });
            const cellColor = c.key === 'result' ? statusColor(rowStatus) : INK;
            const cellFont = c.key === 'result' ? fontBold : font;
            const textY = rowBottom + 5.6;
            const txt = valMap[c.key] ?? '-';
            if (c.align === 'right') {
              drawRight(rPage, clipText(txt, cellFont, 6.2, c.width - 5), cx + c.width - 3, textY, cellFont, 6.2, cellColor);
            } else {
              drawCentered(rPage, txt, cx, textY, c.width, cellFont, 6.2, cellColor);
            }
            cx += c.width;
          }
        });

        // Merged left Function cell (exact visual structure of DTC 26 10 34 Page 2)
        const fnColW = cols[0].width;
        rPage.drawRectangle({
          x: MARGIN_X,
          y: chunkTopY - chunkH,
          width: fnColW,
          height: chunkH,
          color: rgb(1, 1, 1),
          borderColor: BORDER,
          borderWidth: 0.65,
        });
        const fnLines = wrapText(group.name.toUpperCase(), fontBold, 6.3, fnColW - 8).slice(0, 3);
        const fnBlockH = fnLines.length * 7.8;
        let fnLineY = chunkTopY - chunkH / 2 + fnBlockH / 2 - 6;
        for (const fl of fnLines) {
          drawCentered(rPage, fl, MARGIN_X, fnLineY, fnColW, fontBold, 6.3, NAVY);
          fnLineY -= 7.8;
        }

        ryPos = chunkTopY - chunkH;
        groupStartIdx += chunk.length;
      }
    }
  }

  // Optional Adjustment Record note right underneath TEST RESULT
  if (input.adjustmentPerformed || input.adjustmentNotes) {
    if (ryPos - 36 < FOOTER_Y + 20) {
      const next = newPage(true);
      rPage = next.page;
      ryPos = next.y;
    }
    ryPos -= 10;
    const adjText = `Adjustment Performed: ${input.adjustmentPerformed ? 'YES' : 'NO'}${input.adjustmentNotes ? ` — ${safeText(input.adjustmentNotes)}` : ''}`;
    const adjLines = wrapText(adjText, font, 7.2, CONTENT_W - 14).slice(0, 3);
    const boxH = Math.max(20, adjLines.length * 9.5 + 8);
    rPage.drawRectangle({
      x: MARGIN_X,
      y: ryPos - boxH,
      width: CONTENT_W,
      height: boxH,
      color: GRAY_BAND,
      borderColor: BORDER_LIGHT,
      borderWidth: 0.6,
    });
    let ay = ryPos - 11;
    for (const line of adjLines) {
      rPage.drawText(line, { x: MARGIN_X + 7, y: ay, size: 7.2, font, color: INK });
      ay -= 9.5;
    }
    ryPos -= boxH + 6;
  }

  // Optional GUM Uncertainty Budget Table
  if (layout.showUncertaintyBudget && input.uncertaintyBudget && input.uncertaintyBudget.length > 0) {
    if (ryPos - 110 < FOOTER_Y + 20) {
      const next = newPage(true);
      rPage = next.page;
      ryPos = next.y;
    } else {
      ryPos -= 18;
    }
    ryPos = drawSectionTitle(rPage, 'MEASUREMENT UNCERTAINTY BUDGET (GUM)', ryPos);
    const uCols: ColDef[] = [
      { key: 'src', label: 'Source of Uncertainty', width: 175, align: 'left' },
      { key: 'type', label: 'Type', width: 38, align: 'center' },
      { key: 'dist', label: 'Distribution', width: 70, align: 'center' },
      { key: 'val', label: 'Half-Width', width: 60, align: 'right' },
      { key: 'div', label: 'Divisor', width: 46, align: 'right' },
      { key: 'ci', label: 'ci', width: 36, align: 'right' },
      { key: 'ui', label: 'Std. Unc. ui', width: 58, align: 'right' },
      { key: 'pct', label: 'Contrib %', width: 40, align: 'right' },
    ];
    const uSum = uCols.reduce((s, c) => s + c.width, 0);
    const scaledU = uCols.map((c) => ({ ...c, width: (c.width / uSum) * CONTENT_W }));

    let ucx = MARGIN_X;
    for (const c of scaledU) {
      rPage.drawRectangle({ x: ucx, y: ryPos - 18, width: c.width, height: 18, color: GRAY_HEADER, borderColor: BORDER, borderWidth: 0.6 });
      drawCentered(rPage, c.label, ucx, ryPos - 11.5, c.width, fontBold, 6.2, INK);
      ucx += c.width;
    }
    ryPos -= 18;

    for (let i = 0; i < input.uncertaintyBudget.length; i += 1) {
      if (ryPos - 16 < FOOTER_Y + 24) {
        const next = newPage(true);
        rPage = next.page;
        ryPos = drawSectionTitle(rPage, 'UNCERTAINTY BUDGET (CONTINUED)', next.y);
      }
      const u = input.uncertaintyBudget[i];
      const bg = i % 2 === 1 ? GRAY_BAND : rgb(1, 1, 1);
      const map: Record<string, string> = {
        src: safeText(u.source_name),
        type: `Type ${safeText(u.uncertainty_type)}`,
        dist: safeText(u.distribution),
        val: fmtNum(u.half_width_value, 5),
        div: fmtNum(u.divisor, 3),
        ci: fmtNum(u.sensitivity_coeff, 2),
        ui: fmtSciOrFixed(u.standard_uncertainty),
        pct: u.percent_contribution !== null && u.percent_contribution !== undefined ? `${fmtNum(u.percent_contribution, 1)}%` : '-',
      };
      ucx = MARGIN_X;
      for (const c of scaledU) {
        rPage.drawRectangle({ x: ucx, y: ryPos - 15, width: c.width, height: 15, color: bg, borderColor: BORDER_LIGHT, borderWidth: 0.5 });
        const txt = map[c.key] ?? '-';
        if (c.align === 'left') {
          rPage.drawText(clipText(txt, font, 6.2, c.width - 6), { x: ucx + 4, y: ryPos - 10, size: 6.2, font, color: INK });
        } else if (c.align === 'right') {
          drawRight(rPage, clipText(txt, font, 6.2, c.width - 6), ucx + c.width - 3, ryPos - 10, font, 6.2, INK);
        } else {
          drawCentered(rPage, txt, ucx, ryPos - 10, c.width, font, 6.2, INK);
        }
        ucx += c.width;
      }
      ryPos -= 15;
    }

    ryPos -= 6;
    const uSummaryLine = `Combined uc = ${fmtSciOrFixed(input.combinedUncertainty)} ${safeText(input.uncertaintyUnit, '')}   |   Coverage k = ${fmtNum(input.coverageFactorK ?? 2, 2)}   |   Expanded U = ±${fmtSciOrFixed(input.expandedUncertainty)} ${safeText(input.uncertaintyUnit, '')}${input.effectiveDof ? `   |   veff = ${fmtNum(input.effectiveDof, 1)}` : ''}`;
    rPage.drawText(clipText(uSummaryLine, fontBold, 7.2, CONTENT_W), { x: MARGIN_X, y: ryPos - 8, size: 7.2, font: fontBold, color: NAVY });
    ryPos -= 18;
  }

  // ============================================================================
  // FINAL PAGE: REFERENCE STANDARD USED + SIGNATURES + END OF CERTIFICATE
  // ============================================================================
  const { page: sPage, y: sStartY } = newPage(true);
  let sy = sStartY;

  if (layout.showReferenceStandards) {
    sy = drawSectionTitle(sPage, 'REFERENCE STANDARD USED', sy);
    const stdCols: ColDef[] = [
      { key: 'id', label: 'ID No.', width: 58, align: 'center' },
      { key: 'desc', label: 'Reference Standard Description', width: 265, align: 'left' },
      { key: 'sn', label: 'Serial No.', width: 76, align: 'center' },
      { key: 'cal', label: 'Cal Date', width: 62, align: 'center' },
      { key: 'due', label: 'Due Date', width: 62, align: 'center' },
    ];
    const stdSum = stdCols.reduce((s, c) => s + c.width, 0);
    const scaledStd = stdCols.map((c) => ({ ...c, width: (c.width / stdSum) * CONTENT_W }));

    let scx = MARGIN_X;
    for (const c of scaledStd) {
      sPage.drawRectangle({ x: scx, y: sy - 18, width: c.width, height: 18, color: GRAY_HEADER, borderColor: BORDER, borderWidth: 0.65 });
      drawCentered(sPage, c.label, scx, sy - 11.5, c.width, fontBold, 7.0, INK);
      scx += c.width;
    }
    sy -= 18;

    const standards = input.referenceStandards || [];
    if (standards.length === 0) {
      sPage.drawRectangle({ x: MARGIN_X, y: sy - 24, width: CONTENT_W, height: 24, borderColor: BORDER_LIGHT, borderWidth: 0.6, color: rgb(1, 1, 1) });
      drawCentered(sPage, 'No reference standards were linked to this work order.', MARGIN_X, sy - 14.5, CONTENT_W, font, 7.4, MUTED);
      sy -= 24;
    } else {
      for (let i = 0; i < standards.length; i += 1) {
        const s = standards[i];
        const descParts = [safeText(s.name)];
        if (s.certificate_number) descParts.push(`CER#${safeText(s.certificate_number)}`);
        if (s.traceability_source) descParts.push(`Traceability: ${safeText(s.traceability_source)}`);
        const descStr = descParts.join('  ');
        const descLines = wrapText(descStr, font, 6.8, scaledStd[1].width - 8).slice(0, 2);
        const rh = Math.max(18, descLines.length * 8.8 + 7);
        if (sy - rh < FOOTER_Y + 120) {
          const next = newPage(true);
          sy = drawSectionTitle(next.page, 'REFERENCE STANDARD USED (CONTINUED)', next.y);
          // For overflow, draw onto current final page reference
          scx = MARGIN_X;
          for (const c of scaledStd) {
            next.page.drawRectangle({ x: scx, y: sy - 18, width: c.width, height: 18, color: GRAY_HEADER, borderColor: BORDER, borderWidth: 0.65 });
            drawCentered(next.page, c.label, scx, sy - 11.5, c.width, fontBold, 7.0, INK);
            scx += c.width;
          }
          sy -= 18;
        }
        const targetPage = pages[pages.length - 1];
        const bg = i % 2 === 1 ? GRAY_BAND : rgb(1, 1, 1);
        scx = MARGIN_X;
        for (const c of scaledStd) {
          targetPage.drawRectangle({ x: scx, y: sy - rh, width: c.width, height: rh, color: bg, borderColor: BORDER_LIGHT, borderWidth: 0.55 });
          if (c.key === 'id') {
            drawCentered(targetPage, safeText(s.asset_tag, 'N/A'), scx, sy - rh / 2 - 2.2, c.width, fontBold, 6.8, NAVY);
          } else if (c.key === 'desc') {
            let dy = sy - 9.5;
            for (const dl of descLines) {
              targetPage.drawText(dl, { x: scx + 4, y: dy, size: 6.8, font, color: INK });
              dy -= 8.8;
            }
          } else if (c.key === 'sn') {
            drawCentered(targetPage, safeText(s.serial_number, 'N/A'), scx, sy - rh / 2 - 2.2, c.width, font, 6.8, INK);
          } else if (c.key === 'cal') {
            drawCentered(targetPage, s.calibration_date ? fmtLongDate(s.calibration_date) : 'N/A', scx, sy - rh / 2 - 2.2, c.width, font, 6.2, INK);
          } else if (c.key === 'due') {
            drawCentered(targetPage, s.next_due_date ? fmtLongDate(s.next_due_date) : 'N/A', scx, sy - rh / 2 - 2.2, c.width, font, 6.2, INK);
          }
          scx += c.width;
        }
        sy -= rh;
      }
    }
    sy -= 34;
  }

  const endPage = pages[pages.length - 1];
  if (layout.showSignatures) {
    // Calibrated By | Stamp block positioned cleanly on the right echoing DTC 26 10 34 Page 3
    const sigX = MARGIN_X + CONTENT_W * 0.52;
    const sigW = CONTENT_W * 0.48;
    endPage.drawText('Calibrated By', { x: sigX + 12, y: sy, size: 8.0, font: fontBold, color: INK });
    endPage.drawText('Stamp', { x: sigX + 132, y: sy, size: 8.0, font: fontBold, color: INK });
    endPage.drawText(clipText(safeText(input.technicianName, 'Not assigned'), fontBold, 8.2, 118), {
      x: sigX + 12,
      y: sy - 16,
      size: 8.2,
      font: fontBold,
      color: NAVY,
    });
    endPage.drawText(fmtLongDate(input.calibrationDate), { x: sigX + 12, y: sy - 32, size: 7.4, font, color: INK });
    endPage.drawRectangle({
      x: sigX + 124,
      y: sy - 48,
      width: sigW - 130,
      height: 44,
      borderColor: BORDER_LIGHT,
      borderWidth: 0.6,
      borderDashArray: [3, 2],
    });
    drawCentered(endPage, 'DTC STAMP', sigX + 124, sy - 29, sigW - 130, font, 5.8, MUTED);

    // Compact QR reminder on left of signature block
    if (layout.showQrVerification && qrImage) {
      endPage.drawImage(qrImage, { x: MARGIN_X + 6, y: sy - 48, width: 46, height: 46 });
      endPage.drawText('Verify Authenticity', { x: MARGIN_X + 60, y: sy - 16, size: 7.4, font: fontBold, color: NAVY });
      endPage.drawText(`Cert: ${certNumber}  |  Rev ${revisionNumber}`, { x: MARGIN_X + 60, y: sy - 28, size: 6.5, font, color: MUTED });
      if (input.verificationCodeHint) {
        endPage.drawText(`Registry Code: ${safeText(input.verificationCodeHint)}`, { x: MARGIN_X + 60, y: sy - 39, size: 6.5, font, color: MUTED });
      }
    }
    sy -= 78;
  }

  // Centered gray "........... End of Certificate ..........." divider strip
  endPage.drawRectangle({
    x: MARGIN_X,
    y: sy - 14,
    width: CONTENT_W,
    height: 14,
    color: GRAY_BAND,
  });
  drawCentered(endPage, '........... End of Certificate ...........', MARGIN_X, sy - 10, CONTENT_W, fontBold, 7.2, MUTED);

  // Second pass: stamp "Page Number : X of N" and footer on every page
  const totalPages = pages.length;
  pages.forEach((p, idx) => drawFooter(p, idx, totalPages));

  return pdfDoc.save();
}
