import React, { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle, AlertCircle } from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import { formatDate, formatINR, getFullName } from '../utils/formatters';

export const OfferResponsePage: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();
  const [searchParams] = useSearchParams();
  const { state, submitCandidateOfferResponse } = useHRMS();

  const [submittedState, setSubmittedState] = useState<{
    status: 'Accepted' | 'Rejected';
    message: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const offeredCandidate = useMemo(
    () => state.offeredCandidates.find((c) => c.responseToken === token) ?? null,
    [state.offeredCandidates, token],
  );

  const joinedCandidate = useMemo(
    () => state.joiningCandidates.find((c) => c.responseToken === token) ?? null,
    [state.joiningCandidates, token],
  );

  const preselectedAction = searchParams.get('action');

  const handleDecision = (decision: 'Accepted' | 'Rejected') => {
    setErrorMsg(null);
    const result = submitCandidateOfferResponse(token, decision);
    if (result.success && result.status) {
      setSubmittedState({
        status: result.status,
        message:
          result.status === 'Accepted'
            ? 'Thank you for accepting our offer. Our HR team will reach out shortly with required joining documents.'
            : 'Your response has been recorded. Thank you for considering iFocus Systec.',
      });
    } else if (result.alreadyResponded && result.status) {
      setSubmittedState({
        status: result.status,
        message: result.error || `This offer has already been ${result.status.toLowerCase()}.`,
      });
    } else {
      setErrorMsg(result.error || 'Unable to submit response.');
    }
  };

  const renderBrandHeader = () => (
    <div className="flex items-center gap-2.5 border-b border-neutral-200 px-6 py-4">
      <div className="flex h-8 w-8 items-center justify-center rounded bg-blue-600 text-white font-bold text-sm">
        iF
      </div>
      <div className="leading-tight">
        <div className="text-sm font-bold text-neutral-950">
          iFocus <span className="text-blue-600">Systec</span>
        </div>
        <div className="text-[10px] font-medium uppercase tracking-wider text-neutral-500">
          Candidate Offer Response
        </div>
      </div>
    </div>
  );

  if (submittedState || joinedCandidate || offeredCandidate?.status === 'Rejected') {
    const finalStatus: 'Accepted' | 'Rejected' =
      submittedState?.status || (joinedCandidate ? 'Accepted' : 'Rejected');
    const isAccepted = finalStatus === 'Accepted';
    const person = joinedCandidate || offeredCandidate;

    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
        <div className="w-full max-w-lg rounded-md border border-neutral-200 bg-white shadow-sm overflow-hidden">
          {renderBrandHeader()}
          <div className="p-6 space-y-4">
            <div className="flex items-start gap-3">
              {isAccepted ? (
                <CheckCircle2 className="w-5 h-5 text-green-600 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              )}
              <div>
                <h1 className="text-sm font-semibold text-neutral-950">
                  Offer {finalStatus}
                </h1>
                <p className="text-xs text-neutral-600 mt-1">
                  {submittedState?.message ||
                    (isAccepted
                      ? `${person ? getFullName(person) : 'You'} have already accepted this offer. Duplicate responses are disabled.`
                      : `${person ? getFullName(person) : 'You'} have already rejected this offer. Duplicate responses are disabled.`)}
                </p>
              </div>
            </div>
            <div className="pt-2 border-t border-neutral-100 text-right">
              <Link
                to="/offered-candidates"
                className="text-xs font-medium text-blue-700 hover:underline"
              >
                Return to HR Portal
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!offeredCandidate) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
        <div className="w-full max-w-lg rounded-md border border-neutral-200 bg-white shadow-sm overflow-hidden">
          {renderBrandHeader()}
          <div className="p-6 space-y-4">
            <div className="flex items-start gap-2.5 text-red-700">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <h1 className="text-sm font-semibold">Invalid or Expired Link</h1>
                <p className="text-xs text-neutral-600 mt-1">
                  This offer response link could not be found. Please contact the iFocus Systec HR team.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const canRespond = offeredCandidate.status === 'Awaiting Response';

  return (
    <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-md border border-neutral-200 bg-white shadow-sm overflow-hidden">
        {renderBrandHeader()}

        <div className="p-6 space-y-5">
          <div>
            <h1 className="text-base font-semibold text-neutral-950">
              Offer of Employment – {offeredCandidate.designation}
            </h1>
            <p className="text-xs text-neutral-600 mt-1">
              Dear {offeredCandidate.salutation} {getFullName(offeredCandidate)}, please review your
              offer summary below and submit your response.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded border border-neutral-200 bg-neutral-50 p-4 text-xs">
            <div>
              <div className="text-[11px] text-neutral-500">Offer Number</div>
              <div className="font-medium text-neutral-900 mt-0.5">
                {offeredCandidate.offerNumber}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500">Offer Date</div>
              <div className="font-medium text-neutral-900 mt-0.5">
                {formatDate(offeredCandidate.offerLetterDate)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500">Annual CTC</div>
              <div className="font-medium text-neutral-900 mt-0.5">
                {formatINR(offeredCandidate.annualCtc)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500">Expected DOJ</div>
              <div className="font-medium text-neutral-900 mt-0.5">
                {formatDate(offeredCandidate.dateOfJoining)}
              </div>
            </div>
          </div>

          {preselectedAction === 'accept' && canRespond && (
            <p className="text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded px-3 py-2">
              You opened the <strong>Accept Offer</strong> link. Click below to confirm.
            </p>
          )}
          {preselectedAction === 'reject' && canRespond && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
              You opened the <strong>Reject Offer</strong> link. Click below to confirm.
            </p>
          )}

          {errorMsg && (
            <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          {!canRespond ? (
            <div className="rounded border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-700">
              This offer is not currently awaiting a response.
            </div>
          ) : (
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-neutral-100">
              <button
                type="button"
                onClick={() => handleDecision('Rejected')}
                className="rounded border border-red-300 bg-white px-4 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
              >
                Reject Offer
              </button>
              <button
                type="button"
                onClick={() => handleDecision('Accepted')}
                className="rounded bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                Accept Offer
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

