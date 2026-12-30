import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  Filter,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import type {
  BillingStatus,
  Client,
  ClientTimesheetSubmission,
  ClientTimesheetTemplate,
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
} from '../utils/timesheetUtils';
import { TimesheetCalendarGrid } from '../components/timesheets/TimesheetCalendarGrid';
import { buildEmployeeClientMap } from '../utils/timesheetExcel';
import { exportWorkbookToXlsx } from '../utils/xlsxExport';
import { exportToCsv } from '../utils/csvExport';
import {
  exportClientTimesheetsSelectionOrBulk,
  type ClientTimesheetExportItem,
} from '../utils/clientTimesheetExport';
import { ColumnSelector, type ColumnOption } from '../components/ui/ColumnSelector';

type ApprovalStageTab = 'finance' | 'manager' | 'client';
type FormatFilterOption = 'All' | 'Normal' | 'Client' | 'Both';

const APPROVAL_COLUMNS: ColumnOption[] = [
  { key: 'employeeName', label: 'Employee Name', required: true },
  { key: 'clientName', label: 'Client Name', required: true },
  { key: 'poNumber', label: 'PO Number' },
  { key: 'reportingManager', label: 'Reporting Manager' },
  { key: 'presentDays', label: 'Present Days' },
  { key: 'leaveDays', label: 'Leave Days' },
  { key: 'absentDays', label: 'Absent Days' },
  { key: 'timesheetFormat', label: 'Timesheet Format' },
  { key: 'timesheetStatus', label: 'Status' },
  { key: 'billingStatus', label: 'Billing Status' },
  { key: 'action', label: 'Action', required: true },
];

interface EmployeePOAllocation {
  clientId: string;
  clientName: string;
  poNumber: string;
  reportingManager: string;
}

interface ApprovalUnifiedRow {
  id: string;
  kind: 'normal' | 'client';
  normalTs: TimesheetRecord | null;
  clientSub: ClientTimesheetSubmission | null;
  employeeRecordId: string;
  employeeId: string;
  employeeName: string;
  department: string;
  clientName: string;
  poNumber: string;
  reportingManager: string;
  month: string;
  presentDays: number;
  leaveDays: number;
  absentDays: number;
  formatCategory: 'Normal' | 'Client' | 'Both';
  formatLabel: string;
  status: TimesheetStatus;
  billingStatus: BillingStatus;
  template: ClientTimesheetTemplate | null;
}

const TIMESHEET_STATUS_FILTERS = ['All', 'Submitted', 'Pending'] as const;

function getApprovalColumnStatus(
  status: TimesheetStatus,
  tab: ApprovalStageTab,
): 'Submitted' | 'Pending' {
  if (tab === 'client' && status === 'Approved') {
    return 'Submitted';
  }
  return 'Pending';
}

const BILLING_STATUS_FILTERS: ('All' | BillingStatus)[] = [
  'All',
  'Pending',
  'Ready for Billing',
  'Billed',
];

function buildEmployeeAllocationMap(
  purchaseOrders: PurchaseOrder[],
): Map<string, EmployeePOAllocation[]> {
  const map = new Map<string, EmployeePOAllocation[]>();
  const add = (key: string, entry: EmployeePOAllocation) => {
    const list = map.get(key) ?? [];
    if (!list.some((x) => x.clientId === entry.clientId && x.poNumber === entry.poNumber)) {
      list.push(entry);
      map.set(key, list);
    }
  };

  for (const po of purchaseOrders) {
    if (!po.clientName || !po.clientId) continue;
    for (const alloc of po.allocations) {
      const entry: EmployeePOAllocation = {
        clientId: po.clientId,
        clientName: po.clientName,
        poNumber: po.poNumber || po.poId || '—',
        reportingManager: alloc.reportingManager || '',
      };
      if (alloc.employeeRecordId) add(alloc.employeeRecordId, entry);
      if (alloc.employeeId) add(alloc.employeeId, entry);
    }
  }
  return map;
}

function resolveBillingStatus(
  status: TimesheetStatus,
  explicit?: BillingStatus,
): BillingStatus {
  if (explicit === 'Billed') return 'Billed';
  if (status === 'Approved' || status === 'Client Approval') return 'Ready for Billing';
  return 'Pending';
}

function getBillingBadgeClass(status: BillingStatus): string {
  if (status === 'Billed') return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (status === 'Ready for Billing') return 'border-blue-200 bg-blue-50 text-blue-700';
  return 'border-slate-200 bg-slate-100 text-slate-600';
}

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
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set());
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [inlineRemarks, setInlineRemarks] = useState('');
  const [visibleColumns, setVisibleColumns] = useState<string[]>(
    APPROVAL_COLUMNS.map((c) => c.key),
  );
  const toggleColumn = (key: string) => {
    setVisibleColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };
  const showCol = (key: string) => visibleColumns.includes(key);

  // Filters popover state (applied)
  const [appliedMonth, setAppliedMonth] = useState<string>('');
  const [appliedEmployeeId, setAppliedEmployeeId] = useState<string>('All');
  const [appliedClient, setAppliedClient] = useState<string>('All');
  const [appliedDepartment, setAppliedDepartment] = useState<string>('All');
  const [appliedManager, setAppliedManager] = useState<string>('All');
  const [appliedFormat, setAppliedFormat] = useState<FormatFilterOption>('All');
  const [appliedStatus, setAppliedStatus] = useState<string>('All');
  const [appliedBillingStatus, setAppliedBillingStatus] = useState<'All' | BillingStatus>('All');

  // Pending filter values inside Filter popover
  const [filterOpen, setFilterOpen] = useState(false);
  const filterBtnRef = useRef<HTMLButtonElement | null>(null);
  const [filterPos, setFilterPos] = useState<{ top: number; right: number; maxHeight: number }>({
    top: 160,
    right: 24,
    maxHeight: 460,
  });
  const [pendingMonth, setPendingMonth] = useState<string>('');
  const [pendingEmployeeId, setPendingEmployeeId] = useState<string>('All');
  const [pendingClient, setPendingClient] = useState<string>('All');
  const [pendingDepartment, setPendingDepartment] = useState<string>('All');
  const [pendingManager, setPendingManager] = useState<string>('All');
  const [pendingFormat, setPendingFormat] = useState<FormatFilterOption>('All');
  const [pendingStatus, setPendingStatus] = useState<string>('All');
  const [pendingBillingStatus, setPendingBillingStatus] = useState<'All' | BillingStatus>('All');

  // CSV Dropdown state
  const [csvMenuOpen, setCsvMenuOpen] = useState(false);
  const csvBtnRef = useRef<HTMLButtonElement | null>(null);
  const [csvMenuPos, setCsvMenuPos] = useState<{ top: number; right: number }>({
    top: 160,
    right: 24,
  });

  const [selectedTimesheetId, setSelectedTimesheetId] = useState<string | null>(null);
  const [selectedClientSubmissionId, setSelectedClientSubmissionId] = useState<string | null>(null);

  // Finance modal state
  const [financeRemarks, setFinanceRemarks] = useState('');

  // Manager / Client modal remarks
  const [decisionRemarks, setDecisionRemarks] = useState('');

  // Map employeeRecordId / employeeId -> linked client name / allocations from Purchase Orders
  const employeeClientMap = useMemo(
    () => buildEmployeeClientMap(state.purchaseOrders),
    [state.purchaseOrders],
  );
  const employeeAllocationMap = useMemo(
    () => buildEmployeeAllocationMap(state.purchaseOrders),
    [state.purchaseOrders],
  );

  const clientLookup = useMemo(() => {
    const map = new Map<string, Client>();
    for (const c of state.clients) {
      map.set(c.id, c);
      map.set(c.clientId, c);
      map.set(c.clientName.toLowerCase(), c);
    }
    return map;
  }, [state.clients]);

  const empLookup = useMemo(() => {
    const map = new Map<string, { department: string }>();
    for (const e of state.masterEmployees) {
      map.set(e.id, { department: e.department });
      map.set(e.employeeId, { department: e.department });
    }
    return map;
  }, [state.masterEmployees]);

  const getLinkedClientName = (ts: TimesheetRecord): string =>
    employeeClientMap.get(ts.employeeRecordId) ||
    employeeClientMap.get(ts.employeeId) ||
    'In-house';

  const clientOptions = useMemo(
    () =>
      Array.from(new Set(state.clients.map((c) => c.clientName).filter(Boolean))).sort(),
    [state.clients],
  );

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
    (appliedMonth ? 1 : 0) +
    (appliedEmployeeId !== 'All' ? 1 : 0) +
    (appliedClient !== 'All' ? 1 : 0) +
    (appliedDepartment !== 'All' ? 1 : 0) +
    (appliedManager !== 'All' ? 1 : 0) +
    (appliedFormat !== 'All' ? 1 : 0) +
    (appliedStatus !== 'All' ? 1 : 0) +
    (appliedBillingStatus !== 'All' ? 1 : 0);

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

  const stageRows = useMemo<ApprovalUnifiedRow[]>(() => {
    const out: ApprovalUnifiedRow[] = [];

    for (const sub of state.clientTimesheetSubmissions) {
      const inStage =
        tab === 'finance'
          ? sub.status === 'Employee Submitted' ||
            sub.status === 'Finance Review' ||
            sub.status === 'Returned to Employee'
          : tab === 'manager'
            ? sub.status === 'Finance Verified' || sub.status === 'Manager Approval'
            : false;
      if (!inStage) continue;

      const allocs =
        employeeAllocationMap.get(sub.employeeRecordId) ??
        employeeAllocationMap.get(sub.employeeId) ??
        [];
      const matchingAlloc =
        allocs.find((a) => a.clientName.toLowerCase() === sub.clientName.toLowerCase()) ??
        allocs[0];
      const tpl =
        state.clientTemplates.find((t) => t.id === sub.templateId) ??
        state.clientTemplates.find(
          (t) => t.clientName.toLowerCase() === sub.clientName.toLowerCase(),
        ) ??
        null;
      const empInfo = empLookup.get(sub.employeeRecordId) ?? empLookup.get(sub.employeeId);

      out.push({
        id: sub.id,
        kind: 'client',
        normalTs: null,
        clientSub: sub,
        employeeRecordId: sub.employeeRecordId,
        employeeId: sub.employeeId,
        employeeName: sub.employeeName,
        department: empInfo?.department ?? '—',
        clientName: sub.clientName || matchingAlloc?.clientName || 'In-house',
        poNumber: matchingAlloc?.poNumber ?? '—',
        reportingManager: sub.reportingManager || matchingAlloc?.reportingManager || '—',
        month: sub.month,
        presentDays: 0,
        leaveDays: 0,
        absentDays: 0,
        formatCategory: 'Client',
        formatLabel: 'Client Format',
        status: sub.status,
        billingStatus: resolveBillingStatus(sub.status, sub.billingStatus),
        template: tpl,
      });
    }

    for (const ts of state.timesheets) {
      const inStage =
        tab === 'finance'
          ? ts.status === 'Employee Submitted' ||
            ts.status === 'Finance Review' ||
            ts.status === 'Returned to Employee'
          : tab === 'manager'
            ? ts.status === 'Finance Verified' || ts.status === 'Manager Approval'
            : ts.status === 'Client Approval' ||
              ts.status === 'Approved' ||
              ts.status === 'Rejected';
      if (!inStage) continue;

      const allocs =
        employeeAllocationMap.get(ts.employeeRecordId) ??
        employeeAllocationMap.get(ts.employeeId) ??
        [];
      const alloc = allocs[0];
      const clientName = alloc?.clientName || getLinkedClientName(ts);
      const clientObj =
        clientLookup.get(alloc?.clientId ?? '') ??
        clientLookup.get(clientName.toLowerCase()) ??
        null;
      const tpl =
        state.clientTemplates.find(
          (t) =>
            (t.clientName.toLowerCase() === clientName.toLowerCase() ||
              (clientObj && t.clientId === clientObj.clientId)) &&
            t.month === ts.month &&
            t.isActive,
        ) ?? null;

      const sum = summarizeTimesheetEntries(ts.entries, ts.month);

      out.push({
        id: ts.id,
        kind: 'normal',
        normalTs: ts,
        clientSub: null,
        employeeRecordId: ts.employeeRecordId,
        employeeId: ts.employeeId,
        employeeName: ts.employeeName,
        department: ts.department,
        clientName,
        poNumber: alloc?.poNumber ?? '—',
        reportingManager: ts.reportingManager || alloc?.reportingManager || '—',
        month: ts.month,
        presentDays: sum.hours8,
        leaveDays: sum.sl + sum.al,
        absentDays: sum.onl,
        formatCategory: 'Normal',
        formatLabel: 'Normal Format',
        status: ts.status,
        billingStatus: resolveBillingStatus(ts.status, ts.billingStatus),
        template: tpl,
      });
    }

    return out;
  }, [
    tab,
    state.clientTimesheetSubmissions,
    state.timesheets,
    state.clientTemplates,
    employeeAllocationMap,
    empLookup,
    clientLookup,
  ]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stageRows.filter((row) => {
      if (q) {
        const hit =
          row.employeeId.toLowerCase().includes(q) ||
          row.employeeName.toLowerCase().includes(q) ||
          row.clientName.toLowerCase().includes(q) ||
          row.poNumber.toLowerCase().includes(q) ||
          row.reportingManager.toLowerCase().includes(q) ||
          row.department.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (appliedMonth && row.month !== appliedMonth) return false;
      if (appliedEmployeeId !== 'All' && row.employeeRecordId !== appliedEmployeeId) return false;
      if (appliedClient !== 'All' && row.clientName !== appliedClient) return false;
      if (appliedDepartment !== 'All' && row.department !== appliedDepartment) return false;
      if (appliedManager !== 'All' && row.reportingManager !== appliedManager) return false;
      if (appliedFormat !== 'All' && row.formatCategory !== appliedFormat) return false;
      if (appliedStatus !== 'All' && getApprovalColumnStatus(row.status, tab) !== appliedStatus) {
        return false;
      }
      if (appliedBillingStatus !== 'All' && row.billingStatus !== appliedBillingStatus) return false;
      return true;
    })
      .sort((a, b) => {
        const ca = a.clientName.toLowerCase();
        const cb = b.clientName.toLowerCase();
        if (ca !== cb) return ca.localeCompare(cb);
        return a.employeeName.localeCompare(b.employeeName);
      });
  }, [
    stageRows,
    search,
    appliedMonth,
    appliedEmployeeId,
    appliedClient,
    appliedDepartment,
    appliedManager,
    appliedFormat,
    appliedStatus,
    appliedBillingStatus,
  ]);

  const allVisibleSelected =
    filteredRows.length > 0 && filteredRows.every((r) => selectedRowIds.has(r.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      const next = new Set(selectedRowIds);
      filteredRows.forEach((r) => next.delete(r.id));
      setSelectedRowIds(next);
    } else {
      const next = new Set(selectedRowIds);
      filteredRows.forEach((r) => next.add(r.id));
      setSelectedRowIds(next);
    }
  };

  const toggleSelectOne = (id: string) => {
    const next = new Set(selectedRowIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedRowIds(next);
  };

  const handleToggleFilter = () => {
    if (!filterOpen) {
      setPendingMonth(appliedMonth);
      setPendingEmployeeId(appliedEmployeeId);
      setPendingClient(appliedClient);
      setPendingDepartment(appliedDepartment);
      setPendingManager(appliedManager);
      setPendingFormat(appliedFormat);
      setPendingStatus(appliedStatus);
      setPendingBillingStatus(appliedBillingStatus);
      if (filterBtnRef.current) {
        const rect = filterBtnRef.current.getBoundingClientRect();
        const top = rect.bottom + 8;
        setFilterPos({
          top,
          right: Math.max(12, window.innerWidth - rect.right),
          maxHeight: Math.max(260, window.innerHeight - top - 16),
        });
      }
    }
    setFilterOpen((prev) => !prev);
  };

  const handleApplyFilters = () => {
    setAppliedMonth(pendingMonth);
    setAppliedEmployeeId(pendingEmployeeId);
    setAppliedClient(pendingClient);
    setAppliedDepartment(pendingDepartment);
    setAppliedManager(pendingManager);
    setAppliedFormat(pendingFormat);
    setAppliedStatus(pendingStatus);
    setAppliedBillingStatus(pendingBillingStatus);
    setFilterOpen(false);
  };

  const handleClearFilters = () => {
    setPendingMonth('');
    setPendingEmployeeId('All');
    setPendingClient('All');
    setPendingDepartment('All');
    setPendingManager('All');
    setPendingFormat('All');
    setPendingStatus('All');
    setPendingBillingStatus('All');

    setAppliedMonth('');
    setAppliedEmployeeId('All');
    setAppliedClient('All');
    setAppliedDepartment('All');
    setAppliedManager('All');
    setAppliedFormat('All');
    setAppliedStatus('All');
    setAppliedBillingStatus('All');
    setFilterOpen(false);
  };

  const getExportTargetRows = () => {
    const selected = filteredRows.filter((r) => selectedRowIds.has(r.id));
    return selected.length > 0 ? selected : filteredRows;
  };

  const stageLabel =
    tab === 'finance'
      ? 'Finance_Validation'
      : tab === 'manager'
        ? 'Manager_Approval'
        : 'Client_Approval';

  const handleExportThisListCsv = () => {
    setCsvMenuOpen(false);
    const targetRows = getExportTargetRows();
    if (targetRows.length === 0) {
      pushToast('error', 'No records match the current filters.');
      return;
    }

    const toStageCode = (code: string | undefined, isWeekend: boolean): string => {
      if (!code) return isWeekend ? 'W' : '';
      if (tab === 'finance') return code;
      if (code === '8hrs' || code === 'P') return 'P';
      if (code === 'SL' || code === 'AL' || code === 'A') return 'A';
      if (code === 'ONL' || code === 'H') return 'H';
      return code;
    };

    const uniqueMonths = Array.from(new Set(targetRows.map((r) => r.month).filter(Boolean)));
    const dailyColumns: {
      key: string;
      label: string;
      getValue: (r: ApprovalUnifiedRow) => string | number;
    }[] =
      uniqueMonths.length === 1
        ? getMonthWorkingDates(uniqueMonths[0]).map((dateStr) => {
            const dt = new Date(`${dateStr}T00:00:00`);
            const weekday = dt.toLocaleDateString('en-US', { weekday: 'short' });
            const isWeekend = dt.getDay() === 0 || dt.getDay() === 6;
            const dayNum = dateStr.slice(-2);
            return {
              key: `day_${dayNum}`,
              label: `${dayNum} (${weekday})`,
              getValue: (r: ApprovalUnifiedRow) =>
                toStageCode(r.normalTs?.entries[dateStr], isWeekend),
            };
          })
        : Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')).map((dayNum) => ({
            key: `day_${dayNum}`,
            label: `Day ${dayNum}`,
            getValue: (r: ApprovalUnifiedRow) => {
              const dateStr = `${r.month}-${dayNum}`;
              const dt = new Date(`${dateStr}T00:00:00`);
              if (Number.isNaN(dt.getTime()) || dt.getMonth() + 1 !== Number(r.month.split('-')[1])) {
                return '';
              }
              const isWeekend = dt.getDay() === 0 || dt.getDay() === 6;
              return toStageCode(r.normalTs?.entries[dateStr], isWeekend);
            },
          }));

    exportToCsv(
      `${stageLabel}_List.csv`,
      [
        { key: 'empId', label: 'Employee ID', getValue: (r) => r.employeeId },
        { key: 'empName', label: 'Employee Name', getValue: (r) => r.employeeName },
        { key: 'client', label: 'Client Name', getValue: (r) => r.clientName },
        { key: 'po', label: 'PO Number', getValue: (r) => r.poNumber },
        { key: 'manager', label: 'Reporting Manager', getValue: (r) => r.reportingManager },
        { key: 'month', label: 'Month', getValue: (r) => formatMonthLabel(r.month) },
        ...dailyColumns,
        { key: 'present', label: 'Present Days', getValue: (r) => r.presentDays },
        { key: 'leave', label: 'Leave Days', getValue: (r) => r.leaveDays },
        { key: 'absent', label: 'Absent Days', getValue: (r) => r.absentDays },
        { key: 'format', label: 'Timesheet Format', getValue: (r) => r.formatLabel },
        { key: 'status', label: 'Status', getValue: (r) => getApprovalColumnStatus(r.status, tab) },
        { key: 'billing', label: 'Billing Status', getValue: (r) => r.billingStatus },
      ],
      targetRows,
    );
    pushToast('success', `Exported ${targetRows.length} record(s) with daily entries to CSV`);
  };

  const handleExportClientTimesheetExcel = async () => {
    setCsvMenuOpen(false);
    const toExportItem = (r: ApprovalUnifiedRow): ClientTimesheetExportItem => ({
      employeeId: r.employeeId,
      employeeName: r.employeeName,
      clientName: r.clientName,
      month: r.month,
      presentDays: r.presentDays,
      leaveDays: r.leaveDays,
      absentDays: r.absentDays,
      reportingManager: r.reportingManager,
      template: r.template,
      normalTs: r.normalTs,
      clientSub: r.clientSub,
    });

    const selectedItems = filteredRows
      .filter((r) => selectedRowIds.has(r.id))
      .map(toExportItem);
    const filteredItems = filteredRows.map(toExportItem);

    const res = await exportClientTimesheetsSelectionOrBulk({
      selectedItems,
      filteredItems,
      appliedClient,
      monthLabel: appliedMonth ? formatMonthLabel(appliedMonth) : stageLabel,
    });

    if (res.ok) {
      pushToast('success', res.message);
    } else {
      pushToast('error', res.error);
    }
  };

  const handleExportAttendanceExcel = () => {
    setCsvMenuOpen(false);
    const targetRows = getExportTargetRows();
    if (targetRows.length === 0) {
      pushToast('error', 'No records available to export.');
      return;
    }
    const headers = [
      'Employee ID',
      'Employee Name',
      'Department',
      'Client Name',
      'Month',
      'Present Days',
      'Leave Days',
      'Absent Days',
      'Total Marked Days',
    ];
    const dataRows = targetRows.map((r) => [
      r.employeeId,
      r.employeeName,
      r.department,
      r.clientName,
      formatMonthLabel(r.month),
      r.presentDays,
      r.leaveDays,
      r.absentDays,
      r.presentDays + r.leaveDays + r.absentDays,
    ]);
    const fileName = `${stageLabel}_Attendance.xlsx`;
    exportWorkbookToXlsx(fileName, [{ name: 'Attendance', rows: [headers, ...dataRows] }]);
    pushToast('success', `Exported Attendance summary to ${fileName}`);
  };

  const handleExportBillableDaysExcel = () => {
    setCsvMenuOpen(false);
    const targetRows = getExportTargetRows();
    if (targetRows.length === 0) {
      pushToast('error', 'No records available to export.');
      return;
    }
    const headers = [
      'Client Name',
      'Employee ID',
      'Employee Name',
      'Reporting Manager',
      'Month',
      'Billable Days',
      'Timesheet Status',
      'Billing Status',
    ];
    const dataRows = targetRows.map((r) => [
      r.clientName,
      r.employeeId,
      r.employeeName,
      r.reportingManager,
      formatMonthLabel(r.month),
      r.presentDays,
      r.status,
      r.billingStatus,
    ]);
    const fileName = `${stageLabel}_Billable_Days.xlsx`;
    exportWorkbookToXlsx(fileName, [{ name: 'Billable Days', rows: [headers, ...dataRows] }]);
    pushToast('success', `Exported Billable Days to ${fileName}`);
  };

  const handleExportPayableDaysExcel = () => {
    setCsvMenuOpen(false);
    const targetRows = getExportTargetRows();
    if (targetRows.length === 0) {
      pushToast('error', 'No records available to export.');
      return;
    }
    const headers = [
      'Employee ID',
      'Employee Name',
      'Department',
      'Client Name',
      'Month',
      'Present Days',
      'Paid Leave Days',
      'Absent / Unpaid Days',
      'Payable Days',
    ];
    const dataRows = targetRows.map((r) => [
      r.employeeId,
      r.employeeName,
      r.department,
      r.clientName,
      formatMonthLabel(r.month),
      r.presentDays,
      r.leaveDays,
      r.absentDays,
      r.presentDays + r.leaveDays,
    ]);
    const fileName = `${stageLabel}_Payable_Days.xlsx`;
    exportWorkbookToXlsx(fileName, [{ name: 'Payable Days', rows: [headers, ...dataRows] }]);
    pushToast('success', `Exported Payable Days to ${fileName}`);
  };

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
    <div className="space-y-3">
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

      {/* Search, Filters & CSV Bar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, name, client, PO #..."
            className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
        <button
          ref={filterBtnRef}
          type="button"
          onClick={handleToggleFilter}
          className={`inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-[13px] font-medium transition-colors ${
            filterOpen || activeFilterCount > 0
              ? 'border-blue-300 bg-blue-50 text-blue-700'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Filter className="w-4 h-4" />
          Filters
          {activeFilterCount > 0 && (
            <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              {activeFilterCount}
            </span>
          )}
        </button>

        {filterOpen &&
          createPortal(
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setFilterOpen(false)}
                aria-hidden="true"
              />
              <div
                style={{
                  top: `${filterPos.top}px`,
                  right: `${filterPos.right}px`,
                  maxHeight: `${filterPos.maxHeight}px`,
                }}
                className="fixed z-50 w-[480px] max-w-[calc(100vw-2rem)] flex flex-col rounded-xl border border-slate-200 bg-white shadow-xl"
              >
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 shrink-0">
                  <span className="text-sm font-semibold text-slate-900">Filters</span>
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800"
                  >
                    Clear all
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Month / Year
                    </label>
                    <input
                      type="month"
                      value={pendingMonth}
                      onChange={(e) => setPendingMonth(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Employee
                    </label>
                    <select
                      value={pendingEmployeeId}
                      onChange={(e) => setPendingEmployeeId(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    >
                      <option value="All">All Employees</option>
                      {state.masterEmployees.map((e) => (
                        <option key={e.id} value={e.id}>
                          {getFullName(e)} ({e.employeeId})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Client
                    </label>
                    <select
                      value={pendingClient}
                      onChange={(e) => setPendingClient(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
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
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Department
                    </label>
                    <select
                      value={pendingDepartment}
                      onChange={(e) => setPendingDepartment(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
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
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Reporting Manager
                    </label>
                    <select
                      value={pendingManager}
                      onChange={(e) => setPendingManager(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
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
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Timesheet Format
                    </label>
                    <select
                      value={pendingFormat}
                      onChange={(e) => setPendingFormat(e.target.value as FormatFilterOption)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    >
                      <option value="All">All Formats</option>
                      <option value="Normal">Normal</option>
                      <option value="Client">Client</option>
                      <option value="Both">Both</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Timesheet Status
                    </label>
                    <select
                      value={pendingStatus}
                      onChange={(e) => setPendingStatus(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    >
                      {TIMESHEET_STATUS_FILTERS.map((st) => (
                        <option key={st} value={st}>
                          {st === 'All' ? 'All Statuses' : st}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Billing Status
                    </label>
                    <select
                      value={pendingBillingStatus}
                      onChange={(e) =>
                        setPendingBillingStatus(e.target.value as 'All' | BillingStatus)
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                    >
                      {BILLING_STATUS_FILTERS.map((b) => (
                        <option key={b} value={b}>
                          {b === 'All' ? 'All Billing Statuses' : b}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-4 py-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setFilterOpen(false)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyFilters}
                    className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    Apply
                  </button>
                </div>
              </div>
            </>,
            document.body,
          )}

        {/* Column Selector */}
        <ColumnSelector
          columns={APPROVAL_COLUMNS}
          visibleKeys={visibleColumns}
          onToggle={toggleColumn}
        />

        {/* CSV Dropdown Button */}
        <button
          ref={csvBtnRef}
          type="button"
          onClick={() => {
            if (!csvMenuOpen && csvBtnRef.current) {
              const rect = csvBtnRef.current.getBoundingClientRect();
              setCsvMenuPos({
                top: rect.bottom + 8,
                right: Math.max(12, window.innerWidth - rect.right),
              });
            }
            setCsvMenuOpen((prev) => !prev);
          }}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-[13px] font-medium text-slate-700 hover:bg-slate-50 transition-colors"
        >
          <Download className="w-4 h-4 text-slate-500" />
          CSV
          <ChevronDown className="w-4 h-4 text-slate-400" />
        </button>

        {csvMenuOpen &&
          createPortal(
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setCsvMenuOpen(false)}
                aria-hidden="true"
              />
              <div
                style={{ top: `${csvMenuPos.top}px`, right: `${csvMenuPos.right}px` }}
                className="fixed z-50 w-56 rounded-lg border border-slate-200 bg-white py-1 shadow-xl text-left"
              >
                <button
                  type="button"
                  onClick={handleExportThisListCsv}
                  className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5 text-slate-500" />
                  This List (CSV)
                </button>
                <button
                  type="button"
                  onClick={handleExportClientTimesheetExcel}
                  className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                  Client Timesheet (Excel)
                </button>
                <button
                  type="button"
                  onClick={handleExportAttendanceExcel}
                  className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-600" />
                  Attendance (Excel)
                </button>
                <button
                  type="button"
                  onClick={handleExportBillableDaysExcel}
                  className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-amber-600" />
                  Billable Days (Excel)
                </button>
                <button
                  type="button"
                  onClick={handleExportPayableDaysExcel}
                  className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-purple-600" />
                  Payable Days (Excel)
                </button>
              </div>
            </>,
            document.body,
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                <th className="sticky left-0 z-20 w-10 min-w-[40px] max-w-[40px] bg-slate-50 px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAll}
                    aria-label="Select all visible records"
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                  />
                </th>
                {showCol('employeeName') && (
                  <th className="sticky left-[40px] z-20 min-w-[200px] w-[200px] bg-slate-50 px-3 py-2.5 whitespace-nowrap">
                    Employee Name
                  </th>
                )}
                {showCol('clientName') && (
                  <th className="sticky left-[240px] z-20 min-w-[150px] bg-slate-50 px-3 py-2.5 whitespace-nowrap border-r border-slate-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                    Client Name
                  </th>
                )}
                {showCol('poNumber') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">PO Number</th>
                )}
                {showCol('reportingManager') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Reporting Manager</th>
                )}
                {showCol('presentDays') && (
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">Present Days</th>
                )}
                {showCol('leaveDays') && (
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">Leave Days</th>
                )}
                {showCol('absentDays') && (
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">Absent Days</th>
                )}
                {showCol('timesheetFormat') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Timesheet Format</th>
                )}
                {showCol('timesheetStatus') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                )}
                {showCol('billingStatus') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Billing Status</th>
                )}
                {showCol('action') && (
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Action</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleColumns.length + 1}
                    className="px-3 py-10 text-center text-slate-500"
                  >
                    {tab === 'finance'
                      ? 'No submitted timesheets awaiting Finance validation.'
                      : tab === 'manager'
                        ? 'No Finance-verified timesheets awaiting Manager approval.'
                        : 'No Manager-approved timesheets awaiting Client approval.'}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const isChecked = selectedRowIds.has(row.id);
                  const isExpanded = expandedRowId === row.id;
                  const canFinanceEditRow =
                    tab === 'finance' &&
                    row.normalTs !== null &&
                    (row.normalTs.status === 'Employee Submitted' ||
                      row.normalTs.status === 'Finance Review');
                  const canManagerDecideRow =
                    tab === 'manager' &&
                    row.normalTs !== null &&
                    (row.normalTs.status === 'Finance Verified' ||
                      row.normalTs.status === 'Manager Approval');
                  const canClientDecideRow =
                    tab === 'client' &&
                    row.normalTs !== null &&
                    row.normalTs.status === 'Client Approval';

                  return (
                    <React.Fragment key={row.id}>
                    <tr
                      onClick={() => {
                        setInlineRemarks(
                          tab === 'finance'
                            ? row.normalTs?.financeRemarks ?? row.clientSub?.financeRemarks ?? ''
                            : tab === 'manager'
                              ? row.normalTs?.managerRemarks ?? row.clientSub?.managerRemarks ?? ''
                              : row.normalTs?.clientRemarks ?? '',
                        );
                        setExpandedRowId((prev) => (prev === row.id ? null : row.id));
                      }}
                      className={`group cursor-pointer transition-colors ${
                        isExpanded
                          ? 'bg-blue-50/60'
                          : isChecked
                            ? 'bg-blue-50/40'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <td
                        onClick={(e) => e.stopPropagation()}
                        className={`sticky left-0 z-10 w-10 min-w-[40px] max-w-[40px] px-3 py-2.5 ${
                          isExpanded || isChecked
                            ? 'bg-blue-50'
                            : 'bg-white group-hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectOne(row.id)}
                          aria-label={`Select ${row.employeeName}`}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                        />
                      </td>
                      {showCol('employeeName') && (
                        <td
                          className={`sticky left-[40px] z-10 min-w-[200px] w-[200px] px-3 py-2.5 whitespace-nowrap ${
                            isExpanded || isChecked
                              ? 'bg-blue-50'
                              : 'bg-white group-hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 shrink-0 text-blue-600" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-400 group-hover:text-slate-600" />
                            )}
                            <div>
                              <div className="font-medium text-slate-900">{row.employeeName}</div>
                              <div className="text-[11px] text-slate-500">{row.employeeId}</div>
                            </div>
                          </div>
                        </td>
                      )}
                      {showCol('clientName') && (
                        <td
                          className={`sticky left-[240px] z-10 min-w-[150px] px-3 py-2.5 font-medium text-slate-800 whitespace-nowrap border-r border-slate-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)] ${
                            isExpanded || isChecked
                              ? 'bg-blue-50'
                              : 'bg-white group-hover:bg-slate-50'
                          }`}
                        >
                          {row.clientName}
                        </td>
                      )}
                      {showCol('poNumber') && (
                        <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                          {row.poNumber}
                        </td>
                      )}
                      {showCol('reportingManager') && (
                        <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                          {row.reportingManager}
                        </td>
                      )}
                      {showCol('presentDays') && (
                        <td className="px-3 py-2.5 text-right font-medium text-slate-900 whitespace-nowrap">
                          {row.presentDays}
                        </td>
                      )}
                      {showCol('leaveDays') && (
                        <td className="px-3 py-2.5 text-right text-slate-700 whitespace-nowrap">
                          {row.leaveDays}
                        </td>
                      )}
                      {showCol('absentDays') && (
                        <td className="px-3 py-2.5 text-right text-slate-700 whitespace-nowrap">
                          {row.absentDays}
                        </td>
                      )}
                      {showCol('timesheetFormat') && (
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="inline-flex items-center rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            {row.formatLabel}
                          </span>
                        </td>
                      )}
                      {showCol('timesheetStatus') && (
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {getApprovalColumnStatus(row.status, tab) === 'Submitted' ? (
                            <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-medium text-emerald-700">
                              Submitted
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-medium text-amber-700">
                              Pending
                            </span>
                          )}
                        </td>
                      )}
                      {showCol('billingStatus') && (
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${getBillingBadgeClass(
                              row.billingStatus,
                            )}`}
                          >
                            {row.billingStatus}
                          </span>
                        </td>
                      )}
                      {showCol('action') && (
                        <td
                          onClick={(e) => e.stopPropagation()}
                          className="px-3 py-2.5 text-right whitespace-nowrap"
                        >
                          {row.kind === 'client' && row.clientSub ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedClientSubmissionId(row.clientSub!.id);
                                setFinanceRemarks(row.clientSub!.financeRemarks ?? '');
                                setDecisionRemarks(row.clientSub!.managerRemarks ?? '');
                              }}
                              className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                            >
                              {tab === 'finance' ? 'Review' : 'Review & Decide'}
                            </button>
                          ) : row.normalTs ? (
                            <button
                              type="button"
                              onClick={() => openModal(row.normalTs!)}
                              className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                            >
                              {tab === 'finance'
                                ? 'Review'
                                : tab === 'manager' ||
                                    (tab === 'client' && row.status === 'Client Approval')
                                  ? 'Review & Decide'
                                  : 'View'}
                            </button>
                          ) : null}
                        </td>
                      )}
                    </tr>
                    {isExpanded && (
                      <tr className="bg-slate-50/80">
                        <td
                          colSpan={visibleColumns.length + 1}
                          className="p-0 border-b border-slate-200"
                        >
                          <div className="sticky left-0 w-[calc(100vw-290px)] max-w-full p-3">
                          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="text-sm font-bold text-slate-900">
                                    {row.employeeName} ({row.employeeId})
                                  </h3>
                                  <span
                                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${getTimesheetStatusBadgeClass(
                                      row.status,
                                    )}`}
                                  >
                                    {row.status}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  Client: <strong className="text-slate-700">{row.clientName}</strong>{' '}
                                  · Month:{' '}
                                  <strong className="text-slate-700">
                                    {formatMonthLabel(row.month)}
                                  </strong>{' '}
                                  · PO: {row.poNumber} · Manager: {row.reportingManager}
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-700">
                                  Present: <strong>{row.presentDays}</strong> · Leave:{' '}
                                  <strong>{row.leaveDays}</strong> · Absent:{' '}
                                  <strong>{row.absentDays}</strong>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setExpandedRowId(null)}
                                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50"
                                  aria-label="Collapse timesheet"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {row.normalTs && (
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
                                    Monthly Attendance Calendar
                                    {canFinanceEditRow ? (
                                      <span className="ml-1 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                                        Finance Editable
                                      </span>
                                    ) : (
                                      <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                        Read-Only
                                      </span>
                                    )}
                                  </span>
                                </div>
                                <TimesheetCalendarGrid
                                  month={row.normalTs.month}
                                  entries={row.normalTs.entries}
                                  editable={canFinanceEditRow}
                                  displayMode={tab === 'finance' ? 'finance' : 'approval'}
                                  onChangeEntry={(dateKey, value) => {
                                    if (!row.normalTs || !canFinanceEditRow) return;
                                    correctTimesheetEntry(
                                      row.normalTs.id,
                                      dateKey,
                                      value,
                                      inlineRemarks.trim() || 'Finance review correction',
                                    );
                                  }}
                                />
                              </div>
                            )}

                            {row.kind === 'client' && row.clientSub && (
                              <div className="overflow-x-auto max-h-64 rounded border border-slate-200">
                                <table className="border-collapse text-xs w-full">
                                  <tbody>
                                    {(row.clientSub.gridRows ?? []).slice(0, 20).map((r, rIdx) => (
                                      <tr key={rIdx}>
                                        {r.map((val, cIdx) => (
                                          <td
                                            key={cIdx}
                                            className="border-b border-r border-slate-200 px-2 py-1 whitespace-nowrap text-slate-700"
                                          >
                                            {String(val ?? '')}
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}

                            {(canFinanceEditRow || canManagerDecideRow || canClientDecideRow) && (
                              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                                <input
                                  type="text"
                                  value={inlineRemarks}
                                  onChange={(e) => setInlineRemarks(e.target.value)}
                                  placeholder="Enter remarks (required when returning or rejecting)..."
                                  className="flex-1 min-w-[240px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                                />
                                <div className="flex flex-wrap items-center gap-2">
                                  {canFinanceEditRow && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const res = returnTimesheetToEmployee(
                                            row.normalTs!.id,
                                            inlineRemarks,
                                          );
                                          if (res.success) setExpandedRowId(null);
                                        }}
                                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                                      >
                                        <RotateCcw className="w-3.5 h-3.5" />
                                        Return to Employee
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const res = verifyAndForwardTimesheet(
                                            row.normalTs!.id,
                                            inlineRemarks,
                                          );
                                          if (res.success) setExpandedRowId(null);
                                        }}
                                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                                      >
                                        <ShieldCheck className="w-3.5 h-3.5" />
                                        Verify &amp; Forward to Manager
                                      </button>
                                    </>
                                  )}

                                  {canManagerDecideRow && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const res = reviewTimesheetByManager(
                                            row.normalTs!.id,
                                            'Rejected',
                                            inlineRemarks,
                                          );
                                          if (res.success) setExpandedRowId(null);
                                        }}
                                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                                      >
                                        <XCircle className="w-3.5 h-3.5" />
                                        Reject
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const res = reviewTimesheetByManager(
                                            row.normalTs!.id,
                                            'Approved',
                                            inlineRemarks,
                                          );
                                          if (res.success) setExpandedRowId(null);
                                        }}
                                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        Approve
                                      </button>
                                    </>
                                  )}

                                  {canClientDecideRow && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const res = reviewTimesheetByClient(
                                            row.normalTs!.id,
                                            'Rejected',
                                            inlineRemarks,
                                            row.clientName,
                                          );
                                          if (res.success) setExpandedRowId(null);
                                        }}
                                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                                      >
                                        <XCircle className="w-3.5 h-3.5" />
                                        Client Reject
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const res = reviewTimesheetByClient(
                                            row.normalTs!.id,
                                            'Approved',
                                            inlineRemarks,
                                            row.clientName,
                                          );
                                          if (res.success) setExpandedRowId(null);
                                        }}
                                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        Client Approve
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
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
                displayMode={tab === 'finance' ? 'finance' : 'approval'}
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
