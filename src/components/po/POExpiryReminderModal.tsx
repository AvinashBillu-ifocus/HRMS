import React, { useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Eye, RefreshCw, X } from 'lucide-react';
import type { POAllocation, POReminderThreshold, PurchaseOrder } from '../../types/hrms';
import { formatDate } from '../../utils/formatters';

export interface DuePOReminder {
  po: PurchaseOrder;
  allocation: POAllocation;
  remainingDays: number;
  thresholdDays: POReminderThreshold;
}

interface POExpiryReminderModalProps {
  reminders: DuePOReminder[];
  open: boolean;
  onClose: () => void;
  onViewPO: (po: PurchaseOrder) => void;
  onMarkRenewalInProgress: (reminder: DuePOReminder) => void;
  onDismiss: (reminder: DuePOReminder) => void;
}

export const POExpiryReminderModal: React.FC<POExpiryReminderModalProps> = ({
  reminders,
  open,
  onClose,
  onViewPO,
  onMarkRenewalInProgress,
  onDismiss,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);

  if (!open || reminders.length === 0) return null;

  const safeIndex = Math.min(currentIndex, reminders.length - 1);
  const current = reminders[safeIndex];
  const { po, allocation, remainingDays, thresholdDays } = current;

  const urgencyBadgeClass =
    thresholdDays <= 7
      ? 'bg-red-50 text-red-700 border-red-200'
      : thresholdDays <= 15
        ? 'bg-amber-50 text-amber-700 border-amber-200'
        : 'bg-blue-50 text-blue-700 border-blue-200';

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/45"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="PO Expiry Reminder"
        className="relative z-10 w-full max-w-lg rounded-md border border-neutral-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-neutral-200 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-50 border border-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-neutral-950">
                PO Expiry Reminder ({thresholdDays}-Day Alert)
              </h3>
              <p className="text-[11px] text-neutral-500">
                {reminders.length > 1
                  ? `Reminder ${safeIndex + 1} of ${reminders.length} requiring attention`
                  : 'Purchase Order approaching end date'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close reminder popup"
            className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-neutral-200 bg-neutral-50 px-3.5 py-2.5">
            <div>
              <div className="text-[11px] text-neutral-500">Employee</div>
              <div className="font-semibold text-neutral-950">
                {allocation.employeeName}{' '}
                <span className="font-normal text-neutral-600">({allocation.employeeId})</span>
              </div>
            </div>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${urgencyBadgeClass}`}
            >
              {remainingDays === 0
                ? 'Expires Today'
                : `${remainingDays} day${remainingDays === 1 ? '' : 's'} remaining`}
            </span>
          </div>

          <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded border border-neutral-200 p-2.5">
              <dt className="text-[11px] text-neutral-500">PO Number &amp; Type</dt>
              <dd className="mt-0.5 font-medium text-neutral-950">
                {po.poNumber} · {po.poType} PO
              </dd>
            </div>
            <div className="rounded border border-neutral-200 p-2.5">
              <dt className="text-[11px] text-neutral-500">Client Name</dt>
              <dd className="mt-0.5 font-medium text-neutral-950">{po.clientName}</dd>
            </div>
            <div className="rounded border border-neutral-200 p-2.5">
              <dt className="text-[11px] text-neutral-500">PO End Date</dt>
              <dd className="mt-0.5 font-medium text-neutral-950">
                {formatDate(allocation.poEndDate)}
              </dd>
            </div>
            <div className="rounded border border-neutral-200 p-2.5">
              <dt className="text-[11px] text-neutral-500">Reporting Manager</dt>
              <dd className="mt-0.5 font-medium text-neutral-950">
                {allocation.reportingManager || '—'}
              </dd>
            </div>
            <div className="rounded border border-neutral-200 p-2.5 sm:col-span-2">
              <dt className="text-[11px] text-neutral-500">Remarks</dt>
              <dd className="mt-0.5 text-neutral-800">{allocation.remarks || '—'}</dd>
            </div>
          </dl>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200 bg-neutral-50 px-5 py-3 rounded-b-md">
          <div className="flex items-center gap-1">
            {reminders.length > 1 && (
              <>
                <button
                  type="button"
                  disabled={safeIndex === 0}
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  className="rounded border border-neutral-300 bg-white p-1 text-neutral-700 hover:bg-neutral-100 disabled:opacity-40"
                  aria-label="Previous reminder"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={safeIndex >= reminders.length - 1}
                  onClick={() => setCurrentIndex((i) => Math.min(reminders.length - 1, i + 1))}
                  className="rounded border border-neutral-300 bg-white p-1 text-neutral-700 hover:bg-neutral-100 disabled:opacity-40"
                  aria-label="Next reminder"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onDismiss(current)}
              className="rounded border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
            >
              Dismiss
            </button>
            <button
              type="button"
              onClick={() => onViewPO(po)}
              className="inline-flex items-center gap-1.5 rounded border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
            >
              <Eye className="w-3.5 h-3.5" />
              View PO
            </button>
            <button
              type="button"
              onClick={() => onMarkRenewalInProgress(current)}
              className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Mark Renewal In Progress
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
