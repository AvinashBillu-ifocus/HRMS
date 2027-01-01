import type { PurchaseOrder, TimesheetRecord } from '../types/hrms';
import { formatDate, formatDateTime } from './formatters';
import {
  formatMonthLabel,
  getMonthWorkingDates,
  summarizeTimesheetEntries,
} from './timesheetUtils';
import { exportWorkbookToXlsx } from './xlsxExport';

export function buildEmployeeClientMap(purchaseOrders: PurchaseOrder[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const po of purchaseOrders) {
    for (const alloc of po.allocations) {
      if (alloc.employeeRecordId && !map.has(alloc.employeeRecordId)) {
        map.set(alloc.employeeRecordId, po.clientName);
      }
      if (alloc.employeeId && !map.has(alloc.employeeId)) {
        map.set(alloc.employeeId, po.clientName);
      }
    }
  }
  return map;
}

export function resolveTimesheetClient(
  ts: TimesheetRecord,
  clientMap: Map<string, string>,
): string {
  return clientMap.get(ts.employeeRecordId) || clientMap.get(ts.employeeId) || 'Unassigned';
}

export function exportTimesheetsToXlsx(
  records: TimesheetRecord[],
  options: {
    mode: 'timesheets' | 'finance' | 'manager';
    clientMap: Map<string, string>;
    filename: string;
  },
): void {
  const { mode, clientMap, filename } = options;

  // Collect sorted unique date columns across all exported records
  const dateSet = new Set<string>();
  for (const ts of records) {
    for (const d of getMonthWorkingDates(ts.month)) {
      dateSet.add(d);
    }
  }
  const allDates = Array.from(dateSet).sort();
  const formattedDateHeaders = allDates.map((d) => formatDate(d));

  if (mode === 'timesheets') {
    const summaryRows: (string | number)[][] = [
      [
        'Employee ID',
        'Employee Name',
        'Designation',
        'Department',
        'Client',
        'Reporting Manager',
        'Month',
        '8hrs',
        'SL',
        'AL',
        'ONL',
        'Filled Days',
        'Submission Status',
        'Submitted Date',
        'Original Submitter',
      ],
    ];

    const dailyRows: (string | number)[][] = [
      [
        'Employee ID',
        'Employee Name',
        'Client',
        'Month',
        ...formattedDateHeaders,
        'Submission Status',
      ],
    ];

    for (const ts of records) {
      const entries = ts.employeeEntries ?? ts.entries;
      const summary = summarizeTimesheetEntries(entries, ts.month);
      const client = resolveTimesheetClient(ts, clientMap);
      const monthLabel = formatMonthLabel(ts.month);
      const submittedDate = ts.submittedAt ? formatDateTime(ts.submittedAt) : 'Not submitted';

      summaryRows.push([
        ts.employeeId,
        ts.employeeName,
        ts.designation,
        ts.department,
        client,
        ts.reportingManager,
        monthLabel,
        summary.hours8,
        summary.sl,
        summary.al,
        summary.onl,
        summary.filled,
        ts.status,
        submittedDate,
        ts.submittedByEmployeeName,
      ]);

      dailyRows.push([
        ts.employeeId,
        ts.employeeName,
        client,
        monthLabel,
        ...allDates.map((d) => entries[d] || ''),
        ts.status,
      ]);
    }

    exportWorkbookToXlsx(filename, [
      { name: 'Summary', rows: summaryRows },
      { name: 'Daily Entries', rows: dailyRows },
    ]);
    return;
  }

  if (mode === 'finance') {
    const summaryRows: (string | number)[][] = [
      [
        'Employee ID',
        'Employee Name',
        'Designation',
        'Department',
        'Client',
        'Original Submitter',
        'Reporting Manager',
        'Month',
        '8hrs',
        'SL',
        'AL',
        'ONL',
        'Submitted Date',
        'Finance Remarks',
        'Validation Status',
      ],
    ];

    const dailyRows: (string | number)[][] = [
      [
        'Employee ID',
        'Employee Name',
        'Original Submitter',
        'Month',
        ...formattedDateHeaders,
        'Validation Status',
      ],
    ];

    for (const ts of records) {
      const summary = summarizeTimesheetEntries(ts.entries, ts.month);
      const client = resolveTimesheetClient(ts, clientMap);
      const monthLabel = formatMonthLabel(ts.month);
      const submittedDate = ts.submittedAt ? formatDateTime(ts.submittedAt) : '—';

      summaryRows.push([
        ts.employeeId,
        ts.employeeName,
        ts.designation,
        ts.department,
        client,
        ts.submittedByEmployeeName,
        ts.reportingManager,
        monthLabel,
        summary.hours8,
        summary.sl,
        summary.al,
        summary.onl,
        submittedDate,
        ts.financeRemarks || '',
        ts.status,
      ]);

      dailyRows.push([
        ts.employeeId,
        ts.employeeName,
        ts.submittedByEmployeeName,
        monthLabel,
        ...allDates.map((d) => ts.entries[d] || ''),
        ts.status,
      ]);
    }

    exportWorkbookToXlsx(filename, [
      { name: 'Finance Validation', rows: summaryRows },
      { name: 'Daily Entries', rows: dailyRows },
    ]);
    return;
  }

  // Manager Approvals mode
  const summaryRows: (string | number)[][] = [
    [
      'Employee ID',
      'Employee Name',
      'Designation',
      'Department',
      'Client',
      'Original Submitter',
      'Reporting Manager',
      'Month',
      '8hrs',
      'SL',
      'AL',
      'ONL',
      'Submitted Date',
      'Finance Verified Date',
      'Manager Approval Status',
      'Manager Remarks',
    ],
  ];

  const dailyRows: (string | number)[][] = [
    [
      'Employee ID',
      'Employee Name',
      'Original Submitter',
      'Reporting Manager',
      'Month',
      ...formattedDateHeaders,
      'Manager Approval Status',
    ],
  ];

  for (const ts of records) {
    const summary = summarizeTimesheetEntries(ts.entries, ts.month);
    const client = resolveTimesheetClient(ts, clientMap);
    const monthLabel = formatMonthLabel(ts.month);
    const submittedDate = ts.submittedAt ? formatDateTime(ts.submittedAt) : '—';
    const verifiedDate = ts.financeVerifiedAt ? formatDateTime(ts.financeVerifiedAt) : '—';

    summaryRows.push([
      ts.employeeId,
      ts.employeeName,
      ts.designation,
      ts.department,
      client,
      ts.submittedByEmployeeName,
      ts.reportingManager,
      monthLabel,
      summary.hours8,
      summary.sl,
      summary.al,
      summary.onl,
      submittedDate,
      verifiedDate,
      ts.status,
      ts.managerRemarks || '',
    ]);

    dailyRows.push([
      ts.employeeId,
      ts.employeeName,
      ts.submittedByEmployeeName,
      ts.reportingManager,
      monthLabel,
      ...allDates.map((d) => ts.entries[d] || ''),
      ts.status,
    ]);
  }

  exportWorkbookToXlsx(filename, [
    { name: 'Manager Approvals', rows: summaryRows },
    { name: 'Daily Entries', rows: dailyRows },
  ]);
}
