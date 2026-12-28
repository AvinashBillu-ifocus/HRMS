import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  PowerOff,
  Search,
  UserCheck,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import type { Client, ClientStatus, MasterEmployee, POAllocation, PurchaseOrder } from '../types/hrms';
import { formatDate, formatDateTime, formatINR } from '../utils/formatters';
import { exportToCsv } from '../utils/csvExport';
import { ColumnSelector, type ColumnOption } from '../components/ui/ColumnSelector';
import { Pagination } from '../components/ui/Pagination';
import { ActionMenu, type ActionMenuItem } from '../components/ui/ActionMenu';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmployeeProfileDrawer } from '../components/employees/EmployeeProfileDrawer';

const COLUMNS: ColumnOption[] = [
  { key: 'clientId', label: 'Client ID', required: true },
  { key: 'clientName', label: 'Client Name', required: true },
  { key: 'location', label: 'Location' },
  { key: 'agreementPeriod', label: 'Agreement Period' },
  { key: 'contactPerson', label: 'Contact Person' },
  { key: 'email', label: 'Email' },
  { key: 'gstNo', label: 'GST No.' },
  { key: 'headcount', label: 'Headcount' },
  { key: 'billable', label: 'Billable' },
  { key: 'billingPerMonth', label: 'Billing / Month' },
  { key: 'status', label: 'Status', required: true },
  { key: 'actions', label: 'Actions', required: true },
];

function parseNumericRate(rateStr: string): number {
  const cleaned = rateStr.replace(/,/g, '');
  const match = cleaned.match(/\d+(\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

const STATUS_FILTER_OPTIONS: ClientStatus[] = ['Active', 'Inactive'];

function formatAgreementPeriod(startDate?: string, endDate?: string): string {
  if (!startDate && !endDate) return '—';
  const start = startDate ? formatDate(startDate) : '—';
  const end = endDate ? formatDate(endDate) : '—';
  return `${start} – ${end}`;
}

export const ClientsPage: React.FC = () => {
  const navigate = useNavigate();
  const { state, toggleClientStatus } = useHRMS();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ClientStatus>('All');
  const [activeView, setActiveView] = useState<'clients' | 'employees' | 'billable' | 'non_billable'>('clients');
  const [visibleColumns, setVisibleColumns] = useState<string[]>(COLUMNS.map((c) => c.key));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [viewingClientId, setViewingClientId] = useState<string | null>(null);
  const [headcountClientId, setHeadcountClientId] = useState<string | null>(null);
  const [revealedBillingIds, setRevealedBillingIds] = useState<Record<string, boolean>>({});
  const [profileEmployee, setProfileEmployee] = useState<MasterEmployee | null>(null);
  const [statusToggleTarget, setStatusToggleTarget] = useState<Client | null>(null);

  const viewingClient = useMemo(
    () => state.clients.find((c) => c.id === viewingClientId) ?? null,
    [state.clients, viewingClientId],
  );

  const headcountClient = useMemo(
    () => state.clients.find((c) => c.id === headcountClientId) ?? null,
    [state.clients, headcountClientId],
  );

  const clientMetricsMap = useMemo(() => {
    const map = new Map<
      string,
      {
        pos: PurchaseOrder[];
        rows: { po: PurchaseOrder; alloc: POAllocation }[];
        headcount: number;
        billableCount: number;
        billingPerMonth: string;
      }
    >();

    for (const client of state.clients) {
      const pos = state.purchaseOrders.filter((p) => p.clientId === client.clientId);
      const rows = pos.flatMap((po) => po.allocations.map((alloc) => ({ po, alloc })));
      const headcount = rows.length;
      const billableCount = rows.filter((r) => parseNumericRate(r.alloc.billRate) > 0).length;

      let billingPerMonth =
        client.monthlyBilling && client.monthlyBilling > 0
          ? formatINR(client.monthlyBilling)
          : '—';
      if (headcount > 0) {
        const numericRates = rows
          .map((r) => parseNumericRate(r.alloc.billRate))
          .filter((n) => n > 0);
        if (numericRates.length > 0) {
          const total = numericRates.reduce((acc, v) => acc + v, 0);
          billingPerMonth = formatINR(total);
        }
      }

      map.set(client.clientId, {
        pos,
        rows,
        headcount,
        billableCount,
        billingPerMonth,
      });
    }
    return map;
  }, [state.clients, state.purchaseOrders]);

  // Summary card metrics calculated dynamically from actual HRMS data
  const dashboardStats = useMemo(() => {
    const activeClientsCount = state.clients.filter((c) => c.status === 'Active').length;
    const inactiveClientsCount = state.clients.length - activeClientsCount;

    const uniqueAllocatedEmpIds = new Set<string>();
    const uniqueBillableEmpIds = new Set<string>();
    for (const po of state.purchaseOrders) {
      for (const alloc of po.allocations) {
        const empKey = alloc.employeeId || alloc.employeeRecordId;
        if (!empKey) continue;
        uniqueAllocatedEmpIds.add(empKey);
        if (parseNumericRate(alloc.billRate) > 0) {
          uniqueBillableEmpIds.add(empKey);
        }
      }
    }

    const totalEmployees = uniqueAllocatedEmpIds.size;
    const billableEmployees = uniqueBillableEmpIds.size;
    const nonBillableEmployees = Math.max(0, totalEmployees - billableEmployees);

    return {
      totalClients: state.clients.length,
      activeClientsCount,
      inactiveClientsCount,
      totalEmployees,
      billableEmployees,
      nonBillableEmployees,
    };
  }, [state.clients, state.purchaseOrders]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.clients.filter((client) => {
      const matchesSearch =
        !q ||
        client.clientId.toLowerCase().includes(q) ||
        client.clientName.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'All' || client.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [state.clients, search, statusFilter]);

  const allocatedEmployeeRows = useMemo(() => {
    const map = new Map<
      string,
      {
        employeeId: string;
        employeeName: string;
        designation: string;
        department: string;
        clients: { clientId: string; clientName: string; routeId: string }[];
        poNumbers: string[];
        reportingManager: string;
        isBillable: boolean;
        masterRecord: MasterEmployee | null;
      }
    >();

    for (const po of state.purchaseOrders) {
      const linkedClient = state.clients.find((c) => c.clientId === po.clientId);
      const clientName = linkedClient ? linkedClient.clientName : po.clientName;
      const routeId = linkedClient ? linkedClient.id : po.clientId;

      for (const alloc of po.allocations) {
        const key = alloc.employeeId || alloc.employeeRecordId;
        if (!key) continue;
        const master =
          state.masterEmployees.find(
            (e) => e.id === alloc.employeeRecordId || e.employeeId === alloc.employeeId,
          ) ?? null;
        const allocBillable = parseNumericRate(alloc.billRate) > 0;

        const existing = map.get(key);
        if (!existing) {
          map.set(key, {
            employeeId: alloc.employeeId,
            employeeName: alloc.employeeName,
            designation: master?.designation || '—',
            department: master?.department || '—',
            clients: [{ clientId: po.clientId, clientName, routeId }],
            poNumbers: [po.poNumber],
            reportingManager: alloc.reportingManager || '—',
            isBillable: allocBillable,
            masterRecord: master,
          });
        } else {
          if (!existing.clients.some((c) => c.clientId === po.clientId)) {
            existing.clients.push({ clientId: po.clientId, clientName, routeId });
          }
          if (!existing.poNumbers.includes(po.poNumber)) {
            existing.poNumbers.push(po.poNumber);
          }
          if (existing.reportingManager === '—' && alloc.reportingManager) {
            existing.reportingManager = alloc.reportingManager;
          }
          if (allocBillable) {
            existing.isBillable = true;
          }
        }
      }
    }

    const q = search.trim().toLowerCase();
    return Array.from(map.values()).filter((emp) => {
      if (activeView === 'billable' && !emp.isBillable) return false;
      if (activeView === 'non_billable' && emp.isBillable) return false;
      if (!q) return true;
      return (
        emp.employeeId.toLowerCase().includes(q) ||
        emp.employeeName.toLowerCase().includes(q) ||
        emp.designation.toLowerCase().includes(q) ||
        emp.department.toLowerCase().includes(q) ||
        emp.clients.some((c) => c.clientName.toLowerCase().includes(q)) ||
        emp.poNumbers.some((p) => p.toLowerCase().includes(q))
      );
    });
  }, [state.purchaseOrders, state.clients, state.masterEmployees, activeView, search]);

  const activeTotalItems =
    activeView !== 'clients' ? allocatedEmployeeRows.length : filteredClients.length;
  const totalPages = Math.max(1, Math.ceil(activeTotalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredClients.slice(start, start + pageSize);
  }, [filteredClients, safePage, pageSize]);
  const paginatedEmployeeRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return allocatedEmployeeRows.slice(start, start + pageSize);
  }, [allocatedEmployeeRows, safePage, pageSize]);

  const toggleColumn = (key: string) => {
    setVisibleColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const handleExportCsv = () => {
    exportToCsv(
      'clients.csv',
      [
        { key: 'clientId', label: 'Client ID', getValue: (r) => r.clientId },
        { key: 'clientName', label: 'Client Name', getValue: (r) => r.clientName },
        { key: 'location', label: 'Location', getValue: (r) => r.location },
        {
          key: 'agreementStartDate',
          label: 'Agreement Start Date',
          getValue: (r) => r.agreementStartDate || '',
        },
        {
          key: 'agreementEndDate',
          label: 'Agreement End Date',
          getValue: (r) => r.agreementEndDate || '',
        },
        { key: 'contactPerson', label: 'Contact Person', getValue: (r) => r.contactPerson },
        { key: 'email', label: 'Email', getValue: (r) => r.email },
        { key: 'gstNo', label: 'GST No.', getValue: (r) => r.gstNo || '' },
        {
          key: 'headcount',
          label: 'Headcount',
          getValue: (r) => clientMetricsMap.get(r.clientId)?.headcount ?? 0,
        },
        {
          key: 'billable',
          label: 'Billable',
          getValue: (r) => clientMetricsMap.get(r.clientId)?.billableCount ?? 0,
        },
        {
          key: 'billingPerMonth',
          label: 'Billing / Month',
          getValue: (r) => clientMetricsMap.get(r.clientId)?.billingPerMonth ?? '—',
        },
        { key: 'status', label: 'Status', getValue: (r) => r.status },
      ],
      filteredClients,
    );
  };

  const buildRowActions = (client: Client): ActionMenuItem[] => [
    {
      label: 'View Details',
      icon: <Eye className="w-3.5 h-3.5" />,
      onClick: () => setViewingClientId(client.id),
    },
    {
      label: 'Edit',
      icon: <Pencil className="w-3.5 h-3.5" />,
      onClick: () => navigate(`/clients/${client.id}/edit`),
    },
    {
      label: client.status === 'Active' ? 'Deactivate' : 'Activate',
      icon:
        client.status === 'Active' ? (
          <PowerOff className="w-3.5 h-3.5" />
        ) : (
          <CheckCircle2 className="w-3.5 h-3.5" />
        ),
      destructive: client.status === 'Active',
      onClick: () => setStatusToggleTarget(client),
    },
  ];

  const showCol = (key: string) => visibleColumns.includes(key);

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold text-neutral-950 tracking-tight">Clients</h1>
        <button
          type="button"
          onClick={() => navigate('/clients/new')}
          className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Client
        </button>
      </div>

      {/* Dashboard Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setActiveView('clients');
            setPage(1);
          }}
          className={`flex items-center justify-between rounded-md border bg-white px-4 py-3 text-left transition-all ${
            activeView === 'clients'
              ? 'border-blue-600 ring-1 ring-blue-600/20'
              : 'border-neutral-200 hover:border-neutral-300'
          }`}
        >
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wide text-neutral-500">
              Total Clients
            </div>
            <div className="mt-1 text-xl font-bold text-neutral-950">
              {dashboardStats.totalClients}
            </div>
            <div className="mt-0.5 text-[11px] text-neutral-500">
              {dashboardStats.activeClientsCount} Active · {dashboardStats.inactiveClientsCount}{' '}
              Inactive
            </div>
          </div>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-blue-50 text-blue-600">
            <Building2 className="w-4 h-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveView('employees');
            setPage(1);
          }}
          className={`flex items-center justify-between rounded-md border bg-white px-4 py-3 text-left transition-all ${
            activeView === 'employees'
              ? 'border-blue-600 ring-1 ring-blue-600/20'
              : 'border-neutral-200 hover:border-neutral-300'
          }`}
        >
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wide text-neutral-500">
              Total Employees
            </div>
            <div className="mt-1 text-xl font-bold text-neutral-950">
              {dashboardStats.totalEmployees}
            </div>
            <div className="mt-0.5 text-[11px] text-neutral-500">
              Unique employees on client POs
            </div>
          </div>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-indigo-50 text-indigo-600">
            <Users className="w-4 h-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveView('billable');
            setPage(1);
          }}
          className={`flex items-center justify-between rounded-md border bg-white px-4 py-3 text-left transition-all ${
            activeView === 'billable'
              ? 'border-blue-600 ring-1 ring-blue-600/20'
              : 'border-neutral-200 hover:border-neutral-300'
          }`}
        >
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wide text-neutral-500">
              Billable Employees
            </div>
            <div className="mt-1 text-xl font-bold text-green-700">
              {dashboardStats.billableEmployees}
            </div>
            <div className="mt-0.5 text-[11px] text-neutral-500">
              Allocated with active bill rate
            </div>
          </div>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-green-50 text-green-600">
            <UserCheck className="w-4 h-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveView('non_billable');
            setPage(1);
          }}
          className={`flex items-center justify-between rounded-md border bg-white px-4 py-3 text-left transition-all ${
            activeView === 'non_billable'
              ? 'border-blue-600 ring-1 ring-blue-600/20'
              : 'border-neutral-200 hover:border-neutral-300'
          }`}
        >
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wide text-neutral-500">
              Non-Billable Employees
            </div>
            <div className="mt-1 text-xl font-bold text-neutral-800">
              {dashboardStats.nonBillableEmployees}
            </div>
            <div className="mt-0.5 text-[11px] text-neutral-500">
              Allocated without bill rate
            </div>
          </div>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-neutral-100 text-neutral-600">
            <UserX className="w-4 h-4" />
          </div>
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-neutral-200 bg-white px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={
                activeView !== 'clients'
                  ? 'Search by Employee ID, Name, or Client...'
                  : 'Search by Client ID or Client Name...'
              }
              className="w-full rounded border border-neutral-300 bg-white pl-8 pr-2.5 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {activeView === 'clients' && (
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'All' | ClientStatus);
                setPage(1);
              }}
              aria-label="Filter by status"
              className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
            >
              <option value="All">All Statuses</option>
              {STATUS_FILTER_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          )}
        </div>

        {activeView === 'clients' && (
          <div className="flex items-center gap-2">
            <ColumnSelector
              columns={COLUMNS}
              visibleKeys={visibleColumns}
              onToggle={toggleColumn}
            />
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
            >
              <Download className="w-3.5 h-3.5 text-neutral-600" />
              Export CSV
            </button>
          </div>
        )}
      </div>

      {/* Table */}
      {activeView !== 'clients' ? (
        <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                  <th className="sticky left-0 z-20 w-[140px] min-w-[140px] bg-neutral-50 px-3 py-2.5 whitespace-nowrap">
                    Employee ID
                  </th>
                  <th className="sticky left-[140px] z-20 min-w-[170px] bg-neutral-50 px-3 py-2.5 whitespace-nowrap border-r border-neutral-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                    Employee Name
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Designation</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Department</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Client</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">PO Number</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Reporting Manager</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Billing Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 text-xs">
                {paginatedEmployeeRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-10 text-center text-neutral-500">
                      No employees found matching your criteria.
                    </td>
                  </tr>
                ) : (
                  paginatedEmployeeRows.map((emp) => {
                    const primaryClient = emp.clients[0];
                    const extraClientsCount = emp.clients.length - 1;
                    const primaryPo = emp.poNumbers[0];
                    const extraPosCount = emp.poNumbers.length - 1;
                    return (
                      <tr key={emp.employeeId} className="group hover:bg-neutral-50">
                        <td className="sticky left-0 z-10 w-[140px] min-w-[140px] bg-white group-hover:bg-neutral-50 px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                          {emp.employeeId}
                        </td>
                        <td className="sticky left-[140px] z-10 min-w-[170px] bg-white group-hover:bg-neutral-50 px-3 py-2.5 whitespace-nowrap border-r border-neutral-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                          <button
                            type="button"
                            onClick={() => {
                              if (emp.masterRecord) setProfileEmployee(emp.masterRecord);
                            }}
                            className="font-medium text-blue-700 hover:underline text-left"
                          >
                            {emp.employeeName}
                          </button>
                        </td>
                        <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                          {emp.designation}
                        </td>
                        <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                          {emp.department}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {primaryClient ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => navigate(`/clients/${primaryClient.routeId}`)}
                                className="font-medium text-blue-700 hover:underline"
                              >
                                {primaryClient.clientName}
                              </button>
                              {extraClientsCount > 0 && (
                                <span
                                  title={emp.clients.map((c) => c.clientName).join(', ')}
                                  className="inline-flex items-center rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600"
                                >
                                  +{extraClientsCount}
                                </span>
                              )}
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <span>{primaryPo || '—'}</span>
                            {extraPosCount > 0 && (
                              <span
                                title={emp.poNumbers.join(', ')}
                                className="inline-flex items-center rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600"
                              >
                                +{extraPosCount}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                          {emp.reportingManager}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                              emp.isBillable
                                ? 'border-green-200 bg-green-50 text-green-700'
                                : 'border-neutral-200 bg-neutral-100 text-neutral-600'
                            }`}
                          >
                            {emp.isBillable ? 'Billable' : 'Non-Billable'}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            currentPage={safePage}
            pageSize={pageSize}
            totalItems={allocatedEmployeeRows.length}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>
      ) : (
      <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                {showCol('clientId') && (
                  <th className="sticky left-0 z-20 w-[150px] min-w-[150px] bg-neutral-50 px-3 py-2.5">
                    Client ID
                  </th>
                )}
                {showCol('clientName') && (
                  <th
                    className={`sticky z-20 min-w-[160px] bg-neutral-50 px-3 py-2.5 border-r border-neutral-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)] ${
                      showCol('clientId') ? 'left-[150px]' : 'left-0'
                    }`}
                  >
                    Client Name
                  </th>
                )}
                {showCol('location') && <th className="px-3 py-2.5 whitespace-nowrap">Location</th>}
                {showCol('agreementPeriod') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Agreement Period</th>
                )}
                {showCol('contactPerson') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Contact Person</th>
                )}
                {showCol('email') && <th className="px-3 py-2.5 whitespace-nowrap">Email</th>}
                {showCol('gstNo') && <th className="px-3 py-2.5 whitespace-nowrap">GST No.</th>}
                {showCol('headcount') && <th className="px-3 py-2.5 whitespace-nowrap">Headcount</th>}
                {showCol('billable') && <th className="px-3 py-2.5 whitespace-nowrap">Billable</th>}
                {showCol('billingPerMonth') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Billing / Month</th>
                )}
                {showCol('status') && <th className="px-3 py-2.5 whitespace-nowrap">Status</th>}
                {showCol('actions') && (
                  <th className="sticky right-0 z-20 w-16 bg-neutral-50 px-3 py-2.5 text-right border-l border-neutral-200 shadow-[-2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 text-xs">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleColumns.length}
                    className="px-3 py-10 text-center text-neutral-500"
                  >
                    No clients found matching your criteria.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((client) => (
                  <tr
                    key={client.id}
                    onClick={() => navigate(`/clients/${client.id}`)}
                    className="group cursor-pointer hover:bg-neutral-50"
                  >
                    {showCol('clientId') && (
                      <td className="sticky left-0 z-10 w-[150px] min-w-[150px] bg-white group-hover:bg-neutral-50 px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                        {client.clientId}
                      </td>
                    )}
                    {showCol('clientName') && (
                      <td
                        className={`sticky z-10 min-w-[160px] bg-white group-hover:bg-neutral-50 px-3 py-2.5 font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap border-r border-neutral-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)] ${
                          showCol('clientId') ? 'left-[150px]' : 'left-0'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/clients/${client.id}`);
                          }}
                          className="text-left font-medium text-blue-700 hover:underline"
                        >
                          {client.clientName}
                        </button>
                      </td>
                    )}
                    {showCol('location') && (
                      <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                        {client.location}
                      </td>
                    )}
                    {showCol('agreementPeriod') && (
                      <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                        {formatAgreementPeriod(client.agreementStartDate, client.agreementEndDate)}
                      </td>
                    )}
                    {showCol('contactPerson') && (
                      <td className="px-3 py-2.5 text-neutral-900 whitespace-nowrap">
                        {client.contactPerson}
                      </td>
                    )}
                    {showCol('email') && (
                      <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                        {client.email}
                      </td>
                    )}
                    {showCol('gstNo') && (
                      <td className="px-3 py-2.5 font-mono text-[11px] text-neutral-700 whitespace-nowrap">
                        {client.gstNo || '—'}
                      </td>
                    )}
                    {showCol('headcount') && (
                      <td
                        className="px-3 py-2.5 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setHeadcountClientId(client.id)}
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                            (clientMetricsMap.get(client.clientId)?.headcount ?? 0) > 0
                              ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                              : 'border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100'
                          }`}
                        >
                          {clientMetricsMap.get(client.clientId)?.headcount ?? 0}
                        </button>
                      </td>
                    )}
                    {showCol('billable') && (
                      <td
                        className="px-3 py-2.5 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setHeadcountClientId(client.id)}
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                            (clientMetricsMap.get(client.clientId)?.billableCount ?? 0) > 0
                              ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                              : 'border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100'
                          }`}
                        >
                          {clientMetricsMap.get(client.clientId)?.billableCount ?? 0}
                        </button>
                      </td>
                    )}
                    {showCol('billingPerMonth') && (
                      <td
                        className="px-3 py-2.5 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-2">
                          <span className="font-medium text-neutral-900 min-w-[78px]">
                            {revealedBillingIds[client.id]
                              ? (clientMetricsMap.get(client.clientId)?.billingPerMonth ?? '—')
                              : '••••••'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedBillingIds((prev) => ({
                                ...prev,
                                [client.id]: !prev[client.id],
                              }))
                            }
                            aria-label={
                              revealedBillingIds[client.id]
                                ? `Hide billing for ${client.clientName}`
                                : `Show billing for ${client.clientName}`
                            }
                            className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
                          >
                            {revealedBillingIds[client.id] ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    )}
                    {showCol('status') && (
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            client.status === 'Active'
                              ? 'bg-green-50 text-green-700 border border-green-200'
                              : 'bg-neutral-100 text-neutral-600 border border-neutral-200'
                          }`}
                        >
                          {client.status}
                        </span>
                      </td>
                    )}
                    {showCol('actions') && (
                      <td
                        className="sticky right-0 z-10 w-16 bg-white group-hover:bg-neutral-50 px-3 py-2.5 text-right whitespace-nowrap border-l border-neutral-200 shadow-[-2px_0_4px_-2px_rgba(0,0,0,0.06)]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <ActionMenu items={buildRowActions(client)} />
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={safePage}
          pageSize={pageSize}
          totalItems={filteredClients.length}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </div>
      )}

      {/* View Client Details Centered Modal */}
      {viewingClient && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setViewingClientId(null)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={viewingClient.clientName}
            className="relative z-10 flex max-h-[88vh] w-full max-w-2xl flex-col rounded-md border border-neutral-200 bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-3.5">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-neutral-950 truncate">
                  {viewingClient.clientName}
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5 truncate">
                  {viewingClient.clientId} · {viewingClient.location}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingClientId(null)}
                aria-label="Close modal"
                className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-xs">
              <div className="flex items-center justify-between rounded border border-neutral-200 bg-neutral-50 px-3.5 py-2.5">
                <div>
                  <div className="text-[11px] text-neutral-500">Client ID</div>
                  <div className="font-semibold text-neutral-950">{viewingClient.clientId}</div>
                </div>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    viewingClient.status === 'Active'
                      ? 'bg-green-50 text-green-700 border border-green-200'
                      : 'bg-neutral-100 text-neutral-600 border border-neutral-200'
                  }`}
                >
                  {viewingClient.status}
                </span>
              </div>

              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded border border-neutral-200 p-3">
                  <dt className="text-[11px] text-neutral-500">Client Name</dt>
                  <dd className="mt-0.5 font-medium text-neutral-950">{viewingClient.clientName}</dd>
                </div>
                <div className="rounded border border-neutral-200 p-3">
                  <dt className="text-[11px] text-neutral-500">Location</dt>
                  <dd className="mt-0.5 font-medium text-neutral-950">{viewingClient.location}</dd>
                </div>
                <div className="rounded border border-neutral-200 p-3">
                  <dt className="text-[11px] text-neutral-500">Agreement Start Date</dt>
                  <dd className="mt-0.5 font-medium text-neutral-950">
                    {formatDate(viewingClient.agreementStartDate)}
                  </dd>
                </div>
                <div className="rounded border border-neutral-200 p-3">
                  <dt className="text-[11px] text-neutral-500">Agreement End Date</dt>
                  <dd className="mt-0.5 font-medium text-neutral-950">
                    {formatDate(viewingClient.agreementEndDate)}
                  </dd>
                </div>
                <div className="rounded border border-neutral-200 p-3">
                  <dt className="text-[11px] text-neutral-500">Contact Person</dt>
                  <dd className="mt-0.5 font-medium text-neutral-950">
                    {viewingClient.contactPerson}
                  </dd>
                </div>
                <div className="rounded border border-neutral-200 p-3">
                  <dt className="text-[11px] text-neutral-500">Email</dt>
                  <dd className="mt-0.5 font-medium text-neutral-950 break-all">
                    {viewingClient.email}
                  </dd>
                </div>
                <div className="rounded border border-neutral-200 p-3 sm:col-span-2">
                  <dt className="text-[11px] text-neutral-500">GST No.</dt>
                  <dd className="mt-0.5 font-mono font-medium text-neutral-950">
                    {viewingClient.gstNo || '—'}
                  </dd>
                </div>
              </dl>

              <div className="border-t border-neutral-200 pt-3 text-[11px] text-neutral-500 flex items-center justify-between">
                <span>Created: {formatDateTime(viewingClient.createdAt)}</span>
                <span>Updated: {formatDateTime(viewingClient.updatedAt)}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-neutral-200 bg-neutral-50 px-5 py-3 rounded-b-md">
              <button
                type="button"
                onClick={() => setViewingClientId(null)}
                className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = viewingClient;
                  setViewingClientId(null);
                  setStatusToggleTarget(target);
                }}
                className={`rounded border px-3.5 py-1.5 text-xs font-medium ${
                  viewingClient.status === 'Active'
                    ? 'border-red-300 bg-white text-red-700 hover:bg-red-50'
                    : 'border-green-300 bg-white text-green-700 hover:bg-green-50'
                }`}
              >
                {viewingClient.status === 'Active' ? 'Deactivate' : 'Activate'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = viewingClient;
                  setViewingClientId(null);
                  navigate(`/clients/${target.id}/edit`);
                }}
                className="rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                Edit Client
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Client Headcount & PO Details Centered Modal */}
      {headcountClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setHeadcountClientId(null)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${headcountClient.clientName} — Employees & PO Details`}
            className="relative z-10 flex max-h-[85vh] w-full max-w-4xl flex-col rounded-md border border-neutral-200 bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-3.5">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-neutral-950 truncate">
                  {headcountClient.clientName} — Employees &amp; PO Details
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5 truncate">
                  {headcountClient.clientId} ·{' '}
                  {clientMetricsMap.get(headcountClient.clientId)?.headcount ?? 0} allocated
                  employee(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHeadcountClientId(null)}
                aria-label="Close modal"
                className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {(() => {
                const metrics = clientMetricsMap.get(headcountClient.clientId);
                const rows = metrics?.rows ?? [];
                return (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <div className="rounded border border-neutral-200 bg-neutral-50 p-3">
                        <div className="text-[11px] text-neutral-500">Headcount</div>
                        <div className="mt-0.5 text-sm font-semibold text-neutral-950">
                          {metrics?.headcount ?? 0}
                        </div>
                      </div>
                      <div className="rounded border border-neutral-200 bg-neutral-50 p-3">
                        <div className="text-[11px] text-neutral-500">Billable</div>
                        <div className="mt-0.5 text-sm font-semibold text-neutral-950">
                          {metrics?.billableCount ?? 0}
                        </div>
                      </div>
                      <div className="rounded border border-neutral-200 bg-neutral-50 p-3">
                        <div className="text-[11px] text-neutral-500">Billing / Month</div>
                        <div className="mt-0.5 font-semibold text-neutral-950">
                          {metrics?.billingPerMonth ?? '—'}
                        </div>
                      </div>
                    </div>

                    {rows.length === 0 ? (
                      <div className="rounded border border-neutral-200 bg-white px-4 py-8 text-center text-neutral-500">
                        No employees or PO allocations found for {headcountClient.clientName}.
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded border border-neutral-200">
                        <table className="w-full border-collapse text-left">
                          <thead>
                            <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                              <th className="px-3 py-2">Emp ID</th>
                              <th className="px-3 py-2">Emp Name</th>
                              <th className="px-3 py-2">PO Number</th>
                              <th className="px-3 py-2">PO Type</th>
                              <th className="px-3 py-2">PO Period</th>
                              <th className="px-3 py-2">Bill Rate</th>
                              <th className="px-3 py-2">Manager</th>
                              <th className="px-3 py-2">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-200 text-xs">
                            {rows.map(({ po, alloc }) => (
                              <tr key={alloc.id} className="hover:bg-neutral-50/80">
                                <td className="px-3 py-2 font-medium text-neutral-900 whitespace-nowrap">
                                  {alloc.employeeId}
                                </td>
                                <td className="px-3 py-2 whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const emp =
                                        state.masterEmployees.find(
                                          (e) =>
                                            e.id === alloc.employeeRecordId ||
                                            e.employeeId === alloc.employeeId,
                                        ) ?? null;
                                      if (emp) setProfileEmployee(emp);
                                    }}
                                    className="font-medium text-blue-700 hover:text-blue-900 hover:underline"
                                  >
                                    {alloc.employeeName}
                                  </button>
                                </td>
                                <td className="px-3 py-2 font-medium text-neutral-900 whitespace-nowrap">
                                  {po.poNumber}
                                </td>
                                <td className="px-3 py-2 text-neutral-700 whitespace-nowrap">
                                  {po.poType} PO
                                </td>
                                <td className="px-3 py-2 text-neutral-700 whitespace-nowrap">
                                  {formatDate(alloc.poStartDate)} – {formatDate(alloc.poEndDate)}
                                </td>
                                <td className="px-3 py-2 font-medium text-neutral-900 whitespace-nowrap">
                                  {alloc.billRate}
                                </td>
                                <td className="px-3 py-2 text-neutral-700 whitespace-nowrap">
                                  {alloc.reportingManager || '—'}
                                </td>
                                <td className="px-3 py-2 whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                      po.status === 'Renewal In Progress'
                                        ? 'border-blue-200 bg-blue-50 text-blue-700'
                                        : po.status === 'Expired'
                                          ? 'border-red-200 bg-red-50 text-red-700'
                                          : 'border-green-200 bg-green-50 text-green-700'
                                    }`}
                                  >
                                    {po.status}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-neutral-200 bg-neutral-50 px-5 py-3 rounded-b-md">
              <button
                type="button"
                onClick={() => setHeadcountClientId(null)}
                className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Employee 360 Profile Drawer */}
      <EmployeeProfileDrawer
        employee={profileEmployee}
        onClose={() => setProfileEmployee(null)}
      />

      {/* Activate / Deactivate Confirmation */}
      <ConfirmDialog
        open={Boolean(statusToggleTarget)}
        title={
          statusToggleTarget?.status === 'Active' ? 'Deactivate Client' : 'Activate Client'
        }
        description={
          statusToggleTarget
            ? statusToggleTarget.status === 'Active'
              ? `Are you sure you want to deactivate ${statusToggleTarget.clientName} (${statusToggleTarget.clientId})?`
              : `Are you sure you want to activate ${statusToggleTarget.clientName} (${statusToggleTarget.clientId})?`
            : ''
        }
        confirmLabel={statusToggleTarget?.status === 'Active' ? 'Deactivate' : 'Activate'}
        destructive={statusToggleTarget?.status === 'Active'}
        onCancel={() => setStatusToggleTarget(null)}
        onConfirm={() => {
          if (statusToggleTarget) {
            toggleClientStatus(statusToggleTarget.id);
          }
          setStatusToggleTarget(null);
        }}
      />
    </div>
  );
};
