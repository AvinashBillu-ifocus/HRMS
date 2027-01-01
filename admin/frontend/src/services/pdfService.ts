import { jsPDF } from 'jspdf';
import type { Client, JoiningCandidate, OfferedCandidate } from '../types/hrms';
import type { GeneratedInvoiceRecord } from './billingStore';
import { formatDate, formatINR, getFullName } from '../utils/formatters';
import { convertAmountToIndianWords } from '../utils/numberToWords';

export function buildOfferPdfFileName(candidate: OfferedCandidate): string {
  const safeName = getFullName(candidate)
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return `Offer_Letter_${candidate.candidateId}_${safeName || 'Candidate'}.pdf`;
}

export function generateOfferLetterPdf(candidate: OfferedCandidate, download = true): string {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 20;
  const contentWidth = pageWidth - marginX * 2;
  let y = 20;

  // Brand top accent bar
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, pageWidth, 4, 'F');

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(10, 10, 10);
  doc.text('iFocus Systec', marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(82, 82, 91);
  doc.text('HR & Talent Acquisition  |  Bengaluru, Karnataka, India', marginX, y + 5.5);

  doc.setDrawColor(228, 228, 231);
  doc.setLineWidth(0.4);
  doc.line(marginX, y + 9, pageWidth - marginX, y + 9);

  y += 18;

  // Ref & Date row
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(10, 10, 10);
  doc.text(`Ref: ${candidate.offerNumber}`, marginX, y);
  doc.text(`Date: ${formatDate(candidate.offerLetterDate)}`, pageWidth - marginX, y, {
    align: 'right',
  });

  y += 10;

  // Candidate Address Block
  const fullName = getFullName(candidate);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('To,', marginX, y);
  y += 5;

  doc.setFont('helvetica', 'bold');
  doc.text(`${candidate.salutation} ${fullName}`, marginX, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.text(`S/O / D/O: ${candidate.fatherName}`, marginX, y);
  y += 5;

  doc.text(candidate.addressLine1, marginX, y);
  y += 5;

  if (candidate.addressLine2?.trim()) {
    doc.text(candidate.addressLine2, marginX, y);
    y += 5;
  }

  doc.text(`${candidate.city}, ${candidate.state} - ${candidate.pinCode}`, marginX, y);
  y += 10;

  // Subject
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(29, 78, 216);
  const subjectLines = doc.splitTextToSize(
    `Subject: Offer of Employment for the position of ${candidate.designation}`,
    contentWidth,
  );
  doc.text(subjectLines, marginX, y);
  y += subjectLines.length * 5.5 + 4;

  // Salutation
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(24, 24, 27);
  doc.text(`Dear ${candidate.salutation} ${fullName},`, marginX, y);
  y += 7;

  const writeParagraph = (text: string, gapAfter = 5.5) => {
    const lines = doc.splitTextToSize(text, contentWidth);
    doc.text(lines, marginX, y);
    y += lines.length * 4.8 + gapAfter;
  };

  writeParagraph(
    `We are pleased to confirm your selection and offer you the position of ${candidate.designation} at iFocus Systec. We believe your skills, experience, and enthusiasm will be a valuable addition to our team.`,
    6,
  );

  // Clickable Accept Offer & Reject Offer button links
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5174';
  const baseUrl = `${origin}/offer-response/${candidate.responseToken || candidate.candidateId}`;

  doc.setFillColor(37, 99, 235);
  doc.roundedRect(marginX, y, 36, 9, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.textWithLink('Accept Offer', marginX + 7.5, y + 6, {
    url: `${baseUrl}?action=accept`,
  });

  doc.setDrawColor(220, 38, 38);
  doc.setFillColor(254, 242, 242);
  doc.roundedRect(marginX + 42, y, 36, 9, 1.5, 1.5, 'FD');
  doc.setTextColor(185, 28, 28);
  doc.textWithLink('Reject Offer', marginX + 50, y + 6, {
    url: `${baseUrl}?action=reject`,
  });

  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(24, 24, 27);
  writeParagraph(
    'We look forward to welcoming you to iFocus Systec and wish you a rewarding career with us.',
    8,
  );

  // Signature block
  doc.setFont('helvetica', 'normal');
  doc.text('Warm regards,', marginX, y);
  y += 12;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(10, 10, 10);
  doc.text('Priya Nair', marginX, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(82, 82, 91);
  doc.text('HR Manager', marginX, y);
  y += 4.5;
  doc.text('iFocus Systec', marginX, y);
  y += 4.5;
  doc.setFontSize(9);
  doc.text(`hr@ifocussystec.com  |  Candidate Contact: ${candidate.phone}`, marginX, y);

  // Footer
  doc.setDrawColor(228, 228, 231);
  doc.line(marginX, 282, pageWidth - marginX, 282);
  doc.setFontSize(8);
  doc.setTextColor(113, 113, 122);
  doc.text('This is a computer-generated offer letter preview produced by iFocus Systec HRMS.', pageWidth / 2, 287, {
    align: 'center',
  });

  const fileName = buildOfferPdfFileName(candidate);
  if (download) {
    doc.save(fileName);
  }
  return fileName;
}

export function buildEmploymentPdfFileName(candidate: JoiningCandidate): string {
  const safeName = getFullName(candidate)
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return `Employment_Letter_${candidate.candidateId}_${safeName || 'Candidate'}.pdf`;
}

export function generateEmploymentLetterPdf(candidate: JoiningCandidate, download = true): string {
  const saved = candidate.generatedEmploymentLetter;
  if (saved?.templateName) {
    if (download) {
      const pdf = new jsPDF();
      pdf.setFontSize(10);
      const lines: string[] = pdf.splitTextToSize(saved.renderedText.replace(/₹/g, 'INR '), 172);
      lines.forEach((line, i) => {
        if (i && i % 50 === 0) pdf.addPage();
        pdf.text(line, 19, 20 + (i % 50) * 5.1);
      });
      pdf.save(saved.fileName);
    }
    return saved.fileName;
  }
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 20;
  const contentWidth = pageWidth - marginX * 2;
  let y = 20;

  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, pageWidth, 4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(10, 10, 10);
  doc.text('iFocus Systec', marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(82, 82, 91);
  doc.text('HR & Talent Acquisition  |  Bengaluru, Karnataka, India', marginX, y + 5.5);

  doc.setDrawColor(228, 228, 231);
  doc.setLineWidth(0.4);
  doc.line(marginX, y + 9, pageWidth - marginX, y + 9);

  y += 18;

  const letterNo = candidate.offerNumber.replace('/OL-', '/EL-');
  const today = formatDate(new Date().toISOString().split('T')[0]);
  const confirmedDoj = formatDate(candidate.actualJoiningDate || candidate.dateOfJoining);
  const fullName = getFullName(candidate);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(10, 10, 10);
  doc.text(`Ref: ${letterNo}`, marginX, y);
  doc.text(`Date: ${today}`, pageWidth - marginX, y, { align: 'right' });

  y += 10;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('To,', marginX, y);
  y += 5;
  doc.setFont('helvetica', 'bold');
  doc.text(`${candidate.salutation} ${fullName}`, marginX, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.text(`S/O / D/O: ${candidate.fatherName}`, marginX, y);
  y += 5;
  doc.text(candidate.addressLine1, marginX, y);
  y += 5;
  if (candidate.addressLine2?.trim()) {
    doc.text(candidate.addressLine2, marginX, y);
    y += 5;
  }
  doc.text(`${candidate.city}, ${candidate.state} - ${candidate.pinCode}`, marginX, y);
  y += 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(29, 78, 216);
  const subjectLines = doc.splitTextToSize(
    `Subject: Employment Letter – ${candidate.designation}`,
    contentWidth,
  );
  doc.text(subjectLines, marginX, y);
  y += subjectLines.length * 5.5 + 4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(24, 24, 27);
  doc.text(`Dear ${candidate.salutation} ${fullName},`, marginX, y);
  y += 7;

  const writeParagraph = (text: string, gapAfter = 5.5) => {
    const lines = doc.splitTextToSize(text, contentWidth);
    doc.text(lines, marginX, y);
    y += lines.length * 4.8 + gapAfter;
  };

  const writeHeading = (title: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(10, 10, 10);
    doc.text(title, marginX, y);
    y += 5.2;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(24, 24, 27);
  };

  writeParagraph(
    `Following your acceptance of our offer letter (${candidate.offerNumber}) and successful completion of your joining document formalities, we are pleased to formally confirm your employment with iFocus Systec.`,
  );

  writeHeading('1. Position & Confirmed Date of Joining');
  writeParagraph(
    `You are appointed as ${candidate.designation} effective from your confirmed Date of Joining: ${confirmedDoj}. Please report to the HR department at 9:30 AM on your joining date.`,
  );

  writeHeading('2. Compensation Structure');
  writeParagraph(
    `Your Annual Cost to Company (CTC) will be ${formatINR(candidate.annualCtc)} (${candidate.annualCtcWords}), payable monthly in accordance with company payroll policies and applicable statutory deductions.`,
  );

  writeHeading('3. Confidentiality & Policies');
  writeParagraph(
    `You will be governed by the signed Non-Disclosure Agreement (NDA), company service rules, information security guidelines, and code of conduct applicable to all employees of iFocus Systec.`,
  );

  writeParagraph(
    'We look forward to welcoming you to our organization and wish you a rewarding career with us.',
    8,
  );

  doc.text('Warm regards,', marginX, y);
  y += 12;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(10, 10, 10);
  doc.text('Priya Nair', marginX, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(82, 82, 91);
  doc.text('HR Manager', marginX, y);
  y += 4.5;
  doc.text('iFocus Systec', marginX, y);
  y += 4.5;
  doc.setFontSize(9);
  doc.text(`hr@ifocussystec.com  |  Candidate Contact: ${candidate.phone}`, marginX, y);

  doc.setDrawColor(228, 228, 231);
  doc.line(marginX, 282, pageWidth - marginX, 282);
  doc.setFontSize(8);
  doc.setTextColor(113, 113, 122);
  doc.text(
    'This is a computer-generated employment letter produced by iFocus Systec HRMS.',
    pageWidth / 2,
    287,
    { align: 'center' },
  );

  const fileName = buildEmploymentPdfFileName(candidate);
  if (download) {
    doc.save(fileName);
  }
  return fileName;
}

export interface BillingPdfPayload {
  partyClientName: string;
  invoiceNumber: string;
  salesNumber: string;
  referenceNumber: string;
  date: string;
  poNumber: string;
  employeeNameAndId: string;
  serviceRender: string;
  remark: string;
  workingDays: string;
  daysWorked: string;
  billingRate: string;
  billingAmount: string;
  gst: string;
  invoiceAmount: string;
  eInvoiceDetails: string;
  tdsNote: string;
  narration: string;
}

export function generateBillingInvoicePdf(payload: BillingPdfPayload): string {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;
  let y = 18;

  // Brand top bar
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, pageWidth, 4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text('iFocus Systec - Billing & Invoice', marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Party / Client Name: ${payload.partyClientName}`, marginX, y + 6.5);
  doc.text(`Date: ${payload.date || '—'}`, pageWidth - marginX, y + 6.5, { align: 'right' });

  y += 12;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 7;

  const rows: [string, string][] = [
    ['Invoice Number', payload.invoiceNumber],
    ['Sales Number', payload.salesNumber],
    ['Reference Number', payload.referenceNumber],
    ['PO Number', payload.poNumber],
    ['Employee Name & ID', payload.employeeNameAndId],
    ['Service Render', payload.serviceRender],
    ['Remark (Billing Period)', payload.remark],
    ['Working Days', payload.workingDays],
    ['Days Worked', payload.daysWorked],
    ['Billing Rate', payload.billingRate.replace(/₹/g, 'INR ')],
    ['Billing Amount', payload.billingAmount.replace(/₹/g, 'INR ')],
    ['GST (if applicable)', payload.gst],
    ['Invoice Amount', payload.invoiceAmount.replace(/₹/g, 'INR ')],
    ['e-Invoice Details', payload.eInvoiceDetails || '—'],
    ['TDS Note', payload.tdsNote || '—'],
    ['Narration', payload.narration || '—'],
  ];

  const labelColWidth = 55;
  const valueColWidth = contentWidth - labelColWidth;

  for (const [label, value] of rows) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    const wrappedVal = doc.splitTextToSize(value || '—', valueColWidth - 6);
    const rowHeight = Math.max(8, wrappedVal.length * 4.5 + 3.5);

    if (y + rowHeight > 280) {
      doc.addPage();
      y = 18;
    }

    doc.setFillColor(248, 250, 252);
    doc.rect(marginX, y, labelColWidth, rowHeight, 'FD');
    doc.setFillColor(255, 255, 255);
    doc.rect(marginX + labelColWidth, y, valueColWidth, rowHeight, 'D');

    doc.setTextColor(51, 65, 85);
    doc.text(label, marginX + 3, y + 5.2);

    doc.setFont('helvetica', label === 'Invoice Amount' ? 'bold' : 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(wrappedVal, marginX + labelColWidth + 3, y + 5.2);

    y += rowHeight;
  }

  const safeInv = (payload.invoiceNumber || 'Bill').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const fileName = `${safeInv}.pdf`;
  doc.save(fileName);
  return fileName;
}

function fmtPdfAmount(val: number): string {
  return val.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function drawQrCodeBox(doc: jsPDF, x: number, y: number, size: number) {
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.25);
  doc.rect(x, y, size, size);
  const cells = 11;
  const cellSize = size / cells;
  doc.setFillColor(15, 23, 42);
  for (let r = 0; r < cells; r += 1) {
    for (let c = 0; c < cells; c += 1) {
      const inCorner =
        (r < 3 && c < 3) || (r < 3 && c >= cells - 3) || (r >= cells - 3 && c < 3);
      const pattern = (r * 7 + c * 13) % 3 === 0;
      if (inCorner || pattern) {
        doc.rect(x + c * cellSize, y + r * cellSize, cellSize, cellSize, 'F');
      }
    }
  }
}

export function generateUnifiedInvoicePdf(
  invoice: GeneratedInvoiceRecord,
  client?: Client,
  options?: { previewOnly?: boolean },
): string {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 8;
  const contentWidth = pageWidth - marginX * 2;
  let y = 10;

  // Top Title & e-Invoice
  doc.setFont('times', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(0, 0, 0);
  doc.text('Tax Invoice', pageWidth / 2, y, { align: 'center' });

  doc.setFontSize(9.5);
  doc.text('e-Invoice', pageWidth - marginX, y + 6, { align: 'right' });

  y += 10;
  // IRN / Ack Block + QR
  doc.setFont('times', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `IRN          : 20330e0fe83b19745fef7068e5a9f8c082e362d8104fd4a21d8304b9dc96b06d`,
    marginX,
    y,
    { maxWidth: 62 },
  );
  doc.text(`Ack No.   : 112633975287596`, marginX, y + 10);
  doc.text(`Ack Date  : ${invoice.issueDate}`, marginX, y + 14.5);

  drawQrCodeBox(doc, marginX + 64, y - 3, 22);
  y += 22;

  // 5-Column Company / Customer / Invoice Meta Box
  const c1W = 54;
  const c2W = 68;
  const c3W = 24;
  const c4W = 24;
  const c5W = contentWidth - c1W - c2W - c3W - c4W;

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.25);

  const metaHdrH = 6;
  doc.setFont('times', 'bold');
  doc.setFontSize(8.5);
  let cx = marginX;
  const metaHeaders: [string, number][] = [
    ['Company Name & Address', c1W],
    ['Name of Customer & Address', c2W],
    ['Invoice No.', c3W],
    ['Invoice Date', c4W],
    ['Reference No', c5W],
  ];
  for (const [label, w] of metaHeaders) {
    doc.rect(cx, y, w, metaHdrH);
    doc.text(label, cx + w / 2, y + 4.2, { align: 'center' });
    cx += w;
  }
  y += metaHdrH;

  const metaBodyH = 34;
  cx = marginX;
  for (const [, w] of metaHeaders) {
    doc.rect(cx, y, w, metaBodyH);
    cx += w;
  }

  // Col 1: Company
  doc.setFont('times', 'bold');
  doc.setFontSize(8);
  doc.text('IFOCUS SYSTEC (INDIA) PRIVATE LIMITED', marginX + 1.5, y + 4.5, { maxWidth: c1W - 3 });
  doc.setFont('times', 'normal');
  doc.text('UDN Altius, #13, 15th Cross, 3rd Floor', marginX + 1.5, y + 9);
  doc.text('Above Federal Bank, JP Nagar 6th Phase,', marginX + 1.5, y + 13);
  doc.text('Bangalore - 560 078', marginX + 1.5, y + 17);
  doc.text('PAN No     : AABCI6572P', marginX + 1.5, y + 21);

  // Col 2: Customer
  const custX = marginX + c1W + 1.5;
  doc.setFont('times', 'bold');
  doc.text(client?.legalName || invoice.clientName, custX, y + 4.5, { maxWidth: c2W - 3 });
  doc.setFont('times', 'normal');
  doc.text(`Requester : ${client?.contactPerson || 'Finance Team'}`, custX, y + 9, {
    maxWidth: c2W - 3,
  });
  doc.text(`Requester Email : ${client?.email || 'accounts@client.com'}`, custX, y + 13, {
    maxWidth: c2W - 3,
  });
  const addrLine = [client?.addressLine1, client?.city, client?.state, client?.pinCode]
    .filter(Boolean)
    .join(', ');
  doc.text(addrLine || client?.location || 'Bengaluru, Karnataka', custX, y + 17, {
    maxWidth: c2W - 3,
  });
  doc.text(`GST No : ${client?.gstNo || '29AAGCA5549M1Z3'}`, custX, y + 25.5);
  doc.text(`PAN No : ${client?.panNo || 'AAGCA5549M'}`, custX, y + 29.5);

  // Col 3, 4, 5: Invoice No, Date, Ref No
  doc.setFont('times', 'bold');
  doc.text(invoice.invoiceNumber, marginX + c1W + c2W + c3W / 2, y + 7, { align: 'center' });
  doc.text(invoice.issueDate, marginX + c1W + c2W + c3W + c4W / 2, y + 7, { align: 'center' });
  doc.setFont('times', 'normal');
  doc.setFontSize(7.5);
  doc.text(
    invoice.referenceNumber || invoice.poNumber || '—',
    marginX + c1W + c2W + c3W + c4W + c5W / 2,
    y + 7,
    { align: 'center', maxWidth: c5W - 2 },
  );

  y += metaBodyH + 3;

  // GST / State Code / SAC Code / Contract Grid
  const g1W = 68;
  const g2W = 24;
  const g3W = 24;
  const g4W = 36;
  const g5W = contentWidth - g1W - g2W - g3W - g4W;
  const gstBoxH = 14;

  doc.rect(marginX, y, g1W, gstBoxH);
  doc.setFont('times', 'bold');
  doc.setFontSize(8);
  doc.text('GST No.', marginX + 1.5, y + 4);
  doc.text('IEC', marginX + 1.5, y + 8);
  doc.text('UDHYAM', marginX + 1.5, y + 12);
  doc.setFont('times', 'normal');
  doc.text('29AABCI6572P1ZT', marginX + 20, y + 4);
  doc.text('707003717', marginX + 20, y + 8);
  doc.text('UDYAM-KR-03-0007770', marginX + 20, y + 12);

  const gCols: [string, string, number][] = [
    ['State Code', '29', g2W],
    ['SAC Code', '998513', g3W],
    ['Contract Date', '', g4W],
    ['Contract Number', '', g5W],
  ];
  let gx = marginX + g1W;
  for (const [hdr, val, w] of gCols) {
    doc.rect(gx, y, w, 6);
    doc.rect(gx, y + 6, w, gstBoxH - 6);
    doc.setFont('times', 'bold');
    doc.text(hdr, gx + w / 2, y + 4, { align: 'center' });
    doc.setFont('times', 'normal');
    if (val) doc.text(val, gx + w / 2, y + 11, { align: 'center' });
    gx += w;
  }

  y += gstBoxH + 3;

  // Build line items (Service Rendered + Shift Allowance + PH Worked + OT Allowance per employee)
  const employees =
    invoice.employees && invoice.employees.length > 0
      ? invoice.employees
      : [
          {
            timesheetId: '',
            employeeRecordId: '',
            employeeId: '—',
            employeeName: invoice.employeeNameAndId || 'Consultant',
            poNumber: invoice.poNumber,
            serviceDescription: 'Consulting Services',
            workingDays: 22,
            daysWorked: 22,
            billingRate: invoice.netAmount ?? invoice.amount,
            serviceRendered: invoice.netAmount ?? invoice.amount,
            shiftAllowance: 0,
            phWorked: 0,
            otAllowance: 0,
            netAmount: invoice.netAmount ?? Math.round(invoice.amount / 1.18),
            gstRate: 18,
            gstAmount: invoice.gstAmount ?? invoice.amount - Math.round(invoice.amount / 1.18),
            totalAmount: invoice.amount,
          },
        ];

  interface PdfLineItem {
    sl: number;
    description: string;
    remarks: string;
    po: string;
    workingDays: string;
    daysWorked: string;
    rate: string;
    amount: string;
  }

  const pdfLines: PdfLineItem[] = [];
  let slCounter = 1;
  for (const emp of employees) {
    pdfLines.push({
      sl: slCounter++,
      description: `Service Rendered by ${emp.employeeName}`,
      remarks: invoice.billingMonth,
      po: emp.poNumber || invoice.poNumber || '—',
      workingDays: String(emp.workingDays),
      daysWorked: String(emp.daysWorked),
      rate: emp.billingRate ? fmtPdfAmount(emp.billingRate) : '',
      amount: fmtPdfAmount(emp.serviceRendered),
    });
    if (emp.shiftAllowance > 0) {
      pdfLines.push({
        sl: slCounter++,
        description: `Shift Allowance ${emp.employeeName}`,
        remarks: invoice.billingMonth,
        po: emp.poNumber || invoice.poNumber || '—',
        workingDays: '',
        daysWorked: '',
        rate: '',
        amount: fmtPdfAmount(emp.shiftAllowance),
      });
    }
    if (emp.phWorked > 0) {
      pdfLines.push({
        sl: slCounter++,
        description: `PH Worked ${emp.employeeName}`,
        remarks: invoice.billingMonth,
        po: emp.poNumber || invoice.poNumber || '—',
        workingDays: '',
        daysWorked: '',
        rate: '',
        amount: fmtPdfAmount(emp.phWorked),
      });
    }
    if (emp.otAllowance > 0) {
      pdfLines.push({
        sl: slCounter++,
        description: `OT Allowance ${emp.employeeName}`,
        remarks: invoice.billingMonth,
        po: emp.poNumber || invoice.poNumber || '—',
        workingDays: '',
        daysWorked: '',
        rate: '',
        amount: fmtPdfAmount(emp.otAllowance),
      });
    }
  }

  // Table column widths
  const tCols = {
    sl: 10,
    desc: 56,
    rem: 28,
    po: 28,
    wd: 16,
    dw: 14,
    rate: 20,
    amt: contentWidth - (10 + 56 + 28 + 28 + 16 + 14 + 20),
  };

  const drawItemsHeader = (startY: number): number => {
    const h1 = 6;
    const h2 = 8;
    const totalH = h1 + h2;
    let x = marginX;

    doc.setFont('times', 'bold');
    doc.setFontSize(8);

    doc.rect(x, startY, tCols.sl, totalH);
    doc.text('Sl.No.', x + tCols.sl / 2, startY + 5, { align: 'center' });
    x += tCols.sl;

    doc.rect(x, startY, tCols.desc, totalH);
    doc.text('Description', x + tCols.desc / 2, startY + 5, { align: 'center' });
    x += tCols.desc;

    doc.rect(x, startY, tCols.rem, totalH);
    doc.text('Remarks', x + tCols.rem / 2, startY + 5, { align: 'center' });
    x += tCols.rem;

    doc.rect(x, startY, tCols.po, totalH);
    doc.text('PO\n/SOW', x + tCols.po / 2, startY + 4.5, { align: 'center' });
    x += tCols.po;

    // Billing Details group header
    doc.rect(x, startY, tCols.wd + tCols.dw, h1);
    doc.text('Billing Details', x + (tCols.wd + tCols.dw) / 2, startY + 4, { align: 'center' });
    doc.rect(x, startY + h1, tCols.wd, h2);
    doc.setFontSize(7);
    doc.text('No. of\nWorking\nDays', x + tCols.wd / 2, startY + h1 + 2.5, { align: 'center' });
    doc.rect(x + tCols.wd, startY + h1, tCols.dw, h2);
    doc.text('Days\nWorked', x + tCols.wd + tCols.dw / 2, startY + h1 + 3, { align: 'center' });
    x += tCols.wd + tCols.dw;

    doc.setFontSize(8);
    doc.rect(x, startY, tCols.rate, totalH);
    doc.text('Billing\nRate', x + tCols.rate / 2, startY + 4.5, { align: 'center' });
    x += tCols.rate;

    doc.rect(x, startY, tCols.amt, totalH);
    doc.text('Amount\n(INR)', x + tCols.amt / 2, startY + 4.5, { align: 'center' });

    return startY + totalH;
  };

  let tableStartY = y;
  y = drawItemsHeader(tableStartY);

  const drawTableGridBottom = (topY: number, bottomY: number) => {
    let x = marginX;
    for (const w of [
      tCols.sl,
      tCols.desc,
      tCols.rem,
      tCols.po,
      tCols.wd,
      tCols.dw,
      tCols.rate,
      tCols.amt,
    ]) {
      doc.rect(x, topY, w, bottomY - topY);
      x += w;
    }
  };

  let currentPageBodyTop = y;
  let currentPage = 1;

  for (const item of pdfLines) {
    const rowH = 9;
    if (y + rowH > pageHeight - 20) {
      drawTableGridBottom(currentPageBodyTop, pageHeight - 16);
      doc.setFont('times', 'normal');
      doc.setFontSize(8);
      doc.text(`continued to page number ${currentPage + 1}`, pageWidth - marginX, pageHeight - 10, {
        align: 'right',
      });
      doc.addPage();
      currentPage += 1;
      y = 10;
      tableStartY = y;
      y = drawItemsHeader(tableStartY);
      currentPageBodyTop = y;
    }

    doc.setFont('times', 'normal');
    doc.setFontSize(8);
    let x = marginX;
    doc.text(String(item.sl), x + 2, y + 5.5);
    x += tCols.sl;
    doc.text(item.description, x + 2, y + 5.5, { maxWidth: tCols.desc - 4 });
    x += tCols.desc;
    doc.text(item.remarks, x + 2, y + 5.5, { maxWidth: tCols.rem - 4 });
    x += tCols.rem;
    doc.text(item.po, x + 2, y + 5.5, { maxWidth: tCols.po - 4 });
    x += tCols.po;
    if (item.workingDays) doc.text(item.workingDays, x + tCols.wd / 2, y + 5.5, { align: 'center' });
    x += tCols.wd;
    if (item.daysWorked) doc.text(item.daysWorked, x + tCols.dw / 2, y + 5.5, { align: 'center' });
    x += tCols.dw;
    if (item.rate) doc.text(item.rate, x + tCols.rate - 2, y + 5.5, { align: 'right' });
    x += tCols.rate;
    doc.text(item.amount, x + tCols.amt - 2, y + 5.5, { align: 'right' });

    doc.line(marginX, y + rowH, pageWidth - marginX, y + rowH);
    y += rowH;
  }

  // Ensure space for Totals + Words + Bank Details (needs ~115mm)
  if (y + 115 > pageHeight - 10) {
    drawTableGridBottom(currentPageBodyTop, pageHeight - 16);
    doc.setFont('times', 'normal');
    doc.setFontSize(8);
    doc.text(`continued to page number ${currentPage + 1}`, pageWidth - marginX, pageHeight - 10, {
      align: 'right',
    });
    doc.addPage();
    currentPage += 1;
    y = 12;
  } else {
    const gridEnd = Math.max(y + 10, pageHeight - 125);
    drawTableGridBottom(currentPageBodyTop, gridEnd);
    y = gridEnd + 4;
  }

  // Net Amount / CGST / SGST / IGST / Total Box
  const netTotal = invoice.netAmount ?? employees.reduce((s, l) => s + l.netAmount, 0);
  const gstTotal = invoice.gstAmount ?? employees.reduce((s, l) => s + l.gstAmount, 0);
  const grandTotal = invoice.amount;
  const cgst = gstTotal > 0 ? Math.round(gstTotal / 2) : 0;
  const sgst = gstTotal > 0 ? gstTotal - cgst : 0;

  const summaryRows: [string, string, boolean][] = [
    ['Net Amount', fmtPdfAmount(netTotal), false],
    ['CGST 9%', cgst > 0 ? fmtPdfAmount(cgst) : '', false],
    ['SGST 9%', sgst > 0 ? fmtPdfAmount(sgst) : '', false],
    ['IGST 18%', '', false],
    ['Total', fmtPdfAmount(grandTotal), true],
  ];

  for (const [label, val, bold] of summaryRows) {
    doc.rect(marginX, y, contentWidth, 6);
    doc.setFont('times', bold ? 'bold' : 'normal');
    doc.setFontSize(8.5);
    doc.text(label, marginX + 2, y + 4.2);
    if (val) doc.text(val, pageWidth - marginX - 2, y + 4.2, { align: 'right' });
    y += 6;
  }

  y += 4;
  // Amount in words
  doc.rect(marginX, y, contentWidth, 8);
  doc.setFont('times', 'bold');
  doc.setFontSize(8.5);
  doc.text(
    `Amount in words:  ${convertAmountToIndianWords(Math.round(grandTotal))}`,
    marginX + 2,
    y + 5.2,
    { maxWidth: contentWidth - 4 },
  );

  y += 14;

  // Bottom Left: Payment Terms, LUT, TDS Lower Deduction
  const leftNoteW = contentWidth * 0.52;
  doc.setFont('times', 'bold');
  doc.setFontSize(8.5);
  doc.text(
    `Payment Terms   : ${client?.paymentTermsDays || '30'} Days`,
    marginX,
    y,
  );
  doc.setFont('times', 'normal');
  doc.setFontSize(8);
  doc.text(
    'LUT Details : Supply meant for export under letter of undertaking without payment of Integrated tax.',
    marginX,
    y + 8,
    { maxWidth: leftNoteW },
  );
  doc.setFont('times', 'bold');
  doc.text('LUT No : AD2903260697897    From    1-Apr-26    To   31-Mar-27', marginX, y + 17);
  doc.text('TDS Lower deduction details 197 :', marginX, y + 24);
  doc.setFont('times', 'normal');
  doc.text(
    'Income Tax officer has authorized you to deduct TDS at the rate of 1% (one percent) for Asst. Year 2027-2028 (FY 2026-27). Please withhold TDS @ 1% on Net Amount. Certificate No: 1NA0526QSX.',
    marginX,
    y + 29,
    { maxWidth: leftNoteW },
  );

  // Bottom Right: Please remit to (Axis Bank) + Authorised Signatory
  const bankX = marginX + leftNoteW + 4;
  const bankW = contentWidth - leftNoteW - 4;
  doc.rect(bankX, y - 4, bankW, 36);
  doc.setFont('times', 'bold');
  doc.setFontSize(8.5);
  doc.text('Please remit to', bankX + bankW / 2, y + 1, { align: 'center' });

  const bankLines: [string, string][] = [
    ['Bank Name', ': Axis Bank Ltd'],
    ['Account Name', ': IFOCUS SYSTEC (INDIA) PRIVATE LIMITED'],
    ['Account Number', ': 468010200004008'],
    ['Swift Code', ': AXISINBB227'],
    ['IFSC Code', ': UTIB0000468'],
    ['MICR No.', ': 560211014'],
  ];
  doc.setFontSize(7.8);
  let by = y + 6.5;
  for (const [k, v] of bankLines) {
    doc.setFont('times', 'bold');
    doc.text(k, bankX + 2, by);
    doc.setFont('times', 'normal');
    doc.text(v, bankX + 25, by, { maxWidth: bankW - 27 });
    by += 4.5;
  }

  doc.setFont('times', 'bold');
  doc.setFontSize(8.5);
  doc.text('For  IFOCUS SYSTEC (INDIA) PRIVATE LIMITED', bankX + 6, y + 40);
  doc.text('Authorised Signatory', bankX + 28, y + 54);

  if (options?.previewOnly) {
    return String(doc.output('bloburl'));
  }
  const safeInv = (invoice.invoiceNumber || 'Invoice').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const fileName = `${safeInv}.pdf`;
  doc.save(fileName);
  return fileName;
}
