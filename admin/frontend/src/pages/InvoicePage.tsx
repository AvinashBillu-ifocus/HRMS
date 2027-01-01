import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpDown,
  Ban,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Download,
  Edit3,
  FileText,
  Filter,
  History,
  Layers,
  Plus,
  Search,
  Send,
  User,
  Users,
  X,
} from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import {
  loadGeneratedInvoices,
  resolveInvoiceStatus,
  saveAllGeneratedInvoices,
  type GeneratedInvoiceRecord,
  type InvoiceEmployeeLine,
  type InvoiceType,
  type UnifiedInvoiceStatus,
} from '../services/billingStore';
import { computeProratedAmount, parseNumericBillRate } from '../utils/invoiceBillingHelper';
import { generateUnifiedInvoicePdf } from '../services/pdfService';
import { exportToCsv } from '../utils/csvExport';
import { ActionMenu, type ActionMenuItem } from '../components/ui/ActionMenu';
import { ColumnSelector, type ColumnOption } from '../components/ui/ColumnSelector';
import { Pagination } from '../components/ui/Pagination';
import { SingleInvoiceModal } from '../components/invoices/SingleInvoiceModal';
import { BulkInvoiceModal } from '../components/invoices/BulkInvoiceModal';
import { getNextInvoiceNumber } from '../utils/invoiceBillingHelper';
import { formatMonthLabel } from '../utils/timesheetUtils';

interface FilterDraft {
  client: string;
  invoiceType: 'All' | InvoiceType;
  billingPeriod: string;
  poSearch: string;
  dateFrom: string;
  dateTo: string;
}

const DEFAULT_FILTERS: FilterDraft = {
  client: 'All',
  invoiceType: 'All',
  billingPeriod: '',
  poSearch: '',
  dateFrom: '',
  dateTo: '',
};

const INVOICE_COLUMNS: ColumnOption[] = [
  { key: 'invoiceNumber', label: 'Invoice Number', required: true },
  { key: 'clientName', label: 'Client', required: true },
  { key: 'invoiceType', label: 'Invoice Type', required: true },
  { key: 'billingPeriod', label: 'Billing Period' },
  { key: 'employees', label: 'Employees' },
  { key: 'netAmount', label: 'Net Amount' },
  { key: 'totalAmount', label: 'Total Amount' },
  { key: 'invoiceStatus', label: 'Invoice Status', required: true },
  { key: 'actions', label: 'Actions', required: true },
];

type SortField = 'invoiceNumber' | 'issueDate' | 'amount';

function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

function getStatusBadgeClass(status: UnifiedInvoiceStatus): string {
  switch (status) {
    case 'Generate':
      return 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100';
    case 'Generated':
      return 'border-blue-200 bg-blue-50 text-blue-700';
    case 'Sent':
      return 'border-indigo-200 bg-indigo-50 text-indigo-700';
    case 'Acknowledged':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case 'Cancelled':
      return 'border-rose-200 bg-rose-50 text-rose-700';
    default:
      return 'border-slate-200 bg-slate-100 text-slate-600';
  }
}

interface InvoiceStatusDropdownProps {
  invoiceNumber: string;
  status: UnifiedInvoiceStatus;
  onViewAndGenerate: () => void;
  onSendToClient: () => void;
}

const InvoiceStatusDropdown: React.FC<InvoiceStatusDropdownProps> = ({
  invoiceNumber,
  status,
  onViewAndGenerate,
  onSendToClient,
}) => {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 164,
  });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const isGenerated = status === 'Generated';
  const displayLabel = isGenerated ? 'Generated' : 'View & Generate';

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    const width = Math.max(164, rect.width);
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow < 90 && rect.top > 90 ? rect.top - 78 : rect.bottom + 4;
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    setPosition({ top, left, width });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        btnRef.current &&
        !btnRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onScroll = () => setOpen(false);
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Status for ${invoiceNumber}`}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex min-w-[148px] items-center justify-between gap-2 rounded border px-2.5 py-1 text-xs font-medium focus:border-blue-600 focus:outline-none ${
          isGenerated
            ? 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100/70'
            : 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50'
        }`}
      >
        <span>{displayLabel}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={{ top: position.top, left: position.left, width: position.width }}
            className="fixed z-[90] rounded-md border border-neutral-200 bg-white py-1 shadow-xl"
          >
            <button
              type="button"
              role="option"
              aria-selected={!isGenerated}
              onClick={() => {
                setOpen(false);
                onViewAndGenerate();
              }}
              className={`block w-full px-3 py-1.5 text-left text-xs font-medium hover:bg-neutral-50 ${
                !isGenerated ? 'bg-blue-50/50 text-blue-700' : 'text-neutral-800'
              }`}
            >
              View &amp; Generate
            </button>
            <button
              type="button"
              role="option"
              aria-selected={isGenerated}
              disabled={!isGenerated}
              title={!isGenerated ? 'Generate the invoice first' : undefined}
              onClick={() => {
                if (!isGenerated) return;
                setOpen(false);
                onSendToClient();
              }}
              className={`block w-full px-3 py-1.5 text-left text-xs font-medium hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40 ${
                isGenerated ? 'bg-blue-50/50 text-blue-700' : 'text-neutral-800'
              }`}
            >
              Send to Client
            </button>
          </div>,
          document.body,
        )}
    </>
  );
};

export const InvoicePage: React.FC = () => {
  const { state, pushToast } = useHRMS();

  const [invoices, setInvoices] = useState<GeneratedInvoiceRecord[]>(() => {
    const resetFlagKey = 'ifocus_invoice_generate_reset_v1';
    const needsReset = !localStorage.getItem(resetFlagKey);
    const existing = loadGeneratedInvoices().map((inv) =>
      needsReset
        ? { ...inv, invoiceStatus: 'Generate' as const }
        : inv,
    );
    if (needsReset) {
      try {
        localStorage.setItem(resetFlagKey, '1');
      } catch {
        // ignore
      }
    }
    const hasSony = existing.some((i) => i.id === 'inv-bulk-sony-seed');
    const hasAmagi = existing.some((i) => i.id.startsWith('inv-single-amagi-seed-'));
    if (hasSony && hasAmagi) {
      saveAllGeneratedInvoices(existing);
      return existing;
    }

    const added: GeneratedInvoiceRecord[] = [];

    const poAllocMap = new Map<string, { poNumber: string; billRate: string }>();
    for (const po of state.purchaseOrders) {
      for (const alloc of po.allocations) {
        const info = {
          poNumber: po.poNumber || po.poId || '—',
          billRate: alloc.billRate || '',
        };
        if (alloc.employeeRecordId) poAllocMap.set(alloc.employeeRecordId, info);
        if (alloc.employeeId) poAllocMap.set(alloc.employeeId, info);
      }
    }

    if (!hasSony) {
      const sonyEmployees = state.masterEmployees
        .filter((e) => (e.clientName || '').toLowerCase() === 'sony')
        .slice(0, 5);
      if (sonyEmployees.length > 0) {
        const lines: InvoiceEmployeeLine[] = sonyEmployees.map((emp) => {
          const alloc = poAllocMap.get(emp.id) || poAllocMap.get(emp.employeeId);
          const poNumber = alloc?.poNumber || emp.poNumber || 'PO-SONY-2026-01';
          const billRateStr = alloc?.billRate || `${emp.monthlyGross || 95000}`;
          const rate = parseNumericBillRate(billRateStr) || emp.monthlyGross || 95000;
          const workingDays = 23;
          const daysWorked = 22;
          const net = computeProratedAmount(String(rate), workingDays, daysWorked) || rate;
          const gst = Math.round(net * 0.18);
          return {
            timesheetId: '',
            employeeRecordId: emp.id,
            employeeId: emp.employeeId,
            employeeName: `${emp.firstName} ${emp.lastName}`.trim(),
            poNumber,
            serviceDescription: 'IT Consulting & Engineering Services',
            workingDays,
            daysWorked,
            billingRate: rate,
            serviceRendered: net,
            shiftAllowance: 0,
            phWorked: 0,
            otAllowance: 0,
            netAmount: net,
            gstRate: 18,
            gstAmount: gst,
            totalAmount: net + gst,
          };
        });

        const netTotal = lines.reduce((s, l) => s + l.netAmount, 0);
        const gstTotal = lines.reduce((s, l) => s + l.gstAmount, 0);
        const totalAmt = lines.reduce((s, l) => s + l.totalAmount, 0);
        const uniquePOs = Array.from(new Set(lines.map((l) => l.poNumber))).join(', ');

        added.push({
          id: 'inv-bulk-sony-seed',
          invoiceNumber: 'INV-2026-102',
          salesNumber: 'SO-2026-102',
          referenceNumber: 'BLK-202612-SONY',
          clientId: state.clients.find((c) => c.clientName.toLowerCase() === 'sony')?.clientId,
          clientName: 'Sony',
          poNumber: uniquePOs,
          employeeNameAndId: `${lines.length} Employees`,
          invoiceType: 'Bulk',
          billingMonth: 'December 2026',
          billingPeriodCode: '2026-12',
          employees: lines,
          netAmount: netTotal,
          gstAmount: gstTotal,
          amount: totalAmt,
          paidAmount: 0,
          issueDate: '2026-12-31',
          dueDate: '2027-01-30',
          status: 'Draft',
          invoiceStatus: 'Generate',
          paymentStatus: 'Unpaid',
          templateKey: 'sony',
          history: [
            {
              id: 'hist-sony-seed',
              action: 'Bulk Invoice Generated',
              by: 'Priya Nair',
              at: new Date().toISOString(),
              note: `${lines.length} Sony employees consolidated`,
            },
          ],
        });
      }
    }

    if (!hasAmagi) {
      const amagiEmployees = state.masterEmployees
        .filter((e) => (e.clientName || '').toLowerCase() === 'amagi')
        .slice(0, 2);
      const amagiClientId = state.clients.find(
        (c) => c.clientName.toLowerCase() === 'amagi',
      )?.clientId;

      amagiEmployees.forEach((emp, idx) => {
        const alloc = poAllocMap.get(emp.id) || poAllocMap.get(emp.employeeId);
        const poNumber = alloc?.poNumber || emp.poNumber || 'PO-AMAGI-2026';
        const billRateStr = alloc?.billRate || `${emp.monthlyGross || 81000}`;
        const rate = parseNumericBillRate(billRateStr) || emp.monthlyGross || 81000;
        const workingDays = 31;
        const daysWorked = idx === 0 ? 29 : 22;
        const net = computeProratedAmount(String(rate), workingDays, daysWorked) || rate;
        const gst = Math.round(net * 0.18);
        const empName = `${emp.firstName} ${emp.lastName}`.trim();
        const invNum = `INV-2026-${103 + idx}`;
        const line: InvoiceEmployeeLine = {
          timesheetId: '',
          employeeRecordId: emp.id,
          employeeId: emp.employeeId,
          employeeName: empName,
          poNumber,
          serviceDescription: 'IT Consulting & Software Services',
          workingDays,
          daysWorked,
          billingRate: rate,
          serviceRendered: net,
          shiftAllowance: 0,
          phWorked: 0,
          otAllowance: 0,
          netAmount: net,
          gstRate: 18,
          gstAmount: gst,
          totalAmount: net + gst,
        };

        added.push({
          id: `inv-single-amagi-seed-${emp.id}`,
          invoiceNumber: invNum,
          salesNumber: `SO-2026-${103 + idx}`,
          referenceNumber: `REF-202612-AMG-${idx + 1}`,
          clientId: amagiClientId,
          clientName: 'Amagi',
          poNumber,
          employeeNameAndId: `${empName} (${emp.employeeId})`,
          invoiceType: 'Single',
          billingMonth: 'December 2026',
          billingPeriodCode: '2026-12',
          employees: [line],
          netAmount: net,
          gstAmount: gst,
          amount: net + gst,
          paidAmount: 0,
          issueDate: '2026-12-31',
          dueDate: '2027-01-30',
          status: 'Draft',
          invoiceStatus: 'Generate',
          paymentStatus: 'Unpaid',
          templateKey: 'standard',
          history: [
            {
              id: `hist-amagi-${emp.id}`,
              action: 'Single Invoice Generated',
              by: 'Priya Nair',
              at: new Date().toISOString(),
              note: `${empName} (${emp.employeeId})`,
            },
          ],
        });
      });
    }

    const next = [...existing, ...added];
    saveAllGeneratedInvoices(next);
    return next;
  });
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const createMenuRef = useRef<HTMLDivElement>(null);

  const [singleModalOpen, setSingleModalOpen] = useState(false);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<GeneratedInvoiceRecord | null>(null);
  const [previewPdfInvoice, setPreviewPdfInvoice] = useState<GeneratedInvoiceRecord | null>(null);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string>('');
  const [sendModalInvoice, setSendModalInvoice] = useState<GeneratedInvoiceRecord | null>(null);
  const [sendPdfUrl, setSendPdfUrl] = useState<string>('');
  const [sendIncludeInvoice, setSendIncludeInvoice] = useState(true);
  const [sendIncludeTimesheet, setSendIncludeTimesheet] = useState(false);
  const [sendClientEmail, setSendClientEmail] = useState('');
  const [sendMailSubject, setSendMailSubject] = useState('');
  const [sendMailBody, setSendMailBody] = useState('');
  const [sendPreviewTab, setSendPreviewTab] = useState<'invoice' | 'timesheet' | 'mail'>('invoice');
  const [revokeMode, setRevokeMode] = useState(false);
  const [revokeReason, setRevokeReason] = useState('');
  const [expandedInvoiceId, setExpandedInvoiceId] = useState<string | null>(null);
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const [historyInvoice, setHistoryInvoice] = useState<GeneratedInvoiceRecord | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | UnifiedInvoiceStatus>('All');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterSearch, setFilterSearch] = useState('');
  const filterRef = useRef<HTMLDivElement>(null);
  const [draftFilters, setDraftFilters] = useState<FilterDraft>(DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<FilterDraft>(DEFAULT_FILTERS);
  const [visibleColumns, setVisibleColumns] = useState<string[]>(
    INVOICE_COLUMNS.map((c) => c.key),
  );

  const [sortField, setSortField] = useState<SortField>('issueDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  useEffect(() => {
    if (!createMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (createMenuRef.current && !createMenuRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [createMenuOpen]);

  useEffect(() => {
    if (!filtersOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setFiltersOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [filtersOpen]);

  useEffect(() => {
    if (!expandedInvoiceId) return;
    const handleOutside = (e: MouseEvent) => {
      if (tableContainerRef.current && !tableContainerRef.current.contains(e.target as Node)) {
        setExpandedInvoiceId(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [expandedInvoiceId]);

  const toggleColumn = (key: string) => {
    setVisibleColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };
  const showCol = (key: string) => visibleColumns.includes(key);

  const persistInvoices = (next: GeneratedInvoiceRecord[]) => {
    setInvoices(next);
    saveAllGeneratedInvoices(next);
  };

  const clientOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...state.clients.map((c) => c.clientName),
          ...invoices.map((i) => i.clientName),
        ]),
      )
        .filter(Boolean)
        .sort(),
    [state.clients, invoices],
  );

  const summary = useMemo(() => {
    let totalCount = 0;
    let generatedCount = 0;
    let sentCount = 0;
    let draftCount = 0;

    for (const inv of invoices) {
      const invStatus = resolveInvoiceStatus(inv);
      if (invStatus === 'Cancelled') continue;
      totalCount += 1;
      if (invStatus === 'Generated') generatedCount += 1;
      else if (invStatus === 'Sent' || invStatus === 'Acknowledged') sentCount += 1;
      else if (invStatus === 'Generate' || invStatus === 'Draft') draftCount += 1;
    }

    return { totalCount, generatedCount, sentCount, draftCount };
  }, [invoices]);

  const activeFilterCount =
    (appliedFilters.client !== 'All' ? 1 : 0) +
    (appliedFilters.invoiceType !== 'All' ? 1 : 0) +
    (appliedFilters.billingPeriod ? 1 : 0) +
    (appliedFilters.poSearch.trim() ? 1 : 0) +
    (appliedFilters.dateFrom ? 1 : 0) +
    (appliedFilters.dateTo ? 1 : 0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const poQ = appliedFilters.poSearch.trim().toLowerCase();

    const list = invoices.filter((inv) => {
      const invType: InvoiceType =
        inv.invoiceType || (inv.employees && inv.employees.length > 1 ? 'Bulk' : 'Single');
      const invStatus = resolveInvoiceStatus(inv);

      if (statusFilter !== 'All' && invStatus !== statusFilter) return false;
      if (appliedFilters.client !== 'All' && inv.clientName !== appliedFilters.client) {
        return false;
      }
      if (appliedFilters.invoiceType !== 'All' && invType !== appliedFilters.invoiceType) {
        return false;
      }
      if (appliedFilters.billingPeriod) {
        const targetLabel = formatMonthLabel(appliedFilters.billingPeriod).toLowerCase();
        const matchesCode = inv.billingPeriodCode === appliedFilters.billingPeriod;
        const matchesLabel = inv.billingMonth.toLowerCase() === targetLabel;
        if (!matchesCode && !matchesLabel) return false;
      }
      if (poQ && !(inv.poNumber || '').toLowerCase().includes(poQ)) {
        return false;
      }
      if (appliedFilters.dateFrom && inv.issueDate < appliedFilters.dateFrom) return false;
      if (appliedFilters.dateTo && inv.issueDate > appliedFilters.dateTo) return false;

      if (q) {
        const matchesSearch =
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.clientName.toLowerCase().includes(q) ||
          (inv.poNumber || '').toLowerCase().includes(q) ||
          inv.billingMonth.toLowerCase().includes(q);
        if (!matchesSearch) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'amount') cmp = a.amount - b.amount;
      else if (sortField === 'invoiceNumber') cmp = a.invoiceNumber.localeCompare(b.invoiceNumber);
      else cmp = a.issueDate.localeCompare(b.issueDate);
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [invoices, search, statusFilter, appliedFilters, sortField, sortDir]);

  const pagedRows = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize],
  );

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const showField = (label: string) =>
    !filterSearch.trim() || label.toLowerCase().includes(filterSearch.trim().toLowerCase());

  const handleSaveSingle = (record: GeneratedInvoiceRecord, mode: 'Draft' | 'Generated') => {
    const exists = invoices.some((i) => i.id === record.id);
    const next = exists
      ? invoices.map((i) => (i.id === record.id ? record : i))
      : [record, ...invoices];
    persistInvoices(next);
    setEditingInvoice(null);
    pushToast(
      'success',
      mode === 'Draft' ? 'Draft Saved' : 'Invoice Generated',
      `${record.invoiceNumber} · ${record.clientName}`,
    );
  };

  const handleSaveBulk = (record: GeneratedInvoiceRecord) => {
    persistInvoices([record, ...invoices]);
    pushToast(
      'success',
      'Bulk Invoice Generated',
      `${record.invoiceNumber} (${record.employees?.length ?? 0} employees)`,
    );
  };

  const handleBulkGenerateSelected = () => {
    const selectedToGenerate = invoices.filter(
      (i) => selectedIds.has(i.id) && resolveInvoiceStatus(i) === 'Generate',
    );
    if (selectedToGenerate.length === 0) {
      pushToast('info', 'No pending invoices selected', 'Select invoices with Generate status.');
      return;
    }
    const nowIso = new Date().toISOString();
    const targetIds = new Set(selectedToGenerate.map((i) => i.id));
    const next = invoices.map((i) =>
      targetIds.has(i.id)
        ? {
            ...i,
            status: 'Sent' as const,
            invoiceStatus: 'Generated' as const,
            history: [
              ...(i.history || []),
              {
                id: `hist-${Date.now()}-${i.id}`,
                action: 'Invoice Generated (Bulk)',
                by: 'Priya Nair',
                at: nowIso,
              },
            ],
          }
        : i,
    );
    persistInvoices(next);
    setSelectedIds(new Set());
    pushToast(
      'success',
      `${selectedToGenerate.length} Invoice${selectedToGenerate.length === 1 ? '' : 's'} Generated`,
      'Status updated to Generated.',
    );
  };

  const openViewAndGenerateModal = (inv: GeneratedInvoiceRecord) => {
    const url = generateUnifiedInvoicePdf(inv, findClient(inv.clientName), {
      previewOnly: true,
    });
    setPreviewPdfUrl(url);
    setPreviewPdfInvoice(inv);
    setRevokeMode(false);
    setRevokeReason('');
  };

  const handleRevokeToBilling = (inv: GeneratedInvoiceRecord) => {
    const trimmed = revokeReason.trim();
    if (!trimmed) {
      pushToast('error', 'Reason is required', 'Please enter a reason for revoking to Billing.');
      return;
    }
    const next = invoices.filter((i) => i.id !== inv.id);
    persistInvoices(next);
    setPreviewPdfInvoice(null);
    setPreviewPdfUrl('');
    setRevokeMode(false);
    setRevokeReason('');
    pushToast(
      'info',
      'Revoked to Billing',
      `${inv.invoiceNumber} (${inv.clientName}) returned to Billing — ${trimmed}`,
    );
  };

  const handleGenerateInvoiceRow = (inv: GeneratedInvoiceRecord) => {
    const nowIso = new Date().toISOString();
    const next = invoices.map((i) =>
      i.id === inv.id
        ? {
            ...i,
            status: 'Sent' as const,
            invoiceStatus: 'Generated' as const,
            history: [
              ...(i.history || []),
              {
                id: `hist-${Date.now()}`,
                action: 'Invoice Generated',
                by: 'Priya Nair',
                at: nowIso,
              },
            ],
          }
        : i,
    );
    persistInvoices(next);
    pushToast('success', 'Invoice Generated', `${inv.invoiceNumber} status changed to Generated`);
  };

  const openSendToClientModal = (inv: GeneratedInvoiceRecord) => {
    const client = findClient(inv.clientName);
    const url = generateUnifiedInvoicePdf(inv, client, { previewOnly: true });
    setSendPdfUrl(url);
    setSendClientEmail(
      client?.email || `accounts@${inv.clientName.toLowerCase().replace(/[^a-z0-9]/g, '')}.com`,
    );
    setSendMailSubject(
      `Invoice ${inv.invoiceNumber} - ${inv.clientName} (${inv.billingMonth})`,
    );
    setSendMailBody(
      [
        `Dear ${client?.contactPerson || `${inv.clientName} Finance Team`},`,
        '',
        `Please find attached the Tax Invoice (${inv.invoiceNumber}) and approved Timesheet for ${inv.billingMonth}.`,
        '',
        `Invoice Number : ${inv.invoiceNumber}`,
        `PO / SOW       : ${inv.poNumber}`,
        `Billing Period : ${inv.billingMonth}`,
        `Net Amount     : ${formatINR(inv.netAmount ?? Math.round(inv.amount / 1.18))}`,
        `Total Amount   : ${formatINR(inv.amount)}`,
        '',
        'Kindly process the payment as per the agreed payment terms.',
        '',
        'Regards,',
        'Priya Nair',
        'iFocus Systec India Pvt. Ltd.',
      ].join('\n'),
    );
    setSendIncludeInvoice(true);
    setSendIncludeTimesheet(false);
    setSendPreviewTab('invoice');
    setSendModalInvoice(inv);
  };

  const handleConfirmSendToClient = () => {
    if (!sendModalInvoice) return;
    if (!sendIncludeInvoice && !sendIncludeTimesheet) {
      pushToast('error', 'Select at least one document', 'Choose Invoice and/or Time Sheet to send.');
      return;
    }
    const attachments = [
      sendIncludeInvoice ? `Invoice (${sendModalInvoice.invoiceNumber})` : '',
      sendIncludeTimesheet ? `Timesheet (${sendModalInvoice.billingMonth})` : '',
    ]
      .filter(Boolean)
      .join(' + ');

    const mailLink = document.createElement('a');
    mailLink.href = `mailto:${encodeURIComponent(sendClientEmail)}?subject=${encodeURIComponent(sendMailSubject)}&body=${encodeURIComponent(sendMailBody)}`;
    mailLink.click();

    const nowIso = new Date().toISOString();
    const next = invoices.map((i) =>
      i.id === sendModalInvoice.id
        ? {
            ...i,
            status: 'Sent' as const,
            invoiceStatus: 'Sent' as const,
            paymentStatus: 'Unpaid' as const,
            history: [
              ...(i.history || []),
              {
                id: `hist-${Date.now()}`,
                action: `Sent to Client (${sendClientEmail})`,
                by: 'Priya Nair',
                at: nowIso,
                note: attachments,
              },
            ],
          }
        : i,
    );
    persistInvoices(next);
    pushToast(
      'success',
      'Sent to Client',
      `${sendModalInvoice.invoiceNumber} sent to ${sendClientEmail} & moved to Payments`,
    );
    setSendModalInvoice(null);
    setSendPdfUrl('');
  };

  const handleSendInvoice = (inv: GeneratedInvoiceRecord) => {
    openSendToClientModal(inv);
  };

  const handleDuplicate = (inv: GeneratedInvoiceRecord) => {
    const nowIso = new Date().toISOString();
    const nextNo = getNextInvoiceNumber(invoices);
    const copy: GeneratedInvoiceRecord = {
      ...inv,
      id: `inv-dup-${Date.now()}`,
      invoiceNumber: nextNo,
      salesNumber: `SO-${nextNo.replace('INV-', '')}`,
      issueDate: nowIso.slice(0, 10),
      status: 'Draft',
      invoiceStatus: 'Draft',
      history: [
        {
          id: `hist-${Date.now()}`,
          action: `Duplicated from ${inv.invoiceNumber}`,
          by: 'Priya Nair',
          at: nowIso,
        },
      ],
    };
    persistInvoices([copy, ...invoices]);
    pushToast('success', 'Invoice Duplicated', `Created Draft ${nextNo}`);
  };

  const handleCancelInvoice = (inv: GeneratedInvoiceRecord) => {
    const nowIso = new Date().toISOString();
    const next = invoices.map((i) =>
      i.id === inv.id
        ? {
            ...i,
            invoiceStatus: 'Cancelled' as const,
            history: [
              ...(i.history || []),
              { id: `hist-${Date.now()}`, action: 'Cancelled', by: 'Priya Nair', at: nowIso },
            ],
          }
        : i,
    );
    persistInvoices(next);
    pushToast('info', 'Invoice Cancelled', inv.invoiceNumber);
  };

  const handleExportCsv = () => {
    exportToCsv(
      'invoices.csv',
      [
        { key: 'invoiceNumber', label: 'Invoice Number', getValue: (r) => r.invoiceNumber },
        { key: 'clientName', label: 'Client', getValue: (r) => r.clientName },
        {
          key: 'invoiceType',
          label: 'Invoice Type',
          getValue: (r) =>
            r.invoiceType || (r.employees && r.employees.length > 1 ? 'Bulk' : 'Single'),
        },
        { key: 'billingPeriod', label: 'Billing Period', getValue: (r) => r.billingMonth },
        {
          key: 'employees',
          label: 'Employees',
          getValue: (r) => (r.employees && r.employees.length > 0 ? r.employees.length : 1),
        },
        {
          key: 'netAmount',
          label: 'Net Amount',
          getValue: (r) => r.netAmount ?? Math.round(r.amount / 1.18),
        },
        { key: 'totalAmount', label: 'Total Amount', getValue: (r) => r.amount },
        { key: 'invoiceStatus', label: 'Invoice Status', getValue: (r) => resolveInvoiceStatus(r) },
      ],
      filtered,
    );
    pushToast('success', 'CSV Exported', `${filtered.length} invoice(s) downloaded.`);
  };

  const findClient = (name: string) =>
    state.clients.find((c) => c.clientName.toLowerCase() === name.toLowerCase());

  const buildRowActions = (inv: GeneratedInvoiceRecord): ActionMenuItem[] => {
    const status = resolveInvoiceStatus(inv);
    const items: ActionMenuItem[] = [
      {
        label: 'Preview PDF',
        icon: <FileText className="h-3.5 w-3.5 text-slate-500" />,
        onClick: () => {
          const url = generateUnifiedInvoicePdf(inv, findClient(inv.clientName), {
            previewOnly: true,
          });
          window.open(url, '_blank', 'noopener,noreferrer');
        },
      },
      {
        label: 'Download PDF',
        icon: <Download className="h-3.5 w-3.5 text-slate-500" />,
        onClick: () => {
          const file = generateUnifiedInvoicePdf(inv, findClient(inv.clientName));
          pushToast('success', 'PDF Downloaded', file);
        },
      },
    ];

    if (status === 'Generate') {
      items.push({
        label: 'View & Generate',
        icon: <CheckCircle2 className="h-3.5 w-3.5 text-blue-600" />,
        onClick: () => openViewAndGenerateModal(inv),
      });
    }
    if (status === 'Draft') {
      items.push({
        label: 'Edit Draft',
        icon: <Edit3 className="h-3.5 w-3.5 text-blue-600" />,
        onClick: () => {
          setEditingInvoice(inv);
          setSingleModalOpen(true);
        },
      });
    }
    if (status === 'Draft' || status === 'Generated') {
      items.push({
        label: 'Send Invoice',
        icon: <Send className="h-3.5 w-3.5 text-indigo-600" />,
        onClick: () => handleSendInvoice(inv),
      });
    }
    items.push({
      label: 'Duplicate Invoice',
      icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
      onClick: () => handleDuplicate(inv),
    });
    items.push({
      label: 'View History',
      icon: <History className="h-3.5 w-3.5 text-slate-500" />,
      onClick: () => setHistoryInvoice(inv),
    });
    if (status !== 'Cancelled') {
      items.push({
        label: 'Cancel Invoice',
        icon: <Ban className="h-3.5 w-3.5" />,
        destructive: true,
        onClick: () => handleCancelInvoice(inv),
      });
    }
    return items;
  };

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-slate-900">Invoices</h1>

        <div className="relative" ref={createMenuRef}>
          <button
            type="button"
            onClick={() => setCreateMenuOpen((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Create Invoice
            <ChevronDown className="h-4 w-4" />
          </button>

          {createMenuOpen && (
            <div className="absolute right-0 z-30 mt-1.5 w-48 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
              <button
                type="button"
                onClick={() => {
                  setCreateMenuOpen(false);
                  setEditingInvoice(null);
                  setSingleModalOpen(true);
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700"
              >
                <User className="h-4 w-4 text-blue-600" />
                Single Invoice
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreateMenuOpen(false);
                  setBulkModalOpen(true);
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700"
              >
                <Layers className="h-4 w-4 text-blue-600" />
                Bulk Invoice
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Compact White KPI Cards (matching Billing page) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Total Invoices</div>
            <div className="text-lg font-bold text-slate-900">{summary.totalCount}</div>
          </div>
          <FileText className="h-4 w-4 text-slate-400" />
        </div>
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Generated</div>
            <div className="text-lg font-bold text-blue-700">{summary.generatedCount}</div>
          </div>
          <CheckCircle2 className="h-4 w-4 text-blue-600" />
        </div>
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Sent</div>
            <div className="text-lg font-bold text-emerald-700">{summary.sentCount}</div>
          </div>
          <Send className="h-4 w-4 text-emerald-600" />
        </div>
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <div>
            <div className="text-[11px] font-medium text-slate-500">To Generate</div>
            <div className="text-lg font-bold text-slate-700">{summary.draftCount}</div>
          </div>
          <Clock className="h-4 w-4 text-amber-500" />
        </div>
      </div>

      {/* Toolbar (matching Billing page): Search -> Filters -> Columns -> Status -> CSV Export */}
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
            placeholder="Search Invoice Number, Client, or PO/SOW..."
            className="h-10 w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
        </div>

        {/* Filters Popover */}
        <div className="relative" ref={filterRef}>
          <button
            type="button"
            onClick={() => {
              setDraftFilters(appliedFilters);
              setFilterSearch('');
              setFiltersOpen((v) => !v);
            }}
            className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-[13px] font-medium transition-colors ${
              filtersOpen || activeFilterCount > 0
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

          {filtersOpen && (
            <div className="absolute right-0 z-30 mt-1.5 w-[390px] rounded-xl border border-neutral-200 bg-white shadow-xl">
              <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
                <span className="text-sm font-semibold text-neutral-900">Filters</span>
                <button
                  type="button"
                  onClick={() => {
                    setDraftFilters(DEFAULT_FILTERS);
                    setAppliedFilters(DEFAULT_FILTERS);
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
                {(showField('Client') || showField('Invoice Type')) && (
                  <div className="space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                      CLIENT &amp; TYPE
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
                            <option value="All">All Clients</option>
                            {clientOptions.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      {showField('Invoice Type') && (
                        <div>
                          <label className="mb-1 block text-xs font-medium text-neutral-700">
                            Invoice Type
                          </label>
                          <select
                            value={draftFilters.invoiceType}
                            onChange={(e) =>
                              setDraftFilters((p) => ({
                                ...p,
                                invoiceType: e.target.value as 'All' | InvoiceType,
                              }))
                            }
                            className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                          >
                            <option value="All">All Types</option>
                            <option value="Single">Single</option>
                            <option value="Bulk">Bulk</option>
                          </select>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {(showField('Billing Period') ||
                  showField('PO/SOW') ||
                  showField('Invoice Date')) && (
                  <div className="space-y-2.5 border-t border-neutral-100 pt-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                      PERIOD, PO &amp; DATE
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {showField('Billing Period') && (
                        <div>
                          <label className="mb-1 block text-xs font-medium text-neutral-700">
                            Billing Period
                          </label>
                          <input
                            type="month"
                            value={draftFilters.billingPeriod}
                            onChange={(e) =>
                              setDraftFilters((p) => ({ ...p, billingPeriod: e.target.value }))
                            }
                            className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                      )}
                      {showField('PO/SOW') && (
                        <div>
                          <label className="mb-1 block text-xs font-medium text-neutral-700">
                            PO / SOW
                          </label>
                          <input
                            type="text"
                            value={draftFilters.poSearch}
                            onChange={(e) =>
                              setDraftFilters((p) => ({ ...p, poSearch: e.target.value }))
                            }
                            placeholder="Search PO / SOW..."
                            className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                      )}
                      {showField('Invoice Date') && (
                        <div className="sm:col-span-2">
                          <label className="mb-1 block text-xs font-medium text-neutral-700">
                            Invoice Date Range
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="date"
                              value={draftFilters.dateFrom}
                              onChange={(e) =>
                                setDraftFilters((p) => ({ ...p, dateFrom: e.target.value }))
                              }
                              className="w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                            />
                            <input
                              type="date"
                              value={draftFilters.dateTo}
                              onChange={(e) =>
                                setDraftFilters((p) => ({ ...p, dateTo: e.target.value }))
                              }
                              className="w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-neutral-100 px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => setFiltersOpen(false)}
                  className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAppliedFilters(draftFilters);
                    setPage(1);
                    setFiltersOpen(false);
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
          columns={INVOICE_COLUMNS}
          visibleKeys={visibleColumns}
          onToggle={toggleColumn}
        />

        {/* Status Dropdown outside Filters */}
        <select
          aria-label="Filter by Status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'All' | UnifiedInvoiceStatus);
            setPage(1);
          }}
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
        >
          <option value="All">Status: All</option>
          <option value="Generate">Generate</option>
          <option value="Draft">Draft</option>
          <option value="Generated">Generated</option>
          <option value="Sent">Sent</option>
          <option value="Acknowledged">Acknowledged</option>
          <option value="Cancelled">Cancelled</option>
        </select>

        {selectedIds.size > 0 && (
          <button
            type="button"
            onClick={handleBulkGenerateSelected}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-blue-700"
          >
            <CheckCircle2 className="h-4 w-4" />
            Generate ({selectedIds.size})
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

      {/* Consolidated Invoice Table (No Payment Status column) */}
      <div
        ref={tableContainerRef}
        className="overflow-hidden rounded-xl border border-slate-200 bg-white"
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="sticky left-0 z-20 w-[44px] min-w-[44px] bg-slate-50 px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="Select all invoices on page"
                    checked={
                      pagedRows.length > 0 && pagedRows.every((r) => selectedIds.has(r.id))
                    }
                    onChange={(e) => {
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) pagedRows.forEach((r) => next.add(r.id));
                        else pagedRows.forEach((r) => next.delete(r.id));
                        return next;
                      });
                    }}
                    className="rounded border-slate-300 accent-blue-600"
                  />
                </th>
                <th className="sticky left-[44px] z-20 w-[140px] min-w-[140px] bg-slate-50 px-3.5 py-2.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('invoiceNumber')}
                    className="inline-flex items-center gap-1 hover:text-slate-800"
                  >
                    Invoice Number
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="sticky left-[184px] z-20 w-[170px] min-w-[170px] bg-slate-50 px-3.5 py-2.5 whitespace-nowrap">
                  Client
                </th>
                <th className="sticky left-[354px] z-20 w-[120px] min-w-[120px] border-r border-slate-200 bg-slate-50 px-3.5 py-2.5 whitespace-nowrap shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                  Invoice Type
                </th>
                {showCol('billingPeriod') && (
                  <th className="px-3.5 py-2.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('issueDate')}
                      className="inline-flex items-center gap-1 hover:text-slate-800"
                    >
                      Billing Period
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                )}
                {showCol('employees') && (
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Employees</th>
                )}
                {showCol('netAmount') && (
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Net Amount</th>
                )}
                {showCol('totalAmount') && (
                  <th className="px-3.5 py-2.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('amount')}
                      className="inline-flex items-center gap-1 hover:text-slate-800"
                    >
                      Total Amount
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                )}
                <th className="px-3.5 py-2.5 whitespace-nowrap">Invoice Status</th>
                <th className="px-3.5 py-2.5 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedRows.length === 0 ? (
                <tr>
                  <td colSpan={visibleColumns.length + 1} className="px-4 py-12 text-center">
                    <div className="mx-auto max-w-sm space-y-1">
                      <div className="text-sm font-semibold text-slate-800">No invoices found</div>
                      <p className="text-xs text-slate-500">
                        Try adjusting your filters or create a new Single or Bulk invoice.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                pagedRows.map((inv) => {
                  const invType: InvoiceType =
                    inv.invoiceType ||
                    (inv.employees && inv.employees.length > 1 ? 'Bulk' : 'Single');
                  const empCount =
                    inv.employees && inv.employees.length > 0 ? inv.employees.length : 1;
                  const netAmt = inv.netAmount ?? Math.round(inv.amount / 1.18);
                  const invStatus = resolveInvoiceStatus(inv);
                  const isExpanded = expandedInvoiceId === inv.id;

                  return (
                    <React.Fragment key={inv.id}>
                      <tr
                        onClick={() =>
                          setExpandedInvoiceId((prev) => (prev === inv.id ? null : inv.id))
                        }
                        className="group cursor-pointer hover:bg-slate-50"
                      >
                        <td
                          onClick={(e) => e.stopPropagation()}
                          className="sticky left-0 z-10 w-[44px] min-w-[44px] bg-white px-3 py-2.5 group-hover:bg-slate-50"
                        >
                          <input
                            type="checkbox"
                            checked={selectedIds.has(inv.id)}
                            onChange={(e) => {
                              setSelectedIds((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(inv.id);
                                else next.delete(inv.id);
                                return next;
                              });
                            }}
                            className="rounded border-slate-300 accent-blue-600"
                          />
                        </td>
                        <td className="sticky left-[44px] z-10 w-[140px] min-w-[140px] bg-white px-3.5 py-2.5 whitespace-nowrap group-hover:bg-slate-50">
                          <div className="font-mono text-xs font-semibold text-slate-900">
                            {inv.invoiceNumber}
                          </div>
                          <div className="text-[11px] text-slate-400">{inv.issueDate}</div>
                        </td>
                        <td className="sticky left-[184px] z-10 w-[170px] min-w-[170px] bg-white px-3.5 py-2.5 whitespace-nowrap group-hover:bg-slate-50">
                          <div className="font-medium text-slate-800">{inv.clientName}</div>
                          <div className="max-w-[145px] truncate font-mono text-[11px] text-slate-400">
                            {inv.poNumber}
                          </div>
                        </td>
                        <td className="sticky left-[354px] z-10 w-[120px] min-w-[120px] border-r border-slate-200 bg-white px-3.5 py-2.5 whitespace-nowrap shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)] group-hover:bg-slate-50">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                              invType === 'Bulk'
                                ? 'border-purple-200 bg-purple-50 text-purple-700'
                                : 'border-sky-200 bg-sky-50 text-sky-700'
                            }`}
                          >
                            {invType === 'Bulk' ? (
                              <Layers className="h-3 w-3" />
                            ) : (
                              <User className="h-3 w-3" />
                            )}
                            {invType}
                          </span>
                        </td>
                        {showCol('billingPeriod') && (
                          <td className="px-3.5 py-2.5 text-slate-700 whitespace-nowrap">
                            {inv.billingMonth}
                          </td>
                        )}
                        {showCol('employees') && (
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedInvoiceId((prev) => (prev === inv.id ? null : inv.id))
                              }
                              title="Toggle employee table"
                              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                                isExpanded
                                  ? 'border-blue-300 bg-blue-50 text-blue-700'
                                  : 'border-slate-200 bg-slate-50 text-blue-700 hover:border-blue-200 hover:bg-blue-50'
                              }`}
                            >
                              {empCount > 1 ? (
                                <Users className="h-3.5 w-3.5 text-blue-600" />
                              ) : (
                                <User className="h-3.5 w-3.5 text-blue-600" />
                              )}
                              {empCount}
                            </button>
                          </td>
                        )}
                        {showCol('netAmount') && (
                          <td className="px-3.5 py-2.5 text-slate-700 whitespace-nowrap">
                            {formatINR(netAmt)}
                          </td>
                        )}
                        {showCol('totalAmount') && (
                          <td className="px-3.5 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                            {formatINR(inv.amount)}
                          </td>
                        )}
                        <td
                          onClick={(e) => e.stopPropagation()}
                          className="px-3.5 py-2.5 whitespace-nowrap"
                        >
                          {invStatus === 'Generate' || invStatus === 'Generated' ? (
                            <InvoiceStatusDropdown
                              invoiceNumber={inv.invoiceNumber}
                              status={invStatus}
                              onViewAndGenerate={() => openViewAndGenerateModal(inv)}
                              onSendToClient={() => openSendToClientModal(inv)}
                            />
                          ) : (
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${getStatusBadgeClass(invStatus)}`}
                            >
                              {invStatus}
                            </span>
                          )}
                        </td>
                        <td
                          onClick={(e) => e.stopPropagation()}
                          className="px-3.5 py-2.5 text-right whitespace-nowrap"
                        >
                          <ActionMenu
                            items={buildRowActions(inv)}
                            ariaLabel={`Actions for ${inv.invoiceNumber}`}
                          />
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/70">
                          <td
                            colSpan={visibleColumns.length + 1}
                            className="border-b border-slate-200 p-0"
                          >
                            <div className="sticky left-0 w-[calc(100vw-290px)] max-w-full p-3">
                              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                                <table className="w-full border-collapse text-left text-xs">
                                  <thead>
                                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                                      <th className="px-3 py-2 whitespace-nowrap">Invoice Number</th>
                                      <th className="px-3 py-2 whitespace-nowrap">Sales Number</th>
                                      <th className="px-3 py-2 whitespace-nowrap">Reference Number</th>
                                      <th className="px-3 py-2 whitespace-nowrap">Date</th>
                                      <th className="px-3 py-2 whitespace-nowrap">PO Number</th>
                                      <th className="px-3 py-2 whitespace-nowrap">Employee Name and ID</th>
                                      <th className="px-3 py-2 whitespace-nowrap">Service Render</th>
                                      <th className="px-3 py-2 whitespace-nowrap">Remark</th>
                                      <th className="px-3 py-2 whitespace-nowrap">Working Days</th>
                                      <th className="px-3 py-2 whitespace-nowrap">Days Worked</th>
                                      <th className="px-3 py-2 whitespace-nowrap">Billing Rate</th>
                                      <th className="px-3 py-2 whitespace-nowrap">Billing Amount</th>
                                      <th className="px-3 py-2 whitespace-nowrap">GST (if applicable)</th>
                                      <th className="px-3 py-2 whitespace-nowrap">Invoice Amount</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {(inv.employees && inv.employees.length > 0
                                      ? inv.employees
                                      : [
                                          {
                                            employeeName: inv.employeeNameAndId,
                                            employeeId: '',
                                            poNumber: inv.poNumber,
                                            serviceDescription: 'IT Consulting & Software Services',
                                            workingDays: 22,
                                            daysWorked: 22,
                                            billingRate:
                                              inv.netAmount ?? Math.round(inv.amount / 1.18),
                                            netAmount:
                                              inv.netAmount ?? Math.round(inv.amount / 1.18),
                                            gstRate: 18,
                                            totalAmount: inv.amount,
                                          },
                                        ]
                                    ).map((line, idx) => (
                                      <tr key={idx} className="hover:bg-slate-50/70">
                                        <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                                          {inv.invoiceNumber}
                                        </td>
                                        <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                                          {inv.salesNumber}
                                        </td>
                                        <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                                          {inv.referenceNumber}
                                        </td>
                                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                                          {inv.issueDate}
                                        </td>
                                        <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                                          {line.poNumber}
                                        </td>
                                        <td className="px-3 py-2 font-medium text-slate-900 whitespace-nowrap">
                                          {line.employeeId
                                            ? `${line.employeeName} (${line.employeeId})`
                                            : line.employeeName}
                                        </td>
                                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                                          {line.serviceDescription ||
                                            'IT Consulting & Software Services'}
                                        </td>
                                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                                          {inv.billingMonth}
                                        </td>
                                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                                          {line.workingDays}
                                        </td>
                                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                                          {line.daysWorked}
                                        </td>
                                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                                          {formatINR(line.billingRate)}
                                        </td>
                                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                                          {formatINR(line.netAmount)}
                                        </td>
                                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                                          {line.gstRate}%
                                        </td>
                                        <td className="px-3 py-2 font-semibold text-slate-900 whitespace-nowrap">
                                          {formatINR(line.totalAmount)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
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

      {/* Single Invoice Modal */}
      <SingleInvoiceModal
        open={singleModalOpen}
        onClose={() => {
          setSingleModalOpen(false);
          setEditingInvoice(null);
        }}
        clients={state.clients}
        purchaseOrders={state.purchaseOrders}
        timesheets={state.timesheets}
        existingInvoices={invoices}
        editingInvoice={editingInvoice}
        onSave={handleSaveSingle}
      />

      {/* Bulk Invoice Modal */}
      <BulkInvoiceModal
        open={bulkModalOpen}
        onClose={() => setBulkModalOpen(false)}
        clients={state.clients}
        purchaseOrders={state.purchaseOrders}
        timesheets={state.timesheets}
        existingInvoices={invoices}
        onGenerateBulk={handleSaveBulk}
      />

      {/* View & Generate Exact PDF Modal */}
      {previewPdfInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => {
              setPreviewPdfInvoice(null);
              setRevokeMode(false);
            }}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {previewPdfInvoice.invoiceNumber} — {previewPdfInvoice.clientName} (Tax Invoice Preview)
                </h2>
                <p className="text-xs text-slate-500">
                  {previewPdfInvoice.billingMonth} · {formatINR(previewPdfInvoice.amount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewPdfInvoice(null);
                  setRevokeMode(false);
                }}
                aria-label="Close preview"
                className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 bg-slate-100 p-3 overflow-hidden">
              {previewPdfUrl ? (
                <iframe
                  title={`PDF Preview ${previewPdfInvoice.invoiceNumber}`}
                  src={previewPdfUrl}
                  className="h-full w-full rounded border border-slate-300 bg-white"
                />
              ) : null}
            </div>

            {revokeMode && (
              <div className="border-t border-rose-200 bg-rose-50/70 px-5 py-3">
                <label className="mb-1 block text-xs font-semibold text-rose-800">
                  Reason for Revoking to Billing (required)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={revokeReason}
                    onChange={(e) => setRevokeReason(e.target.value)}
                    placeholder="Enter reason (e.g. Incorrect days worked or PO number)..."
                    className="flex-1 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setRevokeMode(false)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRevokeToBilling(previewPdfInvoice)}
                    className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
                  >
                    Confirm Revoke
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => {
                  const file = generateUnifiedInvoicePdf(
                    previewPdfInvoice,
                    findClient(previewPdfInvoice.clientName),
                  );
                  pushToast('success', 'PDF Downloaded', file);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Download PDF
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewPdfInvoice(null);
                    setRevokeMode(false);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => setRevokeMode(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-4 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                >
                  <Ban className="h-3.5 w-3.5" />
                  Revoke
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleGenerateInvoiceRow(previewPdfInvoice);
                    setPreviewPdfInvoice(null);
                    setRevokeMode(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Generate Invoice
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Send to Client Modal (Left: Checkboxes + Email | Right: Timesheet & Invoice Preview) */}
      {sendModalInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setSendModalInvoice(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Send to Client — {sendModalInvoice.invoiceNumber} ({sendModalInvoice.clientName})
                </h2>
                <p className="text-xs text-slate-500">
                  {sendModalInvoice.billingMonth} · {formatINR(sendModalInvoice.amount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSendModalInvoice(null)}
                aria-label="Close send modal"
                className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid flex-1 grid-cols-1 overflow-hidden md:grid-cols-12">
              {/* Left Side: Client Email & Document Checkboxes */}
              <div className="space-y-5 border-b border-slate-200 bg-slate-50/60 p-5 md:col-span-4 md:border-r md:border-b-0">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Client Email ID
                  </label>
                  <input
                    type="email"
                    value={sendClientEmail}
                    onChange={(e) => setSendClientEmail(e.target.value)}
                    placeholder="client@company.com"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div className="space-y-2.5">
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Select Documents to Send
                  </div>

                  <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5 hover:border-blue-300">
                    <input
                      type="checkbox"
                      checked={sendIncludeInvoice}
                      onChange={(e) => {
                        setSendIncludeInvoice(e.target.checked);
                        if (e.target.checked) setSendPreviewTab('invoice');
                        else if (sendIncludeTimesheet) setSendPreviewTab('timesheet');
                      }}
                      className="rounded border-slate-300 accent-blue-600"
                    />
                    <div>
                      <div className="text-xs font-semibold text-slate-800">Invoice</div>
                      <div className="text-[11px] text-slate-500">
                        {sendModalInvoice.invoiceNumber} PDF (Default)
                      </div>
                    </div>
                  </label>

                  <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5 hover:border-blue-300">
                    <input
                      type="checkbox"
                      checked={sendIncludeTimesheet}
                      onChange={(e) => {
                        setSendIncludeTimesheet(e.target.checked);
                        if (e.target.checked) setSendPreviewTab('timesheet');
                        else if (sendIncludeInvoice) setSendPreviewTab('invoice');
                      }}
                      className="rounded border-slate-300 accent-blue-600"
                    />
                    <div>
                      <div className="text-xs font-semibold text-slate-800">Time Sheet</div>
                      <div className="text-[11px] text-slate-500">
                        Approved attendance for {sendModalInvoice.billingMonth}
                      </div>
                    </div>
                  </label>
                </div>

                <div className="rounded-lg border border-blue-100 bg-blue-50/60 p-3 text-[11px] text-blue-800">
                  Once sent, status changes to <strong>Sent</strong> and this invoice moves to{' '}
                  <strong>Payments</strong>.
                </div>
              </div>

              {/* Right Side: Live Preview of Invoice & Time Sheet */}
              <div className="flex flex-col overflow-hidden bg-slate-100 md:col-span-8">
                <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-4 py-2">
                  {sendIncludeInvoice && (
                    <button
                      type="button"
                      onClick={() => setSendPreviewTab('invoice')}
                      className={`rounded-md px-3 py-1 text-xs font-medium ${
                        sendPreviewTab === 'invoice'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      Invoice Preview
                    </button>
                  )}
                  {sendIncludeTimesheet && (
                    <button
                      type="button"
                      onClick={() => setSendPreviewTab('timesheet')}
                      className={`rounded-md px-3 py-1 text-xs font-medium ${
                        sendPreviewTab === 'timesheet'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      Time Sheet Preview
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSendPreviewTab('mail')}
                    className={`rounded-md px-3 py-1 text-xs font-medium ${
                      sendPreviewTab === 'mail'
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Mail Template
                  </button>
                </div>

                <div className="flex-1 overflow-auto p-3">
                  {sendPreviewTab === 'mail' ? (
                    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
                      <div className="text-xs font-bold text-slate-900">
                        Client Email Template
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          To
                        </label>
                        <input
                          type="text"
                          readOnly
                          value={sendClientEmail}
                          className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Subject
                        </label>
                        <input
                          type="text"
                          value={sendMailSubject}
                          onChange={(e) => setSendMailSubject(e.target.value)}
                          className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                          Message Body
                        </label>
                        <textarea
                          rows={12}
                          value={sendMailBody}
                          onChange={(e) => setSendMailBody(e.target.value)}
                          className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 font-sans text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  ) : !sendIncludeInvoice && !sendIncludeTimesheet ? (
                    <div className="flex h-full items-center justify-center text-xs text-slate-500">
                      Select Invoice or Time Sheet on the left to preview.
                    </div>
                  ) : sendPreviewTab === 'invoice' && sendIncludeInvoice ? (
                    <iframe
                      title={`Send Invoice Preview ${sendModalInvoice.invoiceNumber}`}
                      src={sendPdfUrl}
                      className="h-full w-full rounded border border-slate-300 bg-white"
                    />
                  ) : (
                    <div className="space-y-4">
                      {(sendModalInvoice.employees && sendModalInvoice.employees.length > 0
                        ? sendModalInvoice.employees
                        : [
                            {
                              timesheetId: '',
                              employeeId: '',
                              employeeName: sendModalInvoice.employeeNameAndId,
                              poNumber: sendModalInvoice.poNumber,
                              workingDays: 22,
                              daysWorked: 22,
                            },
                          ]
                      ).map((line, idx) => {
                        const periodCode = sendModalInvoice.billingPeriodCode || '2026-12';
                        const matchedTs = state.timesheets.find(
                          (t) =>
                            (line.timesheetId && t.id === line.timesheetId) ||
                            (t.employeeId === line.employeeId &&
                              t.month === periodCode &&
                              t.status === 'Approved') ||
                            (t.employeeId === line.employeeId && t.month === periodCode),
                        );
                        const entryDates = matchedTs
                          ? Object.keys(matchedTs.entries).sort()
                          : [];
                        const isAmagi =
                          sendModalInvoice.clientName.trim().toLowerCase() === 'amagi';

                        if (isAmagi) {
                          const [yr, mo] = periodCode.split('-').map(Number);
                          const daysInMonth =
                            yr && mo ? new Date(yr, mo, 0).getDate() : 31;
                          const allDates = Array.from({ length: daysInMonth }, (_, dIdx) => {
                            const dd = String(dIdx + 1).padStart(2, '0');
                            return `${periodCode}-${dd}`;
                          });
                          const dayCodes = allDates.map((d) => {
                            const dt = new Date(`${d}T00:00:00`);
                            const isWknd = dt.getDay() === 0 || dt.getDay() === 6;
                            if (isWknd) return 'WO';
                            const entry = matchedTs?.entries[d];
                            if (entry === '8hrs') return 'P';
                            if (entry === 'AL' || entry === 'SL') return 'A';
                            return entry ? 'P' : 'P';
                          });
                          const presentCount = dayCodes.filter((c) => c === 'P').length;
                          const leaveCount = dayCodes.filter((c) => c === 'A').length;
                          const absentCount = 0;
                          const payableCount = presentCount + leaveCount;
                          const endDateStr = `${periodCode}-${String(daysInMonth).padStart(2, '0')}`;

                          return (
                            <div
                              key={idx}
                              className="overflow-x-auto border border-slate-300 bg-white text-[11px] shadow-xs"
                            >
                              {/* Navy Title Banner */}
                              <div className="bg-[#002060] py-1.5 text-center text-xs font-bold text-white">
                                Time Sheet
                              </div>

                              {/* Metadata Grid */}
                              <table className="w-full border-collapse border-b border-slate-300">
                                <tbody>
                                  <tr className="border-b border-slate-200">
                                    <td className="border-r border-slate-200 px-2 py-1 font-bold text-slate-900 whitespace-nowrap">
                                      Employee Name:
                                    </td>
                                    <td className="border-r border-slate-200 px-2 py-1 text-slate-800 whitespace-nowrap">
                                      {line.employeeName}
                                    </td>
                                    <td className="border-r border-slate-200 px-2 py-1 font-bold text-slate-900 whitespace-nowrap">
                                      Employee ID:
                                    </td>
                                    <td className="border-r border-slate-200 px-2 py-1 text-slate-800 whitespace-nowrap">
                                      {line.employeeId || '—'}
                                    </td>
                                    <td className="border-r border-slate-200 px-2 py-1 font-bold text-slate-900 whitespace-nowrap">
                                      Notation
                                    </td>
                                    <td className="border-r border-slate-200 px-2 py-1 text-slate-700 whitespace-nowrap">
                                      P - Present (8hrs)
                                    </td>
                                    <td className="px-2 py-1 text-slate-700 whitespace-nowrap">
                                      A - Leave / Absent
                                    </td>
                                  </tr>
                                  <tr className="border-b border-slate-200">
                                    <td className="border-r border-slate-200 px-2 py-1 font-bold text-slate-900 whitespace-nowrap">
                                      Client Name:
                                    </td>
                                    <td className="border-r border-slate-200 px-2 py-1 text-slate-800 whitespace-nowrap">
                                      {sendModalInvoice.clientName}
                                    </td>
                                    <td className="border-r border-slate-200 px-2 py-1 font-bold text-slate-900 whitespace-nowrap">
                                      Time Period:
                                    </td>
                                    <td className="border-r border-slate-200 px-2 py-1 text-slate-800 whitespace-nowrap">
                                      {periodCode}-01 to {endDateStr}
                                    </td>
                                    <td className="border-r border-slate-200 px-2 py-1" />
                                    <td className="border-r border-slate-200 px-2 py-1 text-slate-700 whitespace-nowrap">
                                      H - Holiday
                                    </td>
                                    <td className="px-2 py-1 text-slate-700 whitespace-nowrap">
                                      WO - Week Off
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="border-r border-slate-200 px-2 py-1 font-bold text-slate-900 whitespace-nowrap">
                                      Reporting Manager:
                                    </td>
                                    <td className="border-r border-slate-200 px-2 py-1 text-slate-800 whitespace-nowrap">
                                      {matchedTs?.reportingManager || 'Shreeranjini'}
                                    </td>
                                    <td className="border-r border-slate-200 px-2 py-1 font-bold text-slate-900 whitespace-nowrap">
                                      Payable Days:
                                    </td>
                                    <td className="border-r border-slate-200 px-2 py-1 font-semibold text-slate-900">
                                      {payableCount}
                                    </td>
                                    <td colSpan={3} className="px-2 py-1" />
                                  </tr>
                                </tbody>
                              </table>

                              {/* Green Month Banner */}
                              <div className="bg-[#008a2e] py-1 text-center text-xs font-bold italic text-white">
                                {sendModalInvoice.billingMonth}
                              </div>

                              {/* Day-by-Day Horizontal Grid */}
                              <table className="w-full border-collapse text-center">
                                <thead>
                                  <tr className="bg-[#002060] font-bold text-white">
                                    <th className="border border-slate-400 px-2 py-1 whitespace-nowrap">
                                      Employee ID
                                    </th>
                                    <th className="border border-slate-400 px-2 py-1 whitespace-nowrap">
                                      Employee Name
                                    </th>
                                    <th className="border border-slate-400 px-2 py-1 whitespace-nowrap">
                                      Client Name
                                    </th>
                                    {allDates.map((d, dIdx) => (
                                      <th
                                        key={d}
                                        className="min-w-[24px] border border-slate-400 px-1 py-1"
                                      >
                                        {String(dIdx + 1).padStart(2, '0')}
                                      </th>
                                    ))}
                                    <th className="border border-slate-400 px-2 py-1 whitespace-nowrap">
                                      Present
                                    </th>
                                    <th className="border border-slate-400 px-2 py-1 whitespace-nowrap">
                                      Leave
                                    </th>
                                    <th className="border border-slate-400 px-2 py-1 whitespace-nowrap">
                                      Absent
                                    </th>
                                    <th className="border border-slate-400 px-2 py-1 whitespace-nowrap">
                                      Payable
                                    </th>
                                  </tr>
                                  <tr className="bg-slate-200 font-semibold text-slate-800">
                                    <th className="border border-slate-300 px-2 py-1" />
                                    <th className="border border-slate-300 px-2 py-1" />
                                    <th className="border border-slate-300 px-2 py-1" />
                                    {allDates.map((d) => {
                                      const dayName = new Date(`${d}T00:00:00`).toLocaleDateString(
                                        'en-US',
                                        { weekday: 'short' },
                                      );
                                      return (
                                        <th
                                          key={d}
                                          className="border border-slate-300 px-1 py-1 text-[10px]"
                                        >
                                          {dayName}
                                        </th>
                                      );
                                    })}
                                    <th className="border border-slate-300 px-2 py-1">Days</th>
                                    <th className="border border-slate-300 px-2 py-1">Days</th>
                                    <th className="border border-slate-300 px-2 py-1">Days</th>
                                    <th className="border border-slate-300 px-2 py-1">Days</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  <tr className="bg-white text-slate-900">
                                    <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap">
                                      {line.employeeId || '—'}
                                    </td>
                                    <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap">
                                      {line.employeeName}
                                    </td>
                                    <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap">
                                      {sendModalInvoice.clientName}
                                    </td>
                                    {dayCodes.map((code, cIdx) => (
                                      <td
                                        key={cIdx}
                                        className={`border border-slate-300 px-1 py-1.5 font-medium ${
                                          code === 'WO' ? 'bg-slate-200 font-bold text-slate-800' : ''
                                        }`}
                                      >
                                        {code}
                                      </td>
                                    ))}
                                    <td className="border border-slate-300 px-2 py-1.5 font-semibold">
                                      {presentCount}
                                    </td>
                                    <td className="border border-slate-300 px-2 py-1.5 font-semibold">
                                      {leaveCount}
                                    </td>
                                    <td className="border border-slate-300 px-2 py-1.5 font-semibold">
                                      {absentCount}
                                    </td>
                                    <td className="border border-slate-300 px-2 py-1.5 font-semibold">
                                      {payableCount}
                                    </td>
                                  </tr>
                                  <tr>
                                    <td
                                      colSpan={3}
                                      className="border border-slate-400 bg-[#002060] px-2 py-1.5 font-bold text-white"
                                    >
                                      Total Summary
                                    </td>
                                    {allDates.map((d) => (
                                      <td
                                        key={d}
                                        className="border border-slate-300 bg-slate-200 px-1 py-1.5"
                                      />
                                    ))}
                                    <td className="border border-slate-300 bg-slate-200 px-2 py-1.5 font-bold text-slate-900">
                                      {presentCount}
                                    </td>
                                    <td className="border border-slate-300 bg-slate-200 px-2 py-1.5 font-bold text-slate-900">
                                      {leaveCount}
                                    </td>
                                    <td className="border border-slate-300 bg-slate-200 px-2 py-1.5 font-bold text-slate-900">
                                      {absentCount}
                                    </td>
                                    <td className="border border-slate-300 bg-slate-200 px-2 py-1.5 font-bold text-slate-900">
                                      {payableCount}
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          );
                        }

                        return (
                          <div
                            key={idx}
                            className="rounded-lg border border-slate-200 bg-white p-4"
                          >
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                              <div>
                                <div className="text-xs font-bold text-slate-900">
                                  {sendModalInvoice.clientName} Approved Timesheet —{' '}
                                  {line.employeeName}
                                  {line.employeeId ? ` (${line.employeeId})` : ''}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  PO: {line.poNumber} · {sendModalInvoice.billingMonth} · Days Worked:{' '}
                                  <strong>{line.daysWorked}</strong> / {line.workingDays}
                                </div>
                              </div>
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                                <CheckCircle2 className="h-3 w-3" />
                                Approved by {matchedTs?.managerReviewedBy || 'Reporting Manager'}
                              </span>
                            </div>

                            {entryDates.length > 0 ? (
                              <div className="max-h-64 overflow-y-auto rounded border border-slate-200">
                                <table className="w-full border-collapse text-left text-[11px]">
                                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                                    <tr>
                                      <th className="px-2.5 py-1.5">Date</th>
                                      <th className="px-2.5 py-1.5">Day</th>
                                      <th className="px-2.5 py-1.5">Attendance</th>
                                      <th className="px-2.5 py-1.5">Hours</th>
                                      <th className="px-2.5 py-1.5">Client</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {entryDates.map((d) => {
                                      const code = matchedTs!.entries[d];
                                      const dt = new Date(`${d}T00:00:00`);
                                      const dayName = dt.toLocaleDateString('en-US', {
                                        weekday: 'short',
                                      });
                                      const isWknd = dt.getDay() === 0 || dt.getDay() === 6;
                                      const label =
                                        code === '8hrs'
                                          ? 'Present (8 hrs)'
                                          : code === 'AL'
                                            ? 'Annual Leave'
                                            : code === 'SL'
                                              ? 'Sick Leave'
                                              : isWknd
                                                ? 'Weekend'
                                                : '—';
                                      return (
                                        <tr
                                          key={d}
                                          className={isWknd ? 'bg-slate-50/70 text-slate-400' : ''}
                                        >
                                          <td className="px-2.5 py-1 font-mono">{d}</td>
                                          <td className="px-2.5 py-1">{dayName}</td>
                                          <td className="px-2.5 py-1 font-medium">{label}</td>
                                          <td className="px-2.5 py-1">
                                            {code === '8hrs' ? '8' : '0'}
                                          </td>
                                          <td className="px-2.5 py-1">
                                            {sendModalInvoice.clientName}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            ) : (
                              <div className="rounded border border-slate-100 bg-slate-50 p-3 text-xs text-slate-500">
                                Approved summary: {line.daysWorked} working days logged out of{' '}
                                {line.workingDays} days.
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setSendModalInvoice(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSendToClient}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Send className="h-3.5 w-3.5" />
                Send to Client
              </button>
            </div>
          </div>
        </div>
      )}

      {/* History Modal */}
      {historyInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setHistoryInvoice(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-sm font-bold text-slate-900">
                History — {historyInvoice.invoiceNumber}
              </h2>
              <button
                type="button"
                onClick={() => setHistoryInvoice(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 max-h-64 space-y-2 overflow-y-auto text-xs">
              {(historyInvoice.history && historyInvoice.history.length > 0
                ? historyInvoice.history
                : [
                    {
                      id: 'h-0',
                      action: 'Created',
                      by: 'System',
                      at: historyInvoice.issueDate,
                    },
                  ]
              ).map((h) => (
                <div
                  key={h.id}
                  className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
                >
                  <div className="font-semibold text-slate-800">{h.action}</div>
                  <div className="text-[11px] text-slate-500">
                    {h.by} · {h.at}
                  </div>
                  {h.note && <div className="mt-0.5 text-slate-600">{h.note}</div>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
