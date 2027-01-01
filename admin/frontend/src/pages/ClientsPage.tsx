import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Filter,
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

const EMPLOYEE_COLUMNS: ColumnOption[] = [
  { key: 'employeeId', label: 'Employee ID', required: true },
  { key: 'employeeName', label: 'Employee Name', required: true },
  { key: 'designation', label: 'Designation' },
  { key: 'department', label: 'Department' },
  { key: 'client', label: 'Client' },
  { key: 'poNumber', label: 'PO Number' },
  { key: 'reportingManager', label: 'Reporting Manager' },
  { key: 'billingStatus', label: 'Billing Status' },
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
  const { state, toggleClientStatus, pushToast } = useHRMS();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ClientStatus>('All');
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterSearch, setFilterSearch] = useState('');
  const filterBtnRef = useRef<HTMLButtonElement | null>(null);
  const [filterPos, setFilterPos] = useState<{ top: number; right: number; maxHeight: number }>({
    top: 180,
    right: 24,
    maxHeight: 460,
  });

  // Applied filter fields
  const [appliedClientId, setAppliedClientId] = useState<string>('All');
  const [appliedFormat, setAppliedFormat] = useState<string>('All');
  const [appliedBillable, setAppliedBillable] = useState<string>('All');
  const [appliedBillingMin, setAppliedBillingMin] = useState<string>('');
  const [appliedBillingMax, setAppliedBillingMax] = useState<string>('');
  const [appliedHeadcountMin, setAppliedHeadcountMin] = useState<string>('');
  const [appliedHeadcountMax, setAppliedHeadcountMax] = useState<string>('');
  const [appliedLocation, setAppliedLocation] = useState<string>('All');
  const [appliedContactPerson, setAppliedContactPerson] = useState<string>('All');

  // Pending filter fields inside popover
  const [pendingStatus, setPendingStatus] = useState<'All' | ClientStatus>('All');
  const [pendingClientId, setPendingClientId] = useState<string>('All');
  const [pendingFormat, setPendingFormat] = useState<string>('All');
  const [pendingBillable, setPendingBillable] = useState<string>('All');
  const [pendingBillingMin, setPendingBillingMin] = useState<string>('');
  const [pendingBillingMax, setPendingBillingMax] = useState<string>('');
  const [pendingHeadcountMin, setPendingHeadcountMin] = useState<string>('');
  const [pendingHeadcountMax, setPendingHeadcountMax] = useState<string>('');
  const [pendingLocation, setPendingLocation] = useState<string>('All');
  const [pendingContactPerson, setPendingContactPerson] = useState<string>('All');
  const [activeView, setActiveView] = useState<'clients' | 'employees' | 'billable' | 'non_billable'>('clients');
  const [visibleColumns, setVisibleColumns] = useState<string[]>(COLUMNS.map((c) => c.key));
  const [visibleEmpColumns, setVisibleEmpColumns] = useState<string[]>(
    EMPLOYEE_COLUMNS.map((c) => c.key),
  );

  // Employee-view filter states (for Total Employees, Billable, Non-Billable)
  const [appliedEmpClient, setAppliedEmpClient] = useState<string>('All');
  const [appliedEmpDept, setAppliedEmpDept] = useState<string>('All');
  const [appliedEmpDesig, setAppliedEmpDesig] = useState<string>('All');
  const [appliedEmpManager, setAppliedEmpManager] = useState<string>('All');
  const [appliedEmpPo, setAppliedEmpPo] = useState<string>('All');

  const [pendingEmpClient, setPendingEmpClient] = useState<string>('All');
  const [pendingEmpDept, setPendingEmpDept] = useState<string>('All');
  const [pendingEmpDesig, setPendingEmpDesig] = useState<string>('All');
  const [pendingEmpManager, setPendingEmpManager] = useState<string>('All');
  const [pendingEmpPo, setPendingEmpPo] = useState<string>('All');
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

  const locationOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of state.clients) {
      if (c.location) set.add(c.location);
    }
    return Array.from(set).sort();
  }, [state.clients]);

  const contactPersonOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of state.clients) {
      if (c.contactPerson) set.add(c.contactPerson);
    }
    return Array.from(set).sort();
  }, [state.clients]);

  const activeFilterCount =
    activeView === 'clients'
      ? (statusFilter !== 'All' ? 1 : 0) +
        (appliedClientId !== 'All' ? 1 : 0) +
        (appliedFormat !== 'All' ? 1 : 0) +
        (appliedBillable !== 'All' ? 1 : 0) +
        (appliedBillingMin.trim() || appliedBillingMax.trim() ? 1 : 0) +
        (appliedHeadcountMin.trim() || appliedHeadcountMax.trim() ? 1 : 0) +
        (appliedLocation !== 'All' ? 1 : 0) +
        (appliedContactPerson !== 'All' ? 1 : 0)
      : (appliedEmpClient !== 'All' ? 1 : 0) +
        (appliedEmpDept !== 'All' ? 1 : 0) +
        (appliedEmpDesig !== 'All' ? 1 : 0) +
        (appliedEmpManager !== 'All' ? 1 : 0) +
        (appliedEmpPo !== 'All' ? 1 : 0);

  const handleToggleFilters = () => {
    if (!filterOpen) {
      if (filterBtnRef.current) {
        const rect = filterBtnRef.current.getBoundingClientRect();
        const top = rect.bottom + 8;
        const right = Math.max(12, window.innerWidth - rect.right);
        const maxHeight = Math.max(260, window.innerHeight - top - 16);
        setFilterPos({ top, right, maxHeight });
      }
      setPendingStatus(statusFilter);
      setPendingClientId(appliedClientId);
      setPendingFormat(appliedFormat);
      setPendingBillable(appliedBillable);
      setPendingBillingMin(appliedBillingMin);
      setPendingBillingMax(appliedBillingMax);
      setPendingHeadcountMin(appliedHeadcountMin);
      setPendingHeadcountMax(appliedHeadcountMax);
      setPendingLocation(appliedLocation);
      setPendingContactPerson(appliedContactPerson);
      setPendingEmpClient(appliedEmpClient);
      setPendingEmpDept(appliedEmpDept);
      setPendingEmpDesig(appliedEmpDesig);
      setPendingEmpManager(appliedEmpManager);
      setPendingEmpPo(appliedEmpPo);
      setFilterSearch('');
    }
    setFilterOpen((prev) => !prev);
  };

  const handleApplyFilters = () => {
    setStatusFilter(pendingStatus);
    setAppliedClientId(pendingClientId);
    setAppliedFormat(pendingFormat);
    setAppliedBillable(pendingBillable);
    setAppliedBillingMin(pendingBillingMin);
    setAppliedBillingMax(pendingBillingMax);
    setAppliedHeadcountMin(pendingHeadcountMin);
    setAppliedHeadcountMax(pendingHeadcountMax);
    setAppliedLocation(pendingLocation);
    setAppliedContactPerson(pendingContactPerson);
    setAppliedEmpClient(pendingEmpClient);
    setAppliedEmpDept(pendingEmpDept);
    setAppliedEmpDesig(pendingEmpDesig);
    setAppliedEmpManager(pendingEmpManager);
    setAppliedEmpPo(pendingEmpPo);
    setPage(1);
    setFilterOpen(false);
  };

  const handleClearAllFilters = () => {
    setPendingStatus('All');
    setPendingClientId('All');
    setPendingFormat('All');
    setPendingBillable('All');
    setPendingBillingMin('');
    setPendingBillingMax('');
    setPendingHeadcountMin('');
    setPendingHeadcountMax('');
    setPendingLocation('All');
    setPendingContactPerson('All');
    setStatusFilter('All');
    setAppliedClientId('All');
    setAppliedFormat('All');
    setAppliedBillable('All');
    setAppliedBillingMin('');
    setAppliedBillingMax('');
    setAppliedHeadcountMin('');
    setAppliedHeadcountMax('');
    setAppliedLocation('All');
    setAppliedContactPerson('All');
    setPendingEmpClient('All');
    setPendingEmpDept('All');
    setPendingEmpDesig('All');
    setPendingEmpManager('All');
    setPendingEmpPo('All');
    setAppliedEmpClient('All');
    setAppliedEmpDept('All');
    setAppliedEmpDesig('All');
    setAppliedEmpManager('All');
    setAppliedEmpPo('All');
    setFilterSearch('');
    setPage(1);
    setFilterOpen(false);
  };

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minBill = appliedBillingMin.trim() ? Number(appliedBillingMin) : null;
    const maxBill = appliedBillingMax.trim() ? Number(appliedBillingMax) : null;
    const minHc = appliedHeadcountMin.trim() ? Number(appliedHeadcountMin) : null;
    const maxHc = appliedHeadcountMax.trim() ? Number(appliedHeadcountMax) : null;

    return state.clients.filter((client) => {
      const matchesSearch =
        !q ||
        client.clientId.toLowerCase().includes(q) ||
        client.clientName.toLowerCase().includes(q);
      if (!matchesSearch) return false;
      if (statusFilter !== 'All' && client.status !== statusFilter) return false;
      if (appliedClientId !== 'All' && client.clientId !== appliedClientId) return false;
      if (appliedFormat !== 'All') {
        const fmt = client.timesheetFormat || 'Normal format';
        if (fmt !== appliedFormat) return false;
      }
      if (appliedLocation !== 'All' && client.location !== appliedLocation) return false;
      if (appliedContactPerson !== 'All' && client.contactPerson !== appliedContactPerson) {
        return false;
      }

      const metrics = clientMetricsMap.get(client.clientId);
      const hc = metrics?.headcount ?? 0;
      const billableCount = metrics?.billableCount ?? 0;
      if (appliedBillable === 'Billable' && billableCount === 0) return false;
      if (appliedBillable === 'Non-Billable' && billableCount > 0) return false;

      if (minHc !== null && !Number.isNaN(minHc) && hc < minHc) return false;
      if (maxHc !== null && !Number.isNaN(maxHc) && hc > maxHc) return false;

      const numericBilling = metrics
        ? parseNumericRate(metrics.billingPerMonth)
        : client.monthlyBilling ?? 0;
      if (minBill !== null && !Number.isNaN(minBill) && numericBilling < minBill) return false;
      if (maxBill !== null && !Number.isNaN(maxBill) && numericBilling > maxBill) return false;

      return true;
    });
  }, [
    state.clients,
    search,
    statusFilter,
    appliedClientId,
    appliedFormat,
    appliedLocation,
    appliedContactPerson,
    appliedBillable,
    appliedBillingMin,
    appliedBillingMax,
    appliedHeadcountMin,
    appliedHeadcountMax,
    clientMetricsMap,
  ]);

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

    const baseList = Array.from(map.values()).filter((emp) => {
      if (activeView === 'billable' && !emp.isBillable) return false;
      if (activeView === 'non_billable' && emp.isBillable) return false;
      return true;
    });

    const q = search.trim().toLowerCase();
    return baseList.filter((emp) => {
      if (appliedEmpClient !== 'All' && !emp.clients.some((c) => c.clientName === appliedEmpClient)) {
        return false;
      }
      if (appliedEmpDept !== 'All' && emp.department !== appliedEmpDept) return false;
      if (appliedEmpDesig !== 'All' && emp.designation !== appliedEmpDesig) return false;
      if (appliedEmpManager !== 'All' && emp.reportingManager !== appliedEmpManager) return false;
      if (appliedEmpPo !== 'All' && !emp.poNumbers.includes(appliedEmpPo)) return false;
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
  }, [
    state.purchaseOrders,
    state.clients,
    state.masterEmployees,
    activeView,
    search,
    appliedEmpClient,
    appliedEmpDept,
    appliedEmpDesig,
    appliedEmpManager,
    appliedEmpPo,
  ]);

  const empFilterOptions = useMemo(() => {
    const clients = new Set<string>();
    const depts = new Set<string>();
    const desigs = new Set<string>();
    const mgrs = new Set<string>();
    const pos = new Set<string>();
    for (const po of state.purchaseOrders) {
      const linked = state.clients.find((c) => c.clientId === po.clientId);
      const cname = linked ? linked.clientName : po.clientName;
      if (cname) clients.add(cname);
      if (po.poNumber) pos.add(po.poNumber);
      for (const alloc of po.allocations) {
        if (alloc.reportingManager) mgrs.add(alloc.reportingManager);
        const m = state.masterEmployees.find(
          (e) => e.id === alloc.employeeRecordId || e.employeeId === alloc.employeeId,
        );
        if (m?.department) depts.add(m.department);
        if (m?.designation) desigs.add(m.designation);
      }
    }
    return {
      clients: Array.from(clients).sort(),
      departments: Array.from(depts).sort(),
      designations: Array.from(desigs).sort(),
      managers: Array.from(mgrs).sort(),
      pos: Array.from(pos).sort(),
    };
  }, [state.purchaseOrders, state.clients, state.masterEmployees]);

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
    if (activeView === 'clients') {
      setVisibleColumns((prev) =>
        prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
      );
    } else {
      setVisibleEmpColumns((prev) =>
        prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
      );
    }
  };

  const showEmpCol = (key: string) => visibleEmpColumns.includes(key);

  const handleExportCsv = () => {
    if (activeView !== 'clients') {
      const fileName =
        activeView === 'billable'
          ? 'billable_employees.csv'
          : activeView === 'non_billable'
            ? 'non_billable_employees.csv'
            : 'client_employees.csv';
      exportToCsv(
        fileName,
        [
          { key: 'employeeId', label: 'Employee ID', getValue: (r) => r.employeeId },
          { key: 'employeeName', label: 'Employee Name', getValue: (r) => r.employeeName },
          { key: 'designation', label: 'Designation', getValue: (r) => r.designation },
          { key: 'department', label: 'Department', getValue: (r) => r.department },
          {
            key: 'client',
            label: 'Client',
            getValue: (r) => r.clients.map((c) => c.clientName).join(', '),
          },
          { key: 'poNumber', label: 'PO Number', getValue: (r) => r.poNumbers.join(', ') },
          { key: 'reportingManager', label: 'Reporting Manager', getValue: (r) => r.reportingManager },
          {
            key: 'billingStatus',
            label: 'Billing Status',
            getValue: (r) => (r.isBillable ? 'Billable' : 'Non-Billable'),
          },
        ],
        allocatedEmployeeRows,
      );
      pushToast('success', 'CSV Exported', `${allocatedEmployeeRows.length} employee(s) exported.`);
      return;
    }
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
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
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
              className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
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
              className="h-10 rounded-lg border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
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

        <div className="flex flex-wrap items-center gap-2.5">
            {/* Filters Popover Button */}
            <div className="relative">
              <button
                ref={filterBtnRef}
                type="button"
                onClick={handleToggleFilters}
                className={`inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-[13px] font-medium transition-colors ${
                  filterOpen || activeFilterCount > 0
                    ? 'border-blue-300 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Filter className="w-4 h-4" />
                Filters
                {activeFilterCount > 0 && (
                  <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              {filterOpen &&
                createPortal(
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setFilterOpen(false)}
                      aria-hidden="true"
                    />
                    <div
                      style={{
                        top: `${filterPos.top}px`,
                        right: `${filterPos.right}px`,
                        maxHeight: `${filterPos.maxHeight}px`,
                      }}
                      className="fixed z-50 w-[440px] max-w-[calc(100vw-2rem)] flex flex-col rounded-lg border border-neutral-200 bg-white shadow-xl"
                    >
                      <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3 shrink-0">
                        <span className="text-sm font-semibold text-neutral-900">Filters</span>
                        <button
                          type="button"
                          onClick={handleClearAllFilters}
                          className="text-xs font-medium text-neutral-500 hover:text-neutral-800"
                        >
                          Clear all
                        </button>
                      </div>

                      <div className="flex-1 overflow-y-auto p-4 space-y-4">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={filterSearch}
                          onChange={(e) => setFilterSearch(e.target.value)}
                          placeholder="Add filter: find a filter by name"
                          className="w-full rounded border border-neutral-200 bg-white pl-8 pr-2.5 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-blue-600 focus:outline-none"
                        />
                      </div>

                      {(() => {
                        const fq = filterSearch.trim().toLowerCase();
                        const matchField = (label: string) =>
                          !fq || label.toLowerCase().includes(fq);

                        if (activeView !== 'clients') {
                          return (
                            <>
                              {(matchField('client') ||
                                matchField('department') ||
                                matchField('designation')) && (
                                <div className="space-y-2.5 border-t border-neutral-100 pt-3">
                                  <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                                    EMPLOYEE &amp; CLIENT
                                  </div>
                                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    {matchField('client') && (
                                      <div>
                                        <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                                          Client
                                        </label>
                                        <select
                                          value={pendingEmpClient}
                                          onChange={(e) => setPendingEmpClient(e.target.value)}
                                          className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                                        >
                                          <option value="All">All</option>
                                          {empFilterOptions.clients.map((c) => (
                                            <option key={c} value={c}>
                                              {c}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    )}
                                    {matchField('department') && (
                                      <div>
                                        <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                                          Department
                                        </label>
                                        <select
                                          value={pendingEmpDept}
                                          onChange={(e) => setPendingEmpDept(e.target.value)}
                                          className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                                        >
                                          <option value="All">All</option>
                                          {empFilterOptions.departments.map((d) => (
                                            <option key={d} value={d}>
                                              {d}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    )}
                                    {matchField('designation') && (
                                      <div>
                                        <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                                          Designation
                                        </label>
                                        <select
                                          value={pendingEmpDesig}
                                          onChange={(e) => setPendingEmpDesig(e.target.value)}
                                          className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                                        >
                                          <option value="All">All</option>
                                          {empFilterOptions.designations.map((d) => (
                                            <option key={d} value={d}>
                                              {d}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}

                              {(matchField('po number') || matchField('reporting manager')) && (
                                <div className="space-y-2.5 border-t border-neutral-100 pt-3">
                                  <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                                    PO &amp; MANAGER
                                  </div>
                                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    {matchField('po number') && (
                                      <div>
                                        <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                                          PO Number
                                        </label>
                                        <select
                                          value={pendingEmpPo}
                                          onChange={(e) => setPendingEmpPo(e.target.value)}
                                          className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                                        >
                                          <option value="All">All</option>
                                          {empFilterOptions.pos.map((po) => (
                                            <option key={po} value={po}>
                                              {po}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    )}
                                    {matchField('reporting manager') && (
                                      <div>
                                        <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                                          Reporting Manager
                                        </label>
                                        <select
                                          value={pendingEmpManager}
                                          onChange={(e) => setPendingEmpManager(e.target.value)}
                                          className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                                        >
                                          <option value="All">All</option>
                                          {empFilterOptions.managers.map((m) => (
                                            <option key={m} value={m}>
                                              {m}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </>
                          );
                        }

                        return (
                          <>
                            {(matchField('status') ||
                              matchField('client') ||
                              matchField('timesheet format')) && (
                              <div className="space-y-2.5 border-t border-neutral-100 pt-3">
                                <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                                  CLIENT
                                </div>
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                  {matchField('status') && (
                                    <div>
                                      <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                                        Status
                                      </label>
                                      <select
                                        value={pendingStatus}
                                        onChange={(e) =>
                                          setPendingStatus(
                                            e.target.value as 'All' | ClientStatus,
                                          )
                                        }
                                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                                      >
                                        <option value="All">All</option>
                                        <option value="Active">Active</option>
                                        <option value="Inactive">Inactive</option>
                                      </select>
                                    </div>
                                  )}

                                  {matchField('timesheet format') && (
                                    <div>
                                      <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                                        Timesheet Format
                                      </label>
                                      <select
                                        value={pendingFormat}
                                        onChange={(e) => setPendingFormat(e.target.value)}
                                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                                      >
                                        <option value="All">All</option>
                                        <option value="Normal format">Normal format</option>
                                        <option value="Client format">Client format</option>
                                        <option value="Normal format and client format">
                                          Normal &amp; Client format
                                        </option>
                                      </select>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}

                            {(matchField('client') ||
                              matchField('billable') ||
                              matchField('billing') ||
                              matchField('headcount')) && (
                              <div className="space-y-2.5 border-t border-neutral-100 pt-3">
                                <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                                  CLIENT &amp; BILLING
                                </div>
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                  {matchField('client') && (
                                    <div>
                                      <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                                        Client
                                      </label>
                                      <select
                                        value={pendingClientId}
                                        onChange={(e) => setPendingClientId(e.target.value)}
                                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                                      >
                                        <option value="All">All</option>
                                        {state.clients.map((c) => (
                                          <option key={c.id} value={c.clientId}>
                                            {c.clientName}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  )}

                                  {matchField('billable') && (
                                    <div>
                                      <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                                        Billable
                                      </label>
                                      <select
                                        value={pendingBillable}
                                        onChange={(e) => setPendingBillable(e.target.value)}
                                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                                      >
                                        <option value="All">All</option>
                                        <option value="Billable">Billable</option>
                                        <option value="Non-Billable">Non-Billable</option>
                                      </select>
                                    </div>
                                  )}
                                </div>

                                {matchField('billing') && (
                                  <div>
                                    <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                                      Monthly Billing (₹)
                                    </label>
                                    <div className="flex items-center gap-2">
                                      <input
                                        type="number"
                                        placeholder="Min"
                                        value={pendingBillingMin}
                                        onChange={(e) => setPendingBillingMin(e.target.value)}
                                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                                      />
                                      <span className="text-neutral-400">–</span>
                                      <input
                                        type="number"
                                        placeholder="Max"
                                        value={pendingBillingMax}
                                        onChange={(e) => setPendingBillingMax(e.target.value)}
                                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                                      />
                                    </div>
                                  </div>
                                )}

                                {matchField('headcount') && (
                                  <div>
                                    <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                                      Headcount
                                    </label>
                                    <div className="flex items-center gap-2">
                                      <input
                                        type="number"
                                        placeholder="Min"
                                        value={pendingHeadcountMin}
                                        onChange={(e) =>
                                          setPendingHeadcountMin(e.target.value)
                                        }
                                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                                      />
                                      <span className="text-neutral-400">–</span>
                                      <input
                                        type="number"
                                        placeholder="Max"
                                        value={pendingHeadcountMax}
                                        onChange={(e) =>
                                          setPendingHeadcountMax(e.target.value)
                                        }
                                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                                      />
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}

                            {(matchField('location') || matchField('contact person')) && (
                              <div className="space-y-2.5 border-t border-neutral-100 pt-3">
                                <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                                  ORGANISATION
                                </div>
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                  {matchField('location') && (
                                    <div>
                                      <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                                        Location
                                      </label>
                                      <select
                                        value={pendingLocation}
                                        onChange={(e) => setPendingLocation(e.target.value)}
                                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                                      >
                                        <option value="All">All</option>
                                        {locationOptions.map((loc) => (
                                          <option key={loc} value={loc}>
                                            {loc}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  )}

                                  {matchField('contact person') && (
                                    <div>
                                      <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                                        Contact Person
                                      </label>
                                      <select
                                        value={pendingContactPerson}
                                        onChange={(e) =>
                                          setPendingContactPerson(e.target.value)
                                        }
                                        className="w-full rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                                      >
                                        <option value="All">All</option>
                                        {contactPersonOptions.map((cp) => (
                                          <option key={cp} value={cp}>
                                            {cp}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </div>

                      <div className="flex items-center justify-end gap-2 border-t border-neutral-100 px-4 py-3 shrink-0">
                        <button
                          type="button"
                          onClick={() => setFilterOpen(false)}
                          className="rounded border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleApplyFilters}
                          className="rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                        >
                          Apply
                        </button>
                      </div>
                    </div>
                  </>,
                  document.body,
                )}
            </div>

            <ColumnSelector
              columns={activeView === 'clients' ? COLUMNS : EMPLOYEE_COLUMNS}
              visibleKeys={activeView === 'clients' ? visibleColumns : visibleEmpColumns}
              onToggle={toggleColumn}
            />
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-[13px] font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Download className="w-4 h-4 text-slate-500" />
              Export CSV
            </button>
          </div>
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
                  {showEmpCol('designation') && (
                    <th className="px-3 py-2.5 whitespace-nowrap">Designation</th>
                  )}
                  {showEmpCol('department') && (
                    <th className="px-3 py-2.5 whitespace-nowrap">Department</th>
                  )}
                  {showEmpCol('client') && (
                    <th className="px-3 py-2.5 whitespace-nowrap">Client</th>
                  )}
                  {showEmpCol('poNumber') && (
                    <th className="px-3 py-2.5 whitespace-nowrap">PO Number</th>
                  )}
                  {showEmpCol('reportingManager') && (
                    <th className="px-3 py-2.5 whitespace-nowrap">Reporting Manager</th>
                  )}
                  {showEmpCol('billingStatus') && (
                    <th className="px-3 py-2.5 whitespace-nowrap">Billing Status</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 text-xs">
                {paginatedEmployeeRows.length === 0 ? (
                  <tr>
                    <td colSpan={visibleEmpColumns.length} className="px-3 py-10 text-center text-neutral-500">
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
                        {showEmpCol('designation') && (
                          <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                            {emp.designation}
                          </td>
                        )}
                        {showEmpCol('department') && (
                          <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                            {emp.department}
                          </td>
                        )}
                        {showEmpCol('client') && (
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
                        )}
                        {showEmpCol('poNumber') && (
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
                        )}
                        {showEmpCol('reportingManager') && (
                          <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                            {emp.reportingManager}
                          </td>
                        )}
                        {showEmpCol('billingStatus') && (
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
                        )}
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
