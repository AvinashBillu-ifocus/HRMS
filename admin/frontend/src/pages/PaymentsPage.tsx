import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Download,
  Filter,
  Plus,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import { loadGeneratedInvoices, resolveInvoiceStatus } from '../services/billingStore';
import { exportToCsv } from '../utils/csvExport';
import { ColumnSelector, type ColumnOption } from '../components/ui/ColumnSelector';
import { Pagination } from '../components/ui/Pagination';

type PaymentMode = 'NEFT' | 'RTGS' | 'Wire Transfer' | 'Cheque';
type PaymentStatus = 'Received' | 'Processing';

interface PaymentRecord {
  id: string;
  referenceNo: string;
  invoiceNumber: string;
  clientName: string;
  paymentDate: string;
  mode: PaymentMode;
  amount: number;
  status: PaymentStatus;
}

interface PaymentFilters {
  client: string;
  mode: 'All' | PaymentMode;
  dateFrom: string;
  dateTo: string;
}

const DEFAULT_FILTERS: PaymentFilters = {
  client: 'All',
  mode: 'All',
  dateFrom: '',
  dateTo: '',
};

const PAYMENT_COLUMNS: ColumnOption[] = [
  { key: 'referenceNo', label: 'Reference #', required: true },
  { key: 'invoiceNumber', label: 'Invoice #', required: true },
  { key: 'clientName', label: 'Client', required: true },
  { key: 'paymentDate', label: 'Payment Date' },
  { key: 'mode', label: 'Mode' },
  { key: 'amount', label: 'Amount' },
  { key: 'status', label: 'Status', required: true },
  { key: 'action', label: 'Action', required: true },
];

function formatINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export const PaymentsPage: React.FC = () => {
  const { state, pushToast } = useHRMS();

  const initialPayments = useMemo<PaymentRecord[]>(() => {
    const sentInvoices = loadGeneratedInvoices().filter(
      (inv) => resolveInvoiceStatus(inv) === 'Sent',
    );
    const fromSent: PaymentRecord[] = sentInvoices.map((inv) => ({
      id: `pay-inv-${inv.id}`,
      referenceNo: inv.referenceNumber || `DUE-${inv.invoiceNumber}`,
      invoiceNumber: inv.invoiceNumber,
      clientName: inv.clientName,
      paymentDate: inv.issueDate,
      mode: 'NEFT',
      amount: inv.amount,
      status: inv.paymentStatus === 'Paid' ? 'Received' : 'Processing',
    }));

    const firstClient = state.clients[0]?.clientName || 'Adnet';
    const secondClient = state.clients[1]?.clientName || 'Amagi';
    return [
      ...fromSent,
      {
        id: 'pay-1',
        referenceNo: 'UTR202612290041',
        invoiceNumber: 'INV-2026-101',
        clientName: firstClient,
        paymentDate: '2026-12-29',
        mode: 'NEFT',
        amount: 320000,
        status: 'Received',
      },
      {
        id: 'pay-2',
        referenceNo: 'UTR202612300088',
        invoiceNumber: 'INV-2026-102',
        clientName: secondClient,
        paymentDate: '2026-12-30',
        mode: 'RTGS',
        amount: 295000,
        status: 'Processing',
      },
    ];
  }, [state.clients]);

  const [payments, setPayments] = useState<PaymentRecord[]>(initialPayments);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | PaymentStatus>('All');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterSearch, setFilterSearch] = useState('');
  const filterRef = useRef<HTMLDivElement>(null);
  const [draftFilters, setDraftFilters] = useState<PaymentFilters>(DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<PaymentFilters>(DEFAULT_FILTERS);
  const [visibleColumns, setVisibleColumns] = useState<string[]>(
    PAYMENT_COLUMNS.map((c) => c.key),
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [modalOpen, setModalOpen] = useState(false);
  const [formInvoice, setFormInvoice] = useState('');
  const [formClient, setFormClient] = useState('');
  const [formRef, setFormRef] = useState('');
  const [formMode, setFormMode] = useState<PaymentMode>('NEFT');
  const [formAmount, setFormAmount] = useState('');
  const [formDate, setFormDate] = useState(new Date().toISOString().slice(0, 10));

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

  const toggleColumn = (key: string) => {
    setVisibleColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };
  const showCol = (key: string) => visibleColumns.includes(key);

  const clientOptions = useMemo(
    () => Array.from(new Set(payments.map((p) => p.clientName).filter(Boolean))).sort(),
    [payments],
  );

  const activeFilterCount =
    (appliedFilters.client !== 'All' ? 1 : 0) +
    (appliedFilters.mode !== 'All' ? 1 : 0) +
    (appliedFilters.dateFrom ? 1 : 0) +
    (appliedFilters.dateTo ? 1 : 0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'All' && p.status !== statusFilter) return false;
      if (appliedFilters.client !== 'All' && p.clientName !== appliedFilters.client) return false;
      if (appliedFilters.mode !== 'All' && p.mode !== appliedFilters.mode) return false;
      if (appliedFilters.dateFrom && p.paymentDate < appliedFilters.dateFrom) return false;
      if (appliedFilters.dateTo && p.paymentDate > appliedFilters.dateTo) return false;
      if (!q) return true;
      return (
        p.referenceNo.toLowerCase().includes(q) ||
        p.invoiceNumber.toLowerCase().includes(q) ||
        p.clientName.toLowerCase().includes(q)
      );
    });
  }, [payments, search, statusFilter, appliedFilters]);

  const pagedRows = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize],
  );

  const totals = useMemo(() => {
    let received = 0;
    let processing = 0;
    for (const p of payments) {
      if (p.status === 'Received') received += p.amount;
      else processing += p.amount;
    }
    return { count: payments.length, received, processing };
  }, [payments]);

  const showField = (label: string) =>
    !filterSearch.trim() || label.toLowerCase().includes(filterSearch.trim().toLowerCase());

  const handleConfirmReceived = (id: string) => {
    setPayments((prev) =>
      prev.map((p) => (p.id === id ? { ...p, status: 'Received' } : p)),
    );
    pushToast('success', 'Payment reconciled', 'Marked as Received.');
  };

  const handleRecordPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(formAmount);
    if (!formClient.trim() || !formInvoice.trim() || !numericAmount || numericAmount <= 0) {
      pushToast('error', 'Invalid payment details', 'Fill in invoice, client, and amount.');
      return;
    }
    const created: PaymentRecord = {
      id: `pay-${Date.now()}`,
      referenceNo: formRef.trim() || `UTR${Date.now().toString().slice(-10)}`,
      invoiceNumber: formInvoice.trim(),
      clientName: formClient.trim(),
      paymentDate: formDate || new Date().toISOString().slice(0, 10),
      mode: formMode,
      amount: numericAmount,
      status: 'Received',
    };
    setPayments((prev) => [created, ...prev]);
    setModalOpen(false);
    setFormInvoice('');
    setFormClient('');
    setFormRef('');
    setFormAmount('');
    pushToast('success', 'Payment recorded', `${created.referenceNo} (${formatINR(created.amount)})`);
  };

  const handleExportCsv = () => {
    exportToCsv(
      'payments.csv',
      [
        { key: 'referenceNo', label: 'Reference #', getValue: (r) => r.referenceNo },
        { key: 'invoiceNumber', label: 'Invoice #', getValue: (r) => r.invoiceNumber },
        { key: 'clientName', label: 'Client', getValue: (r) => r.clientName },
        { key: 'paymentDate', label: 'Payment Date', getValue: (r) => r.paymentDate },
        { key: 'mode', label: 'Mode', getValue: (r) => r.mode },
        { key: 'amount', label: 'Amount', getValue: (r) => r.amount },
        { key: 'status', label: 'Status', getValue: (r) => r.status },
      ],
      filtered,
    );
    pushToast('success', 'CSV Exported', `${filtered.length} payment record(s) downloaded.`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-slate-900">Payments</h1>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          Record Payment
        </button>
      </div>

      {/* Compact White KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Total Transactions</div>
            <div className="text-lg font-bold text-slate-900">{totals.count}</div>
          </div>
          <CreditCard className="h-4 w-4 text-slate-400" />
        </div>
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Total Received</div>
            <div className="text-lg font-bold text-emerald-700">{formatINR(totals.received)}</div>
          </div>
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
        </div>
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <div>
            <div className="text-[11px] font-medium text-slate-500">In Processing</div>
            <div className="text-lg font-bold text-amber-700">{formatINR(totals.processing)}</div>
          </div>
          <Wallet className="h-4 w-4 text-amber-500" />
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
            placeholder="Search reference, invoice, or client..."
            className="h-10 w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
        </div>

        {/* Filters Dropdown Popover */}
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
            <div className="absolute right-0 z-30 mt-1.5 w-[380px] rounded-xl border border-neutral-200 bg-white shadow-xl">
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
                {(showField('Client') || showField('Mode')) && (
                  <div className="space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                      CLIENT &amp; MODE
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
                      {showField('Mode') && (
                        <div>
                          <label className="mb-1 block text-xs font-medium text-neutral-700">
                            Mode
                          </label>
                          <select
                            value={draftFilters.mode}
                            onChange={(e) =>
                              setDraftFilters((p) => ({
                                ...p,
                                mode: e.target.value as 'All' | PaymentMode,
                              }))
                            }
                            className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                          >
                            <option value="All">All Modes</option>
                            <option value="NEFT">NEFT</option>
                            <option value="RTGS">RTGS</option>
                            <option value="Wire Transfer">Wire Transfer</option>
                            <option value="Cheque">Cheque</option>
                          </select>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {showField('Payment Date') && (
                  <div className="space-y-2.5 border-t border-neutral-100 pt-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                      PAYMENT DATE
                    </div>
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

        <ColumnSelector
          columns={PAYMENT_COLUMNS}
          visibleKeys={visibleColumns}
          onToggle={toggleColumn}
        />

        <select
          aria-label="Filter by Status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'All' | PaymentStatus);
            setPage(1);
          }}
          className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
        >
          <option value="All">Status: All</option>
          <option value="Received">Received</option>
          <option value="Processing">Processing</option>
        </select>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-700 transition-colors hover:bg-slate-50"
        >
          <Download className="h-4 w-4 text-slate-500" />
          CSV Export
        </button>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Reference #</th>
                <th className="px-4 py-2.5">Invoice #</th>
                <th className="px-4 py-2.5">Client</th>
                {showCol('paymentDate') && <th className="px-4 py-2.5">Payment Date</th>}
                {showCol('mode') && <th className="px-4 py-2.5">Mode</th>}
                {showCol('amount') && <th className="px-4 py-2.5">Amount</th>}
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedRows.length === 0 ? (
                <tr>
                  <td colSpan={visibleColumns.length} className="px-4 py-10 text-center text-sm text-slate-500">
                    No payment records found.
                  </td>
                </tr>
              ) : (
                pagedRows.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-900">
                      {p.referenceNo}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{p.invoiceNumber}</td>
                    <td className="px-4 py-2.5 text-slate-800">{p.clientName}</td>
                    {showCol('paymentDate') && (
                      <td className="px-4 py-2.5 text-slate-600">{p.paymentDate}</td>
                    )}
                    {showCol('mode') && <td className="px-4 py-2.5 text-slate-700">{p.mode}</td>}
                    {showCol('amount') && (
                      <td className="px-4 py-2.5 font-medium text-slate-900">{formatINR(p.amount)}</td>
                    )}
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                          p.status === 'Received'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-amber-200 bg-amber-50 text-amber-700'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {p.status === 'Processing' ? (
                        <button
                          type="button"
                          onClick={() => handleConfirmReceived(p.id)}
                          className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                        >
                          Mark Received
                        </button>
                      ) : (
                        <span className="text-xs font-medium text-emerald-700">Reconciled</span>
                      )}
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

      {/* Record Payment Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-semibold text-slate-900">Record Payment</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleRecordPayment} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Invoice #</label>
                  <input
                    type="text"
                    required
                    value={formInvoice}
                    onChange={(e) => setFormInvoice(e.target.value)}
                    placeholder="INV-2026-103"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Client Name</label>
                  <input
                    type="text"
                    required
                    value={formClient}
                    onChange={(e) => setFormClient(e.target.value)}
                    placeholder="e.g. Amagi"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Reference / UTR #</label>
                <input
                  type="text"
                  value={formRef}
                  onChange={(e) => setFormRef(e.target.value)}
                  placeholder="UTR202612310001"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Payment Mode</label>
                  <select
                    value={formMode}
                    onChange={(e) => setFormMode(e.target.value as PaymentMode)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  >
                    <option value="NEFT">NEFT</option>
                    <option value="RTGS">RTGS</option>
                    <option value="Wire Transfer">Wire Transfer</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Amount (INR)</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={formAmount}
                    onChange={(e) => setFormAmount(e.target.value)}
                    placeholder="250000"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Payment Date</label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  Save Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
