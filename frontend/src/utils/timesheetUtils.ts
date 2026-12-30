import type { TimesheetEntryCode, TimesheetStatus } from '../types/hrms';

export const TIMESHEET_ENTRY_OPTIONS: {
  code: TimesheetEntryCode;
  label: string;
  shortLabel: string;
}[] = [
  { code: '8hrs', label: '8hrs – 8 Working Hours', shortLabel: '8hrs' },
  { code: 'SL', label: 'SL – Sick Leave', shortLabel: 'SL' },
  { code: 'AL', label: 'AL – Annual Leave', shortLabel: 'AL' },
  { code: 'ONL', label: 'ONL – On Leave', shortLabel: 'ONL' },
];

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getMonthDaysCount(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

/** Returns all YYYY-MM-DD date keys in the given YYYY-MM month (including Sat/Sun). */
export function getMonthWorkingDates(month: string): string[] {
  const [yStr, mStr] = month.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  if (!year || monthIdx < 0 || monthIdx > 11) return [];

  const daysInMonth = getMonthDaysCount(year, monthIdx);
  const dates: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    dates.push(`${year}-${pad2(monthIdx + 1)}-${pad2(d)}`);
  }
  return dates;
}

/** Returns Monday–Friday YYYY-MM-DD date keys (weekends remain optional). */
export function getMandatoryWorkingDates(month: string): string[] {
  const [yStr, mStr] = month.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  if (!year || monthIdx < 0 || monthIdx > 11) return [];

  const daysInMonth = getMonthDaysCount(year, monthIdx);
  const dates: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dow = new Date(year, monthIdx, d).getDay();
    if (dow !== 0 && dow !== 6) {
      dates.push(`${year}-${pad2(monthIdx + 1)}-${pad2(d)}`);
    }
  }
  return dates;
}

export interface CalendarCell {
  dateKey: string;
  day: number;
  isCurrentMonth: boolean;
  isWeekend: boolean;
}

/** Returns a Monday-first 7-column calendar grid for the given YYYY-MM month. */
export function getCalendarGridDays(month: string): CalendarCell[] {
  const [yStr, mStr] = month.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  if (!year || monthIdx < 0 || monthIdx > 11) return [];

  const daysInMonth = getMonthDaysCount(year, monthIdx);
  const firstDayDow = new Date(year, monthIdx, 1).getDay(); // 0=Sun..6=Sat
  const leadingEmpty = (firstDayDow + 6) % 7; // Mon=0..Sun=6

  const cells: CalendarCell[] = [];
  for (let i = 0; i < leadingEmpty; i++) {
    cells.push({
      dateKey: `empty-start-${i}`,
      day: 0,
      isCurrentMonth: false,
      isWeekend: false,
    });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, monthIdx, d);
    const dow = dt.getDay();
    cells.push({
      dateKey: `${year}-${pad2(monthIdx + 1)}-${pad2(d)}`,
      day: d,
      isCurrentMonth: true,
      isWeekend: dow === 0 || dow === 6,
    });
  }

  const trailing = (7 - (cells.length % 7)) % 7;
  for (let i = 0; i < trailing; i++) {
    cells.push({
      dateKey: `empty-end-${i}`,
      day: 0,
      isCurrentMonth: false,
      isWeekend: false,
    });
  }

  return cells;
}

export function formatMonthLabel(month: string): string {
  const [yStr, mStr] = month.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  if (!year || monthIdx < 0 || monthIdx > 11) return month;
  return new Date(year, monthIdx, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
}

export function createEmptyEntriesForMonth(month: string): Record<string, ''> {
  const entries: Record<string, ''> = {};
  for (const key of getMonthWorkingDates(month)) {
    entries[key] = '';
  }
  return entries;
}

export function getTimesheetStatusBadgeClass(status: TimesheetStatus): string {
  switch (status) {
    case 'Draft':
      return 'border-neutral-200 bg-neutral-100 text-neutral-700';
    case 'Employee Submitted':
      return 'border-blue-200 bg-blue-50 text-blue-700';
    case 'Finance Review':
      return 'border-amber-200 bg-amber-50 text-amber-700';
    case 'Returned to Employee':
      return 'border-red-200 bg-red-50 text-red-700';
    case 'Finance Verified':
      return 'border-indigo-200 bg-indigo-50 text-indigo-700';
    case 'Manager Approval':
      return 'border-purple-200 bg-purple-50 text-purple-700';
    case 'Client Approval':
      return 'border-teal-200 bg-teal-50 text-teal-700';
    case 'Approved':
      return 'border-green-200 bg-green-50 text-green-700';
    case 'Rejected':
      return 'border-red-200 bg-red-50 text-red-700';
  }
}

export function summarizeTimesheetEntries(
  entries: Record<string, TimesheetEntryCode | ''>,
  month: string,
) {
  const workingDates = getMonthWorkingDates(month);
  let filled = 0;
  let hours8 = 0;
  let sl = 0;
  let al = 0;
  let onl = 0;
  for (const d of workingDates) {
    const val = entries[d];
    if (val) {
      filled++;
      if (val === '8hrs' || val === 'P') hours8++;
      else if (val === 'SL' || val === 'A') sl++;
      else if (val === 'AL') al++;
      else if (val === 'ONL' || val === 'H') onl++;
    }
  }
  return {
    totalWorkingDays: workingDates.length,
    filled,
    missing: Math.max(0, workingDates.length - filled),
    hours8,
    sl,
    al,
    onl,
  };
}
