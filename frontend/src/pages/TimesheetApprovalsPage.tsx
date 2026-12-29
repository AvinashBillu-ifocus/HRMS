import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Download,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import type {
  ClientTimesheetSubmission,
  TimesheetEntryCode,
  TimesheetRecord,
  TimesheetStatus,
} from '../types/hrms';
import { formatDateTime } from '../utils/formatters';
import {
  formatMonthLabel,
  getTimesheetStatusBadgeClass,
} from '../utils/timesheetUtils';
import { TimesheetCalendarGrid } from '../components/timesheets/TimesheetCalendarGrid';
import { buildEmployeeClientMap, exportTimesheetsToXlsx } from '../utils/timesheetExcel';

type ApprovalStageTab = 'finance' | 'manager' | 'client';

const FINANCE_STATUS_FILTERS: ('All' | TimesheetStatus)[] = [
  'All',
  'Employee Submitted',
  'Finance Review',
  'Returned to Employee',
];

export const TimesheetApprovalsPage: React.FC = () => {
  const {
    state,
    pushToast,
    correctTimesheetEntry,
    returnTimesheetToEmployee,
    verifyAndForwardTimesheet,
    reviewTimesheetByManager,
    reviewTimesheetByClient,
    reviewClientTimesheetFinance,
    reviewClientTimesheetManager,
  } = useHRMS();

  const [tab, setTab] = useState<ApprovalStageTab>('finance');
  const [search, setSearch] = useState('');
  const [financeStatusFilter, setFinanceStatusFilter] = useState<'All' | TimesheetStatus>('All');
  const [selectedManager, setSelectedManager] = useState<string>('All');
  const [selectedTimesheetId, setSelectedTimesheetId] = useState<string | null>(null);
  const [selectedClientSubmissionId, setSelectedClientSubmissionId] = useState<string | null>(null);

  // Finance modal state
  const [financeRemarks, setFinanceRemarks] = useState('');

  // Manager / Client modal remarks
  const [decisionRemarks, setDecisionRemarks] = useState('');

  // Map employeeRecordId / employeeId -> linked client name from Purchase Orders
  const employeeClientMap = useMemo(
    () => buildEmployeeClientMap(state.purchaseOrders),
    [state.purchaseOrders],
  );

  const getLinkedClientName = (ts: TimesheetRecord): string =>
    employeeClientMap.get(ts.employeeRecordId) ||
    employeeClientMap.get(ts.employeeId) ||
    'Client';

  // Reporting Managers list for Manager Approval tab
  const managerOptions = useMemo(() => {
    const set = new Set<string>();
    for (const ts of state.timesheets) {
      if (ts.status === 'Finance Verified' || ts.status === 'Manager Approval') {
        if (ts.reportingManager) set.add(ts.reportingManager);
      }
    }
    return Array.from(set).sort();
  }, [state.timesheets]);

  // Tab counts
  const financeCount = useMemo(
    () =>
      state.timesheets.filter(
        (ts) =>
          ts.status === 'Employee Submitted' ||
          ts.status === 'Finance Review' ||
          ts.status === 'Returned to Employee',
      ).length +
      state.clientTimesheetSubmissions.filter(
        (s) =>
          s.status === 'Employee Submitted' ||
          s.status === 'Finance Review' ||
          s.status === 'Returned to Employee',
      ).length,
    [state.timesheets, state.clientTimesheetSubmissions],
  );

  const managerCount = useMemo(
    () =>
      state.timesheets.filter(
        (ts) => ts.status === 'Finance Verified' || ts.status === 'Manager Approval',
      ).length +
      state.clientTimesheetSubmissions.filter(
        (s) => s.status === 'Finance Verified' || s.status === 'Manager Approval',
      ).length,
    [state.timesheets, state.clientTimesheetSubmissions],
  );

  const clientCount = useMemo(
    () => state.timesheets.filter((ts) => ts.status === 'Client Approval').length,
    [state.timesheets],
  );

  const filteredTimesheets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.timesheets.filter((ts) => {
      if (tab === 'finance') {
        const isFinanceStage =
          ts.status === 'Employee Submitted' ||
          ts.status === 'Finance Review' ||
          ts.status === 'Returned to Employee';
        if (!isFinanceStage) return false;
        if (financeStatusFilter !== 'All' && ts.status !== financeStatusFilter) return false;
      } else if (tab === 'manager') {
        const isManagerStage =
          ts.status === 'Finance Verified' || ts.status === 'Manager Approval';
        if (!isManagerStage) return false;
        if (selectedManager !== 'All' && ts.reportingManager !== selectedManager) return false;
      } else {
        const isClientStage =
          ts.status === 'Client Approval' ||
          ts.status === 'Approved' ||
          ts.status === 'Rejected';
        if (!isClientStage) return false;
      }

      if (!q) return true;
      return (
        ts.employeeId.toLowerCase().includes(q) ||
        ts.employeeName.toLowerCase().includes(q) ||
        ts.submittedByEmployeeName.toLowerCase().includes(q) ||
        ts.reportingManager.toLowerCase().includes(q) ||
        ts.department.toLowerCase().includes(q) ||
        getLinkedClientName(ts).toLowerCase().includes(q)
      );
    });
  }, [state.timesheets, tab, financeStatusFilter, selectedManager, search, employeeClientMap]);

  const filteredClientSubmissions = useMemo<ClientTimesheetSubmission[]>(() => {
    const q = search.trim().toLowerCase();
    return state.clientTimesheetSubmissions.filter((sub) => {
      if (tab === 'finance') {
        const isFinanceStage =
          sub.status === 'Employee Submitted' ||
          sub.status === 'Finance Review' ||
          sub.status === 'Returned to Employee';
        if (!isFinanceStage) return false;
        if (financeStatusFilter !== 'All' && sub.status !== financeStatusFilter) return false;
      } else if (tab === 'manager') {
        const isManagerStage =
          sub.status === 'Finance Verified' || sub.status === 'Manager Approval';
        if (!isManagerStage) return false;
        if (selectedManager !== 'All' && sub.reportingManager !== selectedManager) return false;
      } else {
        return false;
      }

      if (!q) return true;
      return (
        sub.employeeId.toLowerCase().includes(q) ||
        sub.employeeName.toLowerCase().includes(q) ||
        sub.submittedByEmployeeName.toLowerCase().includes(q) ||
        sub.reportingManager.toLowerCase().includes(q) ||
        sub.clientName.toLowerCase().includes(q)
      );
    });
  }, [
    state.clientTimesheetSubmissions,
    tab,
    financeStatusFilter,
    selectedManager,
    search,
  ]);

  const selectedTimesheet: TimesheetRecord | null = useMemo(
    () => state.timesheets.find((t) => t.id === selectedTimesheetId) ?? null,
    [state.timesheets, selectedTimesheetId],
  );

  const selectedClientSubmission: ClientTimesheetSubmission | null = useMemo(
    () => state.clientTimesheetSubmissions.find((s) => s.id === selectedClientSubmissionId) ?? null,
    [state.clientTimesheetSubmissions, selectedClientSubmissionId],
  );

  const selectedClientTemplate = useMemo(
    () =>
      selectedClientSubmission
        ? state.clientTemplates.find((t) => t.id === selectedClientSubmission.templateId) ?? null
        : null,
    [state.clientTemplates, selectedClientSubmission],
  );

  const openModal = (ts: TimesheetRecord) => {
    setSelectedTimesheetId(ts.id);
    setFinanceRemarks(ts.financeRemarks ?? '');
    setDecisionRemarks(
      tab === 'manager' ? (ts.managerRemarks ?? '') : (ts.clientRemarks ?? ''),
    );
  };

  const closeModal = () => {
    setSelectedTimesheetId(null);
    setDecisionRemarks('');
  };

  const canFinanceEdit =
    tab === 'finance' &&
    selectedTimesheet !== null &&
    (selectedTimesheet.status === 'Employee Submitted' ||
      selectedTimesheet.status === 'Finance Review');

  const canManagerDecide =
    tab === 'manager' &&
    selectedTimesheet !== null &&
    (selectedTimesheet.status === 'Finance Verified' ||
      selectedTimesheet.status === 'Manager Approval');

  const canClientDecide =
    tab === 'client' &&
    selectedTimesheet !== null &&
    selectedTimesheet.status === 'Client Approval';

  const handleFinanceEntryChange = (dateKey: string, nextVal: TimesheetEntryCode | '') => {
    if (!selectedTimesheet || !canFinanceEdit) return;
    correctTimesheetEntry(selectedTimesheet.id, dateKey, nextVal);
  };

  const handleReturnToEmployee = () => {
    if (!selectedTimesheet) return;
    const res = returnTimesheetToEmployee(selectedTimesheet.id, financeRemarks);
    if (res.success) closeModal();
  };

  const handleVerifyAndForward = () => {
    if (!selectedTimesheet) return;
    const res = verifyAndForwardTimesheet(selectedTimesheet.id, financeRemarks);
    if (res.success) closeModal();
  };

  const handleManagerDecision = (decision: 'Approved' | 'Rejected') => {
    if (!selectedTimesheet) return;
    const res = reviewTimesheetByManager(selectedTimesheet.id, decision, decisionRemarks);
    if (res.success) closeModal();
  };

  const handleClientDecision = (decision: 'Approved' | 'Rejected') => {
    if (!selectedTimesheet) return;
    const clientName = getLinkedClientName(selectedTimesheet);
    const res = reviewTimesheetByClient(
      selectedTimesheet.id,
      decision,
      decisionRemarks,
      clientName,
    );
    if (res.success) closeModal();
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-neutral-950 tracking-tight">
            Timesheet Approvals
          </h1>
          <p className="text-xs text-neutral-500">
            Three-stage review: Finance Validation, Manager Approval, and Client Approval.
          </p>
        </div>
      </div>

      {/* Exact 3 Stage Buttons: Finance Validation | Manager Approval | Client Approval */}
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-200 pb-2">
        <button
          type="button"
          onClick={() => setTab('finance')}
          className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
            tab === 'finance'
              ? 'bg-blue-600 text-white'
              : 'bg-white text-neutral-700 border border-neutral-200 hover:bg-neutral-50'
          }`}
        >
          <ClipboardCheck className="w-3.5 h-3.5" />
          Finance Validation
          <span
            className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
              tab === 'finance'
                ? 'bg-white/20 text-white'
                : 'bg-blue-100 text-blue-700'
            }`}
          >
            {financeCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab('manager')}
          className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
            tab === 'manager'
              ? 'bg-blue-600 text-white'
              : 'bg-white text-neutral-700 border border-neutral-200 hover:bg-neutral-50'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Manager Approval
          <span
            className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
              tab === 'manager'
                ? 'bg-white/20 text-white'
                : 'bg-purple-100 text-purple-700'
            }`}
          >
            {managerCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab('client')}
          className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
            tab === 'client'
              ? 'bg-blue-600 text-white'
              : 'bg-white text-neutral-700 border border-neutral-200 hover:bg-neutral-50'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          Client Approval
          <span
            className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
              tab === 'client'
                ? 'bg-white/20 text-white'
                : 'bg-teal-100 text-teal-700'
            }`}
          >
            {clientCount}
          </span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Employee ID, Name, Manager..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {tab === 'finance' && (
            <select
              value={financeStatusFilter}
              onChange={(e) => setFinanceStatusFilter(e.target.value as 'All' | TimesheetStatus)}
              aria-label="Filter by Finance validation status"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              {FINANCE_STATUS_FILTERS.map((st) => (
                <option key={st} value={st}>
                  {st === 'All' ? 'All Submitted Statuses' : st}
                </option>
              ))}
            </select>
          )}

          {tab === 'manager' && (
            <select
              value={selectedManager}
              onChange={(e) => setSelectedManager(e.target.value)}
              aria-label="Filter by Reporting Manager"
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="All">All Reporting Managers</option>
              {managerOptions.map((mgr) => (
                <option key={mgr} value={mgr}>
                  {mgr}
                </option>
              ))}
            </select>
          )}
        </div>

        {(tab === 'finance' || tab === 'manager') && (
          <button
            type="button"
            onClick={() => {
              if (filteredTimesheets.length === 0) {
                pushToast('info', 'No records available to export for the current filter.');
                return;
              }
              const filename =
                tab === 'finance'
                  ? 'Finance_Validation_Timesheets.xlsx'
                  : `Manager_Approvals_${selectedManager === 'All' ? 'All' : selectedManager.replace(/\s+/g, '_')}.xlsx`;
              exportTimesheetsToXlsx(filteredTimesheets, {
                mode: tab,
                clientMap: employeeClientMap,
                filename,
              });
              pushToast(
                'success',
                'Excel exported successfully',
                `Downloaded ${filename} (${filteredTimesheets.length} record${filteredTimesheets.length === 1 ? '' : 's'})`,
              );
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            Export Excel
          </button>
        )}
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                <th className="sticky left-0 z-20 w-[140px] min-w-[140px] bg-neutral-50 px-3 py-2.5 whitespace-nowrap">
                  Employee ID
                </th>
                <th className="sticky left-[140px] z-20 min-w-[180px] bg-neutral-50 px-3 py-2.5 whitespace-nowrap border-r border-neutral-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                  Employee Name
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">Submitter</th>
                {tab === 'client' ? (
                  <th className="px-3 py-2.5 whitespace-nowrap">Client</th>
                ) : (
                  <th className="px-3 py-2.5 whitespace-nowrap">Reporting Manager</th>
                )}
                <th className="px-3 py-2.5 whitespace-nowrap">Month</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Submit Date</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                <th className="px-3 py-2.5 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 text-xs">
              {filteredTimesheets.length === 0 && filteredClientSubmissions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-10 text-center text-neutral-500">
                    {tab === 'finance'
                      ? 'No submitted timesheets awaiting Finance validation.'
                      : tab === 'manager'
                        ? 'No Finance-verified timesheets awaiting Manager approval.'
                        : 'No Manager-approved timesheets awaiting Client approval.'}
                  </td>
                </tr>
              ) : (
                <>
                  {filteredClientSubmissions.map((sub) => (
                    <tr key={sub.id} className="group hover:bg-neutral-50">
                      <td className="sticky left-0 z-10 w-[140px] min-w-[140px] bg-white group-hover:bg-neutral-50 px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                        {sub.employeeId}
                      </td>
                      <td className="sticky left-[140px] z-10 min-w-[180px] bg-white group-hover:bg-neutral-50 px-3 py-2.5 whitespace-nowrap border-r border-neutral-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                        <div className="font-medium text-neutral-900">{sub.employeeName}</div>
                        <div className="text-[11px] text-blue-600">
                          Client: {sub.clientName} · {sub.templateName} (v{sub.templateVersion})
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                        {sub.submittedByEmployeeName}
                      </td>
                      <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                        {sub.reportingManager}
                      </td>
                      <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                        {formatMonthLabel(sub.month)}
                      </td>
                      <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                        {sub.submittedAt ? formatDateTime(sub.submittedAt) : '—'}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${getTimesheetStatusBadgeClass(
                            sub.status,
                          )}`}
                        >
                          {sub.status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedClientSubmissionId(sub.id);
                            setFinanceRemarks(sub.financeRemarks ?? '');
                            setDecisionRemarks(sub.managerRemarks ?? '');
                          }}
                          className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                        >
                          {tab === 'finance' ? 'Review' : 'Review & Decide'}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredTimesheets.map((ts) => (
                  <tr key={ts.id} className="group hover:bg-neutral-50">
                    <td className="sticky left-0 z-10 w-[140px] min-w-[140px] bg-white group-hover:bg-neutral-50 px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                      {ts.employeeId}
                    </td>
                    <td className="sticky left-[140px] z-10 min-w-[180px] bg-white group-hover:bg-neutral-50 px-3 py-2.5 whitespace-nowrap border-r border-neutral-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                      <div className="font-medium text-neutral-900">{ts.employeeName}</div>
                      <div className="text-[11px] text-neutral-500">
                        {ts.designation} · {ts.department}
                      </div>
                    </td>
                      <td className="px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                        {ts.submittedByEmployeeName}
                      </td>
                      {tab === 'client' ? (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {getLinkedClientName(ts)}
                        </td>
                      ) : (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {ts.reportingManager}
                        </td>
                      )}
                      <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                        {formatMonthLabel(ts.month)}
                      </td>
                      <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                        {ts.submittedAt ? formatDateTime(ts.submittedAt) : '—'}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${getTimesheetStatusBadgeClass(
                            ts.status,
                          )}`}
                        >
                          {ts.status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openModal(ts)}
                          className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                        >
                          {tab === 'finance'
                            ? 'Review'
                            : canManagerDecide ||
                                (tab === 'client' && ts.status === 'Client Approval')
                              ? 'Review & Decide'
                              : 'View'}
                        </button>
                      </td>
                    </tr>
                ))}
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Centered Review Modal */}
      {selectedTimesheet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={closeModal}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-4xl max-h-[90vh] flex flex-col rounded-md border border-neutral-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-bold text-neutral-950">
                  {tab === 'finance'
                    ? 'Finance Validation'
                    : tab === 'manager'
                      ? 'Manager Approval'
                      : 'Client Approval'}{' '}
                  — {selectedTimesheet.employeeName} ({selectedTimesheet.employeeId})
                </h2>
                <p className="text-[11px] text-neutral-500">
                  {formatMonthLabel(selectedTimesheet.month)} · Submitted by:{' '}
                  <strong className="text-neutral-800">
                    {selectedTimesheet.submittedByEmployeeName}
                  </strong>{' '}
                  ·{' '}
                  {selectedTimesheet.submittedAt
                    ? formatDateTime(selectedTimesheet.submittedAt)
                    : '—'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close modal"
                className="rounded p-1 text-neutral-500 hover:bg-neutral-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Original Submitter & Stage Details */}
              <div className="grid grid-cols-1 gap-3 rounded-md border border-neutral-200 bg-neutral-50 p-3 text-xs sm:grid-cols-3">
                <div>
                  <div className="text-[11px] text-neutral-500">Submitted By (Employee)</div>
                  <div className="font-semibold text-neutral-900">
                    {selectedTimesheet.submittedByEmployeeName} (
                    {selectedTimesheet.submittedByEmployeeId})
                  </div>
                  <div className="text-[11px] text-neutral-500">
                    {selectedTimesheet.submittedAt
                      ? formatDateTime(selectedTimesheet.submittedAt)
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-neutral-500">Reporting Manager</div>
                  <div className="font-semibold text-neutral-900">
                    {selectedTimesheet.reportingManager}
                  </div>
                  {selectedTimesheet.managerReviewedAt && (
                    <div className="text-[11px] text-neutral-500">
                      Reviewed: {formatDateTime(selectedTimesheet.managerReviewedAt)}
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-[11px] text-neutral-500">
                    {tab === 'client' ? 'Assigned Client' : 'Finance Remarks'}
                  </div>
                  <div className="font-medium text-neutral-900">
                    {tab === 'client'
                      ? getLinkedClientName(selectedTimesheet)
                      : selectedTimesheet.financeRemarks || 'No remarks added'}
                  </div>
                </div>
              </div>

              {/* Calendar Grid */}
              <TimesheetCalendarGrid
                month={selectedTimesheet.month}
                entries={selectedTimesheet.entries}
                editable={canFinanceEdit}
                displayMode={tab === 'finance' ? 'employee' : 'approval'}
                onChangeEntry={handleFinanceEntryChange}
              />

              {/* Remarks Input per Stage */}
              {tab === 'finance' && canFinanceEdit && (
                <div className="space-y-1.5 border-t border-neutral-200 pt-3">
                  <label
                    htmlFor="finance-remarks"
                    className="block text-xs font-semibold text-neutral-800"
                  >
                    Finance Remarks (required if returning to employee)
                  </label>
                  <textarea
                    id="finance-remarks"
                    rows={2}
                    value={financeRemarks}
                    onChange={(e) => setFinanceRemarks(e.target.value)}
                    placeholder="Add review notes or correction instructions..."
                    className="w-full rounded border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              )}

              {(canManagerDecide || canClientDecide) && (
                <div className="space-y-1.5 border-t border-neutral-200 pt-3">
                  <label
                    htmlFor="decision-remarks"
                    className="block text-xs font-semibold text-neutral-800"
                  >
                    {tab === 'manager' ? 'Manager Remarks' : 'Client Remarks'} (required if
                    rejecting)
                  </label>
                  <textarea
                    id="decision-remarks"
                    rows={2}
                    value={decisionRemarks}
                    onChange={(e) => setDecisionRemarks(e.target.value)}
                    placeholder="Add approval or rejection remarks..."
                    className="w-full rounded border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              )}

              {/* Audit Trail */}
              <div className="border-t border-neutral-200 pt-3">
                <div className="text-xs font-semibold text-neutral-800 mb-2">
                  Audit History (Submitted by: {selectedTimesheet.submittedByEmployeeName})
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {[...selectedTimesheet.auditHistory].reverse().map((a) => (
                    <div
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-neutral-100 bg-neutral-50 px-3 py-1.5 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-neutral-900">{a.action}</span>
                        {a.dateKey && (
                          <span className="ml-1.5 text-neutral-700">
                            ({a.dateKey}: {a.oldValue} → {a.newValue})
                          </span>
                        )}
                        <span className="ml-1.5 text-neutral-500">by {a.modifiedBy}</span>
                        {a.reason && <span className="ml-1.5 text-neutral-600">— {a.reason}</span>}
                      </div>
                      <span className="text-[11px] text-neutral-400">
                        {formatDateTime(a.modifiedAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-200 px-5 py-3">
              <button
                type="button"
                onClick={closeModal}
                className="rounded border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Close
              </button>

              {canFinanceEdit && (
                <>
                  <button
                    type="button"
                    onClick={handleReturnToEmployee}
                    className="inline-flex items-center gap-1.5 rounded border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Return to Employee
                  </button>
                  <button
                    type="button"
                    onClick={handleVerifyAndForward}
                    className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Verify &amp; Forward to Manager
                  </button>
                </>
              )}

              {canManagerDecide && (
                <>
                  <button
                    type="button"
                    onClick={() => handleManagerDecision('Rejected')}
                    className="inline-flex items-center gap-1.5 rounded border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => handleManagerDecision('Approved')}
                    className="inline-flex items-center gap-1.5 rounded bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve &amp; Send to Client
                  </button>
                </>
              )}

              {canClientDecide && (
                <>
                  <button
                    type="button"
                    onClick={() => handleClientDecision('Rejected')}
                    className="inline-flex items-center gap-1.5 rounded border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => handleClientDecision('Approved')}
                    className="inline-flex items-center gap-1.5 rounded bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve Timesheet
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Client Timesheet Submission Review Modal (reusing existing Finance Validation & Manager Approval) */}
      {selectedClientSubmission && selectedClientTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setSelectedClientSubmissionId(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {tab === 'finance' ? 'Finance Validation' : 'Manager Approval'} —{' '}
                  {selectedClientSubmission.employeeName} ({selectedClientSubmission.clientName})
                </h2>
                <p className="text-[11px] text-slate-500">
                  {formatMonthLabel(selectedClientSubmission.month)} · Submitter:{' '}
                  <strong className="text-slate-800">
                    {selectedClientSubmission.submittedByEmployeeName}
                  </strong>{' '}
                  · Template: {selectedClientSubmission.templateName} (v
                  {selectedClientSubmission.templateVersion})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClientSubmissionId(null)}
                aria-label="Close modal"
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {(() => {
                const sheet = selectedClientTemplate.sheets[0];
                return (
                  <div className="overflow-x-auto rounded-lg border border-slate-200 max-h-80 overflow-y-auto">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                          {sheet.columns.map((col) => (
                            <th key={col.id} className="px-3 py-2 whitespace-nowrap">
                              {col.header}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-xs">
                        {selectedClientSubmission.rows.map((row, rIdx) => (
                          <tr key={rIdx}>
                            {sheet.columns.map((col) => (
                              <td key={col.id} className="px-3 py-1.5 text-slate-700 whitespace-nowrap">
                                {String(row[col.header] ?? '—')}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {tab === 'finance'
                    ? 'Finance Remarks (required if returning to employee)'
                    : 'Manager Remarks (required if rejecting)'}
                </label>
                <textarea
                  rows={2}
                  value={tab === 'finance' ? financeRemarks : decisionRemarks}
                  onChange={(e) =>
                    tab === 'finance'
                      ? setFinanceRemarks(e.target.value)
                      : setDecisionRemarks(e.target.value)
                  }
                  placeholder="Add review or approval remarks..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
              <button
                type="button"
                onClick={() => setSelectedClientSubmissionId(null)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>

              {tab === 'finance' &&
                (selectedClientSubmission.status === 'Employee Submitted' ||
                  selectedClientSubmission.status === 'Finance Review') && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const res = reviewClientTimesheetFinance(
                          selectedClientSubmission.id,
                          'Return',
                          financeRemarks,
                        );
                        if (res.success) setSelectedClientSubmissionId(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Return to Employee
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const res = reviewClientTimesheetFinance(
                          selectedClientSubmission.id,
                          'Verify',
                          financeRemarks,
                        );
                        if (res.success) setSelectedClientSubmissionId(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verify &amp; Forward to Manager
                    </button>
                  </>
                )}

              {tab === 'manager' &&
                (selectedClientSubmission.status === 'Finance Verified' ||
                  selectedClientSubmission.status === 'Manager Approval') && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const res = reviewClientTimesheetManager(
                          selectedClientSubmission.id,
                          'Rejected',
                          decisionRemarks,
                        );
                        if (res.success) setSelectedClientSubmissionId(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const res = reviewClientTimesheetManager(
                          selectedClientSubmission.id,
                          'Approved',
                          decisionRemarks,
                        );
                        if (res.success) setSelectedClientSubmissionId(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve
                    </button>
                  </>
                )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
