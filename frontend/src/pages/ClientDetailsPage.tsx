import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Pencil,
} from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import type {
  ClientExtendedFields,
  MasterEmployee,
  PurchaseOrder,
} from '../types/hrms';
import {
  formatDate,
  formatINR,
  getFullName,
  getRemainingDays,
} from '../utils/formatters';
import {
  ClientRulesSection,
  INVOICE_PREP_OPTIONS,
  TIMESHEET_APPROVAL_OPTIONS,
  TIMESHEET_FILLING_OPTIONS,
  TIMESHEET_FORMAT_OPTIONS,
} from '../components/clients/ClientRulesSection';
import { EmployeeProfileDrawer } from '../components/employees/EmployeeProfileDrawer';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';

type ClientDetailTab =
  | 'Overview'
  | 'PO Details'
  | 'Employees'
  | 'Billing Details'
  | 'Timesheet & Invoicing Rules';

const TABS: ClientDetailTab[] = [
  'Overview',
  'PO Details',
  'Employees',
  'Billing Details',
  'Timesheet & Invoicing Rules',
];

function parseNumericRate(rateStr: string): number {
  const cleaned = rateStr.replace(/,/g, '');
  const match = cleaned.match(/\d+(\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

export const ClientDetailsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    state,
    updateClient,
    toggleClientStatus,
    pushToast,
  } = useHRMS();

  const [activeTab, setActiveTab] = useState<ClientDetailTab>('Overview');
  const [selectedPOId, setSelectedPOId] = useState<string | null>(null);
  const [statusDialogOpen, setStatusDialogOpen] = useState(false);
  const [profileEmployee, setProfileEmployee] = useState<MasterEmployee | null>(null);

  const client = useMemo(
    () => state.clients.find((c) => c.id === id || c.clientId === id) ?? null,
    [state.clients, id],
  );

  const ownerOptions = useMemo(() => {
    const set = new Set<string>([
      'Priya Nair',
      'Vikram Kulkarni',
      'Ananya Rao',
      'Shreeranjini H N',
      'Roopashree M',
      'Divya A',
      'Arjun T R',
    ]);
    for (const emp of state.masterEmployees) {
      set.add(getFullName(emp));
      if (emp.reportingManager) set.add(emp.reportingManager);
    }
    return Array.from(set).sort();
  }, [state.masterEmployees]);

  const buildRulesFromClient = (c: typeof client): ClientExtendedFields => ({
    timesheetFillingMode: c?.timesheetFillingMode ?? TIMESHEET_FILLING_OPTIONS[0],
    timesheetFormat: c?.timesheetFormat ?? TIMESHEET_FORMAT_OPTIONS[0],
    timesheetApprovalMode: c?.timesheetApprovalMode ?? TIMESHEET_APPROVAL_OPTIONS[0],
    workweek: c?.workweek ?? '',
    holidayCalendar: c?.holidayCalendar ?? 'Start a new client calendar',
    followWhoFillsTimesheet: c?.followWhoFillsTimesheet ?? true,
    timesheetRemarks: c?.timesheetRemarks ?? '',
    invoicePreparation: c?.invoicePreparation ?? INVOICE_PREP_OPTIONS[0],
    invoiceBulkMode: c?.invoiceBulkMode ?? 'Individually',
    invoicingApplies: c?.invoicingApplies ?? [],
    adm: c?.adm ?? '',
    accountManager: c?.accountManager ?? '',
    pnlOwner: c?.pnlOwner ?? '',
  });

  const [rulesForm, setRulesForm] = useState<ClientExtendedFields>(() =>
    buildRulesFromClient(client),
  );
  const [rulesEditing, setRulesEditing] = useState(false);

  useEffect(() => {
    setRulesForm(buildRulesFromClient(client));
    setRulesEditing(false);
  }, [client?.id, client?.updatedAt]);

  const updateRuleField = <K extends keyof ClientExtendedFields>(
    key: K,
    value: ClientExtendedFields[K],
  ) => {
    setRulesForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSaveClientRules = () => {
    if (!client) return;
    if (!rulesForm.adm?.trim()) {
      pushToast('error', 'ADM (account delivery manager) is required');
      return;
    }
    updateClient(client.id, {
      ...client,
      ...rulesForm,
    });
    setRulesEditing(false);
  };

  const clientPOs = useMemo(() => {
    if (!client) return [];
    return state.purchaseOrders.filter((po) => po.clientId === client.clientId);
  }, [state.purchaseOrders, client]);

  const selectedPO: PurchaseOrder | null = useMemo(() => {
    if (clientPOs.length === 0) return null;
    if (selectedPOId) {
      return clientPOs.find((p) => p.id === selectedPOId) ?? clientPOs[0];
    }
    return clientPOs[0];
  }, [clientPOs, selectedPOId]);

  const clientEmployees = useMemo(() => {
    const rows: {
      po: PurchaseOrder;
      allocId: string;
      employeeId: string;
      employeeName: string;
      designation: string;
      department: string;
      joiningDate: string;
      billRate: string;
      reportingManager: string;
      allocationStatus: string;
      masterRecord: MasterEmployee | null;
    }[] = [];

    for (const po of clientPOs) {
      for (const alloc of po.allocations) {
        const master =
          state.masterEmployees.find(
            (e) => e.id === alloc.employeeRecordId || e.employeeId === alloc.employeeId,
          ) ?? null;

        rows.push({
          po,
          allocId: alloc.id,
          employeeId: alloc.employeeId,
          employeeName: alloc.employeeName,
          designation: master?.designation || '—',
          department: master?.department || '—',
          joiningDate: master?.dateOfJoining || alloc.poStartDate,
          billRate: alloc.billRate || '—',
          reportingManager: alloc.reportingManager || master?.reportingManager || '—',
          allocationStatus: po.status,
          masterRecord: master,
        });
      }
    }
    return rows;
  }, [clientPOs, state.masterEmployees]);

  const uniqueHeadcount = useMemo(() => {
    const set = new Set<string>();
    clientEmployees.forEach((r) => set.add(r.employeeId));
    return set.size;
  }, [clientEmployees]);

  const monthlyBillingTotal = useMemo(() => {
    const rates = clientEmployees
      .map((r) => parseNumericRate(r.billRate))
      .filter((n) => n > 0);
    if (rates.length > 0) {
      return rates.reduce((sum, v) => sum + v, 0);
    }
    return client?.monthlyBilling ?? 0;
  }, [clientEmployees, client]);

  const projectsList = useMemo(() => {
    const map = new Map<
      string,
      {
        project: string;
        poNumbers: string[];
        headcount: number;
        startDate: string;
        endDate: string;
        status: string;
      }
    >();
    for (const po of clientPOs) {
      const name = po.project || `${po.clientName} Staffing`;
      const existing = map.get(name);
      if (!existing) {
        map.set(name, {
          project: name,
          poNumbers: [po.poNumber],
          headcount: po.allocations.length,
          startDate: po.poStartDate,
          endDate: po.poEndDate,
          status: po.status,
        });
      } else {
        existing.poNumbers.push(po.poNumber);
        existing.headcount += po.allocations.length;
      }
    }
    return Array.from(map.values());
  }, [clientPOs]);

  if (!client) {
    return (
      <div className="mx-auto max-w-[1400px] space-y-4">
        <button
          type="button"
          onClick={() => navigate('/clients')}
          className="inline-flex items-center gap-1.5 rounded border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Clients
        </button>
        <div className="rounded-md border border-neutral-200 bg-white p-8 text-center text-xs text-neutral-600">
          Client record not found.
        </div>
      </div>
    );
  }

  const agreementDaysLeft = getRemainingDays(client.agreementEndDate);

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/clients')}
            className="inline-flex items-center gap-1.5 rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Clients
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold text-neutral-950 tracking-tight">
                {client.clientName}
              </h1>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                  client.status === 'Active'
                    ? 'border-green-200 bg-green-50 text-green-700'
                    : 'border-neutral-200 bg-neutral-100 text-neutral-600'
                }`}
              >
                {client.status}
              </span>
            </div>
            <p className="text-xs text-neutral-500">
              {client.clientId} · {client.location}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setStatusDialogOpen(true)}
            className={`rounded border px-3 py-1.5 text-xs font-medium ${
              client.status === 'Active'
                ? 'border-red-300 bg-white text-red-700 hover:bg-red-50'
                : 'border-green-300 bg-white text-green-700 hover:bg-green-50'
            }`}
          >
            {client.status === 'Active' ? 'Deactivate' : 'Activate'}
          </button>
          <button
            type="button"
            onClick={() => navigate(`/clients/${client.id}/edit`)}
            className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Pencil className="w-3.5 h-3.5" />
            Edit Client
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="overflow-x-auto rounded-md border border-neutral-200 bg-white px-2 pt-2">
        <div role="tablist" aria-label="Client Details Tabs" className="flex gap-1 min-w-max">
          {TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === tab
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-neutral-600 hover:text-neutral-950'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === 'Overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => setActiveTab('Employees')}
              className="rounded-md border border-neutral-200 bg-white p-4 text-left transition-all hover:border-blue-400 hover:shadow-sm cursor-pointer"
            >
              <div className="text-[11px] font-medium uppercase text-neutral-500">
                Allocated Employees
              </div>
              <div className="mt-1 text-xl font-bold text-neutral-950">{uniqueHeadcount}</div>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('PO Details')}
              className="rounded-md border border-neutral-200 bg-white p-4 text-left transition-all hover:border-blue-400 hover:shadow-sm cursor-pointer"
            >
              <div className="text-[11px] font-medium uppercase text-neutral-500">Active POs</div>
              <div className="mt-1 text-xl font-bold text-neutral-950">{clientPOs.length}</div>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('Billing Details')}
              className="rounded-md border border-neutral-200 bg-white p-4 text-left transition-all hover:border-blue-400 hover:shadow-sm cursor-pointer"
            >
              <div className="text-[11px] font-medium uppercase text-neutral-500">
                Billing / Month
              </div>
              <div className="mt-1 text-xl font-bold text-neutral-950">
                {monthlyBillingTotal > 0 ? formatINR(monthlyBillingTotal) : '—'}
              </div>
            </button>
            <div className="rounded-md border border-neutral-200 bg-white p-4">
              <div className="text-[11px] font-medium uppercase text-neutral-500">
                Agreement Status
              </div>
              <div className="mt-1 text-sm font-semibold text-neutral-950">
                {Number.isNaN(agreementDaysLeft)
                  ? '—'
                  : agreementDaysLeft < 0
                    ? 'Expired'
                    : `${agreementDaysLeft} days remaining`}
              </div>
            </div>
          </div>

          <div className="rounded-md border border-neutral-200 bg-white p-5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 border-b border-neutral-100 pb-2 mb-4">
              Client Information
            </h2>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              <div>
                <dt className="text-[11px] text-neutral-500">Client ID</dt>
                <dd className="mt-0.5 font-semibold text-neutral-950">{client.clientId}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-neutral-500">Client Name</dt>
                <dd className="mt-0.5 font-semibold text-neutral-950">{client.clientName}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-neutral-500">Location</dt>
                <dd className="mt-0.5 font-medium text-neutral-900">{client.location}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-neutral-500">Agreement Start Date</dt>
                <dd className="mt-0.5 font-medium text-neutral-900">
                  {formatDate(client.agreementStartDate)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-neutral-500">Agreement End Date</dt>
                <dd className="mt-0.5 font-medium text-neutral-900">
                  {formatDate(client.agreementEndDate)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-neutral-500">Status</dt>
                <dd className="mt-0.5 font-medium text-neutral-900">{client.status}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-neutral-500">Contact Person</dt>
                <dd className="mt-0.5 font-medium text-neutral-900">{client.contactPerson}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-neutral-500">Email</dt>
                <dd className="mt-0.5 font-medium text-neutral-900 break-all">{client.email}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-neutral-500">Contact Number</dt>
                <dd className="mt-0.5 font-medium text-neutral-900">
                  {client.contactNumber || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-neutral-500">GST Number</dt>
                <dd className="mt-0.5 font-mono font-medium text-neutral-900">
                  {client.gstNo || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-neutral-500">Billing Information</dt>
                <dd className="mt-0.5 font-medium text-neutral-900">
                  {monthlyBillingTotal > 0 ? `${formatINR(monthlyBillingTotal)} / month` : '—'}
                </dd>
              </div>
            </dl>
          </div>

          {/* Contacts */}
          <div className="rounded-md border border-neutral-200 bg-white p-5 space-y-4 text-xs">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 border-b border-neutral-100 pb-2">
              Primary Client Contact
            </h2>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-[11px] text-neutral-500">Contact Person</dt>
                <dd className="mt-0.5 font-semibold text-neutral-950">{client.contactPerson}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-neutral-500">Email</dt>
                <dd className="mt-0.5 font-medium text-neutral-900 break-all">{client.email}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-neutral-500">Contact Number</dt>
                <dd className="mt-0.5 font-medium text-neutral-900">
                  {client.contactNumber || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-neutral-500">Location</dt>
                <dd className="mt-0.5 font-medium text-neutral-900">{client.location}</dd>
              </div>
            </dl>
          </div>

          {/* Agreements */}
          <div className="rounded-md border border-neutral-200 bg-white p-5 space-y-4 text-xs">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 border-b border-neutral-100 pb-2">
              Master Service Agreement
            </h2>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <div>
                <dt className="text-[11px] text-neutral-500">Agreement Start Date</dt>
                <dd className="mt-0.5 font-semibold text-neutral-950">
                  {formatDate(client.agreementStartDate)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-neutral-500">Agreement End Date</dt>
                <dd className="mt-0.5 font-semibold text-neutral-950">
                  {formatDate(client.agreementEndDate)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-neutral-500">Remaining Days</dt>
                <dd className="mt-0.5 font-medium text-neutral-900">
                  {Number.isNaN(agreementDaysLeft)
                    ? '—'
                    : agreementDaysLeft < 0
                      ? 'Expired'
                      : `${agreementDaysLeft} days`}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-neutral-500">GST Number</dt>
                <dd className="mt-0.5 font-mono font-medium text-neutral-900">
                  {client.gstNo || '—'}
                </dd>
              </div>
            </dl>
          </div>

          {/* Projects */}
          <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
            <div className="border-b border-neutral-200 bg-neutral-50 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-neutral-700">
              Projects
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                    <th className="px-3 py-2.5">Project</th>
                    <th className="px-3 py-2.5">PO Numbers</th>
                    <th className="px-3 py-2.5">Allocated Headcount</th>
                    <th className="px-3 py-2.5">Period</th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 text-xs">
                  {projectsList.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-8 text-center text-neutral-500">
                        No projects or POs linked to {client.clientName} yet.
                      </td>
                    </tr>
                  ) : (
                    projectsList.map((proj) => (
                      <tr key={proj.project} className="hover:bg-neutral-50">
                        <td className="px-3 py-2.5 font-medium text-neutral-950">
                          {proj.project}
                        </td>
                        <td className="px-3 py-2.5 text-neutral-700">
                          {proj.poNumbers.join(', ')}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-neutral-900">
                          {proj.headcount}
                        </td>
                        <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                          {formatDate(proj.startDate)} – {formatDate(proj.endDate)}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="inline-flex items-center rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-[10px] font-medium text-green-700">
                            {proj.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'PO Details' && (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                    <th className="px-3 py-2.5">PO ID</th>
                    <th className="px-3 py-2.5">PO Number</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5">Project</th>
                    <th className="px-3 py-2.5">Start / End Date</th>
                    <th className="px-3 py-2.5">Employees</th>
                    <th className="px-3 py-2.5">Amount</th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 text-xs">
                  {clientPOs.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-3 py-8 text-center text-neutral-500">
                        No Purchase Orders found for {client.clientName}.
                      </td>
                    </tr>
                  ) : (
                    clientPOs.map((po) => (
                      <tr
                        key={po.id}
                        onClick={() => setSelectedPOId(po.id)}
                        className={`cursor-pointer hover:bg-neutral-50 ${
                          selectedPO?.id === po.id ? 'bg-blue-50/50' : ''
                        }`}
                      >
                        <td className="px-3 py-2.5 font-medium text-blue-700 whitespace-nowrap">
                          {po.poId || po.poNumber}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                          {po.poNumber}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{po.poType} PO</td>
                        <td className="px-3 py-2.5 text-neutral-700">{po.project || '—'}</td>
                        <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                          {formatDate(po.poStartDate)} – {formatDate(po.poEndDate)}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-neutral-900">
                          {po.allocations.length}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                          {po.amount ? formatINR(po.amount) : '—'}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="inline-flex items-center rounded-full border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[10px] font-medium text-neutral-800">
                            {po.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {selectedPO && (
            <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
              <div className="border-b border-neutral-200 bg-neutral-50 px-4 py-2.5 text-xs font-semibold text-neutral-900">
                Employee Allocations for {selectedPO.poNumber} ({selectedPO.poType} PO)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                      <th className="px-3 py-2">Employee ID</th>
                      <th className="px-3 py-2">Employee Name</th>
                      <th className="px-3 py-2">PO Start Date</th>
                      <th className="px-3 py-2">PO End Date</th>
                      <th className="px-3 py-2">Bill Rate</th>
                      <th className="px-3 py-2">Reporting Manager</th>
                      <th className="px-3 py-2">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 text-xs">
                    {selectedPO.allocations.map((alloc) => (
                      <tr key={alloc.id} className="hover:bg-neutral-50">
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
                            className="font-medium text-blue-700 hover:underline"
                          >
                            {alloc.employeeName}
                          </button>
                        </td>
                        <td className="px-3 py-2 text-neutral-700 whitespace-nowrap">
                          {formatDate(alloc.poStartDate)}
                        </td>
                        <td className="px-3 py-2 text-neutral-700 whitespace-nowrap">
                          {formatDate(alloc.poEndDate)}
                        </td>
                        <td className="px-3 py-2 font-medium text-neutral-900 whitespace-nowrap">
                          {alloc.billRate}
                        </td>
                        <td className="px-3 py-2 text-neutral-700 whitespace-nowrap">
                          {alloc.reportingManager || '—'}
                        </td>
                        <td className="px-3 py-2 text-neutral-600">{alloc.remarks || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'Employees' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-neutral-200 bg-white px-4 py-3 text-xs">
            <div className="font-semibold text-neutral-950">
              Total Employees:{' '}
              <span className="ml-1 inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                {uniqueHeadcount}
              </span>
            </div>
            <div className="text-neutral-500">
              {clientEmployees.length} PO allocation{clientEmployees.length === 1 ? '' : 's'} under{' '}
              {client.clientName}
            </div>
          </div>

          <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                  <th className="px-3 py-2.5">Employee ID</th>
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5">Designation</th>
                  <th className="px-3 py-2.5">Department</th>
                  <th className="px-3 py-2.5">PO Number</th>
                  <th className="px-3 py-2.5">Joining Date</th>
                  <th className="px-3 py-2.5">Bill Rate</th>
                  <th className="px-3 py-2.5">Reporting Manager</th>
                  <th className="px-3 py-2.5">Allocation Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 text-xs">
                {clientEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-3 py-8 text-center text-neutral-500">
                      No employees allocated to {client.clientName} yet.
                    </td>
                  </tr>
                ) : (
                  clientEmployees.map((row) => (
                    <tr key={row.allocId} className="hover:bg-neutral-50">
                      <td className="px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                        {row.employeeId}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            if (row.masterRecord) setProfileEmployee(row.masterRecord);
                          }}
                          className="font-medium text-blue-700 hover:underline"
                        >
                          {row.employeeName}
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                        {row.designation}
                      </td>
                      <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                        {row.department}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                        {row.po.poNumber}
                      </td>
                      <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                        {formatDate(row.joiningDate)}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                        {row.billRate}
                      </td>
                      <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                        {row.reportingManager}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="inline-flex items-center rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-[10px] font-medium text-green-700">
                          {row.allocationStatus}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      )}

      {activeTab === 'Billing Details' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-md border border-neutral-200 bg-white p-4">
              <div className="text-[11px] font-medium uppercase text-neutral-500">
                Monthly Billing
              </div>
              <div className="mt-1 text-xl font-bold text-neutral-950">
                {monthlyBillingTotal > 0 ? formatINR(monthlyBillingTotal) : '—'}
              </div>
            </div>
            <div className="rounded-md border border-neutral-200 bg-white p-4">
              <div className="text-[11px] font-medium uppercase text-neutral-500">GST Number</div>
              <div className="mt-1 font-mono text-sm font-semibold text-neutral-950">
                {client.gstNo || '—'}
              </div>
            </div>
            <div className="rounded-md border border-neutral-200 bg-white p-4">
              <div className="text-[11px] font-medium uppercase text-neutral-500">
                Billable Allocations
              </div>
              <div className="mt-1 text-xl font-bold text-neutral-950">
                {clientEmployees.filter((r) => parseNumericRate(r.billRate) > 0).length}
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                    <th className="px-3 py-2.5">PO Number</th>
                    <th className="px-3 py-2.5">Employee ID</th>
                    <th className="px-3 py-2.5">Employee Name</th>
                    <th className="px-3 py-2.5">Bill Rate</th>
                    <th className="px-3 py-2.5">PO Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 text-xs">
                  {clientEmployees.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-8 text-center text-neutral-500">
                        No PO billing breakdown available. Baseline client billing:{' '}
                        {monthlyBillingTotal > 0 ? formatINR(monthlyBillingTotal) : '—'}.
                      </td>
                    </tr>
                  ) : (
                    clientEmployees.map((row) => (
                      <tr key={row.allocId} className="hover:bg-neutral-50">
                        <td className="px-3 py-2.5 font-medium text-neutral-900">
                          {row.po.poNumber}
                        </td>
                        <td className="px-3 py-2.5 text-neutral-700">{row.employeeId}</td>
                        <td className="px-3 py-2.5 font-medium text-neutral-950">
                          {row.employeeName}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-neutral-900">
                          {row.billRate}
                        </td>
                        <td className="px-3 py-2.5 text-neutral-700">
                          {row.po.amount ? formatINR(row.po.amount) : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Timesheet & Invoicing Rules */}
      {activeTab === 'Timesheet & Invoicing Rules' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <span className="text-xs text-slate-500">
              {rulesEditing
                ? `Editing rules for ${client.clientName}`
                : `Read-only view — click Edit Rules to modify ${client.clientName}'s rules`}
            </span>
            {!rulesEditing ? (
              <button
                type="button"
                onClick={() => setRulesEditing(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Rules
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRulesForm(buildRulesFromClient(client));
                    setRulesEditing(false);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveClientRules}
                  className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  Save Rules
                </button>
              </div>
            )}
          </div>

          <ClientRulesSection
            values={rulesForm}
            ownerOptions={ownerOptions}
            disabled={!rulesEditing}
            onChange={updateRuleField}
          />
        </div>
      )}

      {/* Employee 360 Modal */}
      <EmployeeProfileDrawer
        employee={profileEmployee}
        onClose={() => setProfileEmployee(null)}
      />

      {/* Activate / Deactivate Confirmation */}
      <ConfirmDialog
        open={statusDialogOpen}
        title={client.status === 'Active' ? 'Deactivate Client' : 'Activate Client'}
        description={
          client.status === 'Active'
            ? `Are you sure you want to deactivate ${client.clientName} (${client.clientId})?`
            : `Are you sure you want to activate ${client.clientName} (${client.clientId})?`
        }
        confirmLabel={client.status === 'Active' ? 'Deactivate' : 'Activate'}
        destructive={client.status === 'Active'}
        onCancel={() => setStatusDialogOpen(false)}
        onConfirm={() => {
          toggleClientStatus(client.id);
          setStatusDialogOpen(false);
        }}
      />
    </div>
  );
};
