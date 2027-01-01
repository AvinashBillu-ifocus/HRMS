import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Layers, Search, Users, X } from 'lucide-react';
import type { Client, PurchaseOrder, TimesheetRecord } from '../../types/hrms';
import {
  detectClientTemplate,
  type GeneratedInvoiceRecord,
  type InvoiceEmployeeLine,
  type InvoiceTemplateKey,
} from '../../services/billingStore';
import {
  buildInvoiceBillingCandidates,
  getNextInvoiceNumber,
} from '../../utils/invoiceBillingHelper';
import { formatMonthLabel } from '../../utils/timesheetUtils';

interface BulkInvoiceModalProps {
  open: boolean;
  onClose: () => void;
  clients: Client[];
  purchaseOrders: PurchaseOrder[];
  timesheets: TimesheetRecord[];
  existingInvoices: GeneratedInvoiceRecord[];
  onGenerateBulk: (invoice: GeneratedInvoiceRecord) => void;
}

function formatINR(val: number): string {
  return `₹${Math.round(val).toLocaleString('en-IN')}`;
}

export const BulkInvoiceModal: React.FC<BulkInvoiceModalProps> = ({
  open,
  onClose,
  clients,
  purchaseOrders,
  timesheets,
  existingInvoices,
  onGenerateBulk,
}) => {
  const [clientName, setClientName] = useState('');
  const [periodCode, setPeriodCode] = useState('2026-12');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [referenceNumber, setReferenceNumber] = useState('');
  const [templateKey, setTemplateKey] = useState<InvoiceTemplateKey>('sony');
  const [gstRate, setGstRate] = useState(18);
  const [empSearch, setEmpSearch] = useState('');
  const [poFilter, setPoFilter] = useState('All');
  const [eligibilityFilter, setEligibilityFilter] = useState<'All' | 'Eligible' | 'Excluded'>('All');
  const [selectedTsIds, setSelectedTsIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!open) return;
    const defaultClient = clients[0]?.clientName || '';
    setClientName(defaultClient);
    setPeriodCode('2026-12');
    setInvoiceDate(new Date().toISOString().slice(0, 10));
    setReferenceNumber(`BLK-202612-${String(existingInvoices.length + 1).padStart(2, '0')}`);
    setTemplateKey(detectClientTemplate(defaultClient));
    setGstRate(18);
    setEmpSearch('');
    setPoFilter('All');
    setEligibilityFilter('All');
    setSelectedTsIds(new Set());
  }, [open, clients, existingInvoices.length]);

  const allCandidates = useMemo(
    () =>
      buildInvoiceBillingCandidates({
        timesheets,
        purchaseOrders,
        clients,
        existingInvoices,
        clientNameFilter: clientName || undefined,
        periodCode,
      }),
    [timesheets, purchaseOrders, clients, existingInvoices, clientName, periodCode],
  );

  const poOptions = useMemo(
    () => Array.from(new Set(allCandidates.map((c) => c.poNumber).filter(Boolean))).sort(),
    [allCandidates],
  );

  const filteredCandidates = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return allCandidates.filter((c) => {
      if (poFilter !== 'All' && c.poNumber !== poFilter) return false;
      if (eligibilityFilter === 'Eligible' && !c.eligible) return false;
      if (eligibilityFilter === 'Excluded' && c.eligible) return false;
      if (!q) return true;
      return (
        c.timesheet.employeeName.toLowerCase().includes(q) ||
        c.timesheet.employeeId.toLowerCase().includes(q)
      );
    });
  }, [allCandidates, empSearch, poFilter, eligibilityFilter]);

  const eligibleVisible = useMemo(
    () => filteredCandidates.filter((c) => c.eligible),
    [filteredCandidates],
  );
  const excludedCount = useMemo(
    () => allCandidates.filter((c) => !c.eligible).length,
    [allCandidates],
  );

  const selectedCandidates = useMemo(
    () => allCandidates.filter((c) => c.eligible && selectedTsIds.has(c.timesheet.id)),
    [allCandidates, selectedTsIds],
  );

  const netTotal = useMemo(
    () => selectedCandidates.reduce((s, c) => s + c.proratedServiceAmount, 0),
    [selectedCandidates],
  );
  const gstTotal = Math.round((netTotal * gstRate) / 100);
  const grandTotal = netTotal + gstTotal;

  if (!open) return null;

  const handleGenerate = () => {
    if (selectedCandidates.length === 0) return;
    const dueObj = new Date(`${invoiceDate || new Date().toISOString().slice(0, 10)}T00:00:00`);
    dueObj.setDate(dueObj.getDate() + 30);

    const lines: InvoiceEmployeeLine[] = selectedCandidates.map((c) => {
      const lineGst = Math.round((c.proratedServiceAmount * gstRate) / 100);
      return {
        timesheetId: c.timesheet.id,
        employeeRecordId: c.timesheet.employeeRecordId,
        employeeId: c.timesheet.employeeId,
        employeeName: c.timesheet.employeeName,
        poNumber: c.poNumber,
        serviceDescription: 'IT Consulting & Software Services',
        workingDays: c.workingDays,
        daysWorked: c.daysWorked,
        billingRate: c.billingRate,
        serviceRendered: c.proratedServiceAmount,
        shiftAllowance: 0,
        phWorked: 0,
        otAllowance: 0,
        netAmount: c.proratedServiceAmount,
        gstRate,
        gstAmount: lineGst,
        totalAmount: c.proratedServiceAmount + lineGst,
      };
    });

    const uniquePOs = Array.from(new Set(lines.map((l) => l.poNumber).filter(Boolean))).join(', ');
    const invoiceNumber = getNextInvoiceNumber(existingInvoices);
    const nowIso = new Date().toISOString();

    const record: GeneratedInvoiceRecord = {
      id: `inv-bulk-${Date.now()}`,
      invoiceNumber,
      salesNumber: `SO-${invoiceNumber.replace('INV-', '')}`,
      referenceNumber: referenceNumber || `BLK-${periodCode.replace('-', '')}`,
      clientId: clients.find((c) => c.clientName === clientName)?.clientId,
      clientName,
      poNumber: uniquePOs || '—',
      employeeNameAndId: `${lines.length} Employees`,
      invoiceType: 'Bulk',
      billingMonth: formatMonthLabel(periodCode),
      billingPeriodCode: periodCode,
      employees: lines,
      netAmount: netTotal,
      gstAmount: gstTotal,
      amount: grandTotal,
      paidAmount: 0,
      issueDate: invoiceDate,
      dueDate: dueObj.toISOString().slice(0, 10),
      status: 'Sent',
      invoiceStatus: 'Generated',
      paymentStatus: 'Unpaid',
      templateKey,
      history: [
        {
          id: `hist-${Date.now()}`,
          action: 'Bulk Invoice Generated',
          by: 'Priya Nair',
          at: nowIso,
          note: `${lines.length} employees consolidated · ${formatINR(grandTotal)}`,
        },
      ],
    };

    onGenerateBulk(record);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">
              Create Consolidated Bulk Invoice
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Header Settings */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Client</label>
              <select
                value={clientName}
                onChange={(e) => {
                  const nextClient = e.target.value;
                  setClientName(nextClient);
                  setTemplateKey(detectClientTemplate(nextClient));
                  setSelectedTsIds(new Set());
                }}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.clientName}>
                    {c.clientName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Billing Month</label>
              <input
                type="month"
                value={periodCode}
                onChange={(e) => {
                  setPeriodCode(e.target.value);
                  setSelectedTsIds(new Set());
                }}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Invoice Date</label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Reference Number</label>
              <input
                type="text"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">PDF Template / GST %</label>
              <div className="flex gap-1.5">
                <select
                  value={templateKey}
                  onChange={(e) => setTemplateKey(e.target.value as InvoiceTemplateKey)}
                  className="w-2/3 rounded-lg border border-slate-200 px-2 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                >
                  <option value="sony">Sony</option>
                  <option value="anz">ANZ</option>
                  <option value="indegene">Indegene</option>
                  <option value="standard">Standard</option>
                </select>
                <input
                  type="number"
                  min={0}
                  value={gstRate}
                  onChange={(e) => setGstRate(Number(e.target.value) || 0)}
                  className="w-1/3 rounded-lg border border-slate-200 px-2 py-2 text-xs text-slate-900"
                />
              </div>
            </div>
          </div>

          {/* Search & Filters inside Bulk Modal */}
          <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                placeholder="Search employee by name or ID..."
                className="w-full rounded-md border border-slate-200 bg-white py-1.5 pr-2.5 pl-8 text-xs focus:border-blue-500 focus:outline-none"
              />
            </div>
            <select
              value={poFilter}
              onChange={(e) => setPoFilter(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="All">All PO/SOW</option>
              {poOptions.map((po) => (
                <option key={po} value={po}>
                  {po}
                </option>
              ))}
            </select>
            <select
              value={eligibilityFilter}
              onChange={(e) =>
                setEligibilityFilter(e.target.value as 'All' | 'Eligible' | 'Excluded')
              }
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="All">All Records ({allCandidates.length})</option>
              <option value="Eligible">Eligible Only</option>
              <option value="Excluded">Excluded ({excludedCount})</option>
            </select>
          </div>

          {/* Employee Selection Table */}
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="w-10 px-3 py-2">
                    <input
                      type="checkbox"
                      checked={
                        eligibleVisible.length > 0 &&
                        eligibleVisible.every((c) => selectedTsIds.has(c.timesheet.id))
                      }
                      onChange={(e) => {
                        setSelectedTsIds((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) {
                            eligibleVisible.forEach((c) => next.add(c.timesheet.id));
                          } else {
                            eligibleVisible.forEach((c) => next.delete(c.timesheet.id));
                          }
                          return next;
                        });
                      }}
                      className="rounded border-slate-300 accent-blue-600"
                    />
                  </th>
                  <th className="px-3 py-2">Employee</th>
                  <th className="px-3 py-2">PO / SOW</th>
                  <th className="px-3 py-2">Days</th>
                  <th className="px-3 py-2">Rate</th>
                  <th className="px-3 py-2">Billable Amt</th>
                  <th className="px-3 py-2">Validation Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCandidates.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No billing records found for {clientName} in {formatMonthLabel(periodCode)}.
                    </td>
                  </tr>
                ) : (
                  filteredCandidates.map((c) => (
                    <tr
                      key={c.timesheet.id}
                      className={c.eligible ? 'hover:bg-slate-50' : 'bg-amber-50/40 text-slate-500'}
                    >
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          disabled={!c.eligible}
                          checked={c.eligible && selectedTsIds.has(c.timesheet.id)}
                          onChange={(e) => {
                            setSelectedTsIds((prev) => {
                              const next = new Set(prev);
                              if (e.target.checked) next.add(c.timesheet.id);
                              else next.delete(c.timesheet.id);
                              return next;
                            });
                          }}
                          className="rounded border-slate-300 accent-blue-600 disabled:opacity-40"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900">{c.timesheet.employeeName}</div>
                        <div className="text-[11px] text-slate-500">{c.timesheet.employeeId}</div>
                      </td>
                      <td className="px-3 py-2 font-mono">{c.poNumber || '—'}</td>
                      <td className="px-3 py-2">
                        {c.daysWorked} / {c.workingDays}
                      </td>
                      <td className="px-3 py-2">{c.billingRate > 0 ? formatINR(c.billingRate) : '—'}</td>
                      <td className="px-3 py-2 font-semibold text-slate-900">
                        {formatINR(c.proratedServiceAmount)}
                      </td>
                      <td className="px-3 py-2">
                        {c.eligible ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            Eligible
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                            <AlertTriangle className="h-3 w-3" />
                            {c.exclusionReason}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Consolidated Totals Banner */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-blue-200 bg-blue-50/50 px-4 py-3">
            <div className="flex items-center gap-2 text-slate-800">
              <Users className="h-4 w-4 text-blue-600" />
              <span>
                Selected Employees: <strong>{selectedCandidates.length}</strong>
              </span>
              {excludedCount > 0 && (
                <span className="text-amber-700">· {excludedCount} excluded by validation</span>
              )}
            </div>
            <div className="flex items-center gap-6 text-right">
              <div>
                <div className="text-[11px] text-slate-500">Net Total</div>
                <div className="text-sm font-semibold text-slate-900">{formatINR(netTotal)}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">GST ({gstRate}%)</div>
                <div className="text-sm font-semibold text-slate-900">{formatINR(gstTotal)}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-blue-700">Consolidated Total</div>
                <div className="text-base font-bold text-blue-700">{formatINR(grandTotal)}</div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={selectedCandidates.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Generate Consolidated Invoice ({selectedCandidates.length})
          </button>
        </div>
      </div>
    </div>
  );
};
