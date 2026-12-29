import type { MasterEmployee } from '../../types/hrms';
import { sampleRequests } from './sampleRequests';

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
  status: LeaveStatus;
  lopDays?: number;
  lopTypeId?: string;
  rejectedOn?: string;
  comment?: string;
  history?: LeaveEvent[];
}

export interface LeaveData {
  types: LeaveType[];
  requests: LeaveRequest[];
  archivedRequests?: LeaveRequest[];
  allowances: Record<string, Record<string, number>>;
}

export const storageKey = 'ifocus_hrms_leave_v1';

export function loadLeaveData(employees: MasterEmployee[]): LeaveData {
  const saved = localStorage.getItem(storageKey);
  const data: LeaveData = { types: initialTypes, requests: [], allowances: {}, ...(saved ? JSON.parse(saved) : {}) };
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
  } else {
    data.requests = data.requests.filter((r) => !r.id.startsWith('demo-leave-'));
  }
  return data;
}

export function days(request: Pick<LeaveRequest, 'start' | 'end'>) {
  return (Date.parse(request.end) - Date.parse(request.start)) / 86400000 + 1;
}

function allocation(data: LeaveData, request: LeaveRequest) {
  const name = data.types.find(t => t.id === request.type)?.name ?? request.type;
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
      action: request.status === 'Rejected' ? 'Rejected' : old.status === 'Approved' ? 'Leave edited'
        : old.status === 'Rejected' ? 'Approved after rejection' : 'Approved',
      at: request.rejectedOn ?? now,
      previous: old.status === 'Approved' ? allocation(before, old) : undefined,
      allocation: allocation(after, request),
      comment: request.comment,
    };
    return { ...request, history: [...leaveEvents(before, old), event] };
  });
  return { ...after, requests };
}

export function balances(data: LeaveData, employeeId: string, type: LeaveType) {
  const taken = data.requests.reduce((sum, request) => {
    if (request.employeeId !== employeeId || request.status !== 'Approved') return sum;
    const lop = request.lopDays ?? 0;
    if (request.lopTypeId === type.id) return sum + lop;
    return request.type === type.id ? sum + days(request) - lop : sum;
  }, 0);
  const allowance = data.allowances[employeeId]?.[type.id] ?? type.defaultDays;
  return { taken, left: Math.max(0, allowance - taken) };
}

// Reserve the available balance once per employee and type during a bulk approval.
export function approvalPlan(data: LeaveData, selected: LeaveRequest[]) {
  const remaining = new Map<string, number>();
  const lopType = data.types.find((type) => type.active && type.kind === 'UNPAID_LOP');
  return selected.map((request) => {
    const type = data.types.find((item) => item.id === request.type);
    const total = days(request);
    let lopDays = 0;
    if (type?.balance && type.paid && type.kind !== 'UNPAID_LOP') {
      const key = JSON.stringify([request.employeeId, type.id]);
      const available = remaining.get(key) ?? balances(data, request.employeeId, type).left;
      lopDays = Math.max(0, total - available);
      remaining.set(key, Math.max(0, available - total));
    }
    return { request, covered: total - lopDays, lopDays, lopTypeId: lopDays ? lopType?.id : undefined };
  });
}
