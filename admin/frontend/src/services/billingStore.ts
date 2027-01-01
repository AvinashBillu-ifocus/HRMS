export type UnifiedInvoiceStatus =
  | 'Generate'
  | 'Draft'
  | 'Generated'
  | 'Sent'
  | 'Acknowledged'
  | 'Cancelled';

export type InvoicePaymentStatus = 'Unpaid' | 'Partially Paid' | 'Paid';
export type InvoiceType = 'Single' | 'Bulk';
export type InvoiceTemplateKey = 'standard' | 'anz' | 'indegene' | 'sony';

export interface InvoiceEmployeeLine {
  timesheetId: string;
  employeeRecordId: string;
  employeeId: string;
  employeeName: string;
  poNumber: string;
  serviceDescription: string;
  workingDays: number;
  daysWorked: number;
  billingRate: number;
  serviceRendered: number;
  shiftAllowance: number;
  phWorked: number;
  otAllowance: number;
  netAmount: number;
  gstRate: number;
  gstAmount: number;
  totalAmount: number;
}

export interface InvoiceHistoryEntry {
  id: string;
  action: string;
  by: string;
  at: string;
  note?: string;
}

export interface GeneratedInvoiceRecord {
  id: string;
  invoiceNumber: string;
  salesNumber: string;
  referenceNumber: string;
  clientId?: string;
  clientName: string;
  poNumber: string;
  employeeNameAndId: string;
  invoiceType?: InvoiceType;
  billingMonth: string; // Display label e.g. "December 2026"
  billingPeriodCode?: string; // YYYY-MM e.g. "2026-12"
  employees?: InvoiceEmployeeLine[];
  netAmount?: number;
  gstAmount?: number;
  amount: number; // Total Amount
  paidAmount?: number;
  issueDate: string;
  dueDate: string;
  status: 'Draft' | 'Sent' | 'Paid' | 'Overdue';
  invoiceStatus?: UnifiedInvoiceStatus;
  paymentStatus?: InvoicePaymentStatus;
  templateKey?: InvoiceTemplateKey;
  notes?: string;
  history?: InvoiceHistoryEntry[];
}

const GENERATED_INVOICES_KEY = 'ifocus_generated_invoices_v1';

export function resolveInvoiceStatus(inv: GeneratedInvoiceRecord): UnifiedInvoiceStatus {
  if (inv.invoiceStatus) return inv.invoiceStatus;
  if (inv.status === 'Draft') return 'Draft';
  if (inv.status === 'Paid' || inv.status === 'Sent' || inv.status === 'Overdue') return 'Sent';
  return 'Generated';
}

export function resolvePaymentStatus(inv: GeneratedInvoiceRecord): InvoicePaymentStatus {
  if (inv.paymentStatus) return inv.paymentStatus;
  if (inv.status === 'Paid') return 'Paid';
  if ((inv.paidAmount ?? 0) > 0 && (inv.paidAmount ?? 0) < inv.amount) return 'Partially Paid';
  return 'Unpaid';
}

export function detectClientTemplate(clientName: string): InvoiceTemplateKey {
  const lower = clientName.toLowerCase();
  if (lower.includes('anz')) return 'anz';
  if (lower.includes('indegene')) return 'indegene';
  if (lower.includes('sony')) return 'sony';
  return 'standard';
}

export function loadGeneratedInvoices(): GeneratedInvoiceRecord[] {
  try {
    const raw = localStorage.getItem(GENERATED_INVOICES_KEY);
    return raw ? (JSON.parse(raw) as GeneratedInvoiceRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveAllGeneratedInvoices(records: GeneratedInvoiceRecord[]): void {
  try {
    localStorage.setItem(GENERATED_INVOICES_KEY, JSON.stringify(records));
  } catch {
    // ignore storage quota errors
  }
}

export function upsertGeneratedInvoices(records: GeneratedInvoiceRecord[]): GeneratedInvoiceRecord[] {
  const existing = loadGeneratedInvoices();
  const byId = new Map(existing.map((r) => [r.id, r]));
  for (const rec of records) {
    byId.set(rec.id, rec);
  }
  const merged = [...records, ...existing.filter((e) => !records.some((r) => r.id === e.id))];
  saveAllGeneratedInvoices(merged);
  return Array.from(byId.values());
}

export function getInvoicedTimesheetMap(
  records: GeneratedInvoiceRecord[],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const inv of records) {
    if (resolveInvoiceStatus(inv) === 'Cancelled') continue;
    if (inv.employees && inv.employees.length > 0) {
      for (const line of inv.employees) {
        if (line.timesheetId) map.set(line.timesheetId, inv.invoiceNumber);
      }
    } else if (inv.id.startsWith('normal-') || inv.id.startsWith('client-')) {
      const tsId = inv.id.replace(/^(normal|client)-/, '');
      map.set(tsId, inv.invoiceNumber);
    }
  }
  return map;
}
