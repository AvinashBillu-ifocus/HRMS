import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Filter,
  Receipt,
  Save,
  Search,
  X,
} from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import type { BillingStatus, PurchaseOrder, TimesheetStatus } from '../types/hrms';
import {
  formatMonthLabel,
  getMonthWorkingDates,
  summarizeTimesheetEntries,
} from '../utils/timesheetUtils';
import { exportToCsv } from '../utils/csvExport';
import { ColumnSelector, type ColumnOption } from '../components/ui/ColumnSelector';
import { Pagination } from '../components/ui/Pagination';
import { loadGeneratedInvoices, upsertGeneratedInvoices } from '../services/billingStore';
import { generateBillingInvoicePdf } from '../services/pdfService';

interface BillingRow {
  id: string;
  employeeId: string;
  employeeName: string;
  clientName: string;
  poNumber: string;
  month: string;
  billingPeriod: string;
  workingDays: number;
  daysWorking: number;
  billRate: string;
  billingRateDisplay: string;
  billingAmount: number | null;
  timesheetStatus: TimesheetStatus;
  billingStatus: BillingStatus;
  updatedAt: string;
}

interface BillingDetailDraft {
  partyClientName: string;
  invoiceNumber: string;
  salesNumber: string;
  referenceNumber: string;
  date: string;
  poNumber: string;
  employeeNameAndId: string;
  serviceRender: string;
  remark: string;
  workingDays: string;
  daysWorked: string;
  billingRate: string;
  billingAmount: string;
  gst: string;
  invoiceAmount: string;
  eInvoiceDetails: string;
  tdsNote: string;
  narration: string;
}

interface BillingFilters {
  client: string;
  poNumber: string;
  billingPeriod: string;
  workingDays: string;
  daysWorking: string;
}

const DEFAULT_FILTERS: BillingFilters = {
  client: 'All',
  poNumber: 'All',
  billingPeriod: 'All',
  workingDays: 'All',
  daysWorking: 'All',
};

const BILLING_COLUMNS: ColumnOption[] = [
  { key: 'employeeId', label: 'Emp ID', required: true },
  { key: 'employeeName', label: 'Emp Name', required: true },
  { key: 'clientName', label: 'Client', required: true },
  { key: 'poNumber', label: 'PO/SOW Number' },
  { key: 'billingPeriod', label: 'Remarks (Billing Period)' },
  { key: 'workingDays', label: 'Working Days' },
  { key: 'daysWorking', label: 'Days Working' },
  { key: 'billRate', label: 'Billing Rate' },
  { key: 'billingAmount', label: 'Billing Amount' },
  { key: 'status', label: 'Status', required: true },
];

const BILLING_DETAILS_STORAGE_KEY = 'ifocus_billing_details_v1';

function resolveBillingStatus(status: TimesheetStatus, explicit?: BillingStatus): BillingStatus {
  if (explicit === 'Billed') return 'Billed';
  if (status === 'Approved' || status === 'Client Approval') return 'Ready for Billing';
  return 'Pending';
}

function getBillingBadgeClass(status: BillingStatus): string {
  if (status === 'Billed') return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (status === 'Ready for Billing') return 'border-blue-200 bg-blue-50 text-blue-700';
  return 'border-slate-200 bg-slate-100 text-slate-600';
}

function getBillingStatusLabel(status: BillingStatus): string {
  return status === 'Billed' ? 'Generated' : status;
}

function buildAllocationLookup(purchaseOrders: PurchaseOrder[]) {
  const map = new Map<string, { clientName: string; poNumber: string; billRate: string }>();
  for (const po of purchaseOrders) {
    for (const alloc of po.allocations) {
      const info = {
        clientName: po.clientName || 'In-house',
        poNumber: po.poNumber || po.poId || '—',
        billRate: alloc.billRate || '—',
      };
      if (alloc.employeeRecordId) map.set(alloc.employeeRecordId, info);
      if (alloc.employeeId) map.set(alloc.employeeId, info);
    }
  }
  return map;
}

function parseNumericRate(billRate: string): number | null {
  if (!billRate || billRate === '—') return null;
  const numericMatch = billRate.replace(/,/g, '').match(/\d+(\.\d+)?/);
  if (!numericMatch) return null;
  const rate = Number(numericMatch[0]);
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

function formatBillingRateDisplay(billRate: string): string {
  const rate = parseNumericRate(billRate);
  if (rate === null) return '—';
  return `₹${Math.round(rate).toLocaleString('en-IN')}`;
}

function calculateBillingAmount(
  billRate: string,
  workingDays: number,
  daysWorking: number,
): number | null {
  const rate = parseNumericRate(billRate);
  if (rate === null) return null;

  const lower = billRate.toLowerCase();
  if (lower.includes('day')) {
    return Math.round(rate * daysWorking);
  }
  if (lower.includes('hour') || lower.includes('/hr')) {
    return Math.round(rate * daysWorking * 8);
  }
  if (workingDays <= 0) return Math.round(rate);
  return Math.round((rate * daysWorking) / workingDays);
}

function formatINR(amount: number | null): string {
  if (amount === null) return '—';
  return `₹${amount.toLocaleString('en-IN')}`;
}

function buildDefaultDetailDraft(row: BillingRow, index: number): BillingDetailDraft {
  const baseAmount = row.billingAmount ?? 0;
  const gstAmount = Math.round(baseAmount * 0.18);
  const totalWithGst = baseAmount > 0 ? baseAmount + gstAmount : 0;
  return {
    partyClientName: row.clientName,
    invoiceNumber: `INV-2026-${String(101 + index).padStart(3, '0')}`,
    salesNumber: `SO-2026-${String(201 + index).padStart(3, '0')}`,
    referenceNumber: `REF-${row.month.replace('-', '')}-${String(index + 1).padStart(2, '0')}`,
    date: new Date().toISOString().slice(0, 10),
    poNumber: row.poNumber,
    employeeNameAndId: `${row.employeeName} (${row.employeeId})`,
    serviceRender: 'IT Consulting & Software Services',
    remark: row.billingPeriod,
    workingDays: String(row.workingDays),
    daysWorked: String(row.daysWorking),
    billingRate: row.billingRateDisplay,
    billingAmount: formatINR(row.billingAmount),
    gst: '18%',
    invoiceAmount: totalWithGst > 0 ? formatINR(totalWithGst) : '₹0',
    eInvoiceDetails: '',
    tdsNote: 'TDS @ 10% u/s 194J applicable',
    narration: `Being consultancy charges for ${row.employeeName} (${row.billingPeriod})`,
  };
}

function loadSavedDetails(): Record<string, BillingDetailDraft> {
  try {
    const raw = localStorage.getItem(BILLING_DETAILS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, BillingDetailDraft>) : {};
  } catch {
    return {};
  }
}

export const BillingPage: React.FC = () => {
  const { state, pushToast } = useHRMS();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | BillingStatus>('All');
  const [filters, setFilters] = useState<BillingFilters>(DEFAULT_FILTERS);
  const [draftFilters, setDraftFilters] = useState<BillingFilters>(DEFAULT_FILTERS);
  const [filterSearch, setFilterSearch] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);
  const [visibleColumns, setVisibleColumns] = useState<string[]>(
    BILLING_COLUMNS.map((c) => c.key),
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [detailsMap, setDetailsMap] = useState<Record<string, BillingDetailDraft>>(loadSavedDetails);
  const [billedIds, setBilledIds] = useState<Set<string>>(
    () => new Set(loadGeneratedInvoices().map((inv) => inv.id)),
  );

  useEffect(() => {
    if (!filterOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [filterOpen]);

  const toggleColumn = (key: string) => {
    setVisibleColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };
  const showCol = (key: string) => visibleColumns.includes(key);

  const allocationMap = useMemo(
    () => buildAllocationLookup(state.purchaseOrders),
    [state.purchaseOrders],
  );

  const rows = useMemo<BillingRow[]>(() => {
    const normalRows: BillingRow[] = state.timesheets
      .filter((ts) => ts.status === 'Approved')
      .map((ts) => {
      const alloc = allocationMap.get(ts.employeeRecordId) || allocationMap.get(ts.employeeId);
      const summary = summarizeTimesheetEntries(ts.entries, ts.month);
      const baseStatus = resolveBillingStatus(ts.status, ts.billingStatus);
      const billRate = alloc?.billRate || '—';
      const workingDays = summary.totalWorkingDays;
      const daysWorking = summary.hours8;
      return {
        id: `normal-${ts.id}`,
        employeeId: ts.employeeId,
        employeeName: ts.employeeName,
        clientName: alloc?.clientName || 'In-house',
        poNumber: alloc?.poNumber || '—',
        month: ts.month,
        billingPeriod: formatMonthLabel(ts.month),
        workingDays,
        daysWorking,
        billRate,
        billingRateDisplay: formatBillingRateDisplay(billRate),
        billingAmount: calculateBillingAmount(billRate, workingDays, daysWorking),
        timesheetStatus: ts.status,
        billingStatus: billedIds.has(`normal-${ts.id}`) ? 'Billed' : baseStatus,
        updatedAt: ts.updatedAt,
      };
    });

    const clientRows: BillingRow[] = state.clientTimesheetSubmissions
      .filter((sub) => sub.status === 'Approved')
      .map((sub) => {
      const alloc = allocationMap.get(sub.employeeRecordId) || allocationMap.get(sub.employeeId);
      const baseStatus = resolveBillingStatus(sub.status, sub.billingStatus);
      const billRate = alloc?.billRate || '—';
      const workingDays = getMonthWorkingDates(sub.month).filter((d) => {
        const day = new Date(`${d}T00:00:00`).getDay();
        return day !== 0 && day !== 6;
      }).length;
      const daysWorking = sub.rows.length;
      return {
        id: `client-${sub.id}`,
        employeeId: sub.employeeId,
        employeeName: sub.employeeName,
        clientName: sub.clientName || alloc?.clientName || 'In-house',
        poNumber: alloc?.poNumber || '—',
        month: sub.month,
        billingPeriod: formatMonthLabel(sub.month),
        workingDays,
        daysWorking,
        billRate,
        billingRateDisplay: formatBillingRateDisplay(billRate),
        billingAmount: calculateBillingAmount(billRate, workingDays, daysWorking),
        timesheetStatus: sub.status,
        billingStatus: billedIds.has(`client-${sub.id}`) ? 'Billed' : baseStatus,
        updatedAt: sub.updatedAt,
      };
    });

    const statusPriority: Record<BillingStatus, number> = {
      'Ready for Billing': 0,
      Billed: 1,
      Pending: 2,
    };

    return [...normalRows, ...clientRows].sort((a, b) => {
      const rankDiff = statusPriority[a.billingStatus] - statusPriority[b.billingStatus];
      if (rankDiff !== 0) return rankDiff;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [state.timesheets, state.clientTimesheetSubmissions, allocationMap, billedIds]);

  const filterOptions = useMemo(() => {
    const clients = Array.from(new Set(rows.map((r) => r.clientName).filter(Boolean))).sort();
    const pos = Array.from(new Set(rows.map((r) => r.poNumber).filter((p) => p && p !== '—'))).sort();
    const periods = Array.from(new Set(rows.map((r) => r.billingPeriod).filter(Boolean)));
    const workingDaysList = Array.from(new Set(rows.map((r) => String(r.workingDays)))).sort(
      (a, b) => Number(a) - Number(b),
    );
    const daysWorkingList = Array.from(new Set(rows.map((r) => String(r.daysWorking)))).sort(
      (a, b) => Number(a) - Number(b),
    );
    return { clients, pos, periods, workingDaysList, daysWorkingList };
  }, [rows]);

  const activeFilterCount =
    (filters.client !== 'All' ? 1 : 0) +
    (filters.poNumber !== 'All' ? 1 : 0) +
    (filters.billingPeriod !== 'All' ? 1 : 0) +
    (filters.workingDays !== 'All' ? 1 : 0) +
    (filters.daysWorking !== 'All' ? 1 : 0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter !== 'All' && row.billingStatus !== statusFilter) return false;
      if (filters.client !== 'All' && row.clientName !== filters.client) return false;
      if (filters.poNumber !== 'All' && row.poNumber !== filters.poNumber) return false;
      if (filters.billingPeriod !== 'All' && row.billingPeriod !== filters.billingPeriod) return false;
      if (filters.workingDays !== 'All' && String(row.workingDays) !== filters.workingDays) return false;
      if (filters.daysWorking !== 'All' && String(row.daysWorking) !== filters.daysWorking) return false;
      if (!q) return true;
      return (
        row.employeeId.toLowerCase().includes(q) ||
        row.employeeName.toLowerCase().includes(q) ||
        row.clientName.toLowerCase().includes(q) ||
        row.poNumber.toLowerCase().includes(q) ||
        row.billingPeriod.toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter, filters]);

  const pagedRows = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize],
  );

  const counts = useMemo(() => {
    let ready = 0;
    let billed = 0;
    let pending = 0;
    for (const r of rows) {
      if (r.billingStatus === 'Ready for Billing') ready += 1;
      else if (r.billingStatus === 'Billed') billed += 1;
      else pending += 1;
    }
    return { total: rows.length, ready, billed, pending };
  }, [rows]);

  const showField = (label: string) =>
    !filterSearch.trim() || label.toLowerCase().includes(filterSearch.trim().toLowerCase());

  const getDetail = (row: BillingRow, index: number): BillingDetailDraft =>
    detailsMap[row.id] ?? buildDefaultDetailDraft(row, index);

  const parseAmountValue = (val: string): number => {
    const match = val.replace(/,/g, '').match(/\d+(\.\d+)?/);
    if (!match) return 0;
    const n = Number(match[0]);
    return Number.isFinite(n) ? n : 0;
  };

  const parseGstPercent = (val: string): number => {
    const match = val.match(/\d+(\.\d+)?/);
    if (!match) return 0;
    const n = Number(match[0]);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };

  const updateDetailField = (
    row: BillingRow,
    index: number,
    field: keyof BillingDetailDraft,
    value: string,
  ) => {
    setDetailsMap((prev) => {
      const current = prev[row.id] ?? buildDefaultDetailDraft(row, index);
      const next: BillingDetailDraft = {
        ...current,
        [field]: value,
      };

      if (field === 'billingRate' || field === 'workingDays' || field === 'daysWorked') {
        const rateStr = next.billingRate ?? row.billingRateDisplay;
        const wd = Number(next.workingDays) || 0;
        const dw = Number(next.daysWorked) || 0;
        const computedBase = calculateBillingAmount(rateStr, wd, dw) ?? 0;
        next.billingAmount = formatINR(computedBase);
        const gstPct = parseGstPercent(next.gst);
        next.invoiceAmount = formatINR(Math.round(computedBase * (1 + gstPct / 100)));
      } else if (field === 'gst' || field === 'billingAmount') {
        const base = parseAmountValue(next.billingAmount ?? formatINR(row.billingAmount));
        const gstPct = parseGstPercent(next.gst);
        next.invoiceAmount = formatINR(Math.round(base * (1 + gstPct / 100)));
      }

      return {
        ...prev,
        [row.id]: next,
      };
    });
  };

  const generateBillsForRows = (targetRows: { row: BillingRow; index: number }[]) => {
    if (targetRows.length === 0) return;
    const nextDetails = { ...detailsMap };
    const nextBilled = new Set(billedIds);
    const invoiceRecords = targetRows.map(({ row, index }) => {
      const detail = nextDetails[row.id] ?? buildDefaultDetailDraft(row, index);
      nextDetails[row.id] = detail;
      nextBilled.add(row.id);
      const issueDate = detail.date || new Date().toISOString().slice(0, 10);
      const dueDateObj = new Date(`${issueDate}T00:00:00`);
      dueDateObj.setDate(dueDateObj.getDate() + 30);
      return {
        id: row.id,
        invoiceNumber: detail.invoiceNumber,
        salesNumber: detail.salesNumber,
        referenceNumber: detail.referenceNumber,
        clientName: row.clientName,
        poNumber: detail.poNumber,
        employeeNameAndId: detail.employeeNameAndId,
        billingMonth: detail.remark || row.billingPeriod,
        amount: parseAmountValue(detail.invoiceAmount) || row.billingAmount || 0,
        issueDate,
        dueDate: dueDateObj.toISOString().slice(0, 10),
        status: 'Draft' as const,
        invoiceStatus: 'Generate' as const,
      };
    });

    setDetailsMap(nextDetails);
    setBilledIds(nextBilled);
    try {
      localStorage.setItem(BILLING_DETAILS_STORAGE_KEY, JSON.stringify(nextDetails));
    } catch {
      // ignore storage quota errors
    }
    upsertGeneratedInvoices(invoiceRecords);
    setSelectedIds(new Set());
    pushToast(
      'success',
      targetRows.length === 1 ? 'Bill Generated' : `${targetRows.length} Bills Generated`,
      targetRows.length === 1
        ? `${targetRows[0].row.employeeName} moved to Invoice`
        : 'Selected employees moved to Invoice',
    );
  };

  const handleBulkGenerateBill = () => {
    const targets = filtered
      .map((row, idx) => ({ row, index: idx }))
      .filter(({ row }) => selectedIds.has(row.id));
    generateBillsForRows(targets);
  };

  const handleDownloadPdf = (row: BillingRow, index: number) => {
    const detail = getDetail(row, index);
    const fileName = generateBillingInvoicePdf({
      partyClientName: row.clientName,
      invoiceNumber: detail.invoiceNumber,
      salesNumber: detail.salesNumber,
      referenceNumber: detail.referenceNumber,
      date: detail.date,
      poNumber: detail.poNumber,
      employeeNameAndId: detail.employeeNameAndId,
      serviceRender: detail.serviceRender,
      remark: detail.remark,
      workingDays: detail.workingDays,
      daysWorked: detail.daysWorked,
      billingRate: detail.billingRate ?? row.billingRateDisplay,
      billingAmount: detail.billingAmount ?? formatINR(row.billingAmount),
      gst: detail.gst,
      invoiceAmount: detail.invoiceAmount,
      eInvoiceDetails: detail.eInvoiceDetails,
      tdsNote: detail.tdsNote,
      narration: detail.narration,
    });
    pushToast('success', 'PDF Downloaded', fileName);
  };

  const handleExportCsv = () => {
    exportToCsv(
      'billing_records.csv',
      [
        { key: 'employeeId', label: 'Emp ID', getValue: (r) => r.employeeId },
        { key: 'employeeName', label: 'Emp Name', getValue: (r) => r.employeeName },
        { key: 'clientName', label: 'Client', getValue: (r) => r.clientName },
        { key: 'poNumber', label: 'PO/SOW Number', getValue: (r) => r.poNumber },
        { key: 'billingPeriod', label: 'Remarks (Billing Period)', getValue: (r) => r.billingPeriod },
        { key: 'workingDays', label: 'Working Days', getValue: (r) => r.workingDays },
        { key: 'daysWorking', label: 'Days Working', getValue: (r) => r.daysWorking },
        { key: 'billRate', label: 'Billing Rate', getValue: (r) => r.billingRateDisplay },
        {
          key: 'billingAmount',
          label: 'Billing Amount',
          getValue: (r) => (r.billingAmount !== null ? r.billingAmount : ''),
        },
        { key: 'status', label: 'Status', getValue: (r) => r.billingStatus },
      ],
      filtered,
    );
    pushToast('success', 'CSV Exported', `${filtered.length} billing record(s) downloaded.`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-slate-900">Billing</h1>
        <button
          type="button"
          onClick={() => navigate('/invoice')}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          <FileText className="h-4 w-4" />
          Go to Invoices
        </button>
      </div>

      {/* Compact KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Total Records</div>
            <div className="text-lg font-bold text-slate-900">{counts.total}</div>
          </div>
          <Receipt className="h-4 w-4 text-slate-400" />
        </div>
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Ready for Billing</div>
            <div className="text-lg font-bold text-blue-700">{counts.ready}</div>
          </div>
          <CheckCircle2 className="h-4 w-4 text-blue-600" />
        </div>
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Generated</div>
            <div className="text-lg font-bold text-emerald-700">{counts.billed}</div>
          </div>
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
        </div>
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Pending Approval</div>
            <div className="text-lg font-bold text-slate-700">{counts.pending}</div>
          </div>
          <Clock className="h-4 w-4 text-amber-500" />
        </div>
      </div>

      {/* Toolbar: Search -> Filters -> Columns -> Status -> CSV Export */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search Emp ID, Emp Name, Client, or PO/SOW..."
            className="h-10 w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
        </div>

        {/* Filters Dropdown Popover */}
        <div className="relative" ref={filterRef}>
          <button
            type="button"
            onClick={() => {
              setDraftFilters(filters);
              setFilterSearch('');
              setFilterOpen((prev) => !prev);
            }}
            className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-[13px] font-medium transition-colors ${
              filterOpen || activeFilterCount > 0
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Filter className="h-4 w-4" />
            Filters
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                {activeFilterCount}
              </span>
            )}
          </button>

          {filterOpen && (
            <div className="absolute right-0 z-30 mt-1.5 w-[380px] rounded-xl border border-neutral-200 bg-white shadow-xl">
              <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
                <span className="text-sm font-semibold text-neutral-900">Filters</span>
                <button
                  type="button"
                  onClick={() => {
                    setDraftFilters(DEFAULT_FILTERS);
                    setFilters(DEFAULT_FILTERS);
                    setPage(1);
                  }}
                  className="text-xs font-medium text-neutral-500 hover:text-neutral-900"
                >
                  Clear all
                </button>
              </div>

              <div className="px-4 pt-3 pb-2">
                <div className="relative">
                  <Search className="absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                  <input
                    type="text"
                    value={filterSearch}
                    onChange={(e) => setFilterSearch(e.target.value)}
                    placeholder="Add filter: find a filter by name"
                    className="w-full rounded-md border border-blue-500 bg-white py-1.5 pr-3 pl-8 text-xs text-neutral-900 placeholder:text-neutral-400 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="max-h-[340px] space-y-4 overflow-y-auto px-4 py-2">
                {(showField('Client') || showField('PO/SOW Number')) && (
                  <div className="space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                      CLIENT &amp; PO
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {showField('Client') && (
                        <div>
                          <label className="mb-1 block text-xs font-medium text-neutral-700">
                            Client
                          </label>
                          <select
                            value={draftFilters.client}
                            onChange={(e) =>
                              setDraftFilters((p) => ({ ...p, client: e.target.value }))
                            }
                            className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                          >
                            <option value="All">All</option>
                            {filterOptions.clients.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      {showField('PO/SOW Number') && (
                        <div>
                          <label className="mb-1 block text-xs font-medium text-neutral-700">
                            PO/SOW Number
                          </label>
                          <select
                            value={draftFilters.poNumber}
                            onChange={(e) =>
                              setDraftFilters((p) => ({ ...p, poNumber: e.target.value }))
                            }
                            className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                          >
                            <option value="All">All</option>
                            {filterOptions.pos.map((po) => (
                              <option key={po} value={po}>
                                {po}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {(showField('Remarks') ||
                  showField('Billing Period') ||
                  showField('Working Days') ||
                  showField('Days Working')) && (
                  <div className="space-y-2.5 border-t border-neutral-100 pt-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                      PERIOD &amp; DAYS
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {(showField('Remarks') || showField('Billing Period')) && (
                        <div className="sm:col-span-2">
                          <label className="mb-1 block text-xs font-medium text-neutral-700">
                            Remarks (Billing Period)
                          </label>
                          <select
                            value={draftFilters.billingPeriod}
                            onChange={(e) =>
                              setDraftFilters((p) => ({ ...p, billingPeriod: e.target.value }))
                            }
                            className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                          >
                            <option value="All">All</option>
                            {filterOptions.periods.map((period) => (
                              <option key={period} value={period}>
                                {period}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      {showField('Working Days') && (
                        <div>
                          <label className="mb-1 block text-xs font-medium text-neutral-700">
                            Working Days
                          </label>
                          <select
                            value={draftFilters.workingDays}
                            onChange={(e) =>
                              setDraftFilters((p) => ({ ...p, workingDays: e.target.value }))
                            }
                            className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                          >
                            <option value="All">All</option>
                            {filterOptions.workingDaysList.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      {showField('Days Working') && (
                        <div>
                          <label className="mb-1 block text-xs font-medium text-neutral-700">
                            Days Working
                          </label>
                          <select
                            value={draftFilters.daysWorking}
                            onChange={(e) =>
                              setDraftFilters((p) => ({ ...p, daysWorking: e.target.value }))
                            }
                            className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                          >
                            <option value="All">All</option>
                            {filterOptions.daysWorkingList.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-neutral-100 px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => setFilterOpen(false)}
                  className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFilters(draftFilters);
                    setPage(1);
                    setFilterOpen(false);
                  }}
                  className="rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Apply
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Columns Selector */}
        <ColumnSelector
          columns={BILLING_COLUMNS}
          visibleKeys={visibleColumns}
          onToggle={toggleColumn}
        />

        {/* Status Dropdown outside Filters */}
        <select
          aria-label="Filter by Status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'All' | BillingStatus);
            setPage(1);
          }}
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
        >
          <option value="All">Status: All</option>
          <option value="Ready for Billing">Ready for Billing</option>
          <option value="Billed">Generated</option>
          <option value="Pending">Pending</option>
        </select>

        {selectedIds.size > 0 && (
          <button
            type="button"
            onClick={handleBulkGenerateBill}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-blue-700"
          >
            <FileText className="h-4 w-4" />
            Generate Bill ({selectedIds.size})
          </button>
        )}

        {/* CSV Export */}
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-700 transition-colors hover:bg-slate-50"
        >
          <Download className="h-4 w-4 text-slate-500" />
          CSV Export
        </button>
      </div>

      {/* Table with Sticky Emp ID, Emp Name, Client + Expandable Employee Invoice Dropdown */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="sticky left-0 z-20 w-[44px] min-w-[44px] bg-slate-50 px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="Select all on page"
                    checked={
                      pagedRows.length > 0 && pagedRows.every((r) => selectedIds.has(r.id))
                    }
                    onChange={(e) => {
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) {
                          pagedRows.forEach((r) => next.add(r.id));
                        } else {
                          pagedRows.forEach((r) => next.delete(r.id));
                        }
                        return next;
                      });
                    }}
                    className="rounded border-slate-300 accent-blue-600"
                  />
                </th>
                <th className="sticky left-[44px] z-20 w-[140px] min-w-[140px] bg-slate-50 px-3.5 py-2.5 whitespace-nowrap">
                  Emp ID
                </th>
                <th className="sticky left-[184px] z-20 w-[180px] min-w-[180px] bg-slate-50 px-3.5 py-2.5 whitespace-nowrap">
                  Emp Name
                </th>
                <th className="sticky left-[364px] z-20 w-[130px] min-w-[130px] border-r border-slate-200 bg-slate-50 px-3.5 py-2.5 whitespace-nowrap shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                  Client
                </th>
                {showCol('poNumber') && (
                  <th className="px-3.5 py-2.5 whitespace-nowrap">PO/SOW Number</th>
                )}
                {showCol('billingPeriod') && (
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Remarks (Billing Period)</th>
                )}
                {showCol('workingDays') && (
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Working Days</th>
                )}
                {showCol('daysWorking') && (
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Days Working</th>
                )}
                {showCol('billRate') && (
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Billing Rate</th>
                )}
                {showCol('billingAmount') && (
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Billing Amount</th>
                )}
                <th className="px-3.5 py-2.5 whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleColumns.length + 1}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    No manager-approved timesheets available for billing.
                  </td>
                </tr>
              ) : (
                pagedRows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => setSelectedRowId(row.id)}
                    className="group cursor-pointer hover:bg-slate-50"
                  >
                    <td
                      onClick={(e) => e.stopPropagation()}
                      className="sticky left-0 z-10 w-[44px] min-w-[44px] bg-white px-3 py-2.5 group-hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        aria-label={`Select ${row.employeeName}`}
                        checked={selectedIds.has(row.id)}
                        onChange={(e) => {
                          setSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(row.id);
                            else next.delete(row.id);
                            return next;
                          });
                        }}
                        className="rounded border-slate-300 accent-blue-600"
                      />
                    </td>
                    <td className="sticky left-[44px] z-10 w-[140px] min-w-[140px] bg-white px-3.5 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap group-hover:bg-slate-50">
                      {row.employeeId}
                    </td>
                    <td className="sticky left-[184px] z-10 w-[180px] min-w-[180px] bg-white px-3.5 py-2.5 font-medium text-slate-900 whitespace-nowrap group-hover:bg-slate-50">
                      {row.employeeName}
                    </td>
                    <td className="sticky left-[364px] z-10 w-[130px] min-w-[130px] border-r border-slate-200 bg-white px-3.5 py-2.5 text-slate-700 whitespace-nowrap shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)] group-hover:bg-slate-50">
                      {row.clientName}
                    </td>
                    {showCol('poNumber') && (
                      <td
                        className="max-w-[200px] truncate px-3.5 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap"
                        title={row.poNumber}
                      >
                        {row.poNumber}
                      </td>
                    )}
                    {showCol('billingPeriod') && (
                      <td className="px-3.5 py-2.5 text-slate-700 whitespace-nowrap">
                        {row.billingPeriod}
                      </td>
                    )}
                    {showCol('workingDays') && (
                      <td className="px-3.5 py-2.5 text-slate-700 whitespace-nowrap">
                        {row.workingDays}
                      </td>
                    )}
                    {showCol('daysWorking') && (
                      <td className="px-3.5 py-2.5 text-slate-700 whitespace-nowrap">
                        {row.daysWorking}
                      </td>
                    )}
                    {showCol('billRate') && (
                      <td className="px-3.5 py-2.5 text-slate-700 whitespace-nowrap">
                        {row.billingRateDisplay}
                      </td>
                    )}
                    {showCol('billingAmount') && (
                      <td className="px-3.5 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                        {formatINR(row.billingAmount)}
                      </td>
                    )}
                    <td
                      onClick={(e) => e.stopPropagation()}
                      className="px-3.5 py-2.5 whitespace-nowrap"
                    >
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${getBillingBadgeClass(row.billingStatus)}`}
                      >
                        {getBillingStatusLabel(row.billingStatus)}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          currentPage={page}
          totalItems={filtered.length}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          numbered
        />
      </div>

      {/* Employee Billing Invoice Popup Modal */}
      {(() => {
        if (!selectedRowId) return null;
        const globalIdx = filtered.findIndex((r) => r.id === selectedRowId);
        const selectedRow = globalIdx >= 0 ? filtered[globalIdx] : rows.find((r) => r.id === selectedRowId);
        if (!selectedRow) return null;
        const idx = globalIdx >= 0 ? globalIdx : 0;
        const detail = getDetail(selectedRow, idx);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="fixed inset-0 bg-black/40"
              onClick={() => setSelectedRowId(null)}
              aria-hidden="true"
            />
            <div className="relative z-10 flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl">
              {/* Popup Header */}
              <div className="flex items-center justify-between border-b border-slate-300 bg-slate-50 px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Party / Client Name:
                  </span>
                  <span className="text-base font-bold text-slate-900">
                    {selectedRow.clientName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRowId(null)}
                  aria-label="Close popup"
                  className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Paper-style Document Body */}
              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                {/* Invoice Table with Sticky Invoice No, Sales No, Reference No */}
                <div className="overflow-x-auto border border-slate-300">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-300 bg-slate-50 font-semibold text-slate-700">
                        <th className="sticky left-0 z-20 w-[130px] min-w-[130px] border-r border-slate-300 bg-slate-50 px-3 py-2 whitespace-nowrap">
                          Invoice Number
                        </th>
                        <th className="sticky left-[130px] z-20 w-[130px] min-w-[130px] border-r border-slate-300 bg-slate-50 px-3 py-2 whitespace-nowrap">
                          Sales Number
                        </th>
                        <th className="sticky left-[260px] z-20 w-[145px] min-w-[145px] border-r border-slate-300 bg-slate-50 px-3 py-2 whitespace-nowrap shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                          Reference Number
                        </th>
                        <th className="border-r border-slate-300 px-3 py-2 whitespace-nowrap">Date</th>
                        <th className="border-r border-slate-300 px-3 py-2 whitespace-nowrap">PO Number</th>
                        <th className="border-r border-slate-300 px-3 py-2 whitespace-nowrap">Employee Name and ID</th>
                        <th className="border-r border-slate-300 px-3 py-2 whitespace-nowrap">Service Render</th>
                        <th className="border-r border-slate-300 px-3 py-2 whitespace-nowrap">Remark</th>
                        <th className="border-r border-slate-300 px-3 py-2 whitespace-nowrap">Working Days</th>
                        <th className="border-r border-slate-300 px-3 py-2 whitespace-nowrap">Days Worked</th>
                        <th className="border-r border-slate-300 px-3 py-2 whitespace-nowrap">Billing Rate</th>
                        <th className="border-r border-slate-300 px-3 py-2 whitespace-nowrap">Billing Amount</th>
                        <th className="border-r border-slate-300 px-3 py-2 whitespace-nowrap">GST (if applicable)</th>
                        <th className="px-3 py-2 whitespace-nowrap">Invoice Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="bg-white">
                        <td className="sticky left-0 z-10 w-[130px] min-w-[130px] border-r border-slate-300 bg-white p-0">
                          <input
                            type="text"
                            value={detail.invoiceNumber}
                            onChange={(e) =>
                              updateDetailField(selectedRow, idx, 'invoiceNumber', e.target.value)
                            }
                            className="w-full bg-transparent px-3 py-2.5 text-xs text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                          />
                        </td>
                        <td className="sticky left-[130px] z-10 w-[130px] min-w-[130px] border-r border-slate-300 bg-white p-0">
                          <input
                            type="text"
                            value={detail.salesNumber}
                            onChange={(e) =>
                              updateDetailField(selectedRow, idx, 'salesNumber', e.target.value)
                            }
                            className="w-full bg-transparent px-3 py-2.5 text-xs text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                          />
                        </td>
                        <td className="sticky left-[260px] z-10 w-[145px] min-w-[145px] border-r border-slate-300 bg-white p-0 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                          <input
                            type="text"
                            value={detail.referenceNumber}
                            onChange={(e) =>
                              updateDetailField(selectedRow, idx, 'referenceNumber', e.target.value)
                            }
                            className="w-full bg-transparent px-3 py-2.5 text-xs text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                          />
                        </td>
                        <td className="border-r border-slate-300 p-0">
                          <input
                            type="date"
                            value={detail.date}
                            onChange={(e) =>
                              updateDetailField(selectedRow, idx, 'date', e.target.value)
                            }
                            className="w-32 bg-transparent px-3 py-2.5 text-xs text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                          />
                        </td>
                        <td className="border-r border-slate-300 p-0">
                          <input
                            type="text"
                            value={detail.poNumber}
                            onChange={(e) =>
                              updateDetailField(selectedRow, idx, 'poNumber', e.target.value)
                            }
                            className="w-32 bg-transparent px-3 py-2.5 text-xs text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                          />
                        </td>
                        <td className="border-r border-slate-300 p-0">
                          <input
                            type="text"
                            value={detail.employeeNameAndId}
                            onChange={(e) =>
                              updateDetailField(selectedRow, idx, 'employeeNameAndId', e.target.value)
                            }
                            className="w-44 bg-transparent px-3 py-2.5 text-xs text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                          />
                        </td>
                        <td className="border-r border-slate-300 p-0">
                          <input
                            type="text"
                            value={detail.serviceRender}
                            onChange={(e) =>
                              updateDetailField(selectedRow, idx, 'serviceRender', e.target.value)
                            }
                            className="w-48 bg-transparent px-3 py-2.5 text-xs text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                          />
                        </td>
                        <td className="border-r border-slate-300 p-0">
                          <input
                            type="text"
                            value={detail.remark}
                            onChange={(e) =>
                              updateDetailField(selectedRow, idx, 'remark', e.target.value)
                            }
                            className="w-32 bg-transparent px-3 py-2.5 text-xs text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                          />
                        </td>
                        <td className="border-r border-slate-300 p-0">
                          <input
                            type="number"
                            value={detail.workingDays}
                            onChange={(e) =>
                              updateDetailField(selectedRow, idx, 'workingDays', e.target.value)
                            }
                            className="w-24 bg-transparent px-3 py-2.5 text-xs text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                          />
                        </td>
                        <td className="border-r border-slate-300 p-0">
                          <input
                            type="number"
                            value={detail.daysWorked}
                            onChange={(e) =>
                              updateDetailField(selectedRow, idx, 'daysWorked', e.target.value)
                            }
                            className="w-24 bg-transparent px-3 py-2.5 text-xs text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                          />
                        </td>
                        <td className="border-r border-slate-300 p-0">
                          <input
                            type="text"
                            value={detail.billingRate ?? selectedRow.billingRateDisplay}
                            onChange={(e) =>
                              updateDetailField(selectedRow, idx, 'billingRate', e.target.value)
                            }
                            className="w-28 bg-transparent px-3 py-2.5 text-xs text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                          />
                        </td>
                        <td className="border-r border-slate-300 p-0">
                          <input
                            type="text"
                            value={detail.billingAmount ?? formatINR(selectedRow.billingAmount)}
                            onChange={(e) =>
                              updateDetailField(selectedRow, idx, 'billingAmount', e.target.value)
                            }
                            className="w-28 bg-transparent px-3 py-2.5 text-xs text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                          />
                        </td>
                        <td className="border-r border-slate-300 p-0">
                          <input
                            type="text"
                            value={detail.gst}
                            onChange={(e) =>
                              updateDetailField(selectedRow, idx, 'gst', e.target.value)
                            }
                            placeholder="18% / N/A"
                            className="w-28 bg-transparent px-3 py-2.5 text-xs text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                          />
                        </td>
                        <td className="p-0">
                          <input
                            type="text"
                            value={detail.invoiceAmount}
                            onChange={(e) =>
                              updateDetailField(selectedRow, idx, 'invoiceAmount', e.target.value)
                            }
                            className="w-28 bg-transparent px-3 py-2.5 text-xs font-semibold text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                          />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Bottom Paper Table: e-Invoice Details, TDS Note, Narration */}
                <div className="border border-slate-300">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-300 bg-slate-50 font-semibold text-slate-700">
                        <th className="w-1/3 border-r border-slate-300 px-3 py-2">e-Invoice Details</th>
                        <th className="w-1/3 border-r border-slate-300 px-3 py-2">TDS Note</th>
                        <th className="w-1/3 px-3 py-2">Narration</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="bg-white">
                        <td className="border-r border-slate-300 p-0 align-top">
                          <textarea
                            rows={2}
                            value={detail.eInvoiceDetails}
                            onChange={(e) =>
                              updateDetailField(selectedRow, idx, 'eInvoiceDetails', e.target.value)
                            }
                            placeholder="IRN / Ack No / Ack Date..."
                            className="w-full resize-none bg-transparent px-3 py-2 text-xs text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                          />
                        </td>
                        <td className="border-r border-slate-300 p-0 align-top">
                          <textarea
                            rows={2}
                            value={detail.tdsNote}
                            onChange={(e) =>
                              updateDetailField(selectedRow, idx, 'tdsNote', e.target.value)
                            }
                            placeholder="Enter TDS note..."
                            className="w-full resize-none bg-transparent px-3 py-2 text-xs text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                          />
                        </td>
                        <td className="p-0 align-top">
                          <textarea
                            rows={2}
                            value={detail.narration}
                            onChange={(e) =>
                              updateDetailField(selectedRow, idx, 'narration', e.target.value)
                            }
                            placeholder="Enter narration..."
                            className="w-full resize-none bg-transparent px-3 py-2 text-xs text-slate-900 focus:bg-blue-50/40 focus:outline-none"
                          />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Popup Footer */}
              <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(selectedRow, idx)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedRowId(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    generateBillsForRows([{ row: selectedRow, index: idx }]);
                    setSelectedRowId(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Save className="h-3.5 w-3.5" />
                  Generate Bill
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
