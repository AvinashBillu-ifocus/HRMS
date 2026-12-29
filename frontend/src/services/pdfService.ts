import { jsPDF } from 'jspdf';
import type { JoiningCandidate, OfferedCandidate } from '../types/hrms';
import { formatDate, formatINR, getFullName } from '../utils/formatters';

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
