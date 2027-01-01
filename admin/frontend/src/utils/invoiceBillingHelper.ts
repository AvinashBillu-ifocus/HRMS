import type { Client, PurchaseOrder, TimesheetRecord } from '../types/hrms';
import type { GeneratedInvoiceRecord } from '../services/billingStore';
import { getInvoicedTimesheetMap } from '../services/billingStore';
import { summarizeTimesheetEntries } from './timesheetUtils';

export interface EligibleBillingCandidate {
  timesheet: TimesheetRecord;
  clientId: string;
  clientName: string;
  poNumber: string;
  workingDays: number;
  daysWorked: number;
  billingRate: number;
  proratedServiceAmount: number;
  eligible: boolean;
  exclusionReason?: string;
}

export function parseNumericBillRate(billRate?: string): number {
  if (!billRate || billRate === '—') return 0;
  const match = billRate.replace(/,/g, '').match(/\d+(\.\d+)?/);
  if (!match) return 0;
  const num = Number(match[0]);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

export function computeProratedAmount(
  billRateStr: string,
  workingDays: number,
  daysWorked: number,
): number {
  const rate = parseNumericBillRate(billRateStr);
  if (rate <= 0) return 0;
  const lower = billRateStr.toLowerCase();
  if (lower.includes('day')) return Math.round(rate * daysWorked);
  if (lower.includes('hour') || lower.includes('/hr')) return Math.round(rate * daysWorked * 8);
  if (workingDays <= 0) return Math.round(rate);
  return Math.round((rate * daysWorked) / workingDays);
}

export function buildInvoiceBillingCandidates(params: {
  timesheets: TimesheetRecord[];
  purchaseOrders: PurchaseOrder[];
  clients: Client[];
  existingInvoices: GeneratedInvoiceRecord[];
  clientNameFilter?: string;
  periodCode?: string;
  editingInvoiceId?: string;
}): EligibleBillingCandidate[] {
  const {
    timesheets,
    purchaseOrders,
    existingInvoices,
    clientNameFilter,
    periodCode,
    editingInvoiceId,
  } = params;

  const allocMap = new Map<
    string,
    { clientId: string; clientName: string; poNumber: string; billRate: string }
  >();
  for (const po of purchaseOrders) {
    for (const alloc of po.allocations) {
      const info = {
        clientId: po.clientId,
        clientName: po.clientName || 'In-house',
        poNumber: po.poNumber || po.poId || '',
        billRate: alloc.billRate || '',
      };
      if (alloc.employeeRecordId) allocMap.set(alloc.employeeRecordId, info);
      if (alloc.employeeId) allocMap.set(alloc.employeeId, info);
    }
  }

  const invoicesExcludingSelf = editingInvoiceId
    ? existingInvoices.filter((i) => i.id !== editingInvoiceId)
    : existingInvoices;
  const invoicedMap = getInvoicedTimesheetMap(invoicesExcludingSelf);

  const results: EligibleBillingCandidate[] = [];
  for (const ts of timesheets) {
    if (periodCode && ts.month !== periodCode) continue;
    const alloc = allocMap.get(ts.employeeRecordId) || allocMap.get(ts.employeeId);
    const clientName = alloc?.clientName || 'In-house';
    const clientId = alloc?.clientId || '';
    if (clientNameFilter && clientName.toLowerCase() !== clientNameFilter.toLowerCase()) {
      continue;
    }

    const summary = summarizeTimesheetEntries(ts.entries, ts.month);
    const workingDays = summary.totalWorkingDays;
    const daysWorked = summary.hours8;
    const poNumber = alloc?.poNumber || '';
    const billRateStr = alloc?.billRate || '';
    const billingRate = parseNumericBillRate(billRateStr);
    const proratedServiceAmount = computeProratedAmount(billRateStr, workingDays, daysWorked);

    let exclusionReason: string | undefined;
    if (ts.status !== 'Approved') {
      exclusionReason = `Timesheet not manager-approved (${ts.status})`;
    } else if (invoicedMap.has(ts.id)) {
      exclusionReason = `Already invoiced (${invoicedMap.get(ts.id)})`;
    } else if (!poNumber) {
      exclusionReason = 'Missing PO/SOW reference';
    } else if (billingRate <= 0) {
      exclusionReason = 'Missing billing rate in PO';
    }

    results.push({
      timesheet: ts,
      clientId,
      clientName,
      poNumber,
      workingDays,
      daysWorked,
      billingRate,
      proratedServiceAmount,
      eligible: !exclusionReason,
      exclusionReason,
    });
  }
  return results;
}

export function getNextInvoiceNumber(existing: GeneratedInvoiceRecord[]): string {
  let maxNum = 100;
  for (const inv of existing) {
    const match = inv.invoiceNumber.match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `INV-2026-${String(maxNum + 1).padStart(3, '0')}`;
}
