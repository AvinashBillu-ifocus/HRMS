import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import { formatMonthLabel, summarizeTimesheetEntries } from '../utils/timesheetUtils';

export const ManagerTimesheetApprovePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { state, reviewTimesheetByManager } = useHRMS();
  const [remarks, setRemarks] = useState('');

  const timesheet = state.timesheets.find((t) => t.id === id);

  if (!timesheet) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">Timesheet Not Found</h1>
        <p className="mt-2 text-sm text-slate-500">
          The requested timesheet could not be located.
        </p>
        <button
          type="button"
          onClick={() => navigate('/timesheet-approvals')}
          className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Back to Timesheet Approvals
        </button>
      </div>
    );
  }

  const summary = summarizeTimesheetEntries(timesheet.entries, timesheet.month);
  const alreadyDecided = timesheet.status === 'Approved' || timesheet.status === 'Rejected';

  const handleDecision = (decision: 'Approved' | 'Rejected') => {
    const res = reviewTimesheetByManager(timesheet.id, decision, remarks);
    if (res.success && decision === 'Approved') {
      navigate('/billing');
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="border-b border-slate-200 pb-4">
        <div className="text-xs font-semibold uppercase tracking-wider text-blue-600">
          Reporting Manager Review
        </div>
        <h1 className="mt-1 text-xl font-bold text-slate-900">
          {timesheet.employeeName} ({timesheet.employeeId})
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          {formatMonthLabel(timesheet.month)} · Reporting Manager: {timesheet.reportingManager}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-center">
        <div>
          <div className="text-xs text-slate-500">Present Days</div>
          <div className="mt-1 text-lg font-bold text-slate-900">{summary.hours8}</div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Leave Days</div>
          <div className="mt-1 text-lg font-bold text-slate-900">
            {summary.sl + summary.al + summary.onl}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Current Status</div>
          <div className="mt-1 text-sm font-semibold text-blue-700">{timesheet.status}</div>
        </div>
      </div>

      {!alreadyDecided ? (
        <>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Manager Remarks (required if rejecting)
            </label>
            <textarea
              rows={3}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Add approval or rejection remarks..."
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => handleDecision('Rejected')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
            >
              <XCircle className="h-4 w-4" />
              Reject
            </button>
            <button
              type="button"
              onClick={() => handleDecision('Approved')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-4 w-4" />
              Approve Timesheet
            </button>
          </div>
        </>
      ) : (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 p-4">
          <div className="text-sm font-medium text-emerald-800">
            This timesheet is already <strong>{timesheet.status}</strong>.
          </div>
          <button
            type="button"
            onClick={() => navigate('/billing')}
            className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            View in Billing
          </button>
        </div>
      )}
    </div>
  );
};
