import type { Client, MasterEmployee } from '../../types/hrms';
import { sampleEmployeeHistory, sampleRequests } from './sampleRequests';

export interface LeaveType {
  id: string;
  name: string;
  code: string;
  kind: string;
  paid: boolean;
  balance: boolean;
  unit?: 'DAY' | 'HOUR';
  active: boolean;
  policy: string;
  defaultDays: number;
  grantFrequency?: 'Monthly' | 'Yearly';
  // Explicit client-wide allocations take precedence over legacy individual amounts.
  useClientAllowance?: boolean;
}

// Keep existing names as stable IDs for previously saved applications and allowances.
function initialType(code: string, name: string, kind = 'PAID', balance = true): LeaveType {
  return { id: name, code, name, kind, balance, unit: 'DAY', paid: kind !== 'UNPAID_LOP',
    active: true, policy: '', defaultDays: 0 };
}

const initialTypes = [
  initialType('EL', 'Earned Leave'), initialType('CL', 'Casual Leave'), initialType('SL', 'Sick Leave'),
  initialType('LOP', 'Loss of Pay', 'UNPAID_LOP', false), initialType('CO', 'Compensatory Off', 'COMP_OFF'),
  initialType('WFH', 'Work From Home', 'WFH', false),
  initialType('ML', 'Maternity Leave', 'SPECIAL'), initialType('PTL', 'Paternity Leave', 'SPECIAL'),
  initialType('WL', 'Wedding Leave', 'SPECIAL'),
];
export type LeaveStatus = 'Pending' | 'Approved' | 'Rejected';
interface LeaveEvent {
  action: 'Applied' | 'Approved' | 'Rejected' | 'Approved after rejection' | 'Leave edited';
  at?: string;
  allocation?: string;
  previous?: string;
  comment?: string;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  type: string;
  start: string;
  end: string;
  applied: string;
  reason?: string;
  attachmentName?: string;
  status: LeaveStatus;
  lopDays?: number;
  lopByMonth?: Record<string, number>;
  lopTypeId?: string;
  rejectedOn?: string;
  comment?: string;
  history?: LeaveEvent[];
}

export interface LeaveData {
  types: LeaveType[];
  clientTypes?: Record<string, LeaveType[]>;
  // Runtime lookup only. JSON serialization skips functions.
  clientFor: (employeeId: string) => Client | undefined;
  joinedOn: (employeeId: string) => string | undefined;
  requests: LeaveRequest[];
  archivedRequests?: LeaveRequest[];
  allowances: Record<string, Record<string, number>>;
}

export const storageKey = 'ifocus_hrms_leave_v1';

export function employeeTypes(data: LeaveData, employeeId: string) {
  const client = data.clientFor(employeeId);
  return (client && data.clientTypes?.[client.id]) ?? data.types;
}

export function loadLeaveData(employees: MasterEmployee[], clients: Client[] = []): LeaveData {
  const assignments = new Map(employees.map(e => [e.employeeId,
    clients.find(c => e.clientId && (c.id === e.clientId || c.clientId === e.clientId)) ??
    clients.find(c => c.clientName.trim().toLowerCase() === e.clientName?.trim().toLowerCase())
  ]));
  const saved = localStorage.getItem(storageKey);
  const joiningDates = new Map(employees.map(e => [e.employeeId, e.dateOfJoining]));
  const data: LeaveData = { types: initialTypes, requests: [], allowances: {}, ...(saved ? JSON.parse(saved) : {}),
    clientFor: id => assignments.get(id), joinedOn: id => joiningDates.get(id) };
  // Older browser saves include a copy of the original leave types.
  const retired = new Set(['On Duty', 'Restricted Holiday']);
  data.types = data.types.filter((type) => !retired.has(type.id));
  const archived = data.requests.filter((request) => retired.has(request.type));
  if (archived.length) {
    data.archivedRequests = [...(data.archivedRequests ?? []), ...archived];
    data.requests = data.requests.filter((request) => !retired.has(request.type));
  }
  if (import.meta.env.DEV) {
    if (!data.requests.some((r) => r.id.startsWith('demo-leave-'))) {
      data.requests.push(...sampleRequests(data, employees));
    }
    const previewId = '20261778';
    if (data.clientFor(previewId)?.id === 'clt-1') {
      const examples = sampleEmployeeHistory(data, previewId, employeeTypes(data, previewId));
      for (const example of examples) {
        if (approvalPlan(data, [example])[0].lopDays === 0) data.requests.push(example);
      }
    }
  } else {
    data.requests = data.requests.filter((r) => !r.id.startsWith('demo-leave-'));
  }
  return data;
}

export function days(request: Pick<LeaveRequest, 'start' | 'end'>) {
  return (Date.parse(request.end) - Date.parse(request.start)) / 86400000 + 1;
}

function allocation(data: LeaveData, request: LeaveRequest) {
  const name = employeeTypes(data, request.employeeId).find(t => t.id === request.type)?.name ?? request.type;
  const lop = request.lopDays ?? 0;
  const amount = (n: number) => n + (n === 1 ? ' day' : ' days');
  return name + ' · ' + amount(days(request) - lop) + (lop ? ' + LOP · ' + amount(lop) : '');
}

export function leaveEvents(data: LeaveData, request: LeaveRequest): LeaveEvent[] {
  if (request.history?.length) return request.history;
  // Old approvals have no decision timestamp or reliable original type after edits.
  const current = allocation(data, request);
  const events: LeaveEvent[] = [{ action: 'Applied', at: request.applied,
    allocation: request.status === 'Approved' ? undefined : current }];
  if (request.status === 'Approved') events.push({ action: 'Approved', allocation: current });
  if (request.status === 'Rejected') events.push({ action: 'Rejected', at: request.rejectedOn,
    allocation: current, comment: request.comment });
  return events;
}

export function recordLeaveChanges(before: LeaveData, after: LeaveData): LeaveData {
  const previous = new Map(before.requests.map(r => [r.id, r]));
  const now = new Date().toISOString();
  const requests = after.requests.map(request => {
    const old = previous.get(request.id);
    if (!old) return { ...request, history: leaveEvents(after, request) };
    if (old.status === request.status && old.type === request.type &&
        (old.lopDays ?? 0) === (request.lopDays ?? 0) && old.lopTypeId === request.lopTypeId) return request;
    const event: LeaveEvent = {
      action: old.status === request.status ? 'Leave edited' : request.status === 'Rejected' ? 'Rejected' : old.status === 'Approved' ? 'Leave edited'
        : old.status === 'Rejected' ? 'Approved after rejection' : 'Approved',
      at: old.status === request.status ? now : request.rejectedOn ?? now,
      previous: old.status === request.status ? allocation(before, old) : undefined,
      allocation: allocation(after, request),
      comment: request.comment,
    };
    return { ...request, history: [...leaveEvents(before, old), event] };
  });
  return { ...after, requests };
}

// Split calendar days at grant boundaries, including across December and January.
function* monthlyParts(request: LeaveRequest) {
  let cursor = Date.parse(request.start);
  const stop = Date.parse(request.end) + 86400000;
  while (cursor < stop) {
    const date = new Date(cursor);
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth();
    const next = Math.min(stop, new Date(cursor).setUTCMonth(month + 1, 1));
    yield { year, month, key: date.toISOString().slice(0, 7), count: (next - cursor) / 86400000 };
    cursor = next;
  }
}

function yearlyLedger(data: LeaveData, employeeId: string, type: LeaveType, year: number) {
  const allowance = type.useClientAllowance ? type.defaultDays : data.allowances[employeeId]?.[type.id] ?? type.defaultDays;
  const joined = data.joinedOn(employeeId);
  const firstMonth = joined && Number(joined.slice(0, 4)) === year ? Number(joined.slice(5, 7)) - 1 : 0;
  const beforeJoining = joined && Number(joined.slice(0, 4)) > year;
  const grants = Array.from({ length: 12 }, (_, month) => {
    if (beforeJoining || month < firstMonth) return 0;
    return type.grantFrequency === 'Monthly' ? allowance * (month - firstMonth + 1) : allowance;
  });
  const remaining = grants.slice();
  const takenByMonth = Array<number>(12).fill(0);
  for (const r of data.requests) {
    if (r.employeeId !== employeeId || r.status !== 'Approved' ||
        (r.type !== type.id && r.lopTypeId !== type.id)) continue;
    // For older requests only the total LOP is known, so count paid days first.
    let paid = days(r) - (r.lopDays ?? 0);
    for (const part of monthlyParts(r)) {
      const lop = r.lopByMonth?.[part.key] ?? Math.max(0, part.count - paid);
      paid -= part.count - lop;
      if (part.year !== year) continue;
      const used = r.lopTypeId === type.id ? lop : part.count - lop;
      takenByMonth[part.month] += used;
      for (let m = part.month; m < 12; m++) remaining[m] -= used;
    }
  }
  return { grants, remaining, takenByMonth };
}

// Later approvals may already reserve some of the balance earned so far.
function available(remaining: number[], month: number) {
  return Math.max(0, Math.min(...remaining.slice(month)));
}

export function balances(data: LeaveData, employeeId: string, type: LeaveType, date?: string) {
  const now = new Date();
  const year = date ? Number(date.slice(0, 4)) : now.getFullYear();
  const month = date ? Number(date.slice(5, 7)) - 1 : now.getMonth();
  const ledger = yearlyLedger(data, employeeId, type, year);
  const granted = ledger.grants[month];
  return {
    granted,
    grantedThisMonth: granted - (ledger.grants[month - 1] ?? 0),
    left: available(ledger.remaining, month),
    taken: ledger.takenByMonth.reduce((sum, used) => sum + used, 0),
    takenThisMonth: ledger.takenByMonth[month],
    carried: month > 0 && type.grantFrequency === 'Monthly' ? Math.max(0, ledger.remaining[month - 1]) : 0,
  };
}

// Reserve the available balance once per employee and type during a bulk approval.
export function approvalPlan(data: LeaveData, selected: LeaveRequest[]) {
  const ledgers = new Map<string, number[]>();
  return selected.map((request) => {
    const types = employeeTypes(data, request.employeeId);
    const lopType = types.find(type => type.active && type.kind === 'UNPAID_LOP');
    const type = types.find((item) => item.id === request.type);
    const total = days(request);
    let lopDays = 0;
    const split: Record<string, number> = {};
    if (type?.balance && type.paid && type.kind !== 'UNPAID_LOP') {
      for (const part of monthlyParts(request)) {
        const key = JSON.stringify([request.employeeId, type.id, part.year]);
        const remaining = ledgers.get(key) ?? yearlyLedger(data, request.employeeId, type, part.year).remaining;
        ledgers.set(key, remaining);
        const covered = Math.min(part.count, available(remaining, part.month));
        for (let m = part.month; m < 12; m++) remaining[m] -= covered;
        split[part.key] = part.count - covered;
        lopDays += split[part.key];
      }
    }
    const lopByMonth = lopDays && Object.keys(split).length > 1 ? split : undefined;
    return { request, covered: total - lopDays, lopDays, lopByMonth, lopTypeId: lopDays ? lopType?.id : undefined };
  });
}
