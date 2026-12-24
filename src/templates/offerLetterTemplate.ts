import type { JoiningCandidate, OfferedCandidate } from '../types/hrms';
import { formatDate, formatINR, getFullName } from '../utils/formatters';

export const OFFER_LETTER_TEMPLATE = `iFocus Systec
HR & Talent Acquisition
Bengaluru, Karnataka, India

Ref: \${onumber}
Date: \${dateofletter_separate}

To,
\${salitation} \${employeename}
S/O / D/O: \${fathername}
\${addressline1}
\${addressline2}
\${city}, \${state} - \${pincode}

Subject: Offer of Employment for the position of \${designation}

Dear \${salitation} \${employeename},

We are pleased to confirm your selection and offer you the position of \${designation} at \${companyname}. We believe your skills, experience, and enthusiasm will be a valuable addition to our team.

Please respond to this offer using the Accept Offer or Reject Offer links below.

We look forward to welcoming you to \${companyname} and wish you a rewarding career with us.

Warm regards,

Priya Nair
HR Manager
\${companyname}
Email: hr@ifocussystec.com | Contact: \${phone}`;

export interface MissingFieldItem {
  key: string;
  label: string;
}

export function getMissingOfferFields(candidate: OfferedCandidate): MissingFieldItem[] {
  const missing: MissingFieldItem[] = [];
  if (!candidate.offerNumber?.trim()) missing.push({ key: 'offerNumber', label: 'Offer Letter Number' });
  if (!candidate.offerLetterDate?.trim()) missing.push({ key: 'offerLetterDate', label: 'Offer Letter Date' });
  if (!candidate.salutation?.trim()) missing.push({ key: 'salutation', label: 'Salutation' });
  if (!candidate.firstName?.trim() || !candidate.lastName?.trim()) {
    missing.push({ key: 'name', label: 'Candidate Full Name' });
  }
  if (!candidate.fatherName?.trim()) missing.push({ key: 'fatherName', label: "Father's Name" });
  if (!candidate.addressLine1?.trim()) missing.push({ key: 'addressLine1', label: 'Address Line 1' });
  if (!candidate.city?.trim()) missing.push({ key: 'city', label: 'City' });
  if (!candidate.state?.trim()) missing.push({ key: 'state', label: 'State' });
  if (!candidate.pinCode?.trim()) missing.push({ key: 'pinCode', label: 'PIN Code' });
  if (!candidate.designation?.trim()) missing.push({ key: 'designation', label: 'Designation' });
  if (!candidate.email?.trim()) missing.push({ key: 'email', label: 'Email Address' });
  return missing;
}

export function buildOfferVariableMap(candidate: OfferedCandidate): Record<string, string> {
  const fullName = getFullName(candidate);
  return {
    onumber: candidate.offerNumber || 'N/A',
    dateofletter_separate: formatDate(candidate.offerLetterDate),
    salitation: candidate.salutation || '',
    employeename: fullName || 'N/A',
    fathername: candidate.fatherName || 'N/A',
    addressline1: candidate.addressLine1 || '',
    addressline2: candidate.addressLine2 || '',
    city: candidate.city || '',
    state: candidate.state || '',
    pincode: candidate.pinCode || '',
    designation: candidate.designation || 'N/A',
    companyname: 'iFocus Systec',
    email: candidate.email || '',
    phone: candidate.phone || '',
  };
}

export function populateOfferTemplate(candidate: OfferedCandidate): string {
  const variables = buildOfferVariableMap(candidate);
  let populated = OFFER_LETTER_TEMPLATE;

  for (const [key, value] of Object.entries(variables)) {
    const token = `\${${key}}`;
    populated = populated.split(token).join(value);
  }

  // Clean up blank address line 2 if omitted
  populated = populated.replace(/\n{3,}/g, '\n\n');

  // Ensure no raw placeholders remain under any circumstance
  populated = populated.replace(/\$\{[^}]+\}/g, '');

  return populated.trim();
}

export function buildOfferEmailContent(
  candidate: OfferedCandidate,
  responseBaseUrl?: string,
): { subject: string; body: string; responseUrl: string } {
  const name = getFullName(candidate);
  const origin = responseBaseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  const responseUrl = `${origin}/offer-response/${candidate.responseToken}`;
  return {
    subject: 'Offer of Employment – iFocus Systec',
    body: `Dear ${name},\n\nWe are pleased to offer you the position of ${candidate.designation} at iFocus Systec.\n\nPlease review your offer letter and confirm your acceptance within 24 hours.\n\nAccept Offer: ${responseUrl}?action=accept\nReject Offer: ${responseUrl}?action=reject\n\nRegards,\nHR Team\niFocus Systec`,
    responseUrl,
  };
}

export function buildReminderEmailContent(
  candidate: OfferedCandidate,
  responseBaseUrl?: string,
): { subject: string; body: string; responseUrl: string } {
  const name = getFullName(candidate);
  const origin = responseBaseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  const responseUrl = `${origin}/offer-response/${candidate.responseToken}`;
  return {
    subject: 'Reminder – Offer Letter Acceptance Pending',
    body: `Dear ${name},\n\nYour offer letter acceptance for the position of ${candidate.designation} at iFocus Systec is currently pending.\n\nKindly review your offer letter and confirm your acceptance at your earliest convenience.\n\nAccept Offer: ${responseUrl}?action=accept\nReject Offer: ${responseUrl}?action=reject\n\nRegards,\nHR Team\niFocus Systec`,
    responseUrl,
  };
}

export const REQUIRED_ONBOARDING_FORMS = [
  'Non-Disclosure Agreement (NDA) Form',
  'Employee Information & Onboarding Form',
  'Background Verification Consent Form',
  'PF & ESI Nomination Form',
  'Bank Mandate & Tax Declaration Form',
];

export function buildDocumentsRequestEmail(candidate: JoiningCandidate): {
  subject: string;
  body: string;
  forms: string[];
  submissionUrl: string;
} {
  const name = getFullName(candidate);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const token = candidate.documentsToken || `doc-${candidate.candidateId.toLowerCase()}`;
  const submissionUrl = `${origin}/documents-submit/${token}`;
  return {
    subject: 'Submission of Required Joining Documents',
    body: `Dear ${name},\n\nAs part of your joining formalities at iFocus Systec, please download and complete the attached NDA and other required forms.\n\nKindly upload the completed forms along with the requested supporting documents using the link below.\n\nSubmit Documents: ${submissionUrl}\n\nOur HR team will review your documents and communicate the next steps.\n\nRegards,\nHR Team\niFocus Systec`,
    forms: REQUIRED_ONBOARDING_FORMS,
    submissionUrl,
  };
}

export const EMPLOYMENT_LETTER_TEMPLATE = `iFocus Systec
HR & Talent Acquisition
Bengaluru, Karnataka, India

Ref: \${emp_letter_no}
Date: \${date_of_letter}

To,
\${salutation} \${employeename}
S/O / D/O: \${fathername}
\${addressline1}
\${addressline2}
\${city}, \${state} - \${pincode}

Subject: Employment Letter – \${designation}

Dear \${salutation} \${employeename},

Following your acceptance of our offer letter (\${offer_no}) and successful completion of your joining document formalities, we are pleased to formally confirm your employment with iFocus Systec.

1. Position & Confirmed Date of Joining
You are appointed as \${designation} effective from your confirmed Date of Joining: \${confirmed_doj}. Please report to the HR department at 9:30 AM on your joining date.

2. Compensation Structure
Your Annual Cost to Company (CTC) will be \${annual_ctc} (\${annual_ctc_words}), payable monthly in accordance with company payroll policies and applicable statutory deductions.

3. Confidentiality & Policies
You will be governed by the signed Non-Disclosure Agreement (NDA), company service rules, information security guidelines, and code of conduct applicable to all employees of iFocus Systec.

We look forward to welcoming you to our organization and wish you a rewarding career with us.

Warm regards,

Priya Nair
HR Manager
iFocus Systec
Email: hr@ifocussystec.com | Contact: \${phone}`;

export function populateEmploymentLetterTemplate(candidate: JoiningCandidate): string {
  const fullName = getFullName(candidate);
  const confirmedDoj = candidate.actualJoiningDate || candidate.dateOfJoining;
  const letterNo = candidate.offerNumber.replace('/OL-', '/EL-');
  const todayFormatted = formatDate(new Date().toISOString().split('T')[0]);

  const variables: Record<string, string> = {
    emp_letter_no: letterNo,
    offer_no: candidate.offerNumber || 'N/A',
    date_of_letter: todayFormatted,
    salutation: candidate.salutation || '',
    employeename: fullName || 'N/A',
    fathername: candidate.fatherName || 'N/A',
    addressline1: candidate.addressLine1 || '',
    addressline2: candidate.addressLine2 || '',
    city: candidate.city || '',
    state: candidate.state || '',
    pincode: candidate.pinCode || '',
    designation: candidate.designation || 'N/A',
    confirmed_doj: formatDate(confirmedDoj),
    annual_ctc: formatINR(candidate.annualCtc),
    annual_ctc_words: candidate.annualCtcWords || 'N/A',
    phone: candidate.phone || '',
  };

  let populated = EMPLOYMENT_LETTER_TEMPLATE;
  for (const [key, value] of Object.entries(variables)) {
    populated = populated.split(`\${${key}}`).join(value);
  }
  populated = populated.replace(/\n{3,}/g, '\n\n');
  populated = populated.replace(/\$\{[^}]+\}/g, '');
  return populated.trim();
}

export function buildEmploymentLetterEmailContent(candidate: JoiningCandidate): {
  subject: string;
  body: string;
} {
  const name = getFullName(candidate);
  const doj = formatDate(candidate.actualJoiningDate || candidate.dateOfJoining);
  return {
    subject: 'Employment Letter – Confirmation of Joining Date',
    body: `Dear ${name},\n\nWe are pleased to share your employment letter for the position of ${candidate.designation} at iFocus Systec.\n\nYour confirmed Date of Joining is ${doj}.\n\nPlease find your employment letter attached.\n\nWe look forward to welcoming you to our organization.\n\nRegards,\nHR Team\niFocus Systec`,
  };
}
