import React, { useMemo } from 'react';
import { AlertCircle } from 'lucide-react';
import { Drawer } from '../ui/Drawer';
import type { OfferedCandidate } from '../../types/hrms';
import {
  getMissingOfferFields,
  populateOfferTemplate,
} from '../../templates/offerLetterTemplate';
import { getFullName } from '../../utils/formatters';

interface GenerateOfferLetterDrawerProps {
  open: boolean;
  candidate: OfferedCandidate | null;
  onClose: () => void;
  onGenerate: (id: string) => void;
  onSend: (id: string) => void;
}

/**
 * Strictly minimal Generate Offer Letter drawer containing only:
 * - Candidate name and designation
 * - Populated offer letter preview
 * - Missing mandatory fields (if applicable)
 * - Close, Generate Offer Letter, and Send Offer Letter buttons
 */
export const GenerateOfferLetterDrawer: React.FC<GenerateOfferLetterDrawerProps> = ({
  open,
  candidate,
  onClose,
  onGenerate,
  onSend,
}) => {
  const missingFields = useMemo(
    () => (candidate ? getMissingOfferFields(candidate) : []),
    [candidate],
  );

  const previewText = useMemo(
    () => (candidate ? populateOfferTemplate(candidate) : ''),
    [candidate],
  );

  if (!candidate) return null;

  const fullName = getFullName(candidate);
  const hasMissingFields = missingFields.length > 0;
  const isGenerated = Boolean(candidate.generatedOffer);
  const alreadySent =
    candidate.status === 'Awaiting Response' && Boolean(candidate.offerSentAt);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Generate Offer Letter"
      subtitle={`${fullName} — ${candidate.designation}`}
      widthClass="max-w-2xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
          >
            Close
          </button>
          <button
            type="button"
            disabled={hasMissingFields}
            onClick={() => onGenerate(candidate.id)}
            className="rounded border border-blue-600 bg-white px-3.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-45"
          >
            Generate Offer Letter
          </button>
          <button
            type="button"
            disabled={!isGenerated || hasMissingFields || alreadySent}
            onClick={() => {
              onSend(candidate.id);
              onClose();
            }}
            className="rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            Send Offer Letter
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {hasMissingFields && (
          <div className="rounded border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            <div className="flex items-center gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Missing Mandatory Fields</span>
            </div>
            <p className="mt-1 text-red-700">
              Please edit the candidate record to complete:{' '}
              <span className="font-medium">
                {missingFields.map((f) => f.label).join(', ')}
              </span>
              .
            </p>
          </div>
        )}

        <div className="rounded border border-neutral-200 bg-white shadow-sm">
          <div className="h-1.5 w-full bg-blue-600 rounded-t" />
          <div className="p-5 sm:p-6 whitespace-pre-wrap text-[12.5px] leading-relaxed text-neutral-900 font-sans">
            {previewText}
          </div>
        </div>
      </div>
    </Drawer>
  );
};
