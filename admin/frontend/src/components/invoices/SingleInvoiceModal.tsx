import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, FileText, Save, X } from 'lucide-react';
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

interface SingleInvoiceModalProps {
  open: boolean;
  onClose: () => void;
  clients: Client[];
  purchaseOrders: PurchaseOrder[];
  timesheets: TimesheetRecord[];
  existingInvoices: GeneratedInvoiceRecord[];
  editingInvoice?: GeneratedInvoiceRecord | null;
  onSave: (invoice: GeneratedInvoiceRecord, mode: 'Draft' | 'Generated') => void;
}

function formatINR(val: number): string {
  return `₹${Math.round(val).toLocaleString('en-IN')}`;
}

export const SingleInvoiceModal: React.FC<SingleInvoiceModalProps> = ({
  open,
  onClose,
  clients,
  purchaseOrders,
  timesheets,
  existingInvoices,
  editingInvoice,
  onSave,
}) => {
  const [clientName, setClientName] = useState('');
  const [periodCode, setPeriodCode] = useState('2026-12');
  const [selectedTimesheetId, setSelectedTimesheetId] = useState('');
  const [poNumber, setPoNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [referenceNumber, setReferenceNumber] = useState('');
  const [templateKey, setTemplateKey] = useState<InvoiceTemplateKey>('standard');
  const [serviceDescription, setServiceDescription] = useState('IT Consulting & Software Services');
  const [workingDays, setWorkingDays] = useState(22);
  const [daysWorked, setDaysWorked] = useState(22);
  const [billingRate, setBillingRate] = useState(0);
  const [serviceRendered, setServiceRendered] = useState(0);
  const [shiftAllowance, setShiftAllowance] = useState(0);
  const [phWorked, setPhWorked] = useState(0);
  const [otAllowance, setOtAllowance] = useState(0);
  const [gstRate, setGstRate] = useState(18);

  useEffect(() => {
    if (!open) return;
    if (editingInvoice) {
      const line = editingInvoice.employees?.[0];
      setClientName(editingInvoice.clientName);
      setPeriodCode(editingInvoice.billingPeriodCode || '2026-12');
      setSelectedTimesheetId(line?.timesheetId || '');
      setPoNumber(line?.poNumber || editingInvoice.poNumber || '');
      setInvoiceDate(editingInvoice.issueDate);
      setReferenceNumber(editingInvoice.referenceNumber || '');
      setTemplateKey(editingInvoice.templateKey || detectClientTemplate(editingInvoice.clientName));
      setServiceDescription(line?.serviceDescription || 'IT Consulting & Software Services');
      setWorkingDays(line?.workingDays ?? 22);
      setDaysWorked(line?.daysWorked ?? 22);
      setBillingRate(line?.billingRate ?? 0);
      setServiceRendered(line?.serviceRendered ?? editingInvoice.netAmount ?? editingInvoice.amount);
      setShiftAllowance(line?.shiftAllowance ?? 0);
      setPhWorked(line?.phWorked ?? 0);
      setOtAllowance(line?.otAllowance ?? 0);
      setGstRate(line?.gstRate ?? 18);
    } else {
      const firstClient = clients[0]?.clientName || '';
      setClientName(firstClient);
      setPeriodCode('2026-12');
      setSelectedTimesheetId('');
      setPoNumber('');
      setInvoiceDate(new Date().toISOString().slice(0, 10));
      setReferenceNumber(`REF-202612-${String(existingInvoices.length + 1).padStart(2, '0')}`);
      setTemplateKey(detectClientTemplate(firstClient));
      setServiceDescription('IT Consulting & Software Services');
      setWorkingDays(22);
      setDaysWorked(22);
      setBillingRate(0);
      setServiceRendered(0);
      setShiftAllowance(0);
      setPhWorked(0);
      setOtAllowance(0);
      setGstRate(18);
    }
  }, [open, editingInvoice, clients, existingInvoices.length]);

  const candidates = useMemo(
    () =>
      buildInvoiceBillingCandidates({
        timesheets,
        purchaseOrders,
        clients,
        existingInvoices,
        clientNameFilter: clientName || undefined,
        periodCode,
        editingInvoiceId: editingInvoice?.id,
      }),
    [timesheets, purchaseOrders, clients, existingInvoices, clientName, periodCode, editingInvoice?.id],
  );

  const eligibleCandidates = useMemo(() => candidates.filter((c) => c.eligible), [candidates]);

  const clientPOs = useMemo(
    () =>
      purchaseOrders.filter(
        (po) => !clientName || po.clientName.toLowerCase() === clientName.toLowerCase(),
      ),
    [purchaseOrders, clientName],
  );

  const selectedCandidate = useMemo(
    () => eligibleCandidates.find((c) => c.timesheet.id === selectedTimesheetId) || null,
    [eligibleCandidates, selectedTimesheetId],
  );

  const handleEmployeeChange = (tsId: string) => {
    setSelectedTimesheetId(tsId);
    const match = eligibleCandidates.find((c) => c.timesheet.id === tsId);
    if (match) {
      setPoNumber(match.poNumber);
      setWorkingDays(match.workingDays);
      setDaysWorked(match.daysWorked);
      setBillingRate(match.billingRate);
      setServiceRendered(match.proratedServiceAmount);
    }
  };

  const netAmount = serviceRendered + shiftAllowance + phWorked + otAllowance;
  const gstAmount = Math.round((netAmount * gstRate) / 100);
  const totalAmount = netAmount + gstAmount;

  if (!open) return null;

  const handleSubmit = (mode: 'Draft' | 'Generated') => {
    if (!clientName) return;
    const dueObj = new Date(`${invoiceDate || new Date().toISOString().slice(0, 10)}T00:00:00`);
    dueObj.setDate(dueObj.getDate() + 30);
    const empName = selectedCandidate
      ? selectedCandidate.timesheet.employeeName
      : editingInvoice?.employees?.[0]?.employeeName || 'Consulting Resource';
    const empId = selectedCandidate
      ? selectedCandidate.timesheet.employeeId
      : editingInvoice?.employees?.[0]?.employeeId || '—';

    const line: InvoiceEmployeeLine = {
      timesheetId: selectedCandidate?.timesheet.id || editingInvoice?.employees?.[0]?.timesheetId || '',
      employeeRecordId:
        selectedCandidate?.timesheet.employeeRecordId ||
        editingInvoice?.employees?.[0]?.employeeRecordId ||
        '',
      employeeId: empId,
      employeeName: empName,
      poNumber: poNumber || '—',
      serviceDescription,
      workingDays,
      daysWorked,
      billingRate,
      serviceRendered,
      shiftAllowance,
      phWorked,
      otAllowance,
      netAmount,
      gstRate,
      gstAmount,
      totalAmount,
    };

    const nowIso = new Date().toISOString();
    const invoiceNumber = editingInvoice?.invoiceNumber || getNextInvoiceNumber(existingInvoices);
    const record: GeneratedInvoiceRecord = {
      id: editingInvoice?.id || `inv-single-${Date.now()}`,
      invoiceNumber,
      salesNumber: editingInvoice?.salesNumber || `SO-${invoiceNumber.replace('INV-', '')}`,
      referenceNumber: referenceNumber || `REF-${periodCode.replace('-', '')}`,
      clientId: clients.find((c) => c.clientName === clientName)?.clientId,
      clientName,
      poNumber: poNumber || '—',
      employeeNameAndId: `${empName} (${empId})`,
      invoiceType: 'Single',
      billingMonth: formatMonthLabel(periodCode),
      billingPeriodCode: periodCode,
      employees: [line],
      netAmount,
      gstAmount,
      amount: totalAmount,
      paidAmount: editingInvoice?.paidAmount ?? 0,
      issueDate: invoiceDate,
      dueDate: dueObj.toISOString().slice(0, 10),
      status: mode === 'Draft' ? 'Draft' : 'Sent',
      invoiceStatus: mode,
      paymentStatus: editingInvoice?.paymentStatus || 'Unpaid',
      templateKey,
      history: [
        ...(editingInvoice?.history || []),
        {
          id: `hist-${Date.now()}`,
          action: editingInvoice ? `Updated (${mode})` : `Created (${mode})`,
          by: 'Priya Nair',
          at: nowIso,
          note: `${empName} · ${formatINR(totalAmount)}`,
        },
      ],
    };

    onSave(record, mode);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">
              {editingInvoice ? `Edit Draft — ${editingInvoice.invoiceNumber}` : 'Create Single Invoice'}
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

        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
          {/* Header Fields */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Client</label>
              <select
                value={clientName}
                onChange={(e) => {
                  const nextClient = e.target.value;
                  setClientName(nextClient);
                  setSelectedTimesheetId('');
                  setTemplateKey(detectClientTemplate(nextClient));
                }}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.clientName}>
                    {c.clientName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Billing Period</label>
              <input
                type="month"
                value={periodCode}
                onChange={(e) => {
                  setPeriodCode(e.target.value);
                  setSelectedTimesheetId('');
                }}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Eligible Approved Employee ({eligibleCandidates.length})
              </label>
              <select
                value={selectedTimesheetId}
                onChange={(e) => handleEmployeeChange(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Select approved employee...</option>
                {eligibleCandidates.map((c) => (
                  <option key={c.timesheet.id} value={c.timesheet.id}>
                    {c.timesheet.employeeName} ({c.timesheet.employeeId}) — {formatINR(c.proratedServiceAmount)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">PO / SOW Number</label>
              <select
                value={poNumber}
                onChange={(e) => setPoNumber(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Select PO/SOW...</option>
                {clientPOs.map((po) => (
                  <option key={po.id} value={po.poNumber}>
                    {po.poNumber}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Invoice Date</label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Reference Number</label>
              <input
                type="text"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">PDF Template</label>
              <select
                value={templateKey}
                onChange={(e) => setTemplateKey(e.target.value as InvoiceTemplateKey)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              >
                <option value="standard">Standard iFocus</option>
                <option value="anz">ANZ Format</option>
                <option value="indegene">Indegene Format</option>
                <option value="sony">Sony Format</option>
              </select>
            </div>
          </div>

          {/* Employee Billing Details */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="font-semibold text-slate-800">Employee Billing Details &amp; Components</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-slate-600">Service Description</label>
                <input
                  type="text"
                  value={serviceDescription}
                  onChange={(e) => setServiceDescription(e.target.value)}
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-600">Working Days / Days Worked</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    value={workingDays}
                    onChange={(e) => setWorkingDays(Number(e.target.value) || 0)}
                    className="w-1/2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    value={daysWorked}
                    onChange={(e) => setDaysWorked(Number(e.target.value) || 0)}
                    className="w-1/2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-slate-600">Billing Rate (INR)</label>
                <input
                  type="number"
                  value={billingRate}
                  onChange={(e) => setBillingRate(Number(e.target.value) || 0)}
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div>
                <label className="mb-1 block text-slate-600">Service Rendered</label>
                <input
                  type="number"
                  value={serviceRendered}
                  onChange={(e) => setServiceRendered(Number(e.target.value) || 0)}
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-600">Shift Allowance</label>
                <input
                  type="number"
                  value={shiftAllowance}
                  onChange={(e) => setShiftAllowance(Number(e.target.value) || 0)}
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-600">PH Worked</label>
                <input
                  type="number"
                  value={phWorked}
                  onChange={(e) => setPhWorked(Number(e.target.value) || 0)}
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-600">OT Allowance</label>
                <input
                  type="number"
                  value={otAllowance}
                  onChange={(e) => setOtAllowance(Number(e.target.value) || 0)}
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-600">GST (%)</label>
                <input
                  type="number"
                  min={0}
                  value={gstRate}
                  onChange={(e) => setGstRate(Number(e.target.value) || 0)}
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Live Invoice Preview Summary */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-blue-200 bg-blue-50/50 px-4 py-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                Invoice Preview
              </div>
              <div className="mt-0.5 text-xs text-slate-700">
                {clientName || '—'} · {formatMonthLabel(periodCode)} · PO: {poNumber || '—'}
              </div>
            </div>
            <div className="flex items-center gap-6 text-right">
              <div>
                <div className="text-[11px] text-slate-500">Net Amount</div>
                <div className="text-sm font-semibold text-slate-900">{formatINR(netAmount)}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">GST ({gstRate}%)</div>
                <div className="text-sm font-semibold text-slate-900">{formatINR(gstAmount)}</div>
              </div>
              <div>
                <div className="text-[11px] text-blue-700 font-semibold">Total Amount</div>
                <div className="text-base font-bold text-blue-700">{formatINR(totalAmount)}</div>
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
            onClick={() => handleSubmit('Draft')}
            disabled={totalAmount <= 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-4 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" />
            Save Draft
          </button>
          <button
            type="button"
            onClick={() => handleSubmit('Generated')}
            disabled={totalAmount <= 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Generate Invoice
          </button>
        </div>
      </div>
    </div>
  );
};
