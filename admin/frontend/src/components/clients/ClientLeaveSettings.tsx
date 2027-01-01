import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import { useHRMS } from '../../context/HRMSContext';
import type { Client } from '../../types/hrms';
import { loadLeaveData, storageKey, type LeaveType } from '../leave/leaveData';

const tracksDays = (type: LeaveType) => type.active && type.balance && type.unit !== 'HOUR';

export function ClientLeaveSettings({ client }: { client: Client }) {
  const { state, pushToast } = useHRMS();
  const load = () => loadLeaveData(state.masterEmployees, state.clients);
  const [data, setData] = useState(load);
  const [editing, setEditing] = useState(false);
  const types = (data.clientTypes?.[client.id] ?? data.types).filter(tracksDays);
  const frequencies = ['Monthly', 'Yearly'] as const;
  const savedFrequency = frequencies.find(value => types.every(type => (type.grantFrequency ?? 'Yearly') === value));
  const count = state.masterEmployees.filter(e => data.clientFor(e.employeeId)?.id === client.id).length;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const grantFrequency = fields.get('grantFrequency');
    if (grantFrequency !== 'Monthly' && grantFrequency !== 'Yearly') return;
    try {
      // Keep applications and other clients' settings saved while this form was open.
      const latest = load();
      const current = latest.clientTypes?.[client.id] ?? latest.types;
      const next = current.map((type): LeaveType => {
        if (!tracksDays(type) || !fields.has(type.id)) return type;
        return { ...type, defaultDays: Number(fields.get(type.id)), grantFrequency, useClientAllowance: true };
      });
      const updated = { ...latest, clientTypes: { ...latest.clientTypes, [client.id]: next } };
      localStorage.setItem(storageKey, JSON.stringify(updated));
      setData(updated);
      setEditing(false);
      pushToast('success', `Leave allowances saved for ${client.clientName}`);
    } catch {
      pushToast('error', 'Could not save leave allowances', 'Check browser storage and try again.');
    }
  }

  return (
    <form onSubmit={save} className="border-t border-slate-200 pt-6 text-xs text-slate-700">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Leave Management</h2>
          <p className="mt-1 text-slate-500">Monthly days accumulate from January or the joining month. Yearly days are available in full. Both reset in January.</p>
        </div>
        {types.length > 0 && (editing ? <div className="flex gap-2">
          <button type="button" className="rounded-md border px-3 py-2" onClick={() => setEditing(false)}>Cancel</button>
          <button type="submit" className="rounded-md bg-blue-600 px-3 py-2 font-medium text-white hover:bg-blue-700">Save allowances</button>
        </div> : <button type="button" onClick={() => setEditing(true)}
          className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-3 py-2 font-medium text-white hover:bg-blue-700">
          <Pencil size={14} /> Edit allowances
        </button>)}
      </div>
      {editing && <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
        <span id="grant-frequency-label" className="font-medium">Grant frequency for all leave types</span>
        <div role="radiogroup" aria-labelledby="grant-frequency-label"
          className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
          {frequencies.map(value => <label key={value} className="relative cursor-pointer">
            <input className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0" type="radio" name="grantFrequency" value={value}
              required defaultChecked={savedFrequency === value} />
            <span className="block rounded-md px-4 py-1.5 font-medium peer-checked:bg-blue-600 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400">
              {value}
            </span>
          </label>)}
        </div>
      </div>}
      <div className="grid gap-5 py-5 sm:grid-cols-2 lg:grid-cols-3">
        {types.map(type => <fieldset key={type.id + String(editing)} className="min-w-0 font-medium">
          <legend>{type.name}</legend>
          <div className="mt-1 flex items-center rounded-md border border-slate-200 focus-within:border-blue-500">
            <input type="number" aria-label={`${type.name} days`} name={type.id} required min="0" step="0.5"
              defaultValue={type.defaultDays ?? 0} readOnly={!editing}
              className="h-9 min-w-0 flex-1 rounded-md px-3 outline-none read-only:text-slate-600" />
            <span className="pr-3 font-normal text-slate-500">
              {editing ? 'days' : type.grantFrequency === 'Monthly' ? 'days/month' : 'days/year'}
            </span>
          </div>
        </fieldset>)}
        {!types.length && <p className="col-span-full">Enable a day-based leave type with balance tracking in Leave Setup.</p>}
      </div>
      <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-4">
        <span>{count} {count === 1 ? 'employee' : 'employees'} assigned</span>
        {!editing && <Link to="/leave-management" state={{ leaveList: { filters: { client: client.clientName } } }}
          className="font-medium text-blue-600 hover:underline">View in Leave Management</Link>}
      </div>
    </form>
  );
}
