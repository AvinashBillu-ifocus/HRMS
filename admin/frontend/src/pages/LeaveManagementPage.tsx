import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, CalendarDays, Check, ChevronDown, Filter, History, Pencil, Plus, Search, User } from 'lucide-react';
import { ActionMenu, type ActionMenuItem } from '../components/ui/ActionMenu';
import { AlertButton } from '../components/ui/AlertButton';
import { useHRMS } from '../context/HRMSContext';
import type { MasterEmployee } from '../types/hrms';
import { formatDate, getFullName } from '../utils/formatters';
import { exportToCsv } from '../utils/csvExport';
import { ColumnSelector } from '../components/ui/ColumnSelector';
import { Pagination } from '../components/ui/Pagination';
import { Drawer } from '../components/ui/Drawer';
import { AdminApplyLeaveDrawer } from '../components/leave/AdminApplyLeaveDrawer';
import { LeaveDialog, type Dialog } from '../components/leave/LeaveDialog';
import { LeaveHistory } from '../components/leave/LeaveHistory';
import { getAuthSession } from '../services/authService';
import {
  approvalPlan, balances, days, employeeTypes, loadLeaveData, recordLeaveChanges, storageKey, type LeaveData, type LeaveRequest, type LeaveType,
} from '../components/leave/leaveData';

const tabs = ['All Employees', 'Leave Application', 'Reject Application'] as const;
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
  const [data, setData] = useState(() => loadLeaveData(state.masterEmployees, state.clients));
  const allTypes = [data.types, ...Object.values(data.clientTypes ?? {})].flat();
  const visibleTypes = allTypes.filter(t => t.active && (!balanceView || t.balance));
  const leaveTypes = [...new Map(visibleTypes.map(t => [t.code, t])).values()];
  function rowType(employee: MasterEmployee, code: string) {
    return employeeTypes(data, employee.employeeId).find(t => t.code === code && t.active && (!balanceView || t.balance));
  }
  const employeeColumns = [
    ...(balanceView ? [
      { key: 'employee', label: 'Employee', required: true },
      { key: 'client', label: 'Client' },
      { key: 'department', label: 'Department' },
    ] : rosterColumns),
    ...leaveTypes.map((t) => ({ key: t.code, label: balanceView ? t.code : t.name })),
  ];
  const [page, setPage] = useState<number>(previous?.page ?? 1);
  const [size, setSize] = useState<number>(previous?.size ?? (balanceView ? 25 : 10));
  const [search, setSearch] = useState<string>(previous?.search ?? '');
  const [filters, setFilters] = useState<Record<string, string>>(previous?.filters ?? {});
  const [filterView, setFilterView] = useState<Tab>();
  const [visible, setVisible] = useState(() => employeeColumns.map((c) => c.key));
  const [selected, setSelected] = useState<string[]>([]);
  const [dialog, setDialog] = useState<Dialog>();
  const [decision, setDecision] = useState<LeaveRequest>();
  const [alertCode, setAlertCode] = useState<string>();
  const [balanceEmployee, setBalanceEmployee] = useState<MasterEmployee>();
  const [historyEmployee, setHistoryEmployee] = useState<MasterEmployee>();
  const [applyLeaveOpen, setApplyLeaveOpen] = useState(false);

  const authSession = getAuthSession();
  const isAdminUser = Boolean(authSession && authSession.role !== 'Employee');
  const adminEmployeeId = useMemo(() => {
    if (!authSession) return 'ADMIN-USER';
    const matched = state.masterEmployees.find(
      (e) =>
        e.email.trim().toLowerCase() === authSession.email.trim().toLowerCase() ||
        getFullName(e).toLowerCase() === authSession.name.trim().toLowerCase(),
    );
    return matched?.employeeId || authSession.employeeId || authSession.email;
  }, [authSession, state.masterEmployees]);
  useEffect(() => {
    function reloadLeave(event: StorageEvent) {
      if (event.key !== storageKey && event.key !== null) return;
      const latest = loadLeaveData(state.masterEmployees, state.clients);
      setData(latest);
      setDecision(previous => previous && latest.requests.find(r => r.id === previous.id));
    }
    window.addEventListener('storage', reloadLeave);
    return () => window.removeEventListener('storage', reloadLeave);
  }, [state.masterEmployees, state.clients]);
  const more = useRef<HTMLDetailsElement>(null);
  const roster = tab === tabs[0];
  const employeeList = roster && !balanceView;
  const sectionRef = useRef<HTMLElement>(null);
  const applications = tab === tabs[1];
  const columns = roster ? employeeColumns.filter((c) => visible.includes(c.key))
    : applications ? requestColumns : rejectedColumns;

  const employees = useMemo(() => state.masterEmployees.map(e => ({
    ...e, clientName: data.clientFor(e.employeeId)?.clientName || e.clientName,
  })).sort((a, b) =>
    getFullName(a).localeCompare(getFullName(b))), [state.masterEmployees, data.clientFor]);
  const byCode = useMemo(() => new Map(employees.map((e) => [e.employeeId, e])), [employees]);
  const pendingByEmployee = new Map<string, LeaveRequest[]>();
  const latestAction = new Map<string, number>();
  let pendingCount = 0;
  for (const request of data.requests) {
    if (!byCode.has(request.employeeId)) continue;
    if (request.status !== 'Pending') {
      // Older approvals may only have an application date.
      const history = request.history;
      const at = Date.parse(history?.[history.length - 1]?.at ?? request.rejectedOn ?? request.applied);
      if (at > (latestAction.get(request.employeeId) ?? 0)) latestAction.set(request.employeeId, at);
      continue;
    }
    const requests = pendingByEmployee.get(request.employeeId) ?? [];
    requests.push(request);
    pendingByEmployee.set(request.employeeId, requests);
    pendingCount++;
  }
  const alertEmployee = alertCode && byCode.get(alertCode);
  const alertRequests = alertCode ? pendingByEmployee.get(alertCode) : undefined;
  const filterOptions = [
    { key: 'client', label: 'Client', values: unique(employees.map((e) => e.clientName || '')) },
    { key: 'location', label: 'Location', values: unique(employees.map((e) => e.workLocation)) },
    ...(balanceView ? [{ key: 'department', label: 'Department', values: unique(employees.map((e) => e.department)) }] : []),
    ...(filterView && filterView !== tabs[0] ? [{ key: 'type', label: 'Leave Type', values: unique(allTypes.map(t => t.name)) }] : []),
    ...(filterView === tabs[1] ? [{ key: 'status', label: 'Status', values: Object.keys(statuses) }] : []),
  ];
  const filterCount = Object.values(filters).filter(Boolean).length;
  function showMonthly(employeeId: string, type?: LeaveType) {
    if (!employeeList) return false;
    // Use the client's shared frequency for filtering and for untracked types such as WFH.
    const frequency = type?.grantFrequency ?? employeeTypes(data, employeeId)
      .find(t => t.active && t.balance && t.unit !== 'HOUR' && t.grantFrequency)?.grantFrequency;
    return frequency === 'Monthly';
  }
  const query = search.trim().toLowerCase();
  const rows: Row[] = roster ? employees.map((employee) => ({ employee }))
    : data.requests.flatMap((request) => {
      const employee = byCode.get(request.employeeId);
      return employee && (applications || request.status === 'Rejected') ? [{ employee, request }] : [];
    });
  const filtered = rows.filter(({ employee: e, request: r }) =>
    (e.employeeId.toLowerCase().includes(query) || getFullName(e).toLowerCase().includes(query)) &&
    (!employeeList || !filters.period || showMonthly(e.employeeId) === (filters.period === 'month')) &&
    (!filters.client || filters.client === e.clientName) && (!filters.location || filters.location === e.workLocation) &&
    (!filters.department || filters.department === e.department) &&
    (!filters.type || filters.type === employeeTypes(data, e.employeeId).find((t) => t.id === r?.type)?.name) &&
    (!filters.status || filters.status === r?.status));
  if (employeeList) {
    filtered.sort((a, b) => {
      const aId = a.employee.employeeId;
      const bId = b.employee.employeeId;
      const aPending = pendingByEmployee.has(aId);
      const bPending = pendingByEmployee.has(bId);
      if (aPending || bPending) return Number(bPending) - Number(aPending);
      return (latestAction.get(bId) ?? 0) - (latestAction.get(aId) ?? 0);
    });
  } else if (applications) {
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
    const balance = value({ employee, request }, 'balance');
    if (request.status === 'Approved' || (typeof balance === 'number' && balance < days(request))) {
      items.push({ label: 'Edit Leave', icon: <Pencil size={15} />, onClick: () => {
        setDecision(request);
        setDialog('Edit Leave');
      } });
    }
    if (request.status === 'Rejected') {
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
    if (employeeList) sectionRef.current?.scrollIntoView({ block: 'start' });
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
    if (alertRequests?.length === 1) setAlertCode(undefined);
    setDialog(undefined);
    setDecision(undefined);
    setSelected([]);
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
        const name = employeeTypes(data, e.employeeId).find((t) => t.id === r?.type)?.name || r?.type || '';
        return r?.lopDays ? `${name} (${days(r) - r.lopDays}) + LOP (${r.lopDays})` : name;
      }
      case 'dates': return r && r.start !== r.end ? `${formatDate(r.start)} – ${formatDate(r.end)}` : formatDate(r?.start);
      case 'days': return r ? days(r) : '';
      case 'balance': {
        const type = employeeTypes(data, e.employeeId).find((t) => t.id === r?.type);
        return type?.balance ? balances(data, e.employeeId, type, r?.start).left : '—';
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
      const type = leaveTypes.find((t) => t.code === key);
      if (type) {
        const tracked = visibleTypes.some(t => t.code === key && t.balance);
        const counts: ('left' | 'taken' | 'granted' | 'carried')[] = balanceView ? ['left'] : tracked ? ['left', 'taken', 'granted'] : ['taken'];
        if (employeeList && filters.period !== 'year' && visibleTypes.some(t => t.code === key && t.balance && t.grantFrequency === 'Monthly')) counts.push('carried');
        return counts.map((count) => ({
          key: key + count, label: balanceView ? label : `${label} (${count})`,
          getValue: (row: Row): string | number => {
            const local = rowType(row.employee, key);
            if (!local || (count !== 'taken' && !local.balance)) return '';
            const totals = balances(data, row.employee.employeeId, local);
            const monthly = showMonthly(row.employee.employeeId, local);
            if (monthly && count === 'taken') return totals.takenThisMonth;
            if (monthly && count === 'granted' && local.grantFrequency === 'Monthly') return totals.grantedThisMonth;
            if (count === 'carried' && local.grantFrequency !== 'Monthly') return '';
            return totals[count];
          },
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
    if (leaveTypes.some(t => t.code === key)) {
      const type = rowType(row.employee, key);
      if (!type) return <div className="text-center text-slate-400">-</div>;
      const { left, taken, takenThisMonth, granted, grantedThisMonth, carried } = balances(data, row.employee.employeeId, type);
      if (balanceView) return <div className="text-center">{left}</div>;
      const thisMonth = showMonthly(row.employee.employeeId, type);
      const used = thisMonth ? takenThisMonth : taken;
      const usedLabel = `${used} taken this ${thisMonth ? 'month' : 'year'}`;
      if (!type.balance || type.kind === 'UNPAID_LOP' || type.kind === 'WFH') {
        return <div className="text-center text-[11px] text-slate-500" title={usedLabel}>{used} taken</div>;
      }
      const monthlyGrant = thisMonth && type.grantFrequency === 'Monthly';
      const total = monthlyGrant ? grantedThisMonth : granted;
      const description = `${type.name}: ${usedLabel}, ${total} granted this ${monthlyGrant ? 'month' : 'year'}, ${left} left`;
      return <div className="flex items-center justify-center gap-1.5 tabular-nums">
        <span className="cursor-help font-medium text-slate-900" title={description} aria-label={description}>
          {used}/{total}
        </span>
        {thisMonth && carried > 0 && <span className="cursor-help text-[11px] font-medium text-emerald-700"
          title={`${carried} carried forward from previous months`} aria-label={`${carried} carried forward from previous months`}>
          +{carried}
        </span>}
      </div>;
    }
    if (key === 'balance' && row.request) {
      const left = value(row, key);
      if (typeof left !== 'number') return <span title="No balance tracked">{left}</span>;
      const sufficient = row.request.status === 'Approved'
        ? !row.request.lopDays : approvalPlan(data, [row.request])[0].lopDays === 0;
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
    if (key === 'employee') {
      const { employee } = row;
      const requests = roster && pendingByEmployee.get(employee.employeeId);
      const summary = requests && requests.map(request => {
        const count = days(request);
        return `${value({ employee, request }, 'type')} · ${count} ${count === 1 ? 'day' : 'days'}`;
      }).join('\n');
      return <div className="min-w-40 font-semibold text-slate-800">
        <div className="flex items-center gap-1.5">
          {getFullName(employee)}
          {summary && <button type="button" title={summary}
            aria-label={`Pending leave for ${getFullName(employee)}: ${summary}`}
            className="rounded-full bg-amber-50 p-1 text-amber-700 hover:bg-amber-100"
            onClick={() => setAlertCode(employee.employeeId)}>
            <Bell size={15} />
          </button>}
        </div>
        {!roster && <div className="text-[11px] font-normal text-slate-500">{employee.employeeId}</div>}
      </div>;
    }
    return value(row, key);
  }

  const empty = query || filterCount ? 'No results match your search or filters'
    : roster ? 'No employees found' : applications ? 'No leave applications yet' : 'No rejected requests';

  return (
    <section ref={sectionRef} className={`-m-4 flex flex-col gap-3 bg-[#f5f7fb] p-4 text-slate-700 sm:-m-6 sm:p-6 ${employeeList
      ? 'min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)]'
      : 'h-[calc(100%+2rem)] min-h-[440px] sm:h-[calc(100%+3rem)]'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight text-neutral-950">
          {balanceView || !roster ? <>
            <Link className="text-sm font-normal text-slate-500 hover:text-blue-600" to="/leave-management"
              onClick={() => reset(tabs[0])}>Leave Management</Link>
            <span className="mx-2 text-slate-300">/</span>
            {balanceView ? 'Leave Balance' : tab}
          </> : 'Leave Management'}
        </h1>
        {roster && !balanceView && (
          <div className="flex items-center gap-2">
            <AlertButton label="Pending Approvals" count={pendingCount} onClick={() => { reset(tabs[1]); setFilters({ status: 'Pending' }); }} />
            {isAdminUser && (
              <button
                type="button"
                onClick={() => setApplyLeaveOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-medium text-white shadow-xs hover:bg-blue-700"
              >
                <Plus size={14} />
                Apply Leave
              </button>
            )}
          </div>
        )}
        {!roster && <div className="ml-auto flex items-center gap-2 whitespace-nowrap">
          {applications && chosen.length > 0 && <>
            <button className="h-9 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700" onClick={() => setDialog('Approve applications')}>Approve ({chosen.length})</button>
            <button className="h-9 rounded-lg bg-red-600 px-3 text-xs font-medium text-white hover:bg-red-700" onClick={() => setDialog('Reject applications')}>Reject ({chosen.length})</button>
          </>}
          <button className={controls} onClick={exportRows}>CSV Export</button>
        </div>}
      </div>

      {roster && <div className={`${panel} flex shrink-0 flex-wrap items-center gap-2 p-3`}>
        <label className="flex h-9 min-w-0 flex-[1_1_220px] items-center gap-2 rounded-lg border border-slate-300 px-3 focus-within:border-blue-600">
          <Search size={15} className="shrink-0 text-slate-500" />
          <input type="search" aria-label="Search employee code or name" placeholder="Search code or name"
            className="min-w-0 flex-1 text-xs outline-none placeholder:text-slate-400" value={search}
            onChange={(e) => { setSearch(e.target.value); changePage(1); }} />
        </label>
        <button className={controls} onClick={() => setFilterView(tabs[0])}>
          <Filter size={15} /> Filters {filterCount > 0 && <span className="text-blue-600">{filterCount}</span>}
          {employeeList && filters.period && <span className="text-blue-700">{filters.period === 'month' ? 'Monthly' : 'Yearly'}</span>}
        </button>
        <div className="[&>div>button]:h-9 [&>div>button]:rounded-lg [&>div>button]:border-slate-300 [&>div>div]:max-w-[calc(100vw-3rem)] max-sm:[&>div>div]:fixed max-sm:[&>div>div]:right-6">
          <ColumnSelector columns={employeeColumns} visibleKeys={visible}
            onToggle={(key) => setVisible((prev) => prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key])} />
        </div>
        <button className={controls} onClick={exportRows}>CSV Export</button>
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
      </div>}

      <div className={`${panel} overflow-hidden ${employeeList ? 'shrink-0' : 'flex min-h-0 flex-col [&>nav]:shrink-0'} ${balanceView ? 'flex-1' : ''}`}>
        <div key={tab + current + size} className={employeeList ? 'overflow-x-auto' : `min-h-0 overflow-auto ${balanceView ? 'flex-1' : ''}`}>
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
                  title={balanceView ? leaveTypes.find((type) => type.code === key)?.name : undefined}
                  className={`h-10 bg-slate-50 px-3 font-normal ${roster && !balanceView ? pinned(key) : ''} ${leaveTypes.some((type) => type.code === key) ? balanceView ? 'min-w-14 text-center' : 'min-w-28 text-center' : ''}`}>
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

      {alertEmployee && alertRequests && !dialog && <Drawer open centered title="Leave Application"
        subtitle={`${getFullName(alertEmployee)} · ${alertEmployee.employeeId}`}
        onClose={() => setAlertCode(undefined)}>
        <div className="space-y-4">
          {alertRequests.map(request => {
            const row = { employee: alertEmployee, request };
            return <article key={request.id} className="rounded-lg border border-slate-200 p-4 text-xs">
              <dl className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-2">
                {requestColumns.slice(1).map(({ key, label }) => <div key={key} className="contents">
                  <dt className="text-slate-500">{label}</dt>
                  <dd className="font-medium">{cell(row, key)}</dd>
                </div>)}
                {request.reason && <>
                  <dt className="text-slate-500">Reason</dt>
                  <dd className="whitespace-pre-wrap break-words">{request.reason}</dd>
                </>}
              </dl>
              <div className="mt-4 flex justify-end gap-2">
                <button className="rounded-lg bg-red-600 px-4 py-2 text-white hover:bg-red-700"
                  onClick={() => { setDecision(request); setDialog('Reject applications'); }}>Reject</button>
                <button className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
                  onClick={() => { setDecision(request); setDialog('Approve applications'); }}>Approve</button>
              </div>
            </article>;
          })}
        </div>
      </Drawer>}
      {filterView && <Drawer open centered title="Filters" onClose={() => setFilterView(undefined)} widthClass="max-w-md"
        footer={<>
          <button className={controls} onClick={() => { setFilters({}); changePage(1); setFilterView(undefined); }}>Clear filters</button>
          <button form="leave-filters" className="h-9 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white">Apply filters</button>
        </>}>
        <form id="leave-filters" className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          setTab(filterView);
          if (filterView !== tab) setSearch('');
          const next = Object.fromEntries(filterOptions.map(({ key }) => [key, String(fields.get(key) || '')]));
          const period = fields.get('period');
          if (period === 'month' || period === 'year') next.period = period;
          setFilters(next);
          changePage(1);
          setFilterView(undefined);
        }}>
          {!balanceView && <label className="block text-xs font-medium">
            Show
            <select value={filterView} onChange={e => setFilterView(e.target.value as Tab)}
              className="mt-1 block h-9 w-full rounded-md border border-slate-300 bg-white px-2 font-normal">
              {tabs.map(name => <option key={name}>{name}</option>)}
            </select>
          </label>}
          {!balanceView && filterView === tabs[0] && <label className="block text-xs font-medium">
            Period
            <select name="period" defaultValue={filters.period ?? ''}
              className="mt-1 block h-9 w-full rounded-md border border-slate-300 bg-white px-2 font-normal">
              <option value="">Both</option>
              <option value="month">Monthly</option>
              <option value="year">Yearly</option>
            </select>
          </label>}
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
            <tbody>{employeeTypes(data, balanceEmployee.employeeId).map((type) => {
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
      {isAdminUser && authSession && (
        <AdminApplyLeaveDrawer
          open={applyLeaveOpen}
          onClose={() => setApplyLeaveOpen(false)}
          session={authSession}
          adminEmployeeId={adminEmployeeId}
          data={data}
          onSubmitApplication={(next) => {
            save(next);
            setApplyLeaveOpen(false);
            pushToast('success', 'Leave application submitted', `${authSession.name}`);
          }}
        />
      )}
    </section>
  );
}
