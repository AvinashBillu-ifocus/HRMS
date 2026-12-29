import type { OfferedCandidate } from '../../types/hrms';
import { formatDate, formatDateTime, formatINR, getFullName } from '../../utils/formatters';
import { Drawer } from '../ui/Drawer';

interface CandidateProfileProps {
  candidate: OfferedCandidate;
  status: string;
  onClose: () => void;
}

export function CandidateProfile({ candidate, status, onClose }: CandidateProfileProps) {
  const draft = candidate.offerDraft;
  const terms = draft?.employmentTerms;
  const sections = {
    'Personal information': {
      'Full name': `${candidate.salutation} ${getFullName(candidate)}`,
      "Father's name": candidate.fatherName,
      'Candidate ID': candidate.candidateId,
      'Current status': status,
    },
    'Contact details': { Email: candidate.email, Phone: candidate.phone },
    Address: {
      'Address line 1': candidate.addressLine1,
      'Address line 2': candidate.addressLine2,
      Landmark: draft?.landmark,
      City: candidate.city,
      District: draft?.district,
      State: candidate.state,
      'PIN code': candidate.pinCode,
      Country: draft?.country,
    },
    'Offer details': {
      Designation: candidate.designation,
      'Annual CTC': candidate.annualCtc ? formatINR(candidate.annualCtc) : '—',
      'Offer number': candidate.offerNumber,
      'Offer date': formatDate(candidate.offerLetterDate),
      Generated: candidate.generatedOffer && formatDateTime(candidate.generatedOffer.generatedAt),
      Sent: candidate.offerSentAt && formatDateTime(candidate.offerSentAt),
      'Last reminder': candidate.reminderSentAt && formatDateTime(candidate.reminderSentAt),
      'Response received': candidate.respondedAt && formatDateTime(candidate.respondedAt),
    },
    'Joining information': {
      'Expected joining date': formatDate(candidate.dateOfJoining),
      'Work location': draft?.workLocation || terms?.workLocation,
      'Client location': terms?.clientLocation,
      'Probation (months)': terms?.probationMonths,
      'Notice period (days)': terms?.noticeDays,
    },
  };

  return (
    <Drawer
      open centered title="Employee Profile" widthClass="max-w-2xl"
      subtitle={`${getFullName(candidate)} · ${candidate.designation}`}
      onClose={onClose}
      footer={
        <button type="button" onClick={onClose}
          className="rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700">
          Close
        </button>
      }
    >
      <div className="divide-y divide-neutral-200">
        {Object.entries(sections).map(([title, fields]) => (
          <section key={title} className="py-4 first:pt-0 last:pb-0">
            <h3 className="mb-3 text-xs font-semibold text-blue-700">{title}</h3>
            <dl className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
              {Object.entries(fields).map(([label, value]) => value != null && value !== '' && (
                <div key={label} className="min-w-0">
                  <dt className="text-[11px] text-neutral-500">{label}</dt>
                  <dd className="break-words text-xs font-medium text-neutral-900">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Drawer>
  );
}
