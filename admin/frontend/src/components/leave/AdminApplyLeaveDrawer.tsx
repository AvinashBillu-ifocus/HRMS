import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, FileUp, History, Send } from 'lucide-react';
import { Drawer } from '../ui/Drawer';
import type { AuthSession } from '../../services/authService';
import { formatDate } from '../../utils/formatters';
import {
  balances,
  days,
  employeeTypes,
  type LeaveData,
  type LeaveRequest,
} from './leaveData';

interface AdminApplyLeaveDrawerProps {
  open: boolean;
  onClose: () => void;
  session: AuthSession;
  adminEmployeeId: string;
  data: LeaveData;
  onSubmitApplication: (next: LeaveData) => void;
}

const TARGET_BALANCE_TYPES = [
  { code: 'EL', label: 'Earned Leave' },
  { code: 'CL', label: 'Casual Leave' },
  { code: 'SL', label: 'Sick Leave' },
  { code: 'CO', label: 'Compensatory Off' },
  { code: 'LOP', label: 'Loss of Pay' },
];

const STATUS_BADGE: Record<LeaveRequest['status'], string> = {
  Pending: 'border-amber-200 bg-amber-50 text-amber-800',
  Approved: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  Rejected: 'border-rose-200 bg-rose-50 text-rose-700',
};

export const AdminApplyLeaveDrawer: React.FC<AdminApplyLeaveDrawerProps> = ({
  open,
  onClose,
  session,
  adminEmployeeId,
  data,
  onSubmitApplication,
}) => {
  const availableLeaveTypes = useMemo(
    () => employeeTypes(data, adminEmployeeId).filter((t) => t.active),
    [data, adminEmployeeId],
  );

  const [typeId, setTypeId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [reason, setReason] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [error, setError] = useState('');
  const [showAllHistory, setShowAllHistory] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTypeId(availableLeaveTypes[0]?.id || '');
    setFromDate('');
    setToDate('');
    setReason('');
    setAttachmentName('');
    setError('');
    setShowAllHistory(false);
  }, [open, availableLeaveTypes]);

  const selectedType = useMemo(
    () => availableLeaveTypes.find((t) => t.id === typeId),
    [availableLeaveTypes, typeId],
  );

  const calculatedDays = useMemo(() => {
    if (!fromDate || !toDate || fromDate > toDate) return 0;
    return Math.max(0, Math.round(days({ start: fromDate, end: toDate })));
  }, [fromDate, toDate]);

  const balanceCards = useMemo(() => {
    const empTypes = employeeTypes(data, adminEmployeeId);
    return TARGET_BALANCE_TYPES.map(({ code, label }) => {
      const matched =
        empTypes.find((t) => t.code === code) ||
        empTypes.find((t) => t.name.toLowerCase() === label.toLowerCase());
      if (!matched) {
        return { code, label, available: 0, allocated: 0, taken: 0, isLop: code === 'LOP' };
      }
      const stats = balances(data, adminEmployeeId, matched);
      return {
        code,
        label: matched.name || label,
        available: stats.left,
        allocated: stats.granted,
        taken: stats.taken,
        isLop: matched.kind === 'UNPAID_LOP' || !matched.balance,
      };
    });
  }, [data, adminEmployeeId]);

  const myHistory = useMemo(
    () =>
      data.requests
        .filter((r) => r.employeeId === adminEmployeeId)
        .sort((a, b) => b.applied.localeCompare(a.applied)),
    [data.requests, adminEmployeeId],
  );

  const displayedHistory = showAllHistory ? myHistory : myHistory.slice(0, 3);

  const resolveTypeName = (id: string) =>
    availableLeaveTypes.find((t) => t.id === id)?.name || id;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!typeId) {
      setError('Please select a leave type.');
      return;
    }
    if (!fromDate || !toDate) {
      setError('Please select both From Date and To Date.');
      return;
    }
    if (fromDate > toDate) {
      setError('To Date must be on or after From Date.');
      return;
    }
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setError('Please enter a reason for leave.');
      return;
    }

    const overlaps = data.requests.some(
      (r) =>
        r.employeeId === adminEmployeeId &&
        r.status !== 'Rejected' &&
        fromDate <= r.end &&
        toDate >= r.start,
    );
    if (overlaps) {
      setError('These dates overlap an existing pending or approved leave application.');
      return;
    }

    const newRequest: LeaveRequest = {
      id: crypto.randomUUID(),
      employeeId: adminEmployeeId,
      type: typeId,
      start: fromDate,
      end: toDate,
      applied: new Date().toISOString(),
      reason: trimmedReason,
      attachmentName: attachmentName || undefined,
      status: 'Pending',
    };

    onSubmitApplication({
      ...data,
      requests: [newRequest, ...data.requests],
    });
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Apply Leave"
      subtitle={`${session.name} · ${session.role}`}
      widthClass="max-w-[500px]"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="admin-apply-leave-form"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Send className="h-3.5 w-3.5" />
            Submit Application
          </button>
        </>
      }
    >
      <div className="space-y-6">
        {/* Section 1: Your Leave Balance */}
        <section className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <CalendarDays className="h-3.5 w-3.5 text-blue-600" />
            Your Leave Balance
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {balanceCards.map((card) => (
              <div
                key={card.code}
                className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5"
              >
                <div className="truncate text-[11px] font-medium text-slate-600" title={card.label}>
                  {card.label}
                </div>
                {card.isLop ? (
                  <div className="mt-1 text-base font-bold text-slate-900">
                    {card.taken}{' '}
                    <span className="text-[11px] font-normal text-slate-500">days taken</span>
                  </div>
                ) : (
                  <div className="mt-1 text-base font-bold text-blue-700">
                    {card.available}{' '}
                    <span className="text-[11px] font-normal text-slate-500">
                      / {card.allocated} avail
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Section 2: Apply Leave Form */}
        <section className="space-y-3 border-t border-slate-200 pt-5">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Apply Leave Form
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <form id="admin-apply-leave-form" onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Employee Name</label>
              <input
                type="text"
                readOnly
                value={session.name}
                className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Leave Type <span className="text-rose-500">*</span>
              </label>
              <select
                required
                value={typeId}
                onChange={(e) => setTypeId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {availableLeaveTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.code})
                  </option>
                ))}
              </select>
              {selectedType?.policy && (
                <p className="mt-1 text-[11px] text-slate-500">{selectedType.policy}</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  From Date <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  To Date <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  min={fromDate || undefined}
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Number of Days</label>
                <input
                  type="text"
                  readOnly
                  value={calculatedDays > 0 ? `${calculatedDays} ${calculatedDays === 1 ? 'day' : 'days'}` : '0 days'}
                  className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Reason for Leave <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Provide a brief reason for your leave request..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Attachment (Optional)
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-600 hover:border-blue-400 hover:bg-blue-50/40">
                <FileUp className="h-4 w-4 text-slate-400" />
                <span className="truncate">
                  {attachmentName || 'Upload supporting document (PDF, JPG, PNG)'}
                </span>
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => setAttachmentName(e.target.files?.[0]?.name || '')}
                />
              </label>
            </div>
          </form>
        </section>

        {/* Section 3: My Leave History */}
        <section className="space-y-3 border-t border-slate-200 pt-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <History className="h-3.5 w-3.5 text-blue-600" />
              My Leave History ({myHistory.length})
            </div>
            {myHistory.length > 3 && (
              <button
                type="button"
                onClick={() => setShowAllHistory((v) => !v)}
                className="text-xs font-medium text-blue-600 hover:text-blue-700"
              >
                {showAllHistory ? 'Show Less' : 'View All'}
              </button>
            )}
          </div>

          {myHistory.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-5 text-center text-xs text-slate-500">
              You have not submitted any leave applications yet.
            </div>
          ) : (
            <div className="space-y-2">
              {displayedHistory.map((item) => {
                const count = Math.round(days(item));
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-900">
                          {resolveTypeName(item.type)}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-600">
                          {formatDate(item.start)} – {formatDate(item.end)} ·{' '}
                          <strong>
                            {count} {count === 1 ? 'day' : 'days'}
                          </strong>
                        </div>
                      </div>
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${STATUS_BADGE[item.status]}`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <div className="mt-1.5 text-[11px] text-slate-400">
                      Applied on {formatDate(item.applied)}
                    </div>
                    {item.status === 'Rejected' && item.comment && (
                      <div className="mt-2 rounded-md border border-rose-100 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
                        Rejection reason: {item.comment}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </Drawer>
  );
};
