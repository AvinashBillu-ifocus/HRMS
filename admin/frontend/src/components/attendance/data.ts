import type { MasterEmployee } from '../../types/hrms';
import type { LeaveData } from '../leave/leaveData';

export interface Group {
  id: string;
  name: string;
  description: string;
  inTime: string;
  members: string[];
  cc: string[];
  managers: string[];
  copyManager: boolean;
}

export const marks = {
  P: ['Present', 'bg-green-100 text-green-800'],
  A: ['Absent', 'bg-red-50 text-red-600'],
  WO: ['Weekly off', 'bg-violet-100 text-violet-700'],
  H: ['Holiday', 'bg-indigo-100 text-indigo-700'],
  L: ['Leave', 'bg-blue-100 text-blue-700'],
  WFH: ['WFH / Team Logger', 'bg-teal-100 text-teal-700'],
  HD: ['Half day', 'bg-slate-100 text-slate-700'],
  NA: ['No data', 'bg-gray-100 text-gray-400'],
} as const;
export type Mark = keyof typeof marks;
export interface Entry {
  status: Mark;
  shift?: string;
  start?: string;
  end?: string;
  logger?: string;
  note?: string;
}
export interface Batch {
  confirmed: string;
  group: string;
  report: string;
  period: string;
  from: string;
  to: string;
  recipients: string[];
  total: number;
  cc: string[];
  managers: string[];
  copyManager: boolean;
}
export interface Attendance {
  groups: Group[];
  changes: Record<string, (Entry & { at: string })[]>;
  history: Batch[];
}
export interface Props {
  employees: MasterEmployee[];
  data: Attendance;
  save: (next: Attendance) => boolean;
}
export const key = 'ifocus_attendance_v1';
export function load(): Attendance {
  const raw = localStorage.getItem(key);
  // Legacy on-duty entries already counted towards present days.
  return raw ? JSON.parse(raw, (field, value) => field === 'status' && value === 'OD' ? 'P' : value)
    : { groups: [], changes: {}, history: [] };
}

export function iso(date: Date) {
  return date.toISOString().slice(0, 10);
}
export function today() {
  const now = new Date();
  return iso(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
}
export function offset(date: string, days: number) {
  return iso(new Date(Date.parse(date) + days * 86400000));
}
export function period(name: string) {
  const date = today();
  const now = new Date(date);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  if (name === 'Daily') return { from: date, to: date };
  if (name === 'Weekly' || name === 'Last week') {
    const from = offset(date, -((now.getUTCDay() + 6) % 7) - (name === 'Last week' ? 7 : 0));
    return { from, to: offset(from, 6) };
  }
  const monthly = name === 'Monthly' || name === 'Last month';
  const day = monthly ? 1 : 16;
  const m = month - Number(now.getUTCDate() < day) - Number(name.startsWith('Last'));
  return { from: iso(new Date(Date.UTC(year, m, day))), to: iso(new Date(Date.UTC(year, m + 1, day - 1))) };
}
export type Range = ReturnType<typeof period>;
export function dates({ from, to }: Range) {
  const count = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
  return count > 0 && count <= 366 ? Array.from({ length: count }, (_, i) => offset(from, i)) : [];
}
export function minutes(value?: string) {
  if (!value) return 0;
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}
export function duration(value: number) {
  return [Math.floor(value / 60), value % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

export function registerFor(employee: MasterEmployee, days: string[], data: Attendance, leaves: LeaveData) {
  const id = employee.employeeId;
  const groups = data.groups.filter((g) => g.members.includes(id));
  const deadline = groups[0]?.inTime || '10:00';
  const approved = leaves.requests.filter((r) => r.employeeId === id && r.status === 'Approved');
  const cycle = period('This cycle').from;
  const entries = days.map((date) => {
    const changes = data.changes[id + ':' + date] || [];
    const leave = approved.find((r) => r.start <= date && r.end >= date);
    const type = leaves.types.find((t) => t.id === leave?.type);
    let entry: Entry = { status: 'NA' };
    if (changes.length) entry = changes[0];
    else if (leave) entry = { status: type?.kind === 'WFH' ? 'WFH' : 'L', note: type?.name || leave.type };
    else if (import.meta.env.DEV && date === cycle && employee.dateOfJoining <= date && employee.employmentStatus === 'Active') {
      // Example punches for the current cycle only. Never persist them as real punches.
      const seed = Array.from(id).reduce((sum, c) => sum + c.charCodeAt(0), 0);
      entry = seed % 11 === 0 ? { status: 'A' } : {
        status: seed % 5 === 0 ? 'WFH' : 'P', shift: 'MS', start: duration(582 + seed % 25),
        end: duration(1120 + seed % 49), logger: duration(320 + seed % 192),
      };
      entry.note = 'Sample entry';
    }
    const worked = entry.start && entry.end ? (minutes(entry.end) - minutes(entry.start) + 1440) % 1440 : 0;
    return { ...entry, date, late: Boolean(entry.start && entry.start > deadline), worked, changes };
  });
  const count = (code: Mark) => entries.filter((e) => e.status === code).length;
  const totals = { Present: count('P') + count('WFH') + count('HD') / 2,
    Absent: count('A'), Leave: count('L'), Late: entries.filter((e) => e.late).length };
  return { employee, entries, groups, deadline, totals, wfh: count('WFH'),
    office: duration(entries.reduce((n, e) => n + e.worked, 0)),
    logger: duration(entries.reduce((n, e) => n + minutes(e.logger), 0)) };
}
export type Register = ReturnType<typeof registerFor>;
