import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Download,
  Filter,
  History,
  Save,
  Send,
  X,
} from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import type { TimesheetEntryCode, TimesheetStatus } from '../types/hrms';
import { formatDateTime, getFullName } from '../utils/formatters';
import {
  formatMonthLabel,
  getMandatoryWorkingDates,
  getMonthWorkingDates,
  getTimesheetStatusBadgeClass,
  summarizeTimesheetEntries,
  TIMESHEET_ENTRY_OPTIONS,
} from '../utils/timesheetUtils';
import { TimesheetCalendarGrid } from '../components/timesheets/TimesheetCalendarGrid';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { buildEmployeeClientMap, exportTimesheetsToXlsx, resolveTimesheetClient } from '../utils/timesheetExcel';

const TIMESHEET_FILTER_STATUSES: ('All' | TimesheetStatus | 'Not Sent')[] = [
  'All',
  'Draft',
  'Employee Submitted',
  'Finance Review',
  'Returned to Employee',
  'Finance Verified',
  'Manager Approval',
  'Client Approval',
  'Approved',
  'Rejected',
  'Not Sent',
];

export const TimesheetsPage: React.FC = () => {
  const {
    state,
    pushToast,
    generateDraftTimesheetsForMonth,
    saveTimesheetDraft,
    submitTimesheet,
  } = useHRMS();

  const employeeClientMap = useMemo(
    () => buildEmployeeClientMap(state.purchaseOrders),
    [state.purchaseOrders],
  );

  const [selectedMonth, setSelectedMonth] = useState('2026-12');

  const monthTimesheets = useMemo(
    () => state.timesheets.filter((t) => t.month === selectedMonth),
    [state.timesheets, selectedMonth],
  );

  const selectableEmployees = useMemo(() => {
    const byId = new Map<string, (typeof state.masterEmployees)[number]>();
    for (const emp of state.masterEmployees) {
      if (emp.employmentStatus === 'Active') {
        byId.set(emp.id, emp);
      }
    }
    for (const ts of monthTimesheets) {
      if (!byId.has(ts.employeeRecordId)) {
        const emp = state.masterEmployees.find((e) => e.id === ts.employeeRecordId);
        if (emp) byId.set(emp.id, emp);
      }
    }
    return Array.from(byId.values());
  }, [state.masterEmployees, monthTimesheets]);

  const [selectedEmployeeKey, setSelectedEmployeeKey] = useState<string>(() => {
    const firstTs = state.timesheets.find((t) => t.month === '2026-12');
    return firstTs?.employeeRecordId ?? state.masterEmployees[0]?.id ?? 'ALL';
  });
  const [filterOpen, setFilterOpen] = useState(false);

  // Applied filter state
  const [appliedClient, setAppliedClient] = useState<string>('All');
  const [appliedDepartment, setAppliedDepartment] = useState<string>('All');
  const [appliedManager, setAppliedManager] = useState<string>('All');
  const [appliedStatus, setAppliedStatus] = useState<string>('All');

  // Pending filter inputs inside Timesheet Filters panel
  const [pendingMonth, setPendingMonth] = useState<string>('2026-12');
  const [pendingEmployee, setPendingEmployee] = useState<string>(selectedEmployeeKey);
  const [pendingClient, setPendingClient] = useState<string>('All');
  const [pendingDepartment, setPendingDepartment] = useState<string>('All');
  const [pendingManager, setPendingManager] = useState<string>('All');
  const [pendingStatus, setPendingStatus] = useState<string>('All');

  const clientOptions = useMemo(() => {
    const names = state.clients.map((c) => c.clientName).filter(Boolean);
    return Array.from(new Set([...names, 'Unassigned'])).sort();
  }, [state.clients]);

  const departmentOptions = useMemo(() => {
    const set = new Set<string>();
    for (const emp of state.masterEmployees) {
      if (emp.department) set.add(emp.department);
    }
    return Array.from(set).sort();
  }, [state.masterEmployees]);

  const managerOptions = useMemo(() => {
    const set = new Set<string>();
    for (const emp of state.masterEmployees) {
      if (emp.reportingManager) set.add(emp.reportingManager);
    }
    for (const ts of state.timesheets) {
      if (ts.reportingManager) set.add(ts.reportingManager);
    }
    return Array.from(set).sort();
  }, [state.masterEmployees, state.timesheets]);

  const activeFilterCount =
    (appliedClient !== 'All' ? 1 : 0) +
    (appliedDepartment !== 'All' ? 1 : 0) +
    (appliedManager !== 'All' ? 1 : 0) +
    (appliedStatus !== 'All' ? 1 : 0);

  const filteredEmployees = useMemo(() => {
    return selectableEmployees.filter((emp) => {
      if (selectedEmployeeKey !== 'ALL' && emp.id !== selectedEmployeeKey) return false;
      const empClient = employeeClientMap.get(emp.id) || employeeClientMap.get(emp.employeeId) || 'Unassigned';
      if (appliedClient !== 'All' && empClient !== appliedClient) return false;
      if (appliedDepartment !== 'All' && emp.department !== appliedDepartment) return false;
      if (appliedManager !== 'All' && emp.reportingManager !== appliedManager) return false;
      if (appliedStatus !== 'All') {
        const ts = monthTimesheets.find((t) => t.employeeRecordId === emp.id);
        const tsStatus = ts ? ts.status : 'Not Sent';
        if (tsStatus !== appliedStatus) return false;
      }
      return true;
    });
  }, [
    selectableEmployees,
    selectedEmployeeKey,
    employeeClientMap,
    appliedClient,
    appliedDepartment,
    appliedManager,
    appliedStatus,
    monthTimesheets,
  ]);

  const filteredMonthTimesheets = useMemo(() => {
    return monthTimesheets.filter((ts) => {
      if (selectedEmployeeKey !== 'ALL' && ts.employeeRecordId !== selectedEmployeeKey) return false;
      const tsClient = resolveTimesheetClient(ts, employeeClientMap);
      if (appliedClient !== 'All' && tsClient !== appliedClient) return false;
      if (appliedDepartment !== 'All' && ts.department !== appliedDepartment) return false;
      if (appliedManager !== 'All' && ts.reportingManager !== appliedManager) return false;
      if (appliedStatus !== 'All' && ts.status !== appliedStatus) return false;
      return true;
    });
  }, [
    monthTimesheets,
    selectedEmployeeKey,
    employeeClientMap,
    appliedClient,
    appliedDepartment,
    appliedManager,
    appliedStatus,
  ]);

  const handleToggleFilter = () => {
    if (!filterOpen) {
      setPendingMonth(selectedMonth);
      setPendingEmployee(selectedEmployeeKey);
      setPendingClient(appliedClient);
      setPendingDepartment(appliedDepartment);
      setPendingManager(appliedManager);
      setPendingStatus(appliedStatus);
    }
    setFilterOpen((prev) => !prev);
  };

  const handleApplyFilters = () => {
    setSelectedMonth(pendingMonth);
    setSelectedEmployeeKey(pendingEmployee);
    setAppliedClient(pendingClient);
    setAppliedDepartment(pendingDepartment);
    setAppliedManager(pendingManager);
    setAppliedStatus(pendingStatus);
    setFilterOpen(false);
  };

  const handleClearFilters = () => {
    setPendingEmployee('ALL');
    setPendingClient('All');
    setPendingDepartment('All');
    setPendingManager('All');
    setPendingStatus('All');
    setSelectedEmployeeKey('ALL');
    setAppliedClient('All');
    setAppliedDepartment('All');
    setAppliedManager('All');
    setAppliedStatus('All');
    setFilterOpen(false);
  };
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [draftEntries, setDraftEntries] = useState<Record<string, TimesheetEntryCode | ''>>({});
  const [highlightMissing, setHighlightMissing] = useState(false);

  const activeEmployeeTimesheet = useMemo(() => {
    if (selectedEmployeeKey === 'ALL') return null;
    return monthTimesheets.find((t) => t.employeeRecordId === selectedEmployeeKey) ?? null;
  }, [monthTimesheets, selectedEmployeeKey]);

  const selectedMasterEmployee = useMemo(() => {
    if (selectedEmployeeKey === 'ALL') return null;
    return state.masterEmployees.find((e) => e.id === selectedEmployeeKey) ?? null;
  }, [state.masterEmployees, selectedEmployeeKey]);

  const isEmployeeEditable =
    activeEmployeeTimesheet !== null &&
    (activeEmployeeTimesheet.status === 'Draft' ||
      activeEmployeeTimesheet.status === 'Returned to Employee');

  useEffect(() => {
    if (activeEmployeeTimesheet) {
      setDraftEntries({ ...activeEmployeeTimesheet.entries });
    } else {
      setDraftEntries({});
    }
    setHighlightMissing(false);
  }, [selectedMonth, selectedEmployeeKey, activeEmployeeTimesheet?.id]);

  const handleSelectEmployeeTimesheet = (employeeKey: string) => {
    setSelectedEmployeeKey(employeeKey);
    if (employeeKey === 'ALL') {
      setDraftEntries({});
    } else {
      const found = monthTimesheets.find((t) => t.employeeRecordId === employeeKey);
      setDraftEntries(found ? { ...found.entries } : {});
    }
    setHighlightMissing(false);
  };

  const handleGenerateAndSendClick = () => {
    if (selectedEmployeeKey === 'ALL') {
      setBulkConfirmOpen(true);
      return;
    }
    generateDraftTimesheetsForMonth(selectedMonth, selectedEmployeeKey);
  };

  const employeeSummary = useMemo(() => {
    if (!activeEmployeeTimesheet) return null;
    const entriesToSummarize = isEmployeeEditable
      ? draftEntries
      : (activeEmployeeTimesheet.employeeEntries ?? activeEmployeeTimesheet.entries);
    return summarizeTimesheetEntries(entriesToSummarize, activeEmployeeTimesheet.month);
  }, [activeEmployeeTimesheet, isEmployeeEditable, draftEntries]);

  const handleFillRemaining8Hrs = () => {
    if (!activeEmployeeTimesheet || !isEmployeeEditable) return;
    const next = { ...draftEntries };
    for (const key of getMandatoryWorkingDates(activeEmployeeTimesheet.month)) {
      if (!next[key]) next[key] = '8hrs';
    }
    setDraftEntries(next);
    setHighlightMissing(false);
  };

  const handleClearAllEntries = () => {
    if (!activeEmployeeTimesheet || !isEmployeeEditable) return;
    const cleared: Record<string, TimesheetEntryCode | ''> = {};
    for (const key of getMonthWorkingDates(activeEmployeeTimesheet.month)) {
      cleared[key] = '';
    }
    setDraftEntries(cleared);
    setHighlightMissing(false);
  };

  const handleSaveDraft = () => {
    if (!activeEmployeeTimesheet || !isEmployeeEditable) return;
    saveTimesheetDraft(activeEmployeeTimesheet.id, draftEntries);
  };

  const handleSubmitTimesheet = () => {
    if (!activeEmployeeTimesheet || !isEmployeeEditable) return;
    const res = submitTimesheet(activeEmployeeTimesheet.id, draftEntries);
    if (!res.success) {
      setHighlightMissing(true);
    } else {
      setHighlightMissing(false);
    }
  };

  const handleExportExcel = () => {
    const records = filteredMonthTimesheets;
    if (records.length === 0) {
      pushToast('info', 'No timesheet records match the current filters.');
      return;
    }
    const suffix =
      selectedEmployeeKey === 'ALL'
        ? 'Filtered'
        : records[0].employeeId;
    const filename = `Timesheets_${selectedMonth}_${suffix}.xlsx`;
    exportTimesheetsToXlsx(records, {
      mode: 'timesheets',
      clientMap: employeeClientMap,
      filename,
    });
    pushToast(
      'success',
      'Excel exported successfully',
      `Downloaded ${filename} (${records.length} record${records.length === 1 ? '' : 's'})`,
    );
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-neutral-950 tracking-tight">Timesheets</h1>
          <p className="text-xs text-neutral-500">
            Monthly calendar timesheet status and draft distribution to employee portals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded border border-neutral-300 bg-white px-2.5 py-1">
            <CalendarDays className="w-3.5 h-3.5 text-neutral-500" />
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="Select timesheet month"
              className="text-xs font-medium text-neutral-900 focus:outline-none"
            />
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={handleToggleFilter}
              className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-medium transition-colors ${
                filterOpen || activeFilterCount > 0
                  ? 'border-blue-300 bg-blue-50 text-blue-700'
                  : 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              Filters
              {activeFilterCount > 0 && (
                <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>

            {filterOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setFilterOpen(false)}
                  aria-hidden="true"
                />
                <div className="absolute right-0 top-full mt-2 z-40 w-[520px] max-w-[calc(100vw-2rem)] rounded-lg border border-neutral-200 bg-white p-4 shadow-xl space-y-3">
                  <div className="flex items-center justify-between border-b border-neutral-100 pb-2.5">
                    <span className="text-sm font-semibold text-neutral-900">Filters</span>
                    <button
                      type="button"
                      onClick={() => setFilterOpen(false)}
                      aria-label="Close filters"
                      className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="filter-month"
                        className="block text-[11px] font-medium text-neutral-600 mb-1"
                      >
                        Month &amp; Year
                      </label>
                      <input
                        id="filter-month"
                        type="month"
                        value={pendingMonth}
                        onChange={(e) => setPendingMonth(e.target.value)}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="filter-employee"
                        className="block text-[11px] font-medium text-neutral-600 mb-1"
                      >
                        Employee
                      </label>
                      <select
                        id="filter-employee"
                        value={pendingEmployee}
                        onChange={(e) => setPendingEmployee(e.target.value)}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                      >
                        <option value="ALL">All Employees</option>
                        {selectableEmployees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {getFullName(emp)} ({emp.employeeId})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="filter-client"
                        className="block text-[11px] font-medium text-neutral-600 mb-1"
                      >
                        Client
                      </label>
                      <select
                        id="filter-client"
                        value={pendingClient}
                        onChange={(e) => setPendingClient(e.target.value)}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                      >
                        <option value="All">All Clients</option>
                        {clientOptions.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="filter-department"
                        className="block text-[11px] font-medium text-neutral-600 mb-1"
                      >
                        Department
                      </label>
                      <select
                        id="filter-department"
                        value={pendingDepartment}
                        onChange={(e) => setPendingDepartment(e.target.value)}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                      >
                        <option value="All">All Departments</option>
                        {departmentOptions.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="filter-manager"
                        className="block text-[11px] font-medium text-neutral-600 mb-1"
                      >
                        Reporting Manager
                      </label>
                      <select
                        id="filter-manager"
                        value={pendingManager}
                        onChange={(e) => setPendingManager(e.target.value)}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                      >
                        <option value="All">All Managers</option>
                        {managerOptions.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="filter-status"
                        className="block text-[11px] font-medium text-neutral-600 mb-1"
                      >
                        Timesheet Status
                      </label>
                      <select
                        id="filter-status"
                        value={pendingStatus}
                        onChange={(e) => setPendingStatus(e.target.value)}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                      >
                        {TIMESHEET_FILTER_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st === 'All' ? 'All Statuses' : st}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 border-t border-neutral-100 pt-2.5">
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="rounded px-2.5 py-1.5 text-xs font-medium text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800"
                    >
                      Clear all
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyFilters}
                      className="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                    >
                      Apply Filters
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
          >
            <Download className="w-3.5 h-3.5 text-neutral-600" />
            Export Excel
          </button>

          <button
            type="button"
            onClick={handleGenerateAndSendClick}
            className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Send className="w-3.5 h-3.5" />
            Generate &amp; Send Drafts
          </button>
        </div>
      </div>

      {/* Employee Selector & Metadata Card */}
      <div className="rounded-md border border-neutral-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="employee-timesheet-select"
              className="text-xs font-semibold text-neutral-700"
            >
              Employee:
            </label>
            <select
              id="employee-timesheet-select"
              value={selectedEmployeeKey}
              onChange={(e) => handleSelectEmployeeTimesheet(e.target.value)}
              className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="ALL">All Employees</option>
              {selectableEmployees.map((emp) => {
                const ts = monthTimesheets.find((t) => t.employeeRecordId === emp.id);
                const fullName = getFullName(emp);
                return (
                  <option key={emp.id} value={emp.id}>
                    {fullName} ({emp.employeeId}) — {ts ? ts.status : 'Not Sent'}
                  </option>
                );
              })}
            </select>
          </div>

          {activeEmployeeTimesheet ? (
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${getTimesheetStatusBadgeClass(
                  activeEmployeeTimesheet.status,
                )}`}
              >
                {activeEmployeeTimesheet.status}
              </span>
            </div>
          ) : (
            selectedEmployeeKey !== 'ALL' &&
            selectedMasterEmployee && (
              <span className="inline-flex items-center rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 text-[11px] font-medium text-neutral-600">
                Not Sent
              </span>
            )
          )}
        </div>

        {activeEmployeeTimesheet && (
          <div className="grid grid-cols-2 gap-3 border-t border-neutral-100 pt-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
            <div>
              <div className="text-[11px] text-neutral-500">Month</div>
              <div className="font-semibold text-neutral-900">
                {formatMonthLabel(activeEmployeeTimesheet.month)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500">Employee ID</div>
              <div className="font-semibold text-neutral-900">
                {activeEmployeeTimesheet.employeeId}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500">Designation / Dept</div>
              <div className="font-medium text-neutral-800 truncate">
                {activeEmployeeTimesheet.designation} · {activeEmployeeTimesheet.department}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500">Reporting Manager</div>
              <div className="font-medium text-neutral-900">
                {activeEmployeeTimesheet.reportingManager}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500">Submitter</div>
              <div className="font-medium text-neutral-900">
                {activeEmployeeTimesheet.submittedByEmployeeName}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-neutral-500">Submit Date</div>
              <div className="font-medium text-neutral-900">
                {activeEmployeeTimesheet.submittedAt
                  ? formatDateTime(activeEmployeeTimesheet.submittedAt)
                  : 'Not submitted'}
              </div>
            </div>
          </div>
        )}

        {activeEmployeeTimesheet?.status === 'Returned to Employee' &&
          activeEmployeeTimesheet.financeRemarks && (
            <div className="flex items-start gap-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <div>
                <span className="font-semibold">Returned by Finance: </span>
                {activeEmployeeTimesheet.financeRemarks}
              </div>
            </div>
          )}
      </div>

      {selectedEmployeeKey === 'ALL' ? (
        <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
          <div className="border-b border-neutral-200 bg-neutral-50 px-4 py-2.5 text-xs font-semibold text-neutral-800">
            All Active Employees — {formatMonthLabel(selectedMonth)} Draft Status
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                  <th className="px-3 py-2 whitespace-nowrap">Employee ID</th>
                  <th className="px-3 py-2 whitespace-nowrap">Employee Name</th>
                  <th className="px-3 py-2 whitespace-nowrap">Designation / Dept</th>
                  <th className="px-3 py-2 whitespace-nowrap">Reporting Manager</th>
                  <th className="px-3 py-2 whitespace-nowrap">Timesheet Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 text-xs">
                {filteredEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-neutral-500">
                      No employees match the selected filters.
                    </td>
                  </tr>
                ) : (
                filteredEmployees.map((emp) => {
                  const ts = monthTimesheets.find((t) => t.employeeRecordId === emp.id);
                  const fullName = getFullName(emp);
                  return (
                    <tr
                      key={emp.id}
                      onClick={() => handleSelectEmployeeTimesheet(emp.id)}
                      className="cursor-pointer hover:bg-neutral-50"
                    >
                      <td className="px-3 py-2 font-medium text-neutral-900 whitespace-nowrap">
                        {emp.employeeId}
                      </td>
                      <td className="px-3 py-2 font-medium text-blue-700 hover:underline whitespace-nowrap">
                        {fullName}
                      </td>
                      <td className="px-3 py-2 text-neutral-700 whitespace-nowrap">
                        {emp.designation} · {emp.department}
                      </td>
                      <td className="px-3 py-2 text-neutral-700 whitespace-nowrap">
                        {emp.reportingManager}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {ts ? (
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${getTimesheetStatusBadgeClass(
                              ts.status,
                            )}`}
                          >
                            {ts.status}
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full border border-neutral-200 bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-600">
                            Not Sent
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                }))}
              </tbody>
            </table>
          </div>
        </div>
      ) : !activeEmployeeTimesheet ? (
        <div className="rounded-md border border-neutral-200 bg-white p-8 text-center">
          <p className="text-sm font-medium text-neutral-800">
            No draft timesheet sent to{' '}
            {selectedMasterEmployee ? getFullName(selectedMasterEmployee) : 'this employee'} for{' '}
            {formatMonthLabel(selectedMonth)}.
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            Click &ldquo;Generate &amp; Send Drafts&rdquo; above to generate and send the monthly
            draft to this employee&apos;s portal.
          </p>
        </div>
      ) : (
        <>
          {/* Calendar View */}
          {employeeSummary && (
            <div className="rounded-md border border-neutral-200 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-semibold text-neutral-800">
                    Working Days: {employeeSummary.filled}/{employeeSummary.totalWorkingDays}
                  </span>
                  <span className="text-neutral-300">|</span>
                  {TIMESHEET_ENTRY_OPTIONS.map((opt) => (
                    <span key={opt.code} className="text-[11px] text-neutral-600">
                      <strong className="text-neutral-900">{opt.code}</strong>:{' '}
                      {opt.label.split(' – ')[1]}
                    </span>
                  ))}
                </div>

                {isEmployeeEditable && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleFillRemaining8Hrs}
                      className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                    >
                      Fill Remaining with 8hrs
                    </button>
                    <button
                      type="button"
                      onClick={handleClearAllEntries}
                      className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                    >
                      Clear All Entries
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveDraft}
                      className="inline-flex items-center gap-1.5 rounded border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
                    >
                      <Save className="w-3.5 h-3.5 text-neutral-600" />
                      Save Draft
                    </button>
                    <button
                      type="button"
                      onClick={handleSubmitTimesheet}
                      className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {activeEmployeeTimesheet.status === 'Returned to Employee'
                        ? 'Resubmit Timesheet'
                        : 'Submit Timesheet'}
                    </button>
                  </div>
                )}
              </div>

              <TimesheetCalendarGrid
                month={activeEmployeeTimesheet.month}
                entries={
                  isEmployeeEditable
                    ? draftEntries
                    : (activeEmployeeTimesheet.employeeEntries ?? activeEmployeeTimesheet.entries)
                }
                editable={isEmployeeEditable}
                highlightMissing={highlightMissing}
                onChangeEntry={(dateKey, val) => {
                  setDraftEntries((prev) => ({ ...prev, [dateKey]: val }));
                }}
              />

              <div className="flex flex-wrap items-center gap-4 border-t border-neutral-100 pt-2.5 text-xs text-neutral-600">
                <span>
                  8hrs: <strong className="text-neutral-900">{employeeSummary.hours8}d</strong>
                </span>
                <span>
                  SL: <strong className="text-neutral-900">{employeeSummary.sl}d</strong>
                </span>
                <span>
                  AL: <strong className="text-neutral-900">{employeeSummary.al}d</strong>
                </span>
                <span>
                  ONL: <strong className="text-neutral-900">{employeeSummary.onl}d</strong>
                </span>
              </div>
            </div>
          )}

          {/* Audit History */}
          <div className="rounded-md border border-neutral-200 bg-white p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-800 mb-2.5">
              <History className="w-3.5 h-3.5 text-neutral-500" />
              Timesheet Audit History
            </div>
            <div className="space-y-1.5">
              {[...activeEmployeeTimesheet.auditHistory].reverse().map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-neutral-100 bg-neutral-50 px-3 py-1.5 text-xs"
                >
                  <div>
                    <span className="font-semibold text-neutral-900">{item.action}</span>
                    {item.dateKey && (
                      <span className="ml-1.5 text-neutral-700">
                        ({item.dateKey}: {item.oldValue} → {item.newValue})
                      </span>
                    )}
                    <span className="ml-1.5 text-neutral-500">by {item.modifiedBy}</span>
                    {item.reason && (
                      <span className="ml-1.5 text-neutral-600">— {item.reason}</span>
                    )}
                  </div>
                  <span className="text-[11px] text-neutral-400">
                    {formatDateTime(item.modifiedAt)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Bulk Send Confirmation Dialog */}
      <ConfirmDialog
        open={bulkConfirmOpen}
        title="Send Drafts to All Active Employees"
        description={`Are you sure you want to generate and send ${formatMonthLabel(
          selectedMonth,
        )} draft timesheets to all active employees? Employees who already have a draft for this month will be skipped.`}
        confirmLabel="Send Drafts"
        onConfirm={() => {
          setBulkConfirmOpen(false);
          generateDraftTimesheetsForMonth(selectedMonth);
        }}
        onCancel={() => setBulkConfirmOpen(false)}
      />
    </div>
  );
};
