import { useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CalendarDays, Check, ChevronDown, Filter, History, Pencil, Search, User } from 'lucide-react';
import { ActionMenu, type ActionMenuItem } from '../components/ui/ActionMenu';
import { AlertButton } from '../components/ui/AlertButton';
import { useHRMS } from '../context/HRMSContext';
import type { MasterEmployee } from '../types/hrms';
import { formatDate, getFullName } from '../utils/formatters';
import { exportToCsv } from '../utils/csvExport';
import { ColumnSelector } from '../components/ui/ColumnSelector';
import { Pagination } from '../components/ui/Pagination';
import { Drawer } from '../components/ui/Drawer';
import { LeaveDialog, type Dialog } from '../components/leave/LeaveDialog';
import { LeaveHistory } from '../components/leave/LeaveHistory';
import {
  approvalPlan, balances, days, loadLeaveData, recordLeaveChanges, storageKey, type LeaveData, type LeaveRequest,
} from '../components/leave/leaveData';

const tabs = ['All Employees', 'Leave Applications', 'Rejected Requests'] as const;
type Tab = typeof tabs[number];
const rosterColumns = [
  { key: 'code', label: 'Employee Code', required: true },
  { key: 'employee', label: 'Employee Name', required: true },
  { key: 'client', label: 'Client' }, { key: 'location', label: 'Location' },
];
const applicationColumns = [
  { key: 'employee', label: 'Employee' }, { key: 'client', label: 'Client' },
  { key: 'type', label: 'Leave Type' }, { key: 'dates', label: 'Leave Dates' },
];
const dayColumn = { key: 'days', label: 'Number of Days' };
const requestColumns = [
  ...applicationColumns, { key: 'balance', label: 'Balance' }, dayColumn,
  { key: 'status', label: 'Status' }, { key: 'applied', label: 'Applied Date' },
];
const rejectedColumns = [
  ...applicationColumns, dayColumn, { key: 'rejectedOn', label: 'Rejected On' }, { key: 'comment', label: 'Comment' },
];
const statuses = {
  Pending: 'bg-amber-50 text-amber-800', Approved: 'bg-emerald-50 text-emerald-700', Rejected: 'bg-red-50 text-red-700',
};
const controls = 'inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50';
const menuItem = 'block w-full px-3 py-2 text-left text-xs hover:bg-slate-50 disabled:text-slate-400';
const panel = 'rounded-2xl border border-slate-200 bg-white shadow-sm';
const unique = (values: string[]) => [...new Set(values.filter(Boolean))].sort();
const pinned = (key: string) => {
  if (key === 'code') return 'min-w-[124px] max-w-[124px] truncate sm:sticky sm:left-0';
  if (key === 'employee') return 'sm:sticky sm:left-[124px] sm:shadow-[1px_0_0_#e2e8f0]';
  return '';
};
type Row = { employee: MasterEmployee; request?: LeaveRequest };

export function LeaveManagementPage({ balanceView = false }: { balanceView?: boolean }) {
  const { state, pushToast } = useHRMS();
  const navigate = useNavigate();
  const previous = useLocation().state?.leaveList;
  const [tab, setTab] = useState<Tab>(previous?.tab ?? tabs[0]);
  const [data, setData] = useState(() => loadLeaveData(state.masterEmployees));
  const leaveTypes = data.types.filter((t) => t.active && (!balanceView || t.balance));
  const employeeColumns = [
    ...(balanceView ? [
      { key: 'employee', label: 'Employee', required: true },
      { key: 'department', label: 'Department' },
    ] : rosterColumns),
    ...leaveTypes.map((t) => ({ key: t.id, label: balanceView ? t.code : t.name })),
  ];
  const [page, setPage] = useState<number>(previous?.page ?? 1);
  const [size, setSize] = useState<number>(previous?.size ?? 25);
  const [search, setSearch] = useState<string>(previous?.search ?? '');
  const [filters, setFilters] = useState<Record<string, string>>(previous?.filters ?? {});
  const [showFilters, setShowFilters] = useState(false);
  const [visible, setVisible] = useState(() => employeeColumns.map((c) => c.key));
  const [selected, setSelected] = useState<string[]>([]);
  const [dialog, setDialog] = useState<Dialog>();
  const [decision, setDecision] = useState<LeaveRequest>();
  const [balanceEmployee, setBalanceEmployee] = useState<MasterEmployee>();
  const [historyEmployee, setHistoryEmployee] = useState<MasterEmployee>();
  const more = useRef<HTMLDetailsElement>(null);
  const roster = tab === tabs[0];
  const applications = tab === tabs[1];
  const columns = roster ? employeeColumns.filter((c) => visible.includes(c.key))
    : applications ? requestColumns : rejectedColumns;

  const employees = useMemo(() => [...state.masterEmployees].sort((a, b) =>
    getFullName(a).localeCompare(getFullName(b))), [state.masterEmployees]);
  const byCode = useMemo(() => new Map(employees.map((e) => [e.employeeId, e])), [employees]);
  const pendingCount = data.requests.filter((r) => r.status === 'Pending' && byCode.has(r.employeeId)).length;
  const filterOptions = [
    { key: 'client', label: 'Client', values: unique(employees.map((e) => e.clientName || '')) },
    { key: 'location', label: 'Location', values: unique(employees.map((e) => e.workLocation)) },
    ...(balanceView ? [{ key: 'department', label: 'Department', values: unique(employees.map((e) => e.department)) }] : []),
    ...(!roster ? [{ key: 'type', label: 'Leave Type', values: data.types.map((t) => t.name) }] : []),
    ...(applications ? [{ key: 'status', label: 'Status', values: Object.keys(statuses) }] : []),
  ];
  const filterCount = Object.values(filters).filter(Boolean).length;
  const query = search.trim().toLowerCase();
  const rows: Row[] = roster ? employees.map((employee) => ({ employee }))
    : data.requests.flatMap((request) => {
      const employee = byCode.get(request.employeeId);
      return employee && (applications || request.status === 'Rejected') ? [{ employee, request }] : [];
    });
  const filtered = rows.filter(({ employee: e, request: r }) =>
    (e.employeeId.toLowerCase().includes(query) || getFullName(e).toLowerCase().includes(query)) &&
    (!filters.client || filters.client === e.clientName) && (!filters.location || filters.location === e.workLocation) &&
    (!filters.department || filters.department === e.department) &&
    (!filters.type || filters.type === data.types.find((t) => t.id === r?.type)?.name) &&
    (!filters.status || filters.status === r?.status));
  if (applications) {
    filtered.sort((a, b) => Number(b.request?.status === 'Pending') - Number(a.request?.status === 'Pending'));
  }
  const current = Math.min(page, Math.max(1, Math.ceil(filtered.length / size)));
  const shown = filtered.slice((current - 1) * size, current * size);
  const pending = shown.flatMap(({ request }) => request?.status === 'Pending' ? [request] : []);
  const chosen = pending.filter((r) => selected.includes(r.id));

  function actions(employee: MasterEmployee, request: LeaveRequest) {
    const items: ActionMenuItem[] = [
      { label: 'View Profile', icon: <User size={15} />, onClick: () => {
        navigate('/leave-management', { replace: true, state: { leaveList: { tab, page, size, search, filters } } });
        navigate('/master-employee', { state: { leaveProfileId: employee.id } });
      } },
      { label: 'Leave Balance', icon: <CalendarDays size={15} />, onClick: () => setBalanceEmployee(employee) },
      { label: 'History', icon: <History size={15} />, onClick: () => setHistoryEmployee(employee) },
    ];
    if (request.status === 'Approved') {
      items.push({ label: 'Edit Leave', icon: <Pencil size={15} />, onClick: () => {
        setDecision(request);
        setDialog('Edit Leave');
      } });
    } else if (request.status === 'Rejected') {
      items.push({ label: 'Approve', icon: <Check size={15} />, onClick: () => {
        setDecision(request);
        setDialog('Approve rejected request');
      } });
    } else if (request.status === 'Pending') {
      const { lopDays } = approvalPlan(data, [request])[0];
      if (lopDays > 0) items.push({
        label: `Approve with LOP (${lopDays} ${lopDays === 1 ? 'day' : 'days'})`,
        icon: <Check size={15} />,
        onClick: () => { setDecision(request); setDialog('Approve with LOP'); },
      });
    }
    return <ActionMenu items={items} menuWidth={232} ariaLabel={`Actions for ${getFullName(employee)}`} />;
  }

  function changePage(next: number) {
    setPage(next);
    setSelected([]);
  }

  function reset(next: Tab) {
    setTab(next);
    setSearch('');
    setFilters({});
    changePage(1);
  }

  function save(updated: LeaveData) {
    const next = recordLeaveChanges(data, updated);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      pushToast('error', 'Unable to save leave data', 'Check browser storage and try again.');
      return;
    }
    setData(next);
    setDialog(undefined);
    setDecision(undefined);
    setSelected([]);
    if (dialog === 'New application') reset(tabs[1]);
    pushToast('success', 'Leave records updated');
  }

  function value({ employee: e, request: r }: Row, key: string) {
    switch (key) {
      case 'code': return e.employeeId;
      case 'employee': return balanceView ? `${getFullName(e)} (${e.employeeId})` : getFullName(e);
      case 'department': return e.department || '—';
      case 'client': return e.clientName || '—';
      case 'location': return e.workLocation || '—';
      case 'type': {
        const name = data.types.find((t) => t.id === r?.type)?.name || r?.type || '';
        return r?.lopDays ? `${name} (${days(r) - r.lopDays}) + LOP (${r.lopDays})` : name;
      }
      case 'dates': return r && r.start !== r.end ? `${formatDate(r.start)} – ${formatDate(r.end)}` : formatDate(r?.start);
      case 'days': return r ? days(r) : '';
      case 'balance': {
        const type = data.types.find((t) => t.id === r?.type);
        return type?.balance ? balances(data, e.employeeId, type).left : '—';
      }
      case 'status': return r?.status || '';
      case 'applied': return formatDate(r?.applied);
      case 'rejectedOn': return formatDate(r?.rejectedOn);
      case 'comment': return r?.comment || '—';
      default: return '';
    }
  }

  function exportRows() {
    const headers = (roster ? columns : [employeeColumns[0], ...columns]).flatMap(({ key, label }) => {
      const type = leaveTypes.find((t) => t.id === key);
      if (type) {
        const counts: ('left' | 'taken')[] = balanceView ? ['left'] : type.balance ? ['left', 'taken'] : ['taken'];
        return counts.map((count) => ({
          key: key + count, label: balanceView ? label : `${label} (${count})`,
          getValue: (row: Row): string | number => balances(data, row.employee.employeeId, type)[count],
        }));
      }
      return [{ key, label, getValue: (row: Row) => {
        const text = value(row, key);
        return typeof text === 'string' && /^\s*[=+@-]/.test(text) ? "'" + text : text;
      } }];
    });
    exportToCsv(balanceView ? 'leave-balances.csv' : tab.toLowerCase().replace(/ /g, '-') + '.csv', headers, filtered);
  }

  function cell(row: Row, key: string) {
    if (balanceView && key === 'employee') return value(row, key);
    const type = leaveTypes.find((t) => t.id === key);
    if (type) {
      const { left, taken } = balances(data, row.employee.employeeId, type);
      if (balanceView) return <div className="text-center">{left}</div>;
      return <div className="text-center leading-4">
        {type.balance && <div className="font-medium text-slate-900">{left} left</div>}
        <div className="text-[11px] text-slate-500">{taken} taken</div>
      </div>;
    }
    if (key === 'balance' && row.request) {
      const left = value(row, key);
      if (typeof left !== 'number') return <span title="No balance tracked">{left}</span>;
      const sufficient = left >= days(row.request);
      return (
        <span title={sufficient ? 'Sufficient leave balance' : 'Insufficient leave balance'}
          className={`inline-block min-w-8 rounded-full px-2 py-1 text-center font-semibold tabular-nums ${sufficient ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
          {left}
        </span>
      );
    }
    if (key === 'status' && row.request) {
      const { status } = row.request;
      return <span className={`rounded-full px-2.5 py-1 font-medium ${statuses[status]}`}>{status}</span>;
    }
    if (key === 'employee') return <div className="min-w-40 font-semibold text-slate-800">
      {getFullName(row.employee)}
      {!roster && <div className="text-[11px] font-normal text-slate-500">{row.employee.employeeId}</div>}
    </div>;
    return value(row, key);
  }

  const empty = query || filterCount ? 'No results match your search or filters'
    : roster ? 'No employees found' : applications ? 'No leave applications yet' : 'No rejected requests';

  return (
    <section className="-m-4 flex h-[calc(100%+2rem)] min-h-[440px] flex-col gap-3 bg-[#f5f7fb] p-4 text-slate-700 sm:-m-6 sm:h-[calc(100%+3rem)] sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight text-neutral-950">
          {balanceView ? <><Link className="text-sm font-normal text-slate-500 hover:text-blue-600" to="/leave-management">Leave Management</Link> <span className="mx-1 text-slate-300">/</span> Leave Balance</> : 'Leave Management'}
        </h1>
        {roster && !balanceView && (
          <AlertButton label="Pending Approvals" count={pendingCount} onClick={() => reset(tabs[1])} />
        )}
      </div>
      {!balanceView && <nav aria-label="Leave views" className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map((name) => <button key={name} aria-pressed={tab === name}
          onClick={() => { if (name !== tab) reset(name); }}
          className="whitespace-nowrap border-b-2 border-transparent px-1.5 py-2 text-xs font-medium text-slate-500 hover:text-blue-600 aria-pressed:border-blue-600 aria-pressed:text-blue-600 sm:px-2.5 sm:text-[13px]">
          {name}
        </button>)}
      </nav>}

      <div className={`${panel} flex shrink-0 flex-wrap items-center gap-2 p-3`}>
        <label className="flex h-9 min-w-0 flex-[1_1_220px] items-center gap-2 rounded-lg border border-slate-300 px-3 focus-within:border-blue-600">
          <Search size={15} className="shrink-0 text-slate-500" />
          <input type="search" aria-label="Search employee code or name" placeholder={roster ? 'Search code or name' : 'Search name or code'}
            className="min-w-0 flex-1 text-xs outline-none placeholder:text-slate-400" value={search}
            onChange={(e) => { setSearch(e.target.value); changePage(1); }} />
        </label>
        <button className={controls} onClick={() => setShowFilters(true)}>
          <Filter size={15} /> Filters {filterCount > 0 && <span className="text-blue-600">{filterCount}</span>}
        </button>
        {roster && <>
          <div className="[&>div>button]:h-9 [&>div>button]:rounded-lg [&>div>button]:border-slate-300 [&>div>div]:max-w-[calc(100vw-3rem)] max-sm:[&>div>div]:fixed max-sm:[&>div>div]:right-6">
            <ColumnSelector columns={employeeColumns} visibleKeys={visible}
              onToggle={(key) => setVisible((prev) => prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key])} />
          </div>
        </>}
        <button className={controls} onClick={exportRows}>CSV Export</button>
        {applications && <>
          <button className={controls} onClick={() => setDialog('New application')}>New application</button>
          {chosen.length > 0 && <>
            <button className="h-9 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700" onClick={() => setDialog('Approve applications')}>Approve ({chosen.length})</button>
            <button className="h-9 rounded-lg bg-red-600 px-3 text-xs font-medium text-white hover:bg-red-700" onClick={() => setDialog('Reject applications')}>Reject ({chosen.length})</button>
          </>}
        </>}
        {!balanceView && <details ref={more} className="relative" onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
        }} onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.open = false; }}>
          <summary className={`${controls} cursor-pointer list-none`}>More <ChevronDown size={14} /></summary>
          <div onClick={() => { if (more.current) more.current.open = false; }}
            className="absolute right-0 z-30 mt-1 w-48 rounded-lg border border-slate-200 bg-white py-1 shadow-lg max-sm:fixed max-sm:right-6">
            <Link className={menuItem} to="/leave-management/balances">Leave Balance</Link>
            <Link className={menuItem} to="/leave-management/setup">Leave Setup</Link>
          </div>
        </details>}
      </div>

      <div className={`${panel} flex min-h-0 flex-col overflow-hidden ${roster ? 'flex-1' : ''}`}>
        <div key={tab + current + size} className={`min-h-0 overflow-auto ${roster ? 'flex-1' : ''}`}>
          <table className="w-full whitespace-nowrap text-left text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50 text-slate-600 shadow-[0_1px_0_#e2e8f0]">
              <tr>
                {applications && <th className="w-10 pl-4">
                  <input aria-label="Select pending applications on this page" type="checkbox" className="size-3.5 accent-blue-600"
                    disabled={!pending.length} checked={!!pending.length && chosen.length === pending.length}
                    ref={(el) => { if (el) el.indeterminate = !!chosen.length && chosen.length < pending.length; }}
                    onChange={(e) => setSelected(e.target.checked ? pending.map((r) => r.id) : [])} />
                </th>}
                {columns.map(({ key, label }) => <th key={key} scope="col"
                  title={balanceView ? leaveTypes.find((type) => type.id === key)?.name : undefined}
                  className={`h-10 bg-slate-50 px-3 font-normal ${roster && !balanceView ? pinned(key) : ''} ${leaveTypes.some((type) => type.id === key) ? balanceView ? 'min-w-14 text-center' : 'min-w-28 text-center' : ''}`}>
                  {label}
                </th>)}
                {!roster && <th scope="col" className="sticky right-0 bg-slate-50 px-3 text-center font-normal">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const request = row.request;
                return <tr key={request?.id || row.employee.employeeId}
                  className="border-b border-slate-200 bg-white last:border-0 even:bg-slate-50 hover:bg-blue-50">
                  {applications && request && <td className="pl-4">
                    <input type="checkbox" aria-label={`Select ${getFullName(row.employee)} ${request.start}`}
                      disabled={request.status !== 'Pending'} checked={selected.includes(request.id)} className="size-3.5 accent-blue-600"
                      onChange={(e) => setSelected(e.target.checked ? [...selected, request.id] : selected.filter((id) => id !== request.id))} />
                  </td>}
                  {columns.map(({ key }) => <td key={key} className={`h-11 bg-inherit px-3 py-1.5 ${roster && !balanceView ? pinned(key) : ''} ${key === 'comment' ? 'min-w-48 max-w-xs whitespace-normal break-words' : ''}`}>
                    {cell(row, key)}
                  </td>)}
                  {request && <td className="sticky right-0 bg-inherit px-3 text-center">{actions(row.employee, request)}</td>}
                </tr>;
              })}
            </tbody>
          </table>
          {!shown.length && <div className="sticky left-0 flex h-48 flex-col items-center justify-center gap-4 font-medium text-slate-900">
            <span className="grid size-12 place-items-center rounded-xl bg-blue-50 text-blue-600"><Check size={20} /></span>
            {empty}
          </div>}
        </div>
        {!!filtered.length && <Pagination numbered currentPage={current} totalItems={filtered.length} pageSize={size}
          onPageChange={changePage} onPageSizeChange={(n) => { setSize(n); changePage(1); }} />}
      </div>

      {showFilters && <Drawer open centered title="Filters" onClose={() => setShowFilters(false)} widthClass="max-w-md"
        footer={<>
          <button className={controls} onClick={() => { setFilters({}); changePage(1); setShowFilters(false); }}>Clear filters</button>
          <button form="leave-filters" className="h-9 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white">Apply filters</button>
        </>}>
        <form id="leave-filters" className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          setFilters(Object.fromEntries(filterOptions.map(({ key }) => [key, String(fields.get(key) || '')])));
          changePage(1);
          setShowFilters(false);
        }}>
          {filterOptions.map(({ key, label, values }) => <label key={key} className="block text-xs font-medium">
            {label}
            <select name={key} defaultValue={filters[key]} className="mt-1 block h-9 w-full rounded-md border border-slate-300 bg-white px-2 font-normal">
              <option value="">All</option>
              {values.map((option) => <option key={option}>{option}</option>)}
            </select>
          </label>)}
        </form>
      </Drawer>}
      {historyEmployee && <LeaveHistory employee={historyEmployee} data={data} onClose={() => setHistoryEmployee(undefined)} />}
      {balanceEmployee && <Drawer open centered title="Leave Balance"
        subtitle={`${getFullName(balanceEmployee)} · ${balanceEmployee.employeeId}`}
        onClose={() => setBalanceEmployee(undefined)}
        footer={<button className={controls} onClick={() => setBalanceEmployee(undefined)}>Close</button>}>
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr><th className="p-2 text-left">Leave Type</th><th className="p-2">Taken</th><th className="p-2">Balance</th></tr>
            </thead>
            <tbody>{data.types.map((type) => {
              const { left, taken } = balances(data, balanceEmployee.employeeId, type);
              if (!type.active && !taken) return null;
              return <tr key={type.id} className="border-t border-slate-200">
                <td className="p-2 text-left">{type.name}</td><td className="p-2">{taken}</td>
                <td className="p-2 font-medium">{type.balance ? left : '—'}</td>
              </tr>;
            })}</tbody>
          </table>
      </Drawer>}
      {dialog && <LeaveDialog title={dialog} data={data} employees={employees} selected={decision ? [decision] : chosen}
        onClose={() => { setDialog(undefined); setDecision(undefined); }} onSave={save} />}
    </section>
  );
}
