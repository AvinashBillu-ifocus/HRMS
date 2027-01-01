import type { MasterEmployee } from '../../types/hrms';
import type { LeaveData, LeaveRequest, LeaveType } from './leaveData';

// Fixed dates keep the employee preview and admin history consistent across reloads.
export function sampleEmployeeHistory(data: LeaveData, employeeId: string, types: LeaveType[]): LeaveRequest[] {
  const examples = [
    { code: 'SL', date: '2026-12-23', applied: '2026-12-23', reason: 'Medical appointment' },
    { code: 'EL', date: '2026-12-14', applied: '2026-12-09', reason: 'Family event' },
    { code: 'CL', date: '2026-12-04', applied: '2026-12-02', reason: 'Personal work' },
    { code: 'EL', date: '2026-11-17', applied: '2026-11-12', reason: 'Personal travel' },
  ];
  const existing = [...data.requests, ...(data.archivedRequests ?? [])].filter(r => r.employeeId === employeeId);
  const result: LeaveRequest[] = [];
  for (const { code, date, applied, reason } of examples) {
    const type = types.find(t => t.code === code && t.active && t.balance);
    const id = `demo-leave-${employeeId}-${date}`;
    if (!type || existing.some(r => r.id === id || (r.start <= date && date <= r.end))) continue;
    const allocation = `${type.name} · 1 day`;
    const submitted = applied + 'T09:00:00+05:30';
    result.push({
      id, employeeId, type: type.id, start: date, end: date, applied: submitted, reason, status: 'Approved',
      history: [
        { action: 'Applied', at: submitted, allocation },
        { action: 'Approved', at: applied + 'T10:30:00+05:30', allocation },
      ],
    });
  }
  return result;
}

// Offsets are relative to the day the development examples are first loaded.
type Example = [code: string, applied: number, start: number, duration: number, status: LeaveRequest['status'], comment?: string];

const examples: Example[] = [
  ['CL', 0, 3, 1, 'Pending'],
  ['WFH', 0, 1, 1, 'Pending'],
  ['EL', -1, 9, 3, 'Pending'],
  ['SL', -1, -1, 1, 'Approved'],
  ['WFH', -3, 2, 1, 'Rejected', 'The client walkthrough is on site. Please choose another day to work remotely.'],
  ['CL', -3, -1, 1, 'Approved'],
  ['EL', -4, 12, 5, 'Pending'],
  ['CO', -5, 1, 1, 'Rejected', 'The weekend shift is missing from the roster. Please attach the shift approval.'],
  ['WFH', -6, -4, 2, 'Approved'],
  ['SL', -7, -7, 2, 'Approved'],
  ['EL', -8, -2, 2, 'Rejected', 'Two team members are already on leave. Please confirm handover coverage before resubmitting.'],
  ['CL', -10, -7, 1, 'Approved'],
  ['EL', -12, -5, 3, 'Approved'],
  ['CL', -14, -9, 1, 'Rejected', 'The requested date falls on a release day. Please arrange a backup for the deployment.'],
  ['WFH', -15, -12, 1, 'Approved'],
  ['CO', -16, -11, 1, 'Approved'],
  ['SL', -17, -17, 1, 'Approved'],
  ['EL', -19, -12, 4, 'Approved'],
  ['CL', -21, -18, 2, 'Approved'],
  ['WFH', -22, -20, 1, 'Approved'],
  ['EL', -25, -19, 2, 'Approved'],
];

export function sampleRequests(data: LeaveData, employees: MasterEmployee[]): LeaveRequest[] {
  const now = new Date();
  function date(offset: number, duration = 1) {
    const day = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + offset));
    // Keep multi-day requests within one working week.
    while (day.getUTCDay() === 0 || day.getUTCDay() + duration > 6) {
      day.setUTCDate(day.getUTCDate() + (offset > 0 ? 1 : -1));
    }
    return day.toISOString().slice(0, 10);
  }

  const eligible = employees.filter((e) => e.employmentStatus === 'Active' && e.dateOfJoining <= date(-30));
  const used = new Set(data.requests.map((r) => r.employeeId));
  const requests: LeaveRequest[] = [];
  for (const [code, applied, start, duration, status, comment] of examples) {
    const type = data.types.find((t) => t.code === code && t.active);
    const employee = eligible.find((e) => !used.has(e.employeeId));
    if (!employee || !type) continue;
    const employeeId = employee.employeeId;
    used.add(employeeId);
    const first = date(start, duration);
    const end = new Date(first);
    end.setUTCDate(end.getUTCDate() + duration - 1);
    requests.push({
      id: `demo-leave-${employeeId}`, employeeId, type: type.id, status,
      applied: start === applied ? first : date(applied), start: first, end: end.toISOString().slice(0, 10),
      ...(status === 'Rejected' && { rejectedOn: date(applied + 1), comment }),
    });
  }
  return requests;
}
