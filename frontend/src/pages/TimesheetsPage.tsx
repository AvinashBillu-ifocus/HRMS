import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  Filter,
  History,
  MoreVertical,
  RefreshCw,
  Search,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import {
  Client,
  ClientTemplateColumnConfig,
  ClientTimesheetSubmission,
  ClientTimesheetTemplate,
  MasterEmployee,
  PurchaseOrder,
  TimesheetEntryCode,
  TimesheetRecord,
  TimesheetStatus,
} from '../types/hrms';
import { formatDateTime, getFullName } from '../utils/formatters';
import {
  formatMonthLabel,
  getMonthWorkingDates,
  getTimesheetStatusBadgeClass,
  summarizeTimesheetEntries,
  TIMESHEET_ENTRY_OPTIONS,
} from '../utils/timesheetUtils';
import { TimesheetCalendarGrid } from '../components/timesheets/TimesheetCalendarGrid';
import { EmployeeProfileDrawer } from '../components/employees/EmployeeProfileDrawer';
import { exportTimesheetsToXlsx } from '../utils/timesheetExcel';
import { evaluateExcelSumFormula } from '../utils/excelFormulaEval';

type FormatTabKey = 'ALL' | 'Normal' | 'Client' | 'Both';
type DraftDeliveryStatus = 'Sent' | 'Not Sent' | 'Failed';

const REMINDERS_STORAGE_KEY = 'ifocus_hrms_timesheet_reminders_v1';

interface TimesheetReminder {
  employeeRecordId: string;
  employeeId: string;
  employeeName: string;
  month: string;
  dueDate: string;
  message: string;
  createdAt: string;
}

const SUBMISSION_STATUS_ORDER: Record<string, number> = {
  Draft: 1,
  'Returned to Employee': 2,
  'Employee Submitted': 3,
  'Finance Review': 4,
  'Finance Verified': 5,
  'Manager Approval': 6,
  'Client Approval': 7,
  Approved: 8,
  Rejected: 9,
};

const SUBMISSION_FILTER_STATUSES: ('All' | TimesheetStatus | 'Submitted')[] = [
  'All',
  'Draft',
  'Submitted',
  'Finance Review',
  'Returned to Employee',
  'Finance Verified',
  'Manager Approval',
  'Client Approval',
  'Approved',
  'Rejected',
];

interface EmployeeClientAllocation {
  clientId: string;
  clientName: string;
}

interface DeliveryResultItem {
  employeeRecordId: string;
  employeeId: string;
  employeeName: string;
  formatLabel: string;
  outcome: 'Sent' | 'Skipped' | 'Failed';
  message: string;
}

function buildEmployeeAllocationMap(
  purchaseOrders: PurchaseOrder[],
): Map<string, EmployeeClientAllocation[]> {
  const map = new Map<string, EmployeeClientAllocation[]>();
  const addAlloc = (key: string, entry: EmployeeClientAllocation) => {
    const existing = map.get(key) ?? [];
    if (!existing.some((e) => e.clientId === entry.clientId)) {
      existing.push(entry);
      map.set(key, existing);
    }
  };
  for (const po of purchaseOrders) {
    if (!po.clientName || !po.clientId) continue;
    for (const alloc of po.allocations) {
      const entry = { clientId: po.clientId, clientName: po.clientName };
      if (alloc.employeeRecordId) addAlloc(alloc.employeeRecordId, entry);
      if (alloc.employeeId) addAlloc(alloc.employeeId, entry);
    }
  }
  return map;
}

function resolveEmployeeAllocations(
  emp: MasterEmployee,
  allocationMap: Map<string, EmployeeClientAllocation[]>,
): EmployeeClientAllocation[] {
  return allocationMap.get(emp.id) ?? allocationMap.get(emp.employeeId) ?? [];
}

function resolveEmployeeAllocation(
  emp: MasterEmployee,
  allocationMap: Map<string, EmployeeClientAllocation[]>,
): EmployeeClientAllocation | null {
  return resolveEmployeeAllocations(emp, allocationMap)[0] ?? null;
}

function resolveTimesheetClient(
  ts: TimesheetRecord,
  allocationMap: Map<string, EmployeeClientAllocation[]>,
): string {
  return (
    allocationMap.get(ts.employeeRecordId)?.[0]?.clientName ||
    allocationMap.get(ts.employeeId)?.[0]?.clientName ||
    'Not Assigned'
  );
}

function computeCalculatedValue(
  col: ClientTemplateColumnConfig,
  row: Record<string, string | number>,
  allColumns: ClientTemplateColumnConfig[],
): string | number {
  if (col.formula === 'HOURS_BY_CODE') {
    for (const c of allColumns) {
      const v = String(row[c.header] ?? '').trim();
      if (v === '8hrs') return 8;
      if (v === 'SL' || v === 'AL' || v === 'ONL') return 0;
    }
    return 0;
  }
  if (col.formula === 'SUM_WORKING_DAYS') {
    let sum = 0;
    for (const c of allColumns) {
      if (c.mode === 'editable') {
        const num = Number(row[c.header]);
        if (!Number.isNaN(num)) sum += num;
      }
    }
    return sum;
  }
  return row[col.header] ?? '';
}

function toExcelColLetter(idx: number): string {
  let n = idx + 1;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function formatSubmissionLabel(status: TimesheetStatus): string {
  return status === 'Employee Submitted' ? 'Submitted' : status;
}

function getDraftBadgeClass(status: DraftDeliveryStatus): string {
  if (status === 'Sent') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
  if (status === 'Failed') {
    return 'border-red-200 bg-red-50 text-red-700';
  }
  return 'border-neutral-200 bg-neutral-100 text-neutral-600';
}

export const TimesheetsPage: React.FC = () => {
  const {
    state,
    pushToast,
    generateDraftTimesheetsForMonth,
    saveTimesheetDraft,
    submitTimesheet,
    generateClientTimesheetDrafts,
    saveClientTimesheetDraft,
    submitClientTimesheet,
  } = useHRMS();

  const employeeAllocationMap = useMemo(
    () => buildEmployeeAllocationMap(state.purchaseOrders),
    [state.purchaseOrders],
  );

  const clientLookup = useMemo(() => {
    const map = new Map<string, Client>();
    for (const c of state.clients) {
      if (c.id) map.set(c.id, c);
      if (c.clientId) map.set(c.clientId, c);
      if (c.clientName) map.set(c.clientName.toLowerCase(), c);
    }
    return map;
  }, [state.clients]);

  const [selectedMonth, setSelectedMonth] = useState('2026-12');
  const [activeTab, setActiveTab] = useState<FormatTabKey>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedEmployeeId, setExpandedEmployeeId] = useState<string | null>(null);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<Set<string>>(new Set());
  const [failedDraftByKey, setFailedDraftByKey] = useState<Record<string, string>>({});

  const monthTimesheets = useMemo(
    () => state.timesheets.filter((t) => t.month === selectedMonth),
    [state.timesheets, selectedMonth],
  );

  const monthClientSubmissions = useMemo(
    () => state.clientTimesheetSubmissions.filter((s) => s.month === selectedMonth),
    [state.clientTimesheetSubmissions, selectedMonth],
  );

  const selectableEmployees = useMemo(() => {
    const byId = new Map<string, MasterEmployee>();
    for (const emp of state.masterEmployees) {
      if (emp.employmentStatus === 'Active' || emp.employmentStatus === 'On Notice') {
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

  const [filterOpen, setFilterOpen] = useState(false);

  // Applied filter state
  const [appliedClient, setAppliedClient] = useState<string>('All');
  const [appliedEmployeeName, setAppliedEmployeeName] = useState<string>('');
  const [appliedEmployeeId, setAppliedEmployeeId] = useState<string>('');
  const [appliedDepartment, setAppliedDepartment] = useState<string>('All');
  const [appliedManager, setAppliedManager] = useState<string>('All');
  const [appliedStatus, setAppliedStatus] = useState<string>('All');

  // Pending filter inputs inside Filters popover
  const [pendingMonth, setPendingMonth] = useState<string>('2026-12');
  const [pendingClient, setPendingClient] = useState<string>('All');
  const [pendingEmployeeName, setPendingEmployeeName] = useState<string>('');
  const [pendingEmployeeId, setPendingEmployeeId] = useState<string>('');
  const [pendingDepartment, setPendingDepartment] = useState<string>('All');
  const [pendingManager, setPendingManager] = useState<string>('All');
  const [pendingStatus, setPendingStatus] = useState<string>('All');

  const clientOptions = useMemo(() => {
    const names = state.clients.map((c) => c.clientName).filter(Boolean);
    return Array.from(new Set(names)).sort();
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
    (appliedEmployeeName.trim() ? 1 : 0) +
    (appliedEmployeeId.trim() ? 1 : 0) +
    (appliedDepartment !== 'All' ? 1 : 0) +
    (appliedManager !== 'All' ? 1 : 0) +
    (appliedStatus !== 'All' ? 1 : 0);

  const getEmployeeRowMeta = (emp: MasterEmployee) => {
    const allAllocs = resolveEmployeeAllocations(emp, employeeAllocationMap);
    const findTemplateForAlloc = (a: EmployeeClientAllocation) => {
      const c =
        clientLookup.get(a.clientId) ?? clientLookup.get(a.clientName.toLowerCase());
      return (
        state.clientTemplates.find(
          (t) =>
            (t.clientId === a.clientId ||
              (c && (t.clientId === c.clientId || t.clientId === c.id)) ||
              t.clientName.toLowerCase() === a.clientName.toLowerCase()) &&
            t.month === selectedMonth &&
            t.isActive,
        ) ??
        state.clientTemplates.find(
          (t) =>
            (t.clientId === a.clientId ||
              (c && (t.clientId === c.clientId || t.clientId === c.id)) ||
              t.clientName.toLowerCase() === a.clientName.toLowerCase()) &&
            t.isActive,
        ) ??
        null
      );
    };

    const alloc =
      allAllocs.find((a) => Boolean(findTemplateForAlloc(a))) ?? allAllocs[0] ?? null;
    const client = alloc
      ? clientLookup.get(alloc.clientId) ?? clientLookup.get(alloc.clientName.toLowerCase())
      : undefined;

    const template: ClientTimesheetTemplate | null = alloc
      ? findTemplateForAlloc(alloc)
      : null;

    const rawFormat = client?.timesheetFormat;
    const formatCategory: 'Normal' | 'Client' | 'Both' =
      rawFormat === 'Normal format and client format'
        ? 'Both'
        : rawFormat === 'Client format' || Boolean(template)
          ? 'Client'
          : 'Normal';

    const formatLabel =
      formatCategory === 'Client'
        ? 'Client Format'
        : formatCategory === 'Both'
          ? 'Both'
          : 'Normal Format';

    const normalTs = monthTimesheets.find((t) => t.employeeRecordId === emp.id) ?? null;

    const clientSub = alloc
      ? monthClientSubmissions.find(
          (s) =>
            s.employeeRecordId === emp.id &&
            (s.clientId === alloc.clientId ||
              (client && (s.clientId === client.clientId || s.clientId === client.id))),
        ) ?? null
      : null;

    const normalFailedReason = failedDraftByKey[`${emp.id}:${selectedMonth}:normal`];
    const clientFailedReason = failedDraftByKey[`${emp.id}:${selectedMonth}:client`];

    const normalDraftStatus: DraftDeliveryStatus = normalTs
      ? 'Sent'
      : normalFailedReason
        ? 'Failed'
        : 'Not Sent';

    const clientDraftStatus: DraftDeliveryStatus = clientSub
      ? 'Sent'
      : clientFailedReason
        ? 'Failed'
        : 'Not Sent';

    let overallDraftStatus: DraftDeliveryStatus = 'Not Sent';
    if (formatCategory === 'Normal') {
      overallDraftStatus = normalDraftStatus;
    } else if (formatCategory === 'Client') {
      overallDraftStatus = clientDraftStatus;
    } else {
      if (normalDraftStatus === 'Failed' || clientDraftStatus === 'Failed') {
        overallDraftStatus = 'Failed';
      } else if (normalDraftStatus === 'Sent' && clientDraftStatus === 'Sent') {
        overallDraftStatus = 'Sent';
      } else if (normalDraftStatus === 'Sent' || clientDraftStatus === 'Sent') {
        overallDraftStatus = 'Sent';
      } else {
        overallDraftStatus = 'Not Sent';
      }
    }

    const primarySubmissionStatus: TimesheetStatus | null =
      formatCategory === 'Client'
        ? clientSub?.status ?? null
        : formatCategory === 'Normal'
          ? normalTs?.status ?? null
          : normalTs?.status ?? clientSub?.status ?? null;

    return {
      alloc,
      client,
      formatCategory,
      formatLabel,
      normalTs,
      clientSub,
      template,
      normalDraftStatus,
      clientDraftStatus,
      overallDraftStatus,
      primarySubmissionStatus,
      normalFailedReason,
      clientFailedReason,
    };
  };

  // Base-filtered list (before tab filter) so tab counts stay accurate
  const baseFilteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const nameQuery = appliedEmployeeName.trim().toLowerCase();
    const idQuery = appliedEmployeeId.trim().toLowerCase();

    return selectableEmployees.filter((emp) => {
      const alloc = resolveEmployeeAllocation(emp, employeeAllocationMap);
      const fullName = getFullName(emp);

      if (q) {
        const matchesSearch =
          emp.employeeId.toLowerCase().includes(q) ||
          fullName.toLowerCase().includes(q) ||
          (alloc?.clientName.toLowerCase().includes(q) ?? false);
        if (!matchesSearch) return false;
      }

      if (appliedClient !== 'All') {
        if (!alloc || alloc.clientName !== appliedClient) return false;
      }
      if (nameQuery && !fullName.toLowerCase().includes(nameQuery)) {
        return false;
      }
      if (idQuery && !emp.employeeId.toLowerCase().includes(idQuery)) {
        return false;
      }
      if (appliedDepartment !== 'All' && emp.department !== appliedDepartment) return false;
      if (appliedManager !== 'All' && emp.reportingManager !== appliedManager) return false;

      if (appliedStatus !== 'All') {
        const meta = getEmployeeRowMeta(emp);
        const statuses: TimesheetStatus[] = [];
        if (meta.normalTs) statuses.push(meta.normalTs.status);
        if (meta.clientSub) statuses.push(meta.clientSub.status);
        if (statuses.length === 0) return false;

        const targetStatus =
          appliedStatus === 'Submitted' ? 'Employee Submitted' : appliedStatus;
        if (!statuses.includes(targetStatus as TimesheetStatus)) return false;
      }

      return true;
    });
  }, [
    selectableEmployees,
    employeeAllocationMap,
    searchQuery,
    appliedClient,
    appliedEmployeeName,
    appliedEmployeeId,
    appliedDepartment,
    appliedManager,
    appliedStatus,
    monthTimesheets,
    monthClientSubmissions,
    clientLookup,
    selectedMonth,
    state.clientTemplates,
    failedDraftByKey,
  ]);

  const tabCounts = useMemo(() => {
    let normal = 0;
    let client = 0;
    let both = 0;
    for (const emp of baseFilteredEmployees) {
      const { formatCategory } = getEmployeeRowMeta(emp);
      if (formatCategory === 'Normal') normal += 1;
      else if (formatCategory === 'Client') client += 1;
      else both += 1;
    }
    return {
      ALL: baseFilteredEmployees.length,
      Normal: normal,
      Client: client,
      Both: both,
    };
  }, [baseFilteredEmployees, clientLookup, employeeAllocationMap]);

  const filteredEmployees = useMemo(() => {
    const list =
      activeTab === 'ALL'
        ? baseFilteredEmployees
        : baseFilteredEmployees.filter(
            (emp) => getEmployeeRowMeta(emp).formatCategory === activeTab,
          );

    return [...list].sort((a, b) => {
      const statusA = getEmployeeRowMeta(a).primarySubmissionStatus ?? '';
      const statusB = getEmployeeRowMeta(b).primarySubmissionStatus ?? '';
      const orderA = SUBMISSION_STATUS_ORDER[statusA] ?? 99;
      const orderB = SUBMISSION_STATUS_ORDER[statusB] ?? 99;
      if (orderA !== orderB) return orderA - orderB;
      return a.employeeId.localeCompare(b.employeeId);
    });
  }, [
    baseFilteredEmployees,
    activeTab,
    clientLookup,
    employeeAllocationMap,
    monthTimesheets,
    monthClientSubmissions,
  ]);

  const filteredMonthTimesheets = useMemo(() => {
    const allowedIds = new Set(filteredEmployees.map((e) => e.id));
    return monthTimesheets.filter((ts) => allowedIds.has(ts.employeeRecordId));
  }, [monthTimesheets, filteredEmployees]);

  const handleToggleFilter = () => {
    if (!filterOpen) {
      setPendingMonth(selectedMonth);
      setPendingClient(appliedClient);
      setPendingEmployeeName(appliedEmployeeName);
      setPendingEmployeeId(appliedEmployeeId);
      setPendingDepartment(appliedDepartment);
      setPendingManager(appliedManager);
      setPendingStatus(appliedStatus);
    }
    setFilterOpen((prev) => !prev);
  };

  const handleApplyFilters = () => {
    setSelectedMonth(pendingMonth);
    setAppliedClient(pendingClient);
    setAppliedEmployeeName(pendingEmployeeName);
    setAppliedEmployeeId(pendingEmployeeId);
    setAppliedDepartment(pendingDepartment);
    setAppliedManager(pendingManager);
    setAppliedStatus(pendingStatus);
    setFilterOpen(false);
  };

  const handleClearFilters = () => {
    setPendingClient('All');
    setPendingEmployeeName('');
    setPendingEmployeeId('');
    setPendingDepartment('All');
    setPendingManager('All');
    setPendingStatus('All');
    setAppliedClient('All');
    setAppliedEmployeeName('');
    setAppliedEmployeeId('');
    setAppliedDepartment('All');
    setAppliedManager('All');
    setAppliedStatus('All');
    setFilterOpen(false);
  };

  // Draft sending confirmation & results modal state
  const [sendTargetIds, setSendTargetIds] = useState<string[] | null>(null);
  const [resendExisting, setResendExisting] = useState(false);
  const [deliveryResults, setDeliveryResults] = useState<DeliveryResultItem[] | null>(null);

  // Normal format draft editor state for the expanded employee
  const [draftEntries, setDraftEntries] = useState<Record<string, TimesheetEntryCode | ''>>({});
  const [highlightMissing, setHighlightMissing] = useState(false);

  // Client format draft editor state for the expanded employee
  const [clientDraftRows, setClientDraftRows] = useState<Record<string, string | number>[]>([]);
  const [clientGridRows, setClientGridRows] = useState<(string | number)[][]>([]);

  const expandedEmployee = useMemo(
    () => filteredEmployees.find((e) => e.id === expandedEmployeeId) ?? null,
    [filteredEmployees, expandedEmployeeId],
  );

  const expandedMeta = useMemo(
    () => (expandedEmployee ? getEmployeeRowMeta(expandedEmployee) : null),
    [
      expandedEmployee,
      monthTimesheets,
      monthClientSubmissions,
      clientLookup,
      selectedMonth,
      state.clientTemplates,
      failedDraftByKey,
    ],
  );

  useEffect(() => {
    if (expandedMeta?.normalTs) {
      setDraftEntries({ ...expandedMeta.normalTs.entries });
      setHighlightMissing(false);
    } else {
      setDraftEntries({});
      setHighlightMissing(false);
    }
  }, [expandedMeta?.normalTs?.id, expandedMeta?.normalTs?.updatedAt]);

  useEffect(() => {
    if (expandedMeta?.clientSub) {
      setClientDraftRows(expandedMeta.clientSub.rows.map((r) => ({ ...r })));
      const sourceGrid =
        expandedMeta.clientSub.gridRows ??
        expandedMeta.template?.sheets[0]?.rawRows ??
        [];
      setClientGridRows(sourceGrid.map((r) => [...r]));
    } else {
      setClientDraftRows([]);
      setClientGridRows([]);
    }
  }, [
    expandedMeta?.clientSub?.id,
    expandedMeta?.clientSub?.submittedAt,
    expandedMeta?.clientSub?.updatedAt,
  ]);

  const monthDates = useMemo(() => getMonthWorkingDates(selectedMonth), [selectedMonth]);

  const isNormalEditable =
    expandedMeta?.normalTs?.status === 'Draft' ||
    expandedMeta?.normalTs?.status === 'Returned to Employee';

  const isClientEditable =
    expandedMeta?.clientSub?.status === 'Draft' ||
    expandedMeta?.clientSub?.status === 'Returned to Employee';

  const normalSummary = useMemo(() => {
    if (!expandedMeta?.normalTs) return null;
    return summarizeTimesheetEntries(draftEntries, expandedMeta.normalTs.month);
  }, [expandedMeta?.normalTs, draftEntries]);

  const allVisibleSelected =
    filteredEmployees.length > 0 &&
    filteredEmployees.every((emp) => selectedEmployeeIds.has(emp.id));

  const handleToggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedEmployeeIds((prev) => {
        const next = new Set(prev);
        for (const emp of filteredEmployees) next.delete(emp.id);
        return next;
      });
    } else {
      setSelectedEmployeeIds((prev) => {
        const next = new Set(prev);
        for (const emp of filteredEmployees) next.add(emp.id);
        return next;
      });
    }
  };

  const handleToggleSelectOne = (empId: string) => {
    setSelectedEmployeeIds((prev) => {
      const next = new Set(prev);
      if (next.has(empId)) next.delete(empId);
      else next.add(empId);
      return next;
    });
  };

  const handleToggleRow = (empId: string) => {
    setExpandedEmployeeId((prev) => (prev === empId ? null : empId));
  };

  const handleOpenBulkSend = () => {
    const visibleSelected = filteredEmployees
      .filter((e) => selectedEmployeeIds.has(e.id))
      .map((e) => e.id);
    if (visibleSelected.length === 0) {
      pushToast(
        'error',
        'Select at least one employee',
        'Use the row checkboxes to select employees before clicking Generate & Send Drafts.',
      );
      return;
    }
    setResendExisting(false);
    setSendTargetIds(visibleSelected);
  };

  // Row 3-dots action menu, Employee Profile & Set Reminder modal state
  const [openActionMenuEmpId, setOpenActionMenuEmpId] = useState<string | null>(null);
  const [actionMenuPos, setActionMenuPos] = useState<{ top: number; right: number }>({
    top: 0,
    right: 24,
  });
  const [profileEmployee, setProfileEmployee] = useState<MasterEmployee | null>(null);
  const [reminderTarget, setReminderTarget] = useState<MasterEmployee | null>(null);
  const [reminderDueDate, setReminderDueDate] = useState<string>('');
  const [reminderMessage, setReminderMessage] = useState<string>('');
  const [remindersByKey, setRemindersByKey] = useState<Record<string, TimesheetReminder>>(() => {
    try {
      const raw = localStorage.getItem(REMINDERS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, TimesheetReminder>) : {};
    } catch {
      return {};
    }
  });

  const handleOpenSingleSend = (empId: string, forceResend = false) => {
    setResendExisting(forceResend);
    setSendTargetIds([empId]);
  };

  const handleOpenReminder = (emp: MasterEmployee) => {
    const key = `${emp.id}:${selectedMonth}`;
    const existing = remindersByKey[key];
    const fullName = getFullName(emp);
    setReminderTarget(emp);
    setReminderDueDate(existing?.dueDate || `${selectedMonth}-28`);
    setReminderMessage(
      existing?.message ||
        `Hi ${fullName}, please fill in your ${formatMonthLabel(
          selectedMonth,
        )} timesheet details and submit it at the earliest.`,
    );
  };

  const handleSaveReminder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reminderTarget) return;
    const fullName = getFullName(reminderTarget);
    const key = `${reminderTarget.id}:${selectedMonth}`;
    const next: Record<string, TimesheetReminder> = {
      ...remindersByKey,
      [key]: {
        employeeRecordId: reminderTarget.id,
        employeeId: reminderTarget.employeeId,
        employeeName: fullName,
        month: selectedMonth,
        dueDate: reminderDueDate,
        message: reminderMessage.trim(),
        createdAt: new Date().toISOString(),
      },
    };
    setRemindersByKey(next);
    try {
      localStorage.setItem(REMINDERS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
    pushToast(
      'success',
      `Reminder set for ${fullName}`,
      `Reminder scheduled (${reminderDueDate}) to complete ${formatMonthLabel(selectedMonth)} timesheet.`,
    );
    setReminderTarget(null);
  };

  const handleClearReminder = () => {
    if (!reminderTarget) return;
    const fullName = getFullName(reminderTarget);
    const key = `${reminderTarget.id}:${selectedMonth}`;
    const next = { ...remindersByKey };
    delete next[key];
    setRemindersByKey(next);
    try {
      localStorage.setItem(REMINDERS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
    pushToast('info', `Reminder removed for ${fullName}`);
    setReminderTarget(null);
  };

  const sendDraftSummary = useMemo(() => {
    if (!sendTargetIds) return { employeesCount: 0, totalDrafts: 0, existingCount: 0 };
    let totalDrafts = 0;
    let existingCount = 0;
    for (const id of sendTargetIds) {
      const emp = selectableEmployees.find((e) => e.id === id);
      if (!emp) continue;
      const meta = getEmployeeRowMeta(emp);
      if (meta.formatCategory === 'Normal') {
        totalDrafts += 1;
        if (meta.normalTs) existingCount += 1;
      } else if (meta.formatCategory === 'Client') {
        totalDrafts += 1;
        if (meta.clientSub) existingCount += 1;
      } else {
        totalDrafts += 2;
        if (meta.normalTs) existingCount += 1;
        if (meta.clientSub) existingCount += 1;
      }
    }
    return {
      employeesCount: sendTargetIds.length,
      totalDrafts,
      existingCount,
    };
  }, [sendTargetIds, selectableEmployees, monthTimesheets, monthClientSubmissions, clientLookup]);

  const handleConfirmSendDrafts = () => {
    if (!sendTargetIds) return;
    const results: DeliveryResultItem[] = [];
    const nextFailed: Record<string, string> = { ...failedDraftByKey };

    for (const empId of sendTargetIds) {
      const emp = selectableEmployees.find((e) => e.id === empId);
      if (!emp) continue;
      const fullName = getFullName(emp);
      const meta = getEmployeeRowMeta(emp);

      const sendNormal = () => {
        const failKey = `${emp.id}:${selectedMonth}:normal`;
        if (meta.normalTs && !resendExisting) {
          results.push({
            employeeRecordId: emp.id,
            employeeId: emp.employeeId,
            employeeName: fullName,
            formatLabel: 'Normal Format',
            outcome: 'Skipped',
            message: `Already sent for ${formatMonthLabel(selectedMonth)}.`,
          });
          return;
        }
        if (meta.normalTs && resendExisting) {
          delete nextFailed[failKey];
          results.push({
            employeeRecordId: emp.id,
            employeeId: emp.employeeId,
            employeeName: fullName,
            formatLabel: 'Normal Format',
            outcome: 'Sent',
            message: `Re-sent Normal Format draft to ${fullName}'s portal.`,
          });
          return;
        }
        const res = generateDraftTimesheetsForMonth(selectedMonth, emp.id);
        if (res.createdCount > 0) {
          delete nextFailed[failKey];
          results.push({
            employeeRecordId: emp.id,
            employeeId: emp.employeeId,
            employeeName: fullName,
            formatLabel: 'Normal Format',
            outcome: 'Sent',
            message: `Sent Normal Format draft to ${fullName}.`,
          });
        } else {
          const reason = 'Unable to generate Normal Format draft.';
          nextFailed[failKey] = reason;
          results.push({
            employeeRecordId: emp.id,
            employeeId: emp.employeeId,
            employeeName: fullName,
            formatLabel: 'Normal Format',
            outcome: 'Failed',
            message: reason,
          });
        }
      };

      const sendClient = () => {
        const failKey = `${emp.id}:${selectedMonth}:client`;
        if (!meta.alloc) {
          const reason = 'Employee is not allocated to any client PO.';
          nextFailed[failKey] = reason;
          results.push({
            employeeRecordId: emp.id,
            employeeId: emp.employeeId,
            employeeName: fullName,
            formatLabel: 'Client Format',
            outcome: 'Failed',
            message: reason,
          });
          return;
        }
        if (!meta.template) {
          const reason = `No Excel template uploaded for ${meta.alloc.clientName}.`;
          nextFailed[failKey] = reason;
          results.push({
            employeeRecordId: emp.id,
            employeeId: emp.employeeId,
            employeeName: fullName,
            formatLabel: 'Client Format',
            outcome: 'Failed',
            message: reason,
          });
          return;
        }
        if (meta.clientSub && !resendExisting) {
          results.push({
            employeeRecordId: emp.id,
            employeeId: emp.employeeId,
            employeeName: fullName,
            formatLabel: 'Client Format',
            outcome: 'Skipped',
            message: `Already sent (${meta.alloc.clientName}) for ${formatMonthLabel(selectedMonth)}.`,
          });
          return;
        }
        if (meta.clientSub && resendExisting) {
          delete nextFailed[failKey];
          results.push({
            employeeRecordId: emp.id,
            employeeId: emp.employeeId,
            employeeName: fullName,
            formatLabel: 'Client Format',
            outcome: 'Sent',
            message: `Re-sent ${meta.alloc.clientName} Excel draft to ${fullName}'s portal.`,
          });
          return;
        }
        const targetClientId = meta.client?.clientId ?? meta.alloc.clientId;
        const res = generateClientTimesheetDrafts(targetClientId, selectedMonth, emp.id);
        if (res.createdCount > 0) {
          delete nextFailed[failKey];
          results.push({
            employeeRecordId: emp.id,
            employeeId: emp.employeeId,
            employeeName: fullName,
            formatLabel: 'Client Format',
            outcome: 'Sent',
            message: `Sent ${meta.alloc.clientName} Excel draft to ${fullName}.`,
          });
        } else {
          const reason = `Failed to deliver ${meta.alloc.clientName} template draft.`;
          nextFailed[failKey] = reason;
          results.push({
            employeeRecordId: emp.id,
            employeeId: emp.employeeId,
            employeeName: fullName,
            formatLabel: 'Client Format',
            outcome: 'Failed',
            message: reason,
          });
        }
      };

      if (meta.formatCategory === 'Normal') {
        sendNormal();
      } else if (meta.formatCategory === 'Client') {
        sendClient();
      } else {
        sendNormal();
        sendClient();
      }
    }

    setFailedDraftByKey(nextFailed);
    setSendTargetIds(null);
    setDeliveryResults(results);
    setSelectedEmployeeIds(new Set());
  };

  const handleFillRemaining8Hrs = () => {
    if (!expandedMeta?.normalTs || !isNormalEditable) return;
    setDraftEntries((prev) => {
      const next = { ...prev };
      for (const dateKey of monthDates) {
        if (!next[dateKey]) {
          next[dateKey] = '8hrs';
        }
      }
      return next;
    });
    setHighlightMissing(false);
  };

  const handleClearAllEntries = () => {
    if (!expandedMeta?.normalTs || !isNormalEditable) return;
    setDraftEntries((prev) => {
      const next = { ...prev };
      for (const dateKey of monthDates) {
        next[dateKey] = '';
      }
      return next;
    });
    setHighlightMissing(false);
  };

  const handleEntryChange = (dateKey: string, value: TimesheetEntryCode | '') => {
    setDraftEntries((prev) => ({
      ...prev,
      [dateKey]: value,
    }));
  };

  const handleSaveNormalDraft = () => {
    if (!expandedMeta?.normalTs) return;
    saveTimesheetDraft(expandedMeta.normalTs.id, draftEntries);
  };

  const handleSubmitNormalTimesheet = () => {
    if (!expandedMeta?.normalTs) return;
    const result = submitTimesheet(expandedMeta.normalTs.id, draftEntries);
    if (!result.success) {
      setHighlightMissing(true);
    } else {
      setHighlightMissing(false);
    }
  };

  const handleUpdateClientCell = (rowIdx: number, header: string, value: string) => {
    setClientDraftRows((prev) =>
      prev.map((row, idx) => (idx === rowIdx ? { ...row, [header]: value } : row)),
    );
  };

  const handleUpdateClientGridCell = (rowIdx: number, colIdx: number, value: string) => {
    setClientGridRows((prev) => {
      const next = prev.map((r) => [...r]);
      while (next.length <= rowIdx) next.push([]);
      while (next[rowIdx].length <= colIdx) next[rowIdx].push('');
      next[rowIdx][colIdx] = value;
      return next;
    });
  };

  const handleSaveClientDraft = () => {
    if (!expandedMeta?.clientSub) return;
    saveClientTimesheetDraft(
      expandedMeta.clientSub.id,
      clientDraftRows,
      clientGridRows.length > 0 ? clientGridRows : undefined,
    );
  };

  const handleSubmitClientTimesheet = () => {
    if (!expandedMeta?.clientSub) return;
    submitClientTimesheet(
      expandedMeta.clientSub.id,
      clientDraftRows,
      clientGridRows.length > 0 ? clientGridRows : undefined,
    );
  };

  const handleExportExcel = () => {
    const recordsToExport = filteredMonthTimesheets.map((ts) =>
      expandedMeta?.normalTs && ts.id === expandedMeta.normalTs.id
        ? { ...ts, entries: draftEntries }
        : ts,
    );

    if (recordsToExport.length === 0) {
      pushToast('error', 'No timesheet records match the current selection/filters to export.');
      return;
    }

    const clientMap = new Map<string, string>();
    for (const ts of recordsToExport) {
      clientMap.set(ts.employeeRecordId, resolveTimesheetClient(ts, employeeAllocationMap));
    }

    const scopeSuffix =
      appliedClient !== 'All'
        ? appliedClient.replace(/\s+/g, '_')
        : activeTab !== 'ALL'
          ? `${activeTab}_Format`
          : 'All_Employees';
    const fileName = `Timesheets_${selectedMonth}_${scopeSuffix}.xlsx`;

    exportTimesheetsToXlsx(recordsToExport, {
      mode: 'timesheets',
      clientMap,
      filename: fileName,
    });
    pushToast('success', `Exported ${recordsToExport.length} timesheet(s) to ${fileName}.`);
  };

  const renderNormalSection = (
    emp: MasterEmployee,
    normalTs: TimesheetRecord | null,
    sectionTitle?: string,
  ) => {
    const fullName = getFullName(emp);

    if (!normalTs) {
      return (
        <div className="rounded-md border border-neutral-200 bg-white p-5 text-center space-y-2.5">
          {sectionTitle && (
            <div className="text-left text-xs font-semibold text-neutral-900 border-b border-neutral-100 pb-2">
              {sectionTitle}
            </div>
          )}
          <p className="text-xs font-medium text-neutral-800">
            No Normal Format draft timesheet sent to {fullName} for{' '}
            {formatMonthLabel(selectedMonth)}.
          </p>
          <button
            type="button"
            onClick={() => generateDraftTimesheetsForMonth(selectedMonth, emp.id)}
            className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Send className="w-3.5 h-3.5" />
            Generate &amp; Send Normal Draft
          </button>
        </div>
      );
    }

    return (
      <div className="space-y-3">
        {normalTs.status === 'Returned to Employee' && normalTs.financeRemarks && (
          <div className="flex items-start gap-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <div>
              <span className="font-semibold">Returned by Finance: </span>
              {normalTs.financeRemarks}
            </div>
          </div>
        )}

        {normalSummary && (
          <div className="rounded-md border border-neutral-200 bg-white p-4 space-y-3">
            {sectionTitle && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-2">
                <span className="text-xs font-semibold text-neutral-900">{sectionTitle}</span>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                    Draft: Sent
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${getTimesheetStatusBadgeClass(
                      normalTs.status,
                    )}`}
                  >
                    {formatSubmissionLabel(normalTs.status)}
                  </span>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-neutral-800">
                  Working Days: {normalSummary.filled}/{normalSummary.totalWorkingDays}
                </span>
                <span className="text-neutral-300">|</span>
                {TIMESHEET_ENTRY_OPTIONS.map((opt) => (
                  <span key={opt.code} className="text-[11px] text-neutral-600">
                    <strong className="text-neutral-900">{opt.code}</strong>:{' '}
                    {opt.label.split(' – ')[1]}
                  </span>
                ))}
              </div>

              {isNormalEditable && (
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
                    onClick={handleSaveNormalDraft}
                    className="rounded border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
                  >
                    Save Draft
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitNormalTimesheet}
                    className="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    Submit Timesheet
                  </button>
                </div>
              )}
            </div>

            <TimesheetCalendarGrid
              month={normalTs.month}
              entries={draftEntries}
              editable={isNormalEditable}
              highlightMissing={highlightMissing}
              displayMode={
                normalTs.status === 'Manager Approval' ||
                normalTs.status === 'Client Approval' ||
                normalTs.status === 'Approved' ||
                normalTs.status === 'Rejected'
                  ? 'approval'
                  : 'employee'
              }
              onChangeEntry={handleEntryChange}
            />

            <div className="flex flex-wrap items-center gap-4 border-t border-neutral-100 pt-2.5 text-xs text-neutral-600">
              <span>
                8hrs: <strong className="text-neutral-900">{normalSummary.hours8}d</strong>
              </span>
              <span>
                SL: <strong className="text-neutral-900">{normalSummary.sl}d</strong>
              </span>
              <span>
                AL: <strong className="text-neutral-900">{normalSummary.al}d</strong>
              </span>
              <span>
                ONL: <strong className="text-neutral-900">{normalSummary.onl}d</strong>
              </span>
            </div>
          </div>
        )}

        <div className="rounded-md border border-neutral-200 bg-white p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-800 mb-2.5">
            <History className="w-3.5 h-3.5 text-neutral-500" />
            Timesheet Audit History
          </div>
          <div className="space-y-1.5">
            {[...normalTs.auditHistory].reverse().map((item) => (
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
      </div>
    );
  };

  const renderClientFormatSection = (
    emp: MasterEmployee,
    alloc: EmployeeClientAllocation | null,
    client: Client | undefined,
    template: ClientTimesheetTemplate | null,
    clientSub: ClientTimesheetSubmission | null,
    sectionTitle?: string,
  ) => {
    if (!alloc) {
      return (
        <div className="rounded-md border border-neutral-200 bg-white p-6 text-center text-xs text-neutral-600">
          {getFullName(emp)} is not allocated to any client PO yet. Assign a client PO to use Client
          Format timesheets.
        </div>
      );
    }

    if (!template) {
      return (
        <div className="rounded-md border border-amber-200 bg-amber-50/70 p-6 text-center space-y-1">
          {sectionTitle && (
            <div className="text-left text-xs font-semibold text-amber-900 border-b border-amber-200 pb-2 mb-2">
              {sectionTitle}
            </div>
          )}
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900">
            <FileSpreadsheet className="w-4 h-4 text-amber-700" />
            No Excel Template Uploaded for {alloc.clientName}
          </div>
          <p className="text-xs text-amber-800">
            Upload {alloc.clientName}&apos;s original Excel (.xlsx) template on the Client Timesheet
            page to render its columns and fields here.
          </p>
        </div>
      );
    }

    if (!clientSub) {
      return (
        <div className="rounded-md border border-neutral-200 bg-white p-6 text-center space-y-2.5">
          {sectionTitle && (
            <div className="text-left text-xs font-semibold text-neutral-900 border-b border-neutral-100 pb-2">
              {sectionTitle}
            </div>
          )}
          <p className="text-xs font-medium text-neutral-800">
            Client template <strong>{template.templateName}</strong> (v{template.version}) is
            ready for <strong>{alloc.clientName}</strong>, but no draft has been released to{' '}
            {getFullName(emp)} for {formatMonthLabel(selectedMonth)}.
          </p>
          <button
            type="button"
            onClick={() =>
              generateClientTimesheetDrafts(
                client?.clientId ?? alloc.clientId,
                selectedMonth,
                emp.id,
              )
            }
            className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Send className="w-3.5 h-3.5" />
            Release Client Draft
          </button>
        </div>
      );
    }

    const sheet = template.sheets[0];
    if (!sheet) {
      return (
        <div className="rounded-md border border-neutral-200 bg-white p-6 text-center text-xs text-neutral-500">
          Template sheet has no columns configured.
        </div>
      );
    }

    return (
      <div className="rounded-md border border-neutral-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span className="font-semibold text-neutral-900">
              {sectionTitle ? `${sectionTitle} — ` : ''}
              {alloc.clientName}: {template.templateName} (v{template.version})
            </span>
            <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
              Draft: Sent
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${getTimesheetStatusBadgeClass(
                clientSub.status,
              )}`}
            >
              {formatSubmissionLabel(clientSub.status)}
            </span>
          </div>

          {isClientEditable && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveClientDraft}
                className="rounded border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
              >
                Save Draft
              </button>
              <button
                type="button"
                onClick={handleSubmitClientTimesheet}
                className="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                Submit Timesheet
              </button>
            </div>
          )}
        </div>

        {(() => {
          const hasRawGrid =
            (sheet.rawRows && sheet.rawRows.length > 0) || clientGridRows.length > 0;
          if (hasRawGrid) {
            const baseRows = sheet.rawRows ?? [];
            const grid = clientGridRows.length > 0 ? clientGridRows : baseRows;
            const maxCols = Math.max(
              sheet.headers.length,
              ...grid.map((r) => r.length),
              1,
            );
            const merges = sheet.merges ?? [];
            const formulas = sheet.formulas ?? {};
            const cellStyles = sheet.cellStyles ?? {};
            const skipCell = new Set<string>();
            const spanMap = new Map<string, { colSpan: number; rowSpan: number }>();
            for (const m of merges) {
              const colSpan = Math.max(1, m.e.c - m.s.c + 1);
              const rowSpan = Math.max(1, m.e.r - m.s.r + 1);
              spanMap.set(`${m.s.r}:${m.s.c}`, { colSpan, rowSpan });
              for (let r = m.s.r; r <= m.e.r; r++) {
                for (let c = m.s.c; c <= m.e.c; c++) {
                  if (r !== m.s.r || c !== m.s.c) skipCell.add(`${r}:${c}`);
                }
              }
            }

            return (
              <div className="overflow-x-auto rounded border border-neutral-300">
                <table className="table-fixed border-collapse text-xs">
                  <colgroup>
                    <col className="w-10" />
                    {Array.from({ length: maxCols }).map((_, cIdx) => (
                      <col key={cIdx} className={cIdx < 4 ? 'w-[88px]' : 'w-[58px]'} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr className="h-7 bg-neutral-100 text-[11px] font-semibold text-neutral-600">
                      <th className="sticky left-0 z-10 border-b border-r border-neutral-300 bg-neutral-200 px-1 py-1 text-center">
                        #
                      </th>
                      {Array.from({ length: maxCols }).map((_, cIdx) => (
                        <th
                          key={cIdx}
                          className="border-b border-r border-neutral-300 bg-neutral-100 px-1 py-1 text-center"
                        >
                          {toExcelColLetter(cIdx)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {grid.map((row, rIdx) => (
                      <tr key={rIdx} className="h-8 hover:bg-blue-50/20">
                        <td className="sticky left-0 z-10 border-b border-r border-neutral-300 bg-neutral-100 px-1 py-1 text-center text-[11px] font-medium text-neutral-500">
                          {rIdx + 1}
                        </td>
                        {Array.from({ length: maxCols }).map((_, cIdx) => {
                          const key = `${rIdx}:${cIdx}`;
                          if (skipCell.has(key)) return null;
                          const span = spanMap.get(key);
                          const cellRef = `${toExcelColLetter(cIdx)}${rIdx + 1}`;
                          const formula = formulas[cellRef];
                          const cs = cellStyles[cellRef];
                          const evaluated = formula
                            ? evaluateExcelSumFormula(formula, grid, formulas)
                            : null;
                          const val = evaluated !== null ? evaluated : row[cIdx] ?? '';
                          const baseVal = baseRows[rIdx]?.[cIdx] ?? '';
                          const isTitleOrMerged = rIdx === 0 || Boolean(span);
                          const isReadOnlyStatic =
                            !isClientEditable || Boolean(formula) || isTitleOrMerged;

                          const inlineStyle: React.CSSProperties | undefined = cs
                            ? {
                                backgroundColor: cs.bg,
                                color: cs.color,
                                fontWeight: cs.bold ? 600 : undefined,
                                textAlign:
                                  (cs.align as React.CSSProperties['textAlign']) || undefined,
                              }
                            : undefined;

                          if (isReadOnlyStatic) {
                            return (
                              <td
                                key={cIdx}
                                colSpan={span?.colSpan}
                                rowSpan={span?.rowSpan}
                                title={formula ? `Formula: =${formula}` : String(val || '')}
                                style={inlineStyle}
                                className={`border-b border-r border-neutral-200 px-1.5 py-1 whitespace-nowrap overflow-hidden text-ellipsis ${
                                  !cs?.bg && formula
                                    ? 'bg-emerald-50/50 font-medium text-emerald-900'
                                    : !cs?.bg && isTitleOrMerged
                                      ? 'bg-neutral-50 font-semibold text-neutral-900'
                                      : !cs?.color
                                        ? 'text-neutral-800'
                                        : ''
                                }`}
                              >
                                {String(val)}
                              </td>
                            );
                          }

                          return (
                            <td
                              key={cIdx}
                              style={inlineStyle}
                              title={String(val || '')}
                              className="border-b border-r border-neutral-200 p-0.5 bg-white"
                            >
                              <input
                                type="text"
                                value={String(val)}
                                placeholder={String(baseVal || '')}
                                onChange={(e) =>
                                  handleUpdateClientGridCell(rIdx, cIdx, e.target.value)
                                }
                                style={
                                  cs?.color || cs?.align
                                    ? {
                                        color: cs.color,
                                        fontWeight: cs.bold ? 600 : undefined,
                                        textAlign:
                                          (cs.align as React.CSSProperties['textAlign']) ||
                                          undefined,
                                      }
                                    : undefined
                                }
                                className="h-7 w-full rounded border border-transparent bg-transparent px-1 text-xs text-neutral-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                              />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }

          return (
            <div className="overflow-x-auto rounded border border-neutral-200">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-700">
                    <th className="px-2.5 py-2 border-r border-neutral-200 w-10 text-center">#</th>
                    {sheet.columns.map((col) => (
                      <th
                        key={col.id}
                        className="px-2.5 py-2 border-r border-neutral-200 whitespace-nowrap"
                      >
                        <div className="flex items-center gap-1.5">
                          <span>{col.header}</span>
                          {col.mode === 'calculated' && (
                            <span className="rounded bg-purple-50 px-1 py-0.5 text-[9px] font-medium text-purple-700">
                              Auto
                            </span>
                          )}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {clientDraftRows.map((row, rowIdx) => (
                    <tr key={rowIdx} className="hover:bg-neutral-50/70">
                      <td className="px-2.5 py-1.5 border-r border-neutral-200 text-center text-neutral-400">
                        {rowIdx + 1}
                      </td>
                      {sheet.columns.map((col) => {
                        const val =
                          col.mode === 'calculated'
                            ? computeCalculatedValue(col, row, sheet.columns)
                            : row[col.header] ?? '';

                        if (!isClientEditable || col.mode !== 'editable') {
                          return (
                            <td
                              key={col.id}
                              className={`px-2.5 py-1.5 border-r border-neutral-200 whitespace-nowrap ${
                                col.mode === 'calculated'
                                  ? 'bg-purple-50/30 font-medium text-neutral-800'
                                  : 'text-neutral-700'
                              }`}
                            >
                              {String(val) || '—'}
                            </td>
                          );
                        }

                        if (col.options && col.options.length > 0) {
                          return (
                            <td key={col.id} className="p-1 border-r border-neutral-200">
                              <select
                                value={String(val)}
                                onChange={(e) =>
                                  handleUpdateClientCell(rowIdx, col.header, e.target.value)
                                }
                                className="w-full min-w-[90px] rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                              >
                                <option value="">-- Select --</option>
                                {col.options.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            </td>
                          );
                        }

                        return (
                          <td key={col.id} className="p-1 border-r border-neutral-200">
                            <input
                              type="text"
                              value={String(val)}
                              onChange={(e) =>
                                handleUpdateClientCell(rowIdx, col.header, e.target.value)
                              }
                              className="w-full min-w-[90px] rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })()}
      </div>
    );
  };

  const selectedVisibleCount = filteredEmployees.filter((e) =>
    selectedEmployeeIds.has(e.id),
  ).length;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-neutral-900">Timesheets</h1>
        <p className="text-xs text-neutral-500 mt-0.5">
          Employee-wise timesheet listing, client-configured formats, and draft distribution.
        </p>
      </div>

      {/* Full-width Toolbar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
        {/* Search Input */}
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search ID, name, client..."
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>

          <button
            type="button"
            onClick={handleToggleFilter}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <span>{formatMonthLabel(selectedMonth)}</span>
          </button>

          {/* Filters Dropdown Button */}
          <div className="relative">
            <button
              type="button"
              onClick={handleToggleFilter}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                filterOpen || activeFilterCount > 0
                  ? 'border-blue-300 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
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
                <div className="absolute right-0 top-full mt-2 z-40 w-[540px] max-w-[calc(100vw-2rem)] rounded-lg border border-neutral-200 bg-white p-4 shadow-xl space-y-3">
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
                        htmlFor="filter-month"
                        className="block text-[11px] font-medium text-neutral-600 mb-1"
                      >
                        Month and Year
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
                        htmlFor="filter-employee-id"
                        className="block text-[11px] font-medium text-neutral-600 mb-1"
                      >
                        Employee ID
                      </label>
                      <input
                        id="filter-employee-id"
                        type="text"
                        placeholder="e.g. IFS-EMP-1001"
                        value={pendingEmployeeId}
                        onChange={(e) => setPendingEmployeeId(e.target.value)}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="filter-employee-name"
                        className="block text-[11px] font-medium text-neutral-600 mb-1"
                      >
                        Employee Name
                      </label>
                      <input
                        id="filter-employee-name"
                        type="text"
                        placeholder="Search employee name..."
                        value={pendingEmployeeName}
                        onChange={(e) => setPendingEmployeeName(e.target.value)}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                      />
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

                    <div className="sm:col-span-2">
                      <label
                        htmlFor="filter-status"
                        className="block text-[11px] font-medium text-neutral-600 mb-1"
                      >
                        Submission Status
                      </label>
                      <select
                        id="filter-status"
                        value={pendingStatus}
                        onChange={(e) => setPendingStatus(e.target.value)}
                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                      >
                        {SUBMISSION_FILTER_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st === 'All' ? 'All Submission Statuses' : st}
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
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            Export Excel
          </button>

          <button
            type="button"
            onClick={handleOpenBulkSend}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-medium text-white hover:bg-blue-700 transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
            Generate &amp; Send Drafts
            {selectedVisibleCount > 0 && (
              <span className="rounded-full bg-blue-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                {selectedVisibleCount}
              </span>
            )}
          </button>
      </div>

      {/* 4 Format Tabs above Table */}
      <div className="flex flex-wrap items-center gap-1 border-b border-neutral-200">
        {(
          [
            { key: 'ALL', label: 'All Employees', count: tabCounts.ALL },
            { key: 'Normal', label: 'Normal Format', count: tabCounts.Normal },
            { key: 'Client', label: 'Client Format', count: tabCounts.Client },
            { key: 'Both', label: 'Both', count: tabCounts.Both },
          ] as { key: FormatTabKey; label: string; count: number }[]
        ).map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2 text-xs font-medium transition-colors ${
                isActive
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-neutral-600 hover:border-neutral-300 hover:text-neutral-900'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                  isActive
                    ? 'bg-blue-100 text-blue-700'
                    : 'bg-neutral-100 text-neutral-600'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Employee Table with Checkboxes & Expandable Rows */}
      <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 bg-neutral-50 px-4 py-2.5 text-xs">
          <span className="font-semibold text-neutral-800">
            Employees — {formatMonthLabel(selectedMonth)} ({filteredEmployees.length})
          </span>
          {appliedClient !== 'All' && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-medium text-blue-700">
              Client: {appliedClient}
              <button
                type="button"
                onClick={() => {
                  setAppliedClient('All');
                  setPendingClient('All');
                }}
                className="text-blue-500 hover:text-blue-800"
                aria-label="Clear client filter"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                <th className="px-3 py-2.5 w-10">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={handleToggleSelectAll}
                    aria-label="Select all visible employees"
                    className="h-3.5 w-3.5 rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                  />
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">Employee ID</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Employee Name</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Client Name</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Format Type</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Draft Status</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Submission Status</th>
                <th className="px-3 py-2.5 whitespace-nowrap text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 text-xs">
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-8 text-center text-neutral-500">
                    No employees match the selected tab or filters.
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => {
                  const meta = getEmployeeRowMeta(emp);
                  const fullName = getFullName(emp);
                  const isExpanded = expandedEmployeeId === emp.id;
                  const isChecked = selectedEmployeeIds.has(emp.id);

                  return (
                    <React.Fragment key={emp.id}>
                      <tr
                        onClick={() => handleToggleRow(emp.id)}
                        className={`cursor-pointer transition-colors ${
                          isExpanded ? 'bg-blue-50/40' : 'hover:bg-neutral-50'
                        }`}
                      >
                        <td
                          className="px-3 py-2.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleSelectOne(emp.id)}
                            aria-label={`Select ${fullName}`}
                            className="h-3.5 w-3.5 rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                          />
                        </td>
                        <td className="px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4 text-blue-600 shrink-0" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
                            )}
                            <span className="text-blue-700">{emp.employeeId}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="font-medium text-neutral-900">{fullName}</div>
                          <div className="text-[11px] text-neutral-500">
                            {emp.designation} · {emp.department}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {meta.alloc?.clientName ?? (
                            <span className="text-neutral-400">Not Assigned</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="inline-flex items-center rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[11px] font-medium text-neutral-700">
                            {meta.formatLabel}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {meta.formatCategory === 'Both' ? (
                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${getDraftBadgeClass(
                                  meta.normalDraftStatus,
                                )}`}
                                title={meta.normalFailedReason}
                              >
                                N: {meta.normalDraftStatus}
                              </span>
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${getDraftBadgeClass(
                                  meta.clientDraftStatus,
                                )}`}
                                title={meta.clientFailedReason}
                              >
                                C: {meta.clientDraftStatus}
                              </span>
                            </div>
                          ) : (
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${getDraftBadgeClass(
                                meta.overallDraftStatus,
                              )}`}
                              title={meta.normalFailedReason || meta.clientFailedReason}
                            >
                              {meta.overallDraftStatus}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {meta.formatCategory === 'Both' ? (
                            meta.normalTs || meta.clientSub ? (
                              <div className="flex flex-wrap items-center gap-1">
                                <span
                                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                    meta.normalTs
                                      ? getTimesheetStatusBadgeClass(meta.normalTs.status)
                                      : 'border-neutral-200 bg-neutral-100 text-neutral-500'
                                  }`}
                                >
                                  N:{' '}
                                  {meta.normalTs
                                    ? formatSubmissionLabel(meta.normalTs.status)
                                    : '—'}
                                </span>
                                <span
                                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                    meta.clientSub
                                      ? getTimesheetStatusBadgeClass(meta.clientSub.status)
                                      : 'border-neutral-200 bg-neutral-100 text-neutral-500'
                                  }`}
                                >
                                  C:{' '}
                                  {meta.clientSub
                                    ? formatSubmissionLabel(meta.clientSub.status)
                                    : '—'}
                                </span>
                              </div>
                            ) : (
                              <span className="text-neutral-400">—</span>
                            )
                          ) : meta.primarySubmissionStatus ? (
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${getTimesheetStatusBadgeClass(
                                meta.primarySubmissionStatus,
                              )}`}
                            >
                              {formatSubmissionLabel(meta.primarySubmissionStatus)}
                            </span>
                          ) : (
                            <span className="text-neutral-400">—</span>
                          )}
                        </td>
                        <td
                          className="px-3 py-2.5 whitespace-nowrap text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="relative inline-flex items-center gap-1.5">
                            {remindersByKey[`${emp.id}:${selectedMonth}`] && (
                              <span
                                title={`Reminder set (${remindersByKey[`${emp.id}:${selectedMonth}`].dueDate}): ${remindersByKey[`${emp.id}:${selectedMonth}`].message}`}
                                className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700"
                              >
                                <Bell className="w-3 h-3" />
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                if (openActionMenuEmpId === emp.id) {
                                  setOpenActionMenuEmpId(null);
                                } else {
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const menuHeight = 116;
                                  const openUp =
                                    rect.bottom + menuHeight > window.innerHeight - 12;
                                  setActionMenuPos({
                                    top: openUp
                                      ? Math.max(12, rect.top - menuHeight - 4)
                                      : rect.bottom + 4,
                                    right: Math.max(12, window.innerWidth - rect.right),
                                  });
                                  setOpenActionMenuEmpId(emp.id);
                                }
                              }}
                              aria-label={`Actions for ${fullName}`}
                              className="inline-flex items-center justify-center rounded border border-neutral-200 bg-white p-1.5 text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900"
                            >
                              <MoreVertical className="w-3.5 h-3.5" />
                            </button>

                            {openActionMenuEmpId === emp.id &&
                              createPortal(
                                <>
                                  <div
                                    className="fixed inset-0 z-40"
                                    onClick={() => setOpenActionMenuEmpId(null)}
                                    aria-hidden="true"
                                  />
                                  <div
                                    style={{
                                      top: `${actionMenuPos.top}px`,
                                      right: `${actionMenuPos.right}px`,
                                    }}
                                    className="fixed z-50 w-40 rounded-md border border-neutral-200 bg-white py-1 shadow-lg text-left"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenActionMenuEmpId(null);
                                        setProfileEmployee(emp);
                                      }}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-neutral-700 hover:bg-neutral-50"
                                    >
                                      <Eye className="w-3.5 h-3.5 text-neutral-500" />
                                      View
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenActionMenuEmpId(null);
                                        handleOpenReminder(emp);
                                      }}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-neutral-700 hover:bg-neutral-50"
                                    >
                                      <Bell className="w-3.5 h-3.5 text-amber-600" />
                                      Set Reminder
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenActionMenuEmpId(null);
                                        handleOpenSingleSend(emp.id, true);
                                      }}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-blue-700 hover:bg-blue-50"
                                    >
                                      <RefreshCw className="w-3.5 h-3.5 text-blue-600" />
                                      Resend
                                    </button>
                                  </div>
                                </>,
                                document.body,
                              )}
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-neutral-50/80">
                          <td colSpan={8} className="p-4 border-t border-neutral-200">
                            <div className="w-0 min-w-full space-y-4">
                              {meta.formatCategory === 'Normal' &&
                                renderNormalSection(emp, meta.normalTs)}

                              {meta.formatCategory === 'Client' &&
                                renderClientFormatSection(
                                  emp,
                                  meta.alloc,
                                  meta.client,
                                  meta.template,
                                  meta.clientSub,
                                )}

                              {meta.formatCategory === 'Both' && (
                                <div className="space-y-4">
                                  {renderNormalSection(
                                    emp,
                                    meta.normalTs,
                                    '1. Normal Timesheet',
                                  )}
                                  {renderClientFormatSection(
                                    emp,
                                    meta.alloc,
                                    meta.client,
                                    meta.template,
                                    meta.clientSub,
                                    '2. Client Timesheet',
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Send Confirmation Modal */}
      {sendTargetIds && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-neutral-200 bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">
                  Confirm Draft Distribution
                </h2>
                <p className="text-xs text-neutral-600 mt-1">
                  Send {formatMonthLabel(selectedMonth)} timesheet drafts to{' '}
                  <strong>{sendDraftSummary.employeesCount}</strong> selected employee(s) (
                  <strong>{sendDraftSummary.totalDrafts}</strong> draft(s) based on their client
                  timesheet rules).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSendTargetIds(null)}
                className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sendDraftSummary.existingCount > 0 && (
              <label className="flex items-start gap-2 rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={resendExisting}
                  onChange={(e) => setResendExisting(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 rounded border-amber-300 text-blue-600"
                />
                <span>
                  <strong>{sendDraftSummary.existingCount}</strong> draft(s) were already sent for{' '}
                  {formatMonthLabel(selectedMonth)}. Check this box to explicitly resend them;
                  otherwise existing drafts will be skipped.
                </span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-100">
              <button
                type="button"
                onClick={() => setSendTargetIds(null)}
                className="rounded border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSendDrafts}
                className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Send className="w-3.5 h-3.5" />
                Send Drafts
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delivery Results Modal */}
      {deliveryResults && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-xl rounded-lg border border-neutral-200 bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-2.5">
              <h2 className="text-sm font-semibold text-neutral-900">
                Draft Delivery Results — {formatMonthLabel(selectedMonth)}
              </h2>
              <button
                type="button"
                onClick={() => setDeliveryResults(null)}
                className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-neutral-100 border border-neutral-200 rounded">
              {deliveryResults.map((item, idx) => (
                <div
                  key={`${item.employeeRecordId}-${item.formatLabel}-${idx}`}
                  className="flex items-start justify-between gap-3 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-medium text-neutral-900">
                      {item.employeeName} ({item.employeeId}) ·{' '}
                      <span className="text-neutral-600">{item.formatLabel}</span>
                    </div>
                    <div className="text-[11px] text-neutral-600">{item.message}</div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium shrink-0 ${
                      item.outcome === 'Sent'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : item.outcome === 'Failed'
                          ? 'border-red-200 bg-red-50 text-red-700'
                          : 'border-neutral-200 bg-neutral-100 text-neutral-600'
                    }`}
                  >
                    {item.outcome === 'Sent' && <CheckCircle2 className="w-3 h-3" />}
                    {item.outcome === 'Failed' && <XCircle className="w-3 h-3" />}
                    {item.outcome}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setDeliveryResults(null)}
                className="rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Set Reminder Modal */}
      {reminderTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={handleSaveReminder}
            className="w-full max-w-md rounded-lg border border-neutral-200 bg-white p-5 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between border-b border-neutral-100 pb-2.5">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">
                  Set Timesheet Reminder
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  {getFullName(reminderTarget)} ({reminderTarget.employeeId}) ·{' '}
                  {formatMonthLabel(selectedMonth)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReminderTarget(null)}
                className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="reminder-due-date"
                  className="block text-[11px] font-medium text-neutral-700 mb-1"
                >
                  Reminder / Due Date
                </label>
                <input
                  id="reminder-due-date"
                  type="date"
                  required
                  value={reminderDueDate}
                  onChange={(e) => setReminderDueDate(e.target.value)}
                  className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="reminder-message"
                  className="block text-[11px] font-medium text-neutral-700 mb-1"
                >
                  Reminder Message
                </label>
                <textarea
                  id="reminder-message"
                  rows={3}
                  required
                  value={reminderMessage}
                  onChange={(e) => setReminderMessage(e.target.value)}
                  placeholder="Enter reminder note for the employee..."
                  className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-neutral-100">
              <div>
                {remindersByKey[`${reminderTarget.id}:${selectedMonth}`] && (
                  <button
                    type="button"
                    onClick={handleClearReminder}
                    className="rounded border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                  >
                    Remove Reminder
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReminderTarget(null)}
                  className="rounded border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Bell className="w-3.5 h-3.5" />
                  Send Reminder
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Employee 360 Profile Modal */}
      <EmployeeProfileDrawer
        employee={profileEmployee}
        onClose={() => setProfileEmployee(null)}
      />
    </div>
  );
};
