import type { JoiningCandidate } from '../types/hrms';

const nda = 'NDA & Non-compete Agreement_iFocus systec (6).pdf';

export const REQUIRED_ONBOARDING_FORMS = [
  nda,
  'Emp details - Permanent.xlsx',
  'Employee Verification Form_BGV.DOCX',
];

export function requiredJoiningDocuments(candidate: JoiningCandidate) {
  const sent = candidate.sentDocumentIds;
  return candidate.documentChecks.filter((doc) =>
    !doc.isAdditional && doc.mandatory !== false && (!sent?.length || sent.includes(doc.id)),
  );
}

export function onboardingFormUrl(name: string, preview = false) {
  if (name === nda) return '/onboarding/nda-non-compete.pdf';
  if (!REQUIRED_ONBOARDING_FORMS.includes(name)) return undefined;
  return preview
    ? `/onboarding-preview?file=${encodeURIComponent(name)}`
    : `/onboarding/${encodeURIComponent(name)}`;
}
