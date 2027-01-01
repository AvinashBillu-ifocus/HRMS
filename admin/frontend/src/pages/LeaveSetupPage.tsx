import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Filter, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { ActionMenu } from '../components/ui/ActionMenu';
import { ColumnSelector } from '../components/ui/ColumnSelector';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Drawer } from '../components/ui/Drawer';
import { loadLeaveData, storageKey, type LeaveType } from '../components/leave/leaveData';
import type { Client } from '../types/hrms';
import { useHRMS } from '../context/HRMSContext';

const kinds = ['PAID', 'UNPAID_LOP', 'COMP_OFF', 'WFH', 'SPECIAL'];
const colors = [
  'bg-blue-50 text-blue-700', 'bg-cyan-50 text-cyan-700', 'bg-red-50 text-red-700',
  'bg-gray-100 text-gray-600', 'bg-violet-50 text-violet-700', 'bg-emerald-50 text-emerald-700',
  'bg-teal-50 text-teal-700', 'bg-pink-50 text-pink-700', 'bg-purple-50 text-purple-700',
];
const columns = [
  { key: 'code', label: 'Code', required: true },
  { key: 'name', label: 'Name', required: true },
  { key: 'kind', label: 'Kind' }, { key: 'unit', label: 'Unit' },
  { key: 'paid', label: 'Paid' }, { key: 'balance', label: 'Balance' },
  { key: 'status', label: 'Status' },
];
const button = 'flex h-9 items-center gap-2 rounded-lg border border-slate-300 px-3 text-xs hover:bg-slate-50';
const primary = 'flex h-9 items-center gap-1 rounded-lg bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-700';
const input = 'mt-1 block h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs focus:border-blue-600';

function ClientList({ clients, search, onSearch }: {
  clients: Client[];
  search: string;
  onSearch: (value: string) => void;
}) {
  const query = search.trim().toLowerCase();
  const matches = clients.filter(c => [c.clientId, c.clientName].some(value => value.toLowerCase().includes(query)))
    .sort((a, b) => a.clientName.localeCompare(b.clientName));
  return <>
    <h2 className="border-b border-slate-200">
      <span className="inline-block border-b-2 border-blue-600 px-3 py-2 font-medium text-blue-600">Clients</span>
    </h2>
    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <label className="flex h-9 items-center gap-2 rounded-lg border border-slate-300 px-3 focus-within:border-blue-600">
        <Search size={15} className="text-slate-500" />
        <input type="search" aria-label="Search clients" placeholder="Search client code or name"
          className="min-w-0 flex-1 text-xs outline-none" value={search} onChange={e => onSearch(e.target.value)} />
      </label>
    </div>
    <div className="min-h-0 overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="sticky top-0 grid grid-cols-3 bg-slate-50 px-4 py-3 text-xs text-slate-600">
        <span>Client</span><span>Client ID</span><span>Location</span>
      </div>
      {matches.map(c => <Link key={c.id} to={'?client=' + encodeURIComponent(c.id)}
        className="grid min-h-11 grid-cols-3 items-center border-t border-slate-200 px-4 text-xs odd:bg-slate-50 hover:bg-blue-50">
        <span className="font-medium text-blue-600">{c.clientName}</span><span>{c.clientId}</span><span>{c.location || '-'}</span>
      </Link>)}
      {!matches.length && <p className="py-16 text-center text-xs text-slate-500">No matching clients</p>}
    </div>
  </>;
}

export function LeaveSetupPage() {
  const { state, pushToast } = useHRMS();
  const [data, setData] = useState(() => loadLeaveData(state.masterEmployees, state.clients));
  const [params] = useSearchParams();
  const client = state.clients.find(c => c.id === params.get('client'));
  const [clientSearch, setClientSearch] = useState('');
  const clientTypes = (client && data.clientTypes?.[client.id]) ?? data.types;
  const [query, setQuery] = useState('');
  const [hidden, setHidden] = useState<string[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState<LeaveType>();
  const [deleting, setDeleting] = useState<LeaveType>();
  const [error, setError] = useState('');
  const visible = columns.filter((col) => !hidden.includes(col.key));
  const types = clientTypes.filter((type) =>
    (!kind || type.kind === kind) && (!status || type.active === (status === 'Active')) &&
    [type.name, type.code].some((text) => text.toLowerCase().includes(query.trim().toLowerCase())));
  const adding = editing?.id === '';

  function save(next: LeaveType[]) {
    if (!client) return;
    try {
      const latest = loadLeaveData(state.masterEmployees, state.clients);
      const updated = { ...latest, clientTypes: { ...latest.clientTypes, [client.id]: next } };
      localStorage.setItem(storageKey, JSON.stringify(updated));
      setData(updated);
    } catch {
      pushToast('error', 'Could not save leave settings', 'Check browser storage and try again.');
      return;
    }
    setEditing(undefined);
    setDeleting(undefined);
    pushToast('success', 'Leave settings updated');
  }

  function edit(type: LeaveType) {
    setError('');
    setEditing(type);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const fields = new FormData(event.currentTarget);
    const text = (key: string) => String(fields.get(key) || '').trim();
    const next: LeaveType = {
      ...editing,
      id: adding ? crypto.randomUUID() : editing.id,
      code: adding ? text('code').toUpperCase() : editing.code,
      defaultDays: Number(fields.get('defaultDays')),
      name: text('name'),
      kind: text('kind'),
      unit: text('unit') === 'HOUR' ? 'HOUR' : 'DAY',
      paid: fields.has('paid'),
      balance: fields.has('balance'),
      active: fields.has('active'),
    };
    if (!next.code || !next.name) return setError('Enter a code and name.');
    if (clientTypes.some((t) => t.id !== editing.id &&
        (t.code === next.code || t.name.toLowerCase() === next.name.toLowerCase()))) {
      return setError('This code or name is already in use.');
    }
    save(adding ? [...clientTypes, next] : clientTypes.map((t) => t.id === next.id ? next : t));
  }

  function cell(type: LeaveType, key: string) {
    switch (key) {
      case 'code': return <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] ${colors[clientTypes.indexOf(type) % colors.length]}`}>
        <span className="size-1.5 rounded-full bg-current" />{type.code}
      </span>;
      case 'unit': return type.unit || 'DAY';
      case 'paid': return type.paid ? 'Yes' : 'No';
      case 'balance': return type.balance ? 'Yes' : 'No';
      case 'status': return <span className={`rounded-full border px-2 py-1 text-[11px] ${type.active ? 'border-green-200 text-green-700' : 'border-slate-300 text-slate-500'}`}>
        {type.active ? 'Active' : 'Inactive'}
      </span>;
      case 'name': return type.name;
      case 'kind': return type.kind;
    }
  }

  return (
    <section className="-m-4 flex h-[calc(100%+2rem)] min-h-[440px] flex-col gap-3 bg-[#f5f7fb] p-4 text-slate-700 sm:-m-6 sm:h-[calc(100%+3rem)] sm:p-6">
      <h1 className="text-lg font-semibold tracking-tight text-neutral-950">
        <Link className="text-sm font-normal text-slate-500 hover:text-blue-600" to="/leave-management">Leave Management</Link>
        <span className="mx-2 text-slate-300">/</span>{client ? <>
          <Link className="text-sm font-normal text-slate-500 hover:text-blue-600" to="/leave-management/setup">Leave Setup</Link>
          <span className="mx-2 text-slate-300">/</span>{client.clientName}
        </> : 'Leave Setup'}
      </h1>
      {!client ? <ClientList clients={state.clients} search={clientSearch} onSearch={setClientSearch} /> : <>
      <h2 className="border-b border-slate-200">
        <span className="inline-block border-b-2 border-blue-600 px-3 py-2 font-medium text-blue-600">Leave types</span>
      </h2>
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <label className="flex h-9 min-w-0 flex-[1_1_220px] items-center gap-2 rounded-lg border border-slate-300 px-3 focus-within:border-blue-600">
          <Search size={15} className="text-slate-500" />
          <input type="search" aria-label="Search leave code or name" placeholder="Search code or name"
            className="min-w-0 flex-1 text-xs outline-none" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button className={button} onClick={() => setFilterOpen(true)}><Filter size={15} /> Filters {kind || status ? [kind, status].filter(Boolean).length : ''}</button>
        <div className="[&>div>button]:h-9 [&>div>button]:rounded-lg [&>div>div]:max-w-[calc(100vw-3rem)] max-sm:[&>div>div]:fixed max-sm:[&>div>div]:right-6">
          <ColumnSelector columns={columns} visibleKeys={visible.map((col) => col.key)}
            onToggle={(key) => setHidden(hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key])} />
        </div>
        <button className={primary} onClick={() => edit({
          id: '', code: '', name: '', kind: 'PAID', paid: true, balance: true, active: true,
          unit: 'DAY', policy: '', defaultDays: 0,
        })}><Plus size={16} /> Add</button>
      </div>
      <div className="min-h-0 overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full whitespace-nowrap text-left text-xs">
          <thead className="sticky top-0 bg-slate-50 text-slate-600">
            <tr>{visible.map((col) => <th key={col.key} className="h-10 px-3 font-normal">{col.label}</th>)}
              <th aria-label="Actions" className="w-12 border-l border-slate-200" /></tr>
          </thead>
          <tbody>
            {types.map((type) => <tr key={type.id} className="border-t border-slate-200 even:bg-slate-50 hover:bg-blue-50">
              {visible.map((col) => <td key={col.key} className="h-11 px-3">{cell(type, col.key)}</td>)}
              <td className="border-l border-slate-200 px-3 text-center">
                <ActionMenu ariaLabel={`Actions for ${type.name}`} items={[
                  { label: 'Edit', icon: <Pencil size={14} />, onClick: () => edit(type) },
                  { label: 'Delete', icon: <Trash2 size={14} />, destructive: true,
                    onClick: () => {
                      if (data.requests.some(r => data.clientFor(r.employeeId)?.id === client.id &&
                          (r.type === type.id || r.lopTypeId === type.id)) ||
                          Object.entries(data.allowances).some(([id, a]) => data.clientFor(id)?.id === client.id && a[type.id] > 0)) {
                        pushToast('error', 'Leave type in use', 'Mark it inactive to preserve existing records.');
                      } else setDeleting(type);
                    } },
                ]} />
              </td>
            </tr>)}
          </tbody>
        </table>
        {!types.length && <p className="py-16 text-center text-slate-500">No matching leave types</p>}
      </div>

      {filterOpen && <Drawer open centered title="Filters" widthClass="max-w-sm" onClose={() => setFilterOpen(false)}
        footer={<>
          <button className={button} onClick={() => { setStatus(''); setKind(''); setFilterOpen(false); }}>Clear filters</button>
          <button form="setup-filters" className={primary}>Apply filters</button>
        </>}>
        <form id="setup-filters" className="space-y-4 text-xs" onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          setKind(String(fields.get('kind')));
          setStatus(String(fields.get('status')));
          setFilterOpen(false);
        }}>
          <label className="block">Kind<select name="kind" className={input} defaultValue={kind}>
            <option value="">All</option>{kinds.map((k) => <option key={k}>{k}</option>)}
          </select></label>
          <label className="block">Status<select name="status" className={input} defaultValue={status}>
            <option value="">All</option><option>Active</option><option>Inactive</option>
          </select></label>
        </form>
      </Drawer>}

      {editing && <Drawer open centered widthClass="max-w-[560px]" onClose={() => setEditing(undefined)}
        title={adding ? 'Add leave type' : `Edit ${editing.code}`} footer={<>
          <button className={button} onClick={() => setEditing(undefined)}>Cancel</button>
          <button form="setup-edit" className={primary}>Save</button>
        </>}>
        <form id="setup-edit" className="space-y-4 text-xs" onSubmit={submit}>
          <label className="block">Code
            <input name="code" required readOnly={!adding} pattern="[a-zA-Z0-9_]+" maxLength={12}
              defaultValue={editing.code} className={`${input} read-only:bg-slate-50 read-only:text-slate-500`} />
          </label>
          <label className="block">Days
            <input type="number" name="defaultDays" required min="0" step="0.5" defaultValue={editing.defaultDays ?? 0} className={input} />
          </label>
          <label className="block">Name
            <input name="name" required maxLength={60} defaultValue={editing.name} className={input} />
          </label>
          <label className="block">Kind
            <select name="kind" defaultValue={editing.kind} className={input}>
              {kinds.map((k) => <option key={k}>{k}</option>)}
            </select>
          </label>
          <label className="block">Unit
            <select name="unit" defaultValue={editing.unit || 'DAY'} className={input}>
              <option value="DAY">Day</option>
              <option value="HOUR">Hour</option>
            </select>
          </label>
          <div className="flex flex-wrap gap-6">
            {(['paid', 'balance', 'active'] as const).map((key) => (
              <label key={key} className="flex items-center gap-2 capitalize">
                <input type="checkbox" name={key} className="accent-blue-600" defaultChecked={editing[key]} />{key}
              </label>
            ))}
          </div>
          {error && <p role="alert" className="text-red-700">{error}</p>}
        </form>
      </Drawer>}
      {deleting && <ConfirmDialog open destructive title="Delete leave type" confirmLabel="Delete"
        description={`Delete ${deleting.name} and its settings?`} onCancel={() => setDeleting(undefined)}
        onConfirm={() => save(clientTypes.filter((t) => t.id !== deleting.id))} />}
      </>}
    </section>
  );
}
