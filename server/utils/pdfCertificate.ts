import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';

export interface CertificatePdfInput {
  documentReference: string;
  workOrderReference: string;
  customerName: string;
  instrumentName: string;
  assetTag: string;
  serialNumber: string;
  manufacturer: string;
  model: string;
  issuedAtIso: string;
  qaReviewerName: string;
  verificationUrl: string;
  measurements: Array<{
    parameter_name: string;
    unit: string;
    nominal_value: string | null;
    reference_value: string | null;
    indicated_value: string | null;
    notes: string | null;
  }>;
}

/**
 * Generates a real PDF calibration record summary from approved database rows,
 * embedding a QR verification code linking strictly to a hashed-token endpoint.
 * Intentionally contains NO invented calibration formulas, tolerances,
 * uncertainty calculations, or ISO compliance claims.
 */
export async function generateCertificatePdf(input: CertificatePdfInput): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4 portrait
  const { width, height } = page.getSize();

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const navy = rgb(0.043, 0.169, 0.282); // #0B2B48
  const red = rgb(0.851, 0.125, 0.078); // #D92014
  const taupe = rgb(0.459, 0.431, 0.384); // #756E62
  const borderGray = rgb(0.86, 0.88, 0.9);
  const lightSurface = rgb(0.957, 0.965, 0.973);

  // Header band
  page.drawRectangle({ x: 0, y: height - 92, width, height: 92, color: navy });
  page.drawRectangle({ x: 0, y: height - 96, width, height: 4, color: red });

  page.drawText('DTC CALIBRATION MANAGEMENT SYSTEM', {
    x: 42,
    y: height - 42,
    size: 16,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText('Dorar Tammam Contracting EST  |  Riyadh, Saudi Arabia', {
    x: 42,
    y: height - 62,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.82, 0.85, 0.89),
  });
  page.drawText('Approved Calibration Record Summary', {
    x: 42,
    y: height - 78,
    size: 9.5,
    font: fontBold,
    color: rgb(0.98, 0.72, 0.7),
  });

  // Reference summary box
  let y = height - 130;
  page.drawRectangle({
    x: 42,
    y: y - 16,
    width: width - 84,
    height: 36,
    color: lightSurface,
    borderColor: borderGray,
    borderWidth: 1,
  });

  page.drawText(`Document Ref: ${input.documentReference}`, {
    x: 54,
    y: y - 2,
    size: 10,
    font: fontBold,
    color: navy,
  });
  page.drawText(`Work Order: ${input.workOrderReference}`, {
    x: 245,
    y: y - 2,
    size: 10,
    font: fontRegular,
    color: navy,
  });
  page.drawText(`Issued: ${new Date(input.issuedAtIso).toISOString().slice(0, 10)}`, {
    x: 430,
    y: y - 2,
    size: 10,
    font: fontRegular,
    color: navy,
  });

  // Equipment & Customer Metadata
  y -= 52;
  page.drawText('INSTRUMENT & CUSTOMER RECORD', {
    x: 42,
    y,
    size: 9.5,
    font: fontBold,
    color: taupe,
  });
  y -= 8;
  page.drawLine({ start: { x: 42, y }, end: { x: width - 42, y }, thickness: 1, color: borderGray });

  const fields: Array<[string, string]> = [
    ['Customer Organization', input.customerName],
    ['Instrument Name', input.instrumentName],
    ['Asset Tag', input.assetTag || '—'],
    ['Manufacturer / Model', [input.manufacturer, input.model].filter(Boolean).join(' / ') || '—'],
    ['Serial Number', input.serialNumber || '—'],
    ['QA Reviewer', input.qaReviewerName || '—'],
  ];

  y -= 18;
  for (let i = 0; i < fields.length; i += 2) {
    const [k1, v1] = fields[i];
    const [k2, v2] = fields[i + 1] ?? ['', ''];
    page.drawText(k1, { x: 42, y, size: 8, font: fontBold, color: taupe });
    page.drawText(v1.slice(0, 48), { x: 42, y: y - 13, size: 10, font: fontRegular, color: navy });

    if (k2) {
      page.drawText(k2, { x: 310, y, size: 8, font: fontBold, color: taupe });
      page.drawText(v2.slice(0, 48), { x: 310, y: y - 13, size: 10, font: fontRegular, color: navy });
    }
    y -= 36;
  }

  // Recorded observations table
  y -= 10;
  page.drawText('RECORDED OBSERVATIONS (USER-ENTERED VALUES)', {
    x: 42,
    y,
    size: 9.5,
    font: fontBold,
    color: taupe,
  });
  y -= 10;

  page.drawRectangle({ x: 42, y: y - 20, width: width - 84, height: 22, color: navy });
  const cols = [
    { label: 'Parameter', x: 50 },
    { label: 'Unit', x: 185 },
    { label: 'Nominal', x: 245 },
    { label: 'Reference', x: 325 },
    { label: 'Indicated', x: 405 },
    { label: 'Notes', x: 480 },
  ];
  for (const col of cols) {
    page.drawText(col.label, {
      x: col.x,
      y: y - 13,
      size: 8.5,
      font: fontBold,
      color: rgb(1, 1, 1),
    });
  }

  y -= 22;
  const maxRows = 14;
  const rows = input.measurements.slice(0, maxRows);

  if (rows.length === 0) {
    page.drawRectangle({
      x: 42,
      y: y - 24,
      width: width - 84,
      height: 24,
      borderColor: borderGray,
      borderWidth: 0.75,
    });
    page.drawText('No measurement observation rows were attached to this work order.', {
      x: 50,
      y: y - 16,
      size: 8.5,
      font: fontRegular,
      color: taupe,
    });
    y -= 24;
  } else {
    rows.forEach((row, idx) => {
      const rowY = y - 22;
      if (idx % 2 === 1) {
        page.drawRectangle({ x: 42, y: rowY, width: width - 84, height: 22, color: lightSurface });
      }
      page.drawRectangle({
        x: 42,
        y: rowY,
        width: width - 84,
        height: 22,
        borderColor: borderGray,
        borderWidth: 0.5,
      });

      page.drawText((row.parameter_name || '—').slice(0, 24), { x: 50, y: rowY + 7, size: 8, font: fontRegular, color: navy });
      page.drawText((row.unit || '—').slice(0, 10), { x: 185, y: rowY + 7, size: 8, font: fontRegular, color: navy });
      page.drawText((row.nominal_value || '—').slice(0, 12), { x: 245, y: rowY + 7, size: 8, font: fontRegular, color: navy });
      page.drawText((row.reference_value || '—').slice(0, 12), { x: 325, y: rowY + 7, size: 8, font: fontRegular, color: navy });
      page.drawText((row.indicated_value || '—').slice(0, 12), { x: 405, y: rowY + 7, size: 8, font: fontRegular, color: navy });
      page.drawText((row.notes || '—').slice(0, 14), { x: 480, y: rowY + 7, size: 8, font: fontRegular, color: taupe });
      y = rowY;
    });
  }

  if (input.measurements.length > maxRows) {
    y -= 14;
    page.drawText(
      `Showing first ${maxRows} of ${input.measurements.length} recorded observation rows.`,
      { x: 42, y, size: 8, font: fontRegular, color: taupe }
    );
  }

  // QR Verification footer block
  const qrDataUrl = await QRCode.toDataURL(input.verificationUrl, {
    margin: 1,
    width: 180,
    color: { dark: '#0B2B48', light: '#FFFFFF' },
  });
  const qrBase64 = qrDataUrl.split(',')[1];
  const qrBytes = Buffer.from(qrBase64, 'base64');
  const qrImage = await pdfDoc.embedPng(qrBytes);

  const footerTop = 148;
  page.drawLine({
    start: { x: 42, y: footerTop },
    end: { x: width - 42, y: footerTop },
    thickness: 1,
    color: borderGray,
  });

  page.drawImage(qrImage, { x: 42, y: 46, width: 88, height: 88 });

  page.drawText('DOCUMENT VERIFICATION', {
    x: 146,
    y: 120,
    size: 9,
    font: fontBold,
    color: navy,
  });
  page.drawText(
    'Scan the QR code to verify document status against the DTC registry.',
    { x: 146, y: 104, size: 8.5, font: fontRegular, color: taupe }
  );
  page.drawText(
    'Verification confirms issuance status only. Tolerance limits and compliance',
    { x: 146, y: 88, size: 8, font: fontRegular, color: taupe }
  );
  page.drawText(
    'declarations are managed separately under authorized laboratory procedures.',
    { x: 146, y: 76, size: 8, font: fontRegular, color: taupe }
  );
  page.drawText(`Issued by Dorar Tammam Contracting EST · ${input.documentReference}`, {
    x: 146,
    y: 54,
    size: 7.5,
    font: fontRegular,
    color: navy,
  });

  return pdfDoc.save();
}
