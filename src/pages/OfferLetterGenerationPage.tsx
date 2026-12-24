import React, { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, FileText } from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import {
  getMissingOfferFields,
  populateOfferTemplate,
} from '../templates/offerLetterTemplate';
import { getFullName } from '../utils/formatters';

export const OfferLetterGenerationPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { state, generateOfferForCandidate } = useHRMS();

  const candidate = useMemo(
    () => state.offeredCandidates.find((c) => c.id === id) ?? null,
    [state.offeredCandidates, id],
  );

  const missingFields = useMemo(
    () => (candidate ? getMissingOfferFields(candidate) : []),
    [candidate],
  );

  const previewText = useMemo(
    () => (candidate ? populateOfferTemplate(candidate) : ''),
    [candidate],
  );

  if (!candidate) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <div className="rounded-md border border-neutral-200 bg-white p-6 text-xs text-neutral-700">
          Candidate record not found.
        </div>
        <button
          type="button"
          onClick={() => navigate('/offered-candidates')}
          className="inline-flex items-center gap-1.5 rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </button>
      </div>
    );
  }

  const hasMissingFields = missingFields.length > 0;

  const handleGenerate = () => {
    const result = generateOfferForCandidate(candidate.id);
    if (result.success) {
      navigate('/offered-candidates');
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-neutral-950 tracking-tight">
            Generate Offer Letter
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            {getFullName(candidate)} — {candidate.designation} ({candidate.candidateId})
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/offered-candidates')}
            className="inline-flex items-center gap-1.5 rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <button
            type="button"
            disabled={hasMissingFields}
            onClick={handleGenerate}
            className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <FileText className="w-3.5 h-3.5" />
            Generate Offer Letter
          </button>
        </div>
      </div>

      {hasMissingFields && (
        <div className="rounded border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Missing Mandatory Fields</span>
          </div>
          <p className="mt-1">
            Please edit the candidate record to complete:{' '}
            <span className="font-medium">
              {missingFields.map((f) => f.label).join(', ')}
            </span>
            .
          </p>
        </div>
      )}

      <div className="rounded-md border border-neutral-200 bg-white shadow-sm overflow-hidden">
        <div className="h-1.5 w-full bg-blue-600" />
        <div className="p-6 sm:p-8 space-y-5 text-[13px] leading-relaxed text-neutral-900 font-sans">
          <div className="whitespace-pre-wrap">{previewText}</div>
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-neutral-100">
            <a
              href={`/offer-response/${candidate.responseToken}?action=accept`}
              className="inline-flex items-center justify-center rounded bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              Accept Offer
            </a>
            <a
              href={`/offer-response/${candidate.responseToken}?action=reject`}
              className="inline-flex items-center justify-center rounded border border-red-300 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
            >
              Reject Offer
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
