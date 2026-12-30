import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Filter,
  History,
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
  ClientTimesheetTemplate,
  MasterEmployee,
  PurchaseOrder,
  TimesheetStatus,
} from '../types/hrms';
import { formatDateTime, getFullName } from '../utils/formatters';
import {
  formatMonthLabel,
  getTimesheetStatusBadgeClass,
  summarizeTimesheetEntries,
} from '../utils/timesheetUtils';
import { TimesheetCalendarGrid } from '../components/timesheets/TimesheetCalendarGrid';
import { exportWorkbookToXlsx } from '../utils/xlsxExport';
import { exportToCsv } from '../utils/csvExport';
import {
  exportClientTimesheetsSelectionOrBulk,
  type ClientTimesheetExportItem,
} from '../utils/clientTimesheetExport';
import { evaluateExcelSumFormula } from '../utils/excelFormulaEval';
import { Pagination } from '../components/ui/Pagination';
import { ColumnSelector, type ColumnOption } from '../components/ui/ColumnSelector';

type FormatFilterOption = 'All' | 'Normal' | 'Client' | 'Both';

const TIMESHEET_COLUMNS: ColumnOption[] = [
  { key: 'employeeName', label: 'Employee Name', required: true },
  { key: 'clientName', label: 'Client Name', required: true },
  { key: 'poNumber', label: 'PO Number' },
  { key: 'reportingManager', label: 'Reporting Manager' },
  { key: 'presentDays', label: 'Present Days' },
  { key: 'leaveDays', label: 'Leave Days' },
  { key: 'absentDays', label: 'Absent Days' },
  { key: 'timesheetFormat', label: 'Timesheet Format' },
  { key: 'timesheetStatus', label: 'Timesheet Status' },
  { key: 'billingStatus', label: 'Billing Status' },
];

const TIMESHEET_STATUS_FILTERS = ['All', 'Submitted', 'Not Submitted'] as const;

function getSubmissionDisplayStatus(
  status: TimesheetStatus | null,
): 'Submitted' | 'Not Submitted' {
  return status && status !== 'Draft' ? 'Submitted' : 'Not Submitted';
}

const BILLING_STATUS_FILTERS: ('All' | BillingStatus)[] = [
  'All',
  'Pending',
  'Ready for Billing',
  'Billed',
];

interface EmployeePOAllocation {
  clientId: string;
  clientName: string;
  poNumber: string;
  reportingManager: string;
}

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
  status: TimesheetStatus | null,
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

export const TimesheetsPage: React.FC = () => {
  const {
    state,
    pushToast,
    correctTimesheetEntry,
    returnTimesheetToEmployee,
    reviewTimesheetByManager,
    reviewClientTimesheetFinance,
    reviewClientTimesheetManager,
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
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [visibleColumns, setVisibleColumns] = useState<string[]>(
    TIMESHEET_COLUMNS.map((c) => c.key),
  );
  const toggleColumn = (key: string) => {
    setVisibleColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };
  const showCol = (key: string) => visibleColumns.includes(key);

  // Filters popover state
  const [filterOpen, setFilterOpen] = useState(false);
  const filterBtnRef = useRef<HTMLButtonElement | null>(null);
  const [filterPos, setFilterPos] = useState<{ top: number; right: number; maxHeight: number }>({
    top: 160,
    right: 24,
    maxHeight: 480,
  });

  const [appliedEmployeeId, setAppliedEmployeeId] = useState<string>('All');
  const [appliedClient, setAppliedClient] = useState<string>('All');
  const [appliedDepartment, setAppliedDepartment] = useState<string>('All');
  const [appliedManager, setAppliedManager] = useState<string>('All');
  const [appliedFormat, setAppliedFormat] = useState<FormatFilterOption>('All');
  const [appliedStatus, setAppliedStatus] = useState<string>('All');
  const [appliedBillingStatus, setAppliedBillingStatus] = useState<'All' | BillingStatus>('All');

  const [pendingMonth, setPendingMonth] = useState('2026-12');
  const [pendingEmployeeId, setPendingEmployeeId] = useState<string>('All');
  const [pendingClient, setPendingClient] = useState<string>('All');
  const [pendingDepartment, setPendingDepartment] = useState<string>('All');
  const [pendingManager, setPendingManager] = useState<string>('All');
  const [pendingFormat, setPendingFormat] = useState<FormatFilterOption>('All');
  const [pendingStatus, setPendingStatus] = useState<string>('All');
  const [pendingBillingStatus, setPendingBillingStatus] = useState<'All' | BillingStatus>('All');

  // View / Finance & Manager Review modal + Approval History modal
  const [viewingEmpId, setViewingEmpId] = useState<string | null>(null);
  const [historyEmpId, setHistoryEmpId] = useState<string | null>(null);
  const [reviewRemarks, setReviewRemarks] = useState('');

  // CSV Export Dropdown state
  const [csvMenuOpen, setCsvMenuOpen] = useState(false);
  const csvBtnRef = useRef<HTMLButtonElement | null>(null);
  const [csvMenuPos, setCsvMenuPos] = useState<{ top: number; right: number }>({
    top: 160,
    right: 24,
  });

  const monthTimesheets = useMemo(
    () => state.timesheets.filter((t) => t.month === selectedMonth),
    [state.timesheets, selectedMonth],
  );

  const monthClientSubmissions = useMemo(
    () => state.clientTimesheetSubmissions.filter((s) => s.month === selectedMonth),
    [state.clientTimesheetSubmissions, selectedMonth],
  );

  const employees = useMemo(() => {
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
    return Array.from(byId.values()).sort((a, b) => a.employeeId.localeCompare(b.employeeId));
  }, [state.masterEmployees, monthTimesheets]);

  const clientOptions = useMemo(
    () => Array.from(new Set(state.clients.map((c) => c.clientName).filter(Boolean))).sort(),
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
    return Array.from(set).sort();
  }, [state.masterEmployees]);

  const activeFilterCount =
    (appliedEmployeeId !== 'All' ? 1 : 0) +
    (appliedClient !== 'All' ? 1 : 0) +
    (appliedDepartment !== 'All' ? 1 : 0) +
    (appliedManager !== 'All' ? 1 : 0) +
    (appliedFormat !== 'All' ? 1 : 0) +
    (appliedStatus !== 'All' ? 1 : 0) +
    (appliedBillingStatus !== 'All' ? 1 : 0);

  const getEmployeeRowData = (emp: MasterEmployee) => {
    const allAllocs =
      employeeAllocationMap.get(emp.id) ?? employeeAllocationMap.get(emp.employeeId) ?? [];

    const findTemplateForAlloc = (a: EmployeePOAllocation): ClientTimesheetTemplate | null => {
      const c = clientLookup.get(a.clientId) ?? clientLookup.get(a.clientName.toLowerCase());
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
    const template = alloc ? findTemplateForAlloc(alloc) : null;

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

    const primaryStatus: TimesheetStatus | null =
      formatCategory === 'Client'
        ? clientSub?.status ?? normalTs?.status ?? null
        : normalTs?.status ?? clientSub?.status ?? null;

    const billingStatus = resolveBillingStatus(
      primaryStatus,
      normalTs?.billingStatus ?? clientSub?.billingStatus,
    );

    let presentDays = 0;
    let leaveDays = 0;
    let absentDays = 0;
    if (normalTs) {
      const sum = summarizeTimesheetEntries(normalTs.entries, normalTs.month);
      presentDays = sum.hours8;
      leaveDays = sum.sl + sum.al;
      absentDays = sum.onl;
    }

    const reportingManager =
      normalTs?.reportingManager ||
      clientSub?.reportingManager ||
      emp.reportingManager ||
      alloc?.reportingManager ||
      '—';

    return {
      emp,
      alloc,
      client,
      template,
      formatCategory,
      formatLabel,
      normalTs,
      clientSub,
      primaryStatus,
      billingStatus,
      presentDays,
      leaveDays,
      absentDays,
      reportingManager,
    };
  };

  const rows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees
      .map((emp) => getEmployeeRowData(emp))
      .filter((row) => {
        const fullName = getFullName(row.emp);
        if (q) {
          const hit =
            row.emp.employeeId.toLowerCase().includes(q) ||
            fullName.toLowerCase().includes(q) ||
            (row.alloc?.clientName.toLowerCase().includes(q) ?? false) ||
            (row.alloc?.poNumber.toLowerCase().includes(q) ?? false) ||
            row.reportingManager.toLowerCase().includes(q);
          if (!hit) return false;
        }
        if (appliedEmployeeId !== 'All' && row.emp.id !== appliedEmployeeId) return false;
        if (appliedClient !== 'All' && row.alloc?.clientName !== appliedClient) return false;
        if (appliedDepartment !== 'All' && row.emp.department !== appliedDepartment) return false;
        if (appliedManager !== 'All' && row.reportingManager !== appliedManager) return false;
        if (appliedFormat !== 'All' && row.formatCategory !== appliedFormat) return false;
        if (appliedStatus !== 'All') {
          if (getSubmissionDisplayStatus(row.primaryStatus) !== appliedStatus) return false;
        }
        if (appliedBillingStatus !== 'All' && row.billingStatus !== appliedBillingStatus) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ca = (a.alloc?.clientName ?? 'In-house').toLowerCase();
        const cb = (b.alloc?.clientName ?? 'In-house').toLowerCase();
        if (ca !== cb) return ca.localeCompare(cb);
        return getFullName(a.emp).localeCompare(getFullName(b.emp));
      });
  }, [
    employees,
    searchQuery,
    appliedEmployeeId,
    appliedClient,
    appliedDepartment,
    appliedManager,
    appliedFormat,
    appliedStatus,
    appliedBillingStatus,
    monthTimesheets,
    monthClientSubmissions,
    clientLookup,
    state.clientTemplates,
    employeeAllocationMap,
    selectedMonth,
  ]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return rows.slice(start, start + pageSize);
  }, [rows, safePage, pageSize]);

  const allVisibleSelected =
    paginatedRows.length > 0 &&
    paginatedRows.every((r) => selectedEmployeeIds.has(r.emp.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedEmployeeIds((prev) => {
        const next = new Set(prev);
        for (const r of paginatedRows) next.delete(r.emp.id);
        return next;
      });
    } else {
      setSelectedEmployeeIds((prev) => {
        const next = new Set(prev);
        for (const r of paginatedRows) next.add(r.emp.id);
        return next;
      });
    }
  };

  const toggleSelectOne = (empId: string) => {
    setSelectedEmployeeIds((prev) => {
      const next = new Set(prev);
      if (next.has(empId)) next.delete(empId);
      else next.add(empId);
      return next;
    });
  };

  const handleToggleFilter = () => {
    if (!filterOpen) {
      if (filterBtnRef.current) {
        const rect = filterBtnRef.current.getBoundingClientRect();
        const top = rect.bottom + 8;
        const right = Math.max(12, window.innerWidth - rect.right);
        const maxHeight = Math.max(260, window.innerHeight - top - 16);
        setFilterPos({ top, right, maxHeight });
      }
      setPendingMonth(selectedMonth);
      setPendingEmployeeId(appliedEmployeeId);
      setPendingClient(appliedClient);
      setPendingDepartment(appliedDepartment);
      setPendingManager(appliedManager);
      setPendingFormat(appliedFormat);
      setPendingStatus(appliedStatus);
      setPendingBillingStatus(appliedBillingStatus);
    }
    setFilterOpen((prev) => !prev);
  };

  const handleApplyFilters = () => {
    setSelectedMonth(pendingMonth);
    setAppliedEmployeeId(pendingEmployeeId);
    setAppliedClient(pendingClient);
    setAppliedDepartment(pendingDepartment);
    setAppliedManager(pendingManager);
    setAppliedFormat(pendingFormat);
    setAppliedStatus(pendingStatus);
    setAppliedBillingStatus(pendingBillingStatus);
    setPage(1);
    setFilterOpen(false);
  };

  const handleClearFilters = () => {
    setPendingEmployeeId('All');
    setPendingClient('All');
    setPendingDepartment('All');
    setPendingManager('All');
    setPendingFormat('All');
    setPendingStatus('All');
    setPendingBillingStatus('All');
    setAppliedEmployeeId('All');
    setAppliedClient('All');
    setAppliedDepartment('All');
    setAppliedManager('All');
    setAppliedFormat('All');
    setAppliedStatus('All');
    setAppliedBillingStatus('All');
    setPage(1);
    setFilterOpen(false);
  };

  const getExportTargetRows = () => {
    const selected = rows.filter((r) => selectedEmployeeIds.has(r.emp.id));
    return selected.length > 0 ? selected : rows;
  };

  const handleExportThisListCsv = () => {
    setCsvMenuOpen(false);
    if (rows.length === 0) {
      pushToast('error', 'No employee records match the current filters.');
      return;
    }
    const targetRows = getExportTargetRows();
    exportToCsv(
      `Timesheets_List_${selectedMonth}.csv`,
      [
        { key: 'empId', label: 'Employee ID', getValue: (r) => r.emp.employeeId },
        { key: 'empName', label: 'Employee Name', getValue: (r) => getFullName(r.emp) },
        {
          key: 'client',
          label: 'Client Name',
          getValue: (r) => r.alloc?.clientName || 'In-house',
        },
        { key: 'po', label: 'PO Number', getValue: (r) => r.alloc?.poNumber || '—' },
        { key: 'manager', label: 'Reporting Manager', getValue: (r) => r.reportingManager },
        { key: 'present', label: 'Present Days', getValue: (r) => r.presentDays },
        { key: 'leave', label: 'Leave Days', getValue: (r) => r.leaveDays },
        { key: 'absent', label: 'Absent Days', getValue: (r) => r.absentDays },
        { key: 'format', label: 'Timesheet Format', getValue: (r) => r.formatLabel },
        {
          key: 'status',
          label: 'Timesheet Status',
          getValue: (r) => getSubmissionDisplayStatus(r.primaryStatus),
        },
        { key: 'billing', label: 'Billing Status', getValue: (r) => r.billingStatus },
      ],
      targetRows,
    );
    pushToast('success', `Exported ${targetRows.length} record(s) to CSV`);
  };

  const handleExportClientTimesheetExcel = async () => {
    setCsvMenuOpen(false);
    const toExportItem = (r: ReturnType<typeof getEmployeeRowData>): ClientTimesheetExportItem => ({
      employeeId: r.emp.employeeId,
      employeeName: getFullName(r.emp),
      clientName: r.alloc?.clientName || 'In-house',
      month: selectedMonth,
      presentDays: r.presentDays,
      leaveDays: r.leaveDays,
      absentDays: r.absentDays,
      reportingManager: r.reportingManager,
      template: r.template,
      normalTs: r.normalTs,
      clientSub: r.clientSub,
    });

    const selectedItems = rows
      .filter((r) => selectedEmployeeIds.has(r.emp.id))
      .map(toExportItem);
    const filteredItems = rows.map(toExportItem);

    const res = await exportClientTimesheetsSelectionOrBulk({
      selectedItems,
      filteredItems,
      appliedClient,
      monthLabel: formatMonthLabel(selectedMonth),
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
      pushToast('error', 'No employee records available to export.');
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
      r.emp.employeeId,
      getFullName(r.emp),
      r.emp.department,
      r.alloc?.clientName || 'In-house',
      formatMonthLabel(selectedMonth),
      r.presentDays,
      r.leaveDays,
      r.absentDays,
      r.presentDays + r.leaveDays + r.absentDays,
    ]);
    const fileName = `Attendance_Summary_${selectedMonth}.xlsx`;
    exportWorkbookToXlsx(fileName, [{ name: 'Attendance', rows: [headers, ...dataRows] }]);
    pushToast('success', `Exported Attendance summary to ${fileName}`);
  };

  const handleExportBillableDaysExcel = () => {
    setCsvMenuOpen(false);
    const targetRows = getExportTargetRows();
    if (targetRows.length === 0) {
      pushToast('error', 'No employee records available to export.');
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
      r.alloc?.clientName || 'In-house',
      r.emp.employeeId,
      getFullName(r.emp),
      r.reportingManager,
      formatMonthLabel(selectedMonth),
      r.presentDays,
      r.primaryStatus ?? 'Not Generated',
      r.billingStatus,
    ]);
    const fileName = `Billable_Days_${selectedMonth}.xlsx`;
    exportWorkbookToXlsx(fileName, [{ name: 'Billable Days', rows: [headers, ...dataRows] }]);
    pushToast('success', `Exported Billable Days to ${fileName}`);
  };

  const handleExportPayableDaysExcel = () => {
    setCsvMenuOpen(false);
    const targetRows = getExportTargetRows();
    if (targetRows.length === 0) {
      pushToast('error', 'No employee records available to export.');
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
      r.emp.employeeId,
      getFullName(r.emp),
      r.emp.department,
      r.alloc?.clientName || 'In-house',
      formatMonthLabel(selectedMonth),
      r.presentDays,
      r.leaveDays,
      r.absentDays,
      r.presentDays + r.leaveDays,
    ]);
    const fileName = `Payable_Days_${selectedMonth}.xlsx`;
    exportWorkbookToXlsx(fileName, [{ name: 'Payable Days', rows: [headers, ...dataRows] }]);
    pushToast('success', `Exported Payable Days to ${fileName}`);
  };

  const handleDownloadClientFormatSingle = (row: ReturnType<typeof getEmployeeRowData>) => {
    if (!row.template) {
      pushToast(
        'info',
        `No client Excel template uploaded for ${row.alloc?.clientName ?? 'this client'}.`,
      );
      return;
    }
    const sheets = row.template.sheets.map((s) => ({
      name: s.name,
      rows: s.rawRows && s.rawRows.length > 0 ? s.rawRows : [s.headers, ...s.sampleRows],
    }));
    const fileName = `${(row.alloc?.clientName || 'Client').replace(/\s+/g, '_')}_${row.emp.employeeId}_${selectedMonth}.xlsx`;
    exportWorkbookToXlsx(fileName, sheets);
    pushToast('success', `Downloaded ${fileName}`);
  };

  const historyRow = useMemo(
    () => (historyEmpId ? rows.find((r) => r.emp.id === historyEmpId) ?? null : null),
    [rows, historyEmpId],
  );

  return (
    <div className="space-y-3">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-slate-900">Timesheets</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Consolidated monthly attendance, Finance verification, Manager approval, and billing readiness.
        </p>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search ID, name, client, PO #..."
            className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
        <input
          type="month"
          value={selectedMonth}
          onChange={(e) => {
            setSelectedMonth(e.target.value);
            setPage(1);
          }}
          aria-label="Select month"
          className="h-10 rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
        />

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
                      {employees.map((e) => (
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
          columns={TIMESHEET_COLUMNS}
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

      {/* Consolidated Employee-Wise Table */}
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
                    aria-label="Select all visible employees"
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
                  <th className="px-3 py-2.5 whitespace-nowrap">Timesheet Status</th>
                )}
                {showCol('billingStatus') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Billing Status</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleColumns.length + 1}
                    className="px-3 py-10 text-center text-slate-500"
                  >
                    No employee timesheet records match the selected filters.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row) => {
                  const fullName = getFullName(row.emp);
                  const isChecked = selectedEmployeeIds.has(row.emp.id);
                  const isExpanded = viewingEmpId === row.emp.id;
                  const canFinanceEditNormal =
                    row.normalTs !== null &&
                    (row.normalTs.status === 'Employee Submitted' ||
                      row.normalTs.status === 'Finance Review');
                  const isManagerStageNormal =
                    row.normalTs !== null &&
                    (row.normalTs.status === 'Finance Verified' ||
                      row.normalTs.status === 'Manager Approval');

                  return (
                    <React.Fragment key={row.emp.id}>
                    <tr
                      onClick={() => {
                        setReviewRemarks('');
                        setViewingEmpId((prev) => (prev === row.emp.id ? null : row.emp.id));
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
                          onChange={() => toggleSelectOne(row.emp.id)}
                          aria-label={`Select ${fullName}`}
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
                              <div className="font-medium text-slate-900">{fullName}</div>
                              <div className="text-[11px] text-slate-500">{row.emp.employeeId}</div>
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
                          {row.alloc?.clientName ?? (
                            <span className="text-slate-600">In-house</span>
                          )}
                        </td>
                      )}
                      {showCol('poNumber') && (
                        <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                          {row.alloc?.poNumber ?? '—'}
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
                          {getSubmissionDisplayStatus(row.primaryStatus) === 'Submitted' ? (
                            <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-medium text-emerald-700">
                              Submitted
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[10px] font-medium text-slate-600">
                              Not Submitted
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
                    </tr>
                    {isExpanded && (
                      <tr className="bg-slate-50/80">
                        <td
                          colSpan={visibleColumns.length + 1}
                          className="p-0 border-b border-slate-200"
                        >
                          <div className="sticky left-0 w-[calc(100vw-290px)] max-w-full p-3">
                          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-4">
                            {/* Expanded Timesheet Header */}
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="text-sm font-bold text-slate-900">
                                    {fullName} ({row.emp.employeeId})
                                  </h3>
                                  {row.primaryStatus ? (
                                    <span
                                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${getTimesheetStatusBadgeClass(
                                        row.primaryStatus,
                                      )}`}
                                    >
                                      {row.primaryStatus}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                                      Not Generated
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  Client:{' '}
                                  <strong className="text-slate-700">
                                    {row.alloc?.clientName ?? 'In-house'}
                                  </strong>{' '}
                                  · Month:{' '}
                                  <strong className="text-slate-700">
                                    {formatMonthLabel(selectedMonth)}
                                  </strong>{' '}
                                  · PO: {row.alloc?.poNumber ?? '—'} · Manager:{' '}
                                  {row.reportingManager} · Format: {row.formatLabel}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-700">
                                  Present: <strong>{row.presentDays}</strong> · Leave:{' '}
                                  <strong>{row.leaveDays}</strong> · Absent:{' '}
                                  <strong>{row.absentDays}</strong>
                                </div>
                                {row.normalTs && row.normalTs.auditHistory.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setHistoryEmpId(row.emp.id)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                  >
                                    <History className="w-3.5 h-3.5 text-slate-500" />
                                    History ({row.normalTs.auditHistory.length})
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setViewingEmpId(null)}
                                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50"
                                  aria-label="Collapse timesheet"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Normal Format Calendar */}
                            {row.normalTs ? (
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
                                    Monthly Attendance Calendar
                                    {canFinanceEditNormal && (
                                      <span className="ml-1 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                                        Finance Editable
                                      </span>
                                    )}
                                    {isManagerStageNormal && (
                                      <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                        Read-Only
                                      </span>
                                    )}
                                  </span>
                                </div>
                                <TimesheetCalendarGrid
                                  month={row.normalTs.month}
                                  entries={row.normalTs.entries}
                                  editable={canFinanceEditNormal}
                                  displayMode={
                                    row.normalTs.status === 'Manager Approval' ||
                                    row.normalTs.status === 'Client Approval' ||
                                    row.normalTs.status === 'Approved' ||
                                    row.normalTs.status === 'Rejected'
                                      ? 'approval'
                                      : 'employee'
                                  }
                                  onChangeEntry={(dateKey, value) => {
                                    if (!row.normalTs || !canFinanceEditNormal) return;
                                    correctTimesheetEntry(
                                      row.normalTs.id,
                                      dateKey,
                                      value,
                                      reviewRemarks.trim() || 'Finance review correction',
                                    );
                                  }}
                                />
                              </div>
                            ) : !row.template ? (
                              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                                No submitted timesheet record exists for {fullName} in{' '}
                                {formatMonthLabel(selectedMonth)}.
                              </div>
                            ) : null}

                            {/* Client Format Excel Template */}
                            {row.template && (
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                                    Client Format: {row.template.templateName} (v
                                    {row.template.version})
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadClientFormatSingle(row)}
                                    className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                  >
                                    <Download className="w-3 h-3" />
                                    Download Client Format
                                  </button>
                                </div>
                                {(() => {
                                  const sheet = row.template.sheets[0];
                                  const grid =
                                    row.clientSub?.gridRows ??
                                    sheet?.rawRows ??
                                    (sheet ? [sheet.headers, ...sheet.sampleRows] : []);
                                  const maxCols = Math.max(
                                    sheet?.headers.length ?? 0,
                                    ...grid.map((r) => r.length),
                                    1,
                                  );
                                  const formulas = sheet?.formulas ?? {};
                                  return (
                                    <div className="overflow-x-auto max-h-64 rounded border border-slate-200">
                                      <table className="border-collapse text-xs">
                                        <tbody>
                                          {grid.slice(0, 20).map((r, rIdx) => (
                                            <tr key={rIdx}>
                                              {Array.from({ length: maxCols }).map((_, cIdx) => {
                                                const ref = `${toExcelColLetter(cIdx)}${rIdx + 1}`;
                                                const f = formulas[ref];
                                                const ev = f
                                                  ? evaluateExcelSumFormula(f, grid, formulas)
                                                  : null;
                                                const val = ev !== null ? ev : r[cIdx] ?? '';
                                                return (
                                                  <td
                                                    key={cIdx}
                                                    className="border-b border-r border-slate-200 px-2 py-1 whitespace-nowrap text-slate-700"
                                                  >
                                                    {String(val)}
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
                            )}

                            {/* Finance / Manager Remarks & Actions */}
                            {((row.normalTs &&
                              (row.normalTs.status === 'Employee Submitted' ||
                                row.normalTs.status === 'Finance Review' ||
                                row.normalTs.status === 'Finance Verified' ||
                                row.normalTs.status === 'Manager Approval')) ||
                              (row.clientSub &&
                                (row.clientSub.status === 'Employee Submitted' ||
                                  row.clientSub.status === 'Finance Review' ||
                                  row.clientSub.status === 'Finance Verified' ||
                                  row.clientSub.status === 'Manager Approval'))) && (
                              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                                <input
                                  type="text"
                                  value={reviewRemarks}
                                  onChange={(e) => setReviewRemarks(e.target.value)}
                                  placeholder="Enter correction, return, or rejection remarks..."
                                  className="flex-1 min-w-[240px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                                />
                                <div className="flex flex-wrap items-center gap-2">
                                  {row.normalTs && canFinanceEditNormal && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const res = returnTimesheetToEmployee(
                                          row.normalTs!.id,
                                          reviewRemarks,
                                        );
                                        if (res.success) setViewingEmpId(null);
                                      }}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      Return for Clarification
                                    </button>
                                  )}

                                  {row.clientSub &&
                                    (row.clientSub.status === 'Employee Submitted' ||
                                      row.clientSub.status === 'Finance Review') && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const res = reviewClientTimesheetFinance(
                                              row.clientSub!.id,
                                              'Return',
                                              reviewRemarks,
                                            );
                                            if (res.success) setViewingEmpId(null);
                                          }}
                                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                                        >
                                          <RotateCcw className="w-3.5 h-3.5" />
                                          Return Client Sheet
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const res = reviewClientTimesheetFinance(
                                              row.clientSub!.id,
                                              'Verify',
                                              reviewRemarks,
                                            );
                                            if (res.success) setViewingEmpId(null);
                                          }}
                                          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                                        >
                                          <ShieldCheck className="w-3.5 h-3.5" />
                                          Verify &amp; Forward Client Sheet
                                        </button>
                                      </>
                                    )}

                                  {row.normalTs && isManagerStageNormal && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const res = reviewTimesheetByManager(
                                            row.normalTs!.id,
                                            'Rejected',
                                            reviewRemarks,
                                          );
                                          if (res.success) setViewingEmpId(null);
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
                                            reviewRemarks,
                                          );
                                          if (res.success) setViewingEmpId(null);
                                        }}
                                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        Approve
                                      </button>
                                    </>
                                  )}

                                  {row.clientSub &&
                                    (row.clientSub.status === 'Finance Verified' ||
                                      row.clientSub.status === 'Manager Approval') && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const res = reviewClientTimesheetManager(
                                              row.clientSub!.id,
                                              'Rejected',
                                              reviewRemarks,
                                            );
                                            if (res.success) setViewingEmpId(null);
                                          }}
                                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                                        >
                                          <XCircle className="w-3.5 h-3.5" />
                                          Reject Client Sheet
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const res = reviewClientTimesheetManager(
                                              row.clientSub!.id,
                                              'Approved',
                                              reviewRemarks,
                                            );
                                            if (res.success) setViewingEmpId(null);
                                          }}
                                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                                        >
                                          <CheckCircle2 className="w-3.5 h-3.5" />
                                          Approve Client Sheet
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

        <Pagination
          currentPage={safePage}
          pageSize={pageSize}
          totalItems={rows.length}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </div>

      {/* Approval & Correction History Modal */}
      {historyRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setHistoryEmpId(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-2xl max-h-[85vh] flex flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Approval &amp; Correction History — {getFullName(historyRow.emp)} (
                  {historyRow.emp.employeeId})
                </h2>
                <p className="text-[11px] text-slate-500">
                  {formatMonthLabel(selectedMonth)} · {historyRow.alloc?.clientName ?? 'In-house'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryEmpId(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-2">
              {!historyRow.normalTs || historyRow.normalTs.auditHistory.length === 0 ? (
                <div className="text-xs text-slate-500">
                  No approval or correction history recorded yet.
                </div>
              ) : (
                [...historyRow.normalTs.auditHistory].reverse().map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900">{item.action}</span>
                      {item.dateKey && (
                        <span className="ml-1.5 text-slate-700">
                          ({item.dateKey}: {item.oldValue || '—'} → {item.newValue || '—'})
                        </span>
                      )}
                      <span className="ml-1.5 text-slate-500">by {item.modifiedBy}</span>
                      {item.reason && (
                        <span className="ml-1.5 text-slate-600">— {item.reason}</span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {formatDateTime(item.modifiedAt)}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="flex justify-end border-t border-slate-200 px-5 py-3">
              <button
                type="button"
                onClick={() => setHistoryEmpId(null)}
                className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
