import { useState, type FormEvent } from 'react';
import { Drawer } from '../ui/Drawer';
import type { MasterEmployee } from '../../types/hrms';
import { getFullName } from '../../utils/formatters';
import { approvalPlan, balances, days, employeeTypes, type LeaveData, type LeaveRequest } from './leaveData';

export type Dialog = 'New application' | 'Edit Leave' | 'Approve applications' | 'Reject applications' | 'Approve rejected request' | 'Approve with LOP';

interface Props {
  title: Dialog;
  employees: MasterEmployee[];
  data: LeaveData;
  selected: LeaveRequest[];
  onClose: () => void;
  onSave: (next: LeaveData) => void;
}

const input = 'mt-1 block h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs focus:border-blue-600';
const dayCount = (count: number) => count + (count === 1 ? ' day' : ' days');

export function LeaveDialog({ title, employees, data, selected, onClose, onSave }: Props) {
  const [employeeId, setEmployeeId] = useState('');
  const editing = title === 'Edit Leave';
  const original = editing ? selected[0] : undefined;
  const leaveTypes = employeeTypes(data, original?.employeeId ?? employeeId).filter(type => type.active);
  const [typeId, setTypeId] = useState('');
  const target = leaveTypes.find((type) => type.id === typeId);
  const policy = target?.policy;
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [error, setError] = useState('');
  const applying = title === 'New application';
  const rejecting = title === 'Reject applications';
  const plan = approvalPlan(data, applying || rejecting || editing ? [] : selected);
  const hasLop = plan.some((item) => item.lopDays > 0);
  // Release both portions of the old approval before calculating the replacement.
  const released = original && { ...data, requests: data.requests.filter(r => r.id !== original.id) };
  const replacement = original && released && target
    ? approvalPlan(released, [{ ...original, type: target.id }])[0] : undefined;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const now = new Date().toISOString();
    if (editing) {
      if (!replacement || !original) return;
      if (original.status !== 'Approved') {
        return onSave({ ...data, requests: data.requests.map(r =>
          r.id === original.id ? { ...r, type: replacement.request.type } : r
        ) });
      }
      const { request, lopDays, lopTypeId, lopByMonth } = replacement;
      if (lopDays && !lopTypeId) return setError('Enable Loss of Pay in Leave Setup to cover the shortfall.');
      onSave({ ...data, requests: data.requests.map(r =>
        r.id === original.id && r.status === 'Approved' ? { ...r, type: request.type, lopDays, lopTypeId, lopByMonth } : r
      ) });
    } else if (applying) {
      const type = leaveTypes.find((item) => item.id === fields.get('type'));
      if (!type || !employeeId || !start || !end || start > end) return;
      if (data.requests.some((r) => r.employeeId === employeeId && r.status !== 'Rejected' &&
        start <= r.end && end >= r.start)) {
        setError('These dates overlap a pending or approved application for this employee.');
        return;
      }
      const request: LeaveRequest = {
        id: crypto.randomUUID(), employeeId, start, end, type: type.id, status: 'Pending', applied: now,
      };
      onSave({ ...data, requests: [request, ...data.requests] });
    } else {
      const comment = String(fields.get('comment') || '').trim();
      if (rejecting && !comment) return setError('Enter a rejection comment.');
      if (plan.some((item) => item.lopDays && !item.lopTypeId)) {
        return setError('Enable a Loss of Pay leave type in Leave Setup before approving.');
      }
      if (plan.some(({ request }) => request.status === 'Rejected' && data.requests.some((other) =>
        other.employeeId === request.employeeId && other.status !== 'Rejected' &&
        other.start <= request.end && request.start <= other.end))) {
        return setError('These dates overlap another pending or approved application for this employee.');
      }
      const requests = data.requests.map((r): LeaveRequest => {
        if (rejecting && r.status === 'Pending' && selected.includes(r)) {
          return { ...r, status: 'Rejected', rejectedOn: now, comment };
        }
        const split = plan.find((item) => item.request.id === r.id);
        if (!split || r.status === 'Approved') return r;
        return { ...r, status: 'Approved', rejectedOn: undefined, comment: undefined,
          lopDays: split.lopDays, lopTypeId: split.lopTypeId, lopByMonth: split.lopByMonth };
      });
      onSave({ ...data, requests });
    }
  }

  return (
    <Drawer open centered title={title} onClose={onClose} widthClass="max-w-md" footer={<>
      <button onClick={onClose} className="rounded-md border bg-white px-3 py-2 text-xs">Cancel</button>
      <button form="leave-form" type="submit" className={`rounded-md px-3 py-2 text-xs font-medium text-white ${rejecting ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'}`}>
        {editing ? 'Save changes' : applying ? 'Submit application' : rejecting ? 'Reject' : hasLop ? 'Approve with LOP' : 'Approve'}
      </button>
    </>}>
      <form id="leave-form" onSubmit={submit} className="space-y-4 text-xs text-slate-700">
        {applying ? (
          <label className="block">Employee
            <select required className={input} value={employeeId} onChange={(e) => {
              setEmployeeId(e.target.value);
              setTypeId(employeeTypes(data, e.target.value).find(type => type.active)?.id ?? '');
            }}>
              <option value="">Select employee</option>
              {employees.map((emp) => <option key={emp.employeeId} value={emp.employeeId}>{getFullName(emp)} · {emp.employeeId}</option>)}
            </select>
          </label>
        ) : (
          <ul className="max-h-48 divide-y overflow-y-auto">
            {selected.map((r) => {
              const employee = employees.find((e) => e.employeeId === r.employeeId);
              const currentType = employeeTypes(data, r.employeeId).find((t) => t.id === r.type);
              const type = currentType?.name;
              const split = plan.find((item) => item.request.id === r.id);
              return <li className="space-y-1 py-2" key={r.id}>
                <p className="font-semibold">{employee && getFullName(employee)} ({r.employeeId})</p>
                <p>{type} · {r.start} – {r.end}</p>
                {r.reason && <p className="whitespace-pre-wrap break-words">Reason: {r.reason}</p>}
                {editing && r.status !== 'Approved' && <p>{r.status} - {dayCount(days(r))} (status unchanged)</p>}
                {editing && r.status === 'Approved' && <p>Approved · {dayCount(days(r))} · {dayCount(currentType?.kind === 'UNPAID_LOP' ? days(r) : r.lopDays || 0)} assigned to LOP</p>}
                {r.comment && <p>Previous rejection: {r.comment}</p>}
                {split && split.lopDays > 0 && <p className="rounded bg-amber-50 p-2 font-medium text-amber-900">
                  {type}: {split.covered} days · Loss of Pay (LOP): {split.lopDays} days
                </p>}
              </li>;
            })}
          </ul>
        )}
        {(applying || editing) && <>
          <label className="block">{editing ? 'New leave type' : 'Leave type'}
            <select name="type" required className={input} value={typeId} onChange={(e) => { setTypeId(e.target.value); setError(''); }}>
              {!typeId && <option value="">Select leave type</option>}
              {leaveTypes.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
            </select>
          </label>
          {policy && <p className="whitespace-pre-wrap text-slate-600">{policy}</p>}
          {replacement && target && released && <div aria-live="polite" className="space-y-1 rounded-md bg-blue-50 p-3">
            {target.balance && <p>Available at start · {dayCount(balances(released, replacement.request.employeeId, target, replacement.request.start).left)}</p>}
            <p className="font-semibold">{target.name} · {dayCount(replacement.covered)}</p>
            {replacement.lopDays > 0 && <p className="font-medium text-amber-800">
              Loss of Pay · {dayCount(replacement.lopDays)} due to insufficient balance
            </p>}
          </div>}
        </>}
        {applying && <>
          <div className="grid grid-cols-2 gap-3">
            <label>From<input type="date" className={input} required value={start} onChange={(e) => setStart(e.target.value)} /></label>
            <label>To<input type="date" className={input} required min={start} value={end} onChange={(e) => setEnd(e.target.value)} /></label>
          </div>
          {start && end && end >= start && <p>{days({ start, end })} calendar day(s), including both dates</p>}
        </>}
        {rejecting && <label className="block">Rejection comment
          <textarea required name="comment" maxLength={1000} className="mt-1 block h-24 w-full rounded-md border border-slate-300 p-2" />
        </label>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
      </form>
    </Drawer>
  );
}
