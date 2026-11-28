import PDFDocument from 'pdfkit';
import path from 'path';
import { fileURLToPath } from 'url';

const CERT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'cert');
const ASSET = (name) => path.join(CERT_DIR, name);

const TEAL = '#008B92';
const CORAL = '#FF6B4A';
const NAVY = '#103D4B';
const MUTED = '#5C6B73';

export function fmtCertDate(d) {
  if (!d) return '';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' });
}

function fitFontSize(doc, text, font, maxWidth, maxSize, minSize = 10) {
  let size = maxSize;
  doc.font(font).fontSize(size);
  while (size > minSize && doc.widthOfString(text) > maxWidth) {
    size -= 0.5;
    doc.fontSize(size);
  }
  return size;
}

function drawCircuitPattern(doc, borderX, y, dirX = 1) {
  // Draws subtle circuit traces emerging from the inner border (dirX = 1 for left, -1 for right)
  doc.save();
  doc.translate(borderX, y);
  doc.scale(dirX, 1);
  doc.strokeColor('#DCE3EA').lineWidth(1.1);

  doc.moveTo(0, 0).lineTo(36, 0).lineTo(54, 18).lineTo(96, 18).stroke();
  doc.circle(99, 18, 2.6).stroke();

  doc.moveTo(0, 22).lineTo(24, 22).lineTo(40, 38).lineTo(68, 38).stroke();
  doc.circle(71, 38, 2.6).stroke();

  doc.moveTo(0, 44).lineTo(48, 44).lineTo(64, 60).lineTo(114, 60).stroke();
  doc.circle(117, 60, 2.6).stroke();

  doc.moveTo(0, 68).lineTo(20, 68).lineTo(32, 80).lineTo(46, 80).stroke();
  doc.circle(49, 80, 2.6).stroke();

  doc.restore();
}

/**
 * Renders the exact Eco Friendly Tech Solutions Certificate of Completion into a PDFKit document
 * matching the original reference certificate design and A4 landscape dimensions.
 */
export function generateCertificatePdfBuffer({
  studentName,
  courseName,
  trainingStartDate,
  completionDate,
  issueDate,
  certificateNo,
}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width; // 841.89
    const H = doc.page.height; // 595.28

    // Pure white canvas + subtle wave watermark matching original
    doc.rect(0, 0, W, H).fill('#FFFFFF');
    try {
      doc.save();
      doc.opacity(0.025);
      doc.image(ASSET('wave.png'), 0, 0, { width: W, height: H });
      doc.restore();
    } catch { /* wave optional */ }

    // Four geometric corner brackets matching original reference (sharp page edges, 45° ends, uniform gap to border)
    const armX = 148;
    const armY = 128;
    const t = 14;
    const cIn = 64;
    doc.fillColor(CORAL).polygon([0, 0], [armX, 0], [armX - t, t], [cIn, t], [t, cIn], [t, armY - t], [0, armY]).fill();
    doc.fillColor(TEAL).polygon([W, 0], [W - armX, 0], [W - armX + t, t], [W - cIn, t], [W - t, cIn], [W - t, armY - t], [W, armY]).fill();
    doc.fillColor(TEAL).polygon([0, H], [armX, H], [armX - t, H - t], [cIn, H - t], [t, H - cIn], [t, H - armY + t], [0, H - armY]).fill();
    doc.fillColor(CORAL).polygon([W, H], [W - armX, H], [W - armX + t, H - t], [W - cIn, H - t], [W - t, H - cIn], [W - t, H - armY + t], [W, H - armY]).fill();

    // Outer chamfered teal border (parallel to corner brackets)
    const m1 = 22;
    const ch1 = 46;
    doc.lineWidth(2.4).strokeColor(TEAL).polygon(
      [m1 + ch1, m1], [W - m1 - ch1, m1],
      [W - m1, m1 + ch1], [W - m1, H - m1 - ch1],
      [W - m1 - ch1, H - m1], [m1 + ch1, H - m1],
      [m1, H - m1 - ch1], [m1, m1 + ch1]
    ).stroke();

    // Inner chamfered coral border (uniform 8pt spacing)
    const m2 = 30;
    const ch2 = 42;
    doc.lineWidth(1.15).strokeColor(CORAL).polygon(
      [m2 + ch2, m2], [W - m2 - ch2, m2],
      [W - m2, m2 + ch2], [W - m2, H - m2 - ch2],
      [W - m2 - ch2, H - m2], [m2 + ch2, H - m2],
      [m2, H - m2 - ch2], [m2, m2 + ch2]
    ).stroke();

    // Subtle circuit-board art anchored to the inner borders
    drawCircuitPattern(doc, W - m2, 114, -1);
    drawCircuitPattern(doc, m2, H - 208, 1);

    // Original Eco Friendly Tech Solutions logo (transparent padding compensated)
    try {
      doc.image(ASSET('logo.png'), W / 2 - 102, -6, { fit: [204, 204], align: 'center', valign: 'center' });
    } catch { /* logo optional */ }

    // CERTIFICATE heading
    doc.fillColor(TEAL).font('Times-Roman').fontSize(48).text('CERTIFICATE', 0, 166, { align: 'center', characterSpacing: 2.5 });

    // OF COMPLETION with coral flanking lines and teal end dots
    doc.fillColor(MUTED).font('Helvetica').fontSize(14.5).text('OF COMPLETION', 0, 222, { align: 'center', characterSpacing: 1.5 });
    doc.strokeColor(CORAL).lineWidth(1).moveTo(254, 229).lineTo(334, 229).stroke();
    doc.strokeColor(CORAL).lineWidth(1).moveTo(W - 334, 229).lineTo(W - 254, 229).stroke();
    doc.fillColor(TEAL).circle(254, 229, 2.8).fill();
    doc.fillColor(TEAL).circle(W - 254, 229, 2.8).fill();

    // Left Original Gold Seal + Think · Learn · Transform
    try {
      doc.image(ASSET('gold-seal.png'), 56, 226, { fit: [136, 136], align: 'center', valign: 'center' });
      doc.fillColor('#FFFFFF').font('Helvetica').fontSize(7.2);
      doc.text('Think', 90, 263, { width: 68, align: 'center' });
      doc.text('Learn', 90, 273, { width: 68, align: 'center' });
      doc.text('Transform', 90, 283, { width: 68, align: 'center' });
    } catch { /* seal optional */ }

    // Right Original MSME Seal with crisp circular border
    try {
      doc.save();
      doc.circle(W - 122, 294, 45).lineWidth(0.9).fillAndStroke('#FFFFFF', '#64748B');
      doc.image(ASSET('msme-seal.png'), W - 160, 256, { fit: [76, 76], align: 'center', valign: 'center' });
      doc.restore();
    } catch { /* msme optional */ }

    // Body copy & dynamic fields
    doc.fillColor(MUTED).font('Helvetica').fontSize(12).text('THIS IS TO CERTIFY THAT', 0, 262, { align: 'center', characterSpacing: 1 });

    // Student Name (centered above the name line, auto-fitted to available width)
    const nameStr = String(studentName || 'Student Name').trim();
    const nameWidth = W - 360;
    const nameSize = fitFontSize(doc, nameStr, 'Helvetica-Bold', nameWidth, 24, 13);
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(nameSize)
      .text(nameStr, 180, 298 + (24 - nameSize) * 0.45, { width: nameWidth, align: 'center' });
    doc.strokeColor('#6BAEB2').lineWidth(1).moveTo(222, 332).lineTo(W - 222, 332).stroke();

    doc.fillColor(MUTED).font('Helvetica').fontSize(11)
      .text('HAS SUCCESSFULLY COMPLETED THE TRAINING PROGRAM IN', 0, 346, { align: 'center', characterSpacing: 0.7 });

    // Course Name (centered in the space above the ON line, auto-fitted)
    const courseStr = String(courseName || 'Course Name').trim();
    const courseWidth = W - 340;
    const courseSize = fitFontSize(doc, courseStr, 'Helvetica-Bold', courseWidth, 16, 11);
    doc.fillColor(TEAL).font('Helvetica-Bold').fontSize(courseSize)
      .text(courseStr, 170, 372 + (16 - courseSize) * 0.4, { width: courseWidth, align: 'center' });

    // Original "ON" divider line
    const onLineY = 407;
    doc.strokeColor('#6BAEB2').lineWidth(0.9).moveTo(192, onLineY).lineTo(398, onLineY).stroke();
    doc.strokeColor('#6BAEB2').lineWidth(0.9).moveTo(W - 398, onLineY).lineTo(W - 192, onLineY).stroke();
    doc.fillColor(MUTED).font('Helvetica').fontSize(11).text('ON', 0, onLineY - 5.5, { align: 'center', characterSpacing: 0.8 });

    // Training Period: single clean centered line below ON (auto-fitted, never overlapping)
    const startStr = fmtCertDate(trainingStartDate);
    const compStr = fmtCertDate(completionDate || issueDate || new Date());
    const periodText = startStr ? `${startStr} – ${compStr}` : compStr;
    const periodWidth = W - 340;
    const periodSize = fitFontSize(doc, periodText, 'Helvetica-Bold', periodWidth, 11.5, 8.5);
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(periodSize)
      .text(periodText, 170, 420, { width: periodWidth, align: 'center', lineBreak: false });

    doc.fillColor(MUTED).font('Helvetica').fontSize(11)
      .text('WITH DEDICATION AND EXCELLENCE.', 0, 444, { align: 'center', characterSpacing: 0.6 })
      .text('WE WISH THEM ALL THE BEST FOR THEIR FUTURE ENDEAVORS.', 0, 463, { align: 'center', characterSpacing: 0.6 });

    // Original Signatures (CEO & HR) — no extra underline, matching reference PDF
    try {
      doc.image(ASSET('sig-ceo.png'), 172, 468, { fit: [145, 72], align: 'center', valign: 'bottom' });
    } catch { /* fallback */ }
    doc.fillColor('#0F172A').font('Helvetica').fontSize(11.5)
      .text('Chief Executive Officer', 150, 534, { width: 190, align: 'center' });

    try {
      doc.image(ASSET('sig-hr.png'), W - 318, 440, { fit: [152, 115], align: 'center', valign: 'bottom' });
    } catch { /* fallback */ }
    doc.fillColor('#0F172A').font('Helvetica').fontSize(11.5)
      .text('Human Resource Manager', W - 337, 534, { width: 190, align: 'center' });

    // Certificate ID & Issue Date footer (cleanly inside inner border)
    doc.fillColor('#64748B').font('Helvetica').fontSize(8)
      .text(`Certificate ID: ${certificateNo || 'PREVIEW'}   •   Issued on: ${fmtCertDate(issueDate || new Date())}`, 0, H - 40, { align: 'center' });

    doc.end();
  });
}
