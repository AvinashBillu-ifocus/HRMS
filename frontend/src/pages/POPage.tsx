import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Clock,
  Download,
  Eye,
  FileText,
  History,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Upload,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import type {
  ActivityHistoryEntry,
  MasterEmployee,
  POAllocation,
  POReminderThreshold,
  POType,
  PurchaseOrder,
} from '../types/hrms';
import { formatDate, formatDateTime, formatINR, getRemainingDays } from '../utils/formatters';
import { exportToCsv } from '../utils/csvExport';
import { saveFileToStore, getFileFromStore } from '../services/fileStore';
import { ActionMenu, type ActionMenuItem } from '../components/ui/ActionMenu';
import { Pagination } from '../components/ui/Pagination';
import { EmployeeProfileDrawer } from '../components/employees/EmployeeProfileDrawer';
import { POFormDrawer } from '../components/po/POFormDrawer';
import {
  POExpiryReminderModal,
  type DuePOReminder,
} from '../components/po/POExpiryReminderModal';

type ExpiryFilter = 'All' | 'Active' | 'Expiring Soon' | 'Renewal In Progress' | 'Expired';

function getThresholdForRemainingDays(days: number): POReminderThreshold | null {
  if (Number.isNaN(days) || days < 0 || days > 30) return null;
  if (days <= 7) return 7;
  if (days <= 15) return 15;
  return 30;
}

export const POPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    state,
    nextPOIdPreview,
    nextPONumberPreview,
    addPurchaseOrder,
    updatePurchaseOrder,
    uploadPODocument,
    markPORenewalInProgress,
    recordPOReminderTriggered,
    dismissPOReminder,
    pushToast,
  } = useHRMS();

  const [activeTab, setActiveTab] = useState<'All' | POType>('All');
  const [search, setSearch] = useState('');
  const [clientFilter, setClientFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<ExpiryFilter>('All');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [formOpen, setFormOpen] = useState(false);
  const [editingPO, setEditingPO] = useState<PurchaseOrder | null>(null);
  const [viewingPOId, setViewingPOId] = useState<string | null>(null);
  const [uploadPOId, setUploadPOId] = useState<string | null>(null);
  const [historyPOId, setHistoryPOId] = useState<string | null>(null);
  const [profileEmployee, setProfileEmployee] = useState<MasterEmployee | null>(null);
  const [reminderModalOpen, setReminderModalOpen] = useState(false);
  const poFileInputRef = useRef<HTMLInputElement>(null);

  const viewingPO = useMemo(
    () => state.purchaseOrders.find((p) => p.id === viewingPOId) ?? null,
    [state.purchaseOrders, viewingPOId],
  );
  const uploadPO = useMemo(
    () => state.purchaseOrders.find((p) => p.id === uploadPOId) ?? null,
    [state.purchaseOrders, uploadPOId],
  );
  const historyPO = useMemo(
    () => state.purchaseOrders.find((p) => p.id === historyPOId) ?? null,
    [state.purchaseOrders, historyPOId],
  );

  const resolvedPOHistory = useMemo((): ActivityHistoryEntry[] => {
    if (!historyPO) return [];
    const base: ActivityHistoryEntry[] = [...(historyPO.history || [])];
    if (base.length === 0) {
      base.push({
        id: `po-init-${historyPO.id}`,
        action: 'PO created',
        description: `${historyPO.poType} PO for ${historyPO.clientName} (${historyPO.allocations.length} employee(s)).`,
        timestamp: historyPO.createdAt,
      });
    }
    state.poReminderHistory
      .filter((h) => h.poId === historyPO.id)
      .forEach((h) => {
        base.push({
          id: `po-rem-hist-${h.id}`,
          action: `Expiry reminder ${h.action.toLowerCase()} (${h.thresholdDays}-day)`,
          description: `Employee ${h.employeeId} · PO ${h.poNumber}`,
          timestamp: h.dismissedAt || h.triggeredAt,
        });
      });
    return base;
  }, [historyPO, state.poReminderHistory]);

  // Compute due PO expiry reminders (30, 15, 7 days before PO end date)
  const dueReminders = useMemo<DuePOReminder[]>(() => {
    const items: DuePOReminder[] = [];
    for (const po of state.purchaseOrders) {
      if (po.status === 'Renewal In Progress' || po.status === 'Expired') continue;
      for (const alloc of po.allocations) {
        const remainingDays = getRemainingDays(alloc.poEndDate);
        const thresholdDays = getThresholdForRemainingDays(remainingDays);
        if (!thresholdDays) continue;

        const alreadyHandled = state.poReminderHistory.some(
          (h) =>
            h.poId === po.id &&
            h.allocationId === alloc.id &&
            h.thresholdDays === thresholdDays &&
            (h.action === 'Dismissed' || h.action === 'Renewal In Progress'),
        );
        if (!alreadyHandled) {
          items.push({ po, allocation: alloc, remainingDays, thresholdDays });
        }
      }
    }
    return items.sort((a, b) => a.remainingDays - b.remainingDays);
  }, [state.purchaseOrders, state.poReminderHistory]);

  // Reminders that have never been auto-shown yet for their current threshold
  const unshownReminders = useMemo(() => {
    return dueReminders.filter(
      (r) =>
        !state.poReminderHistory.some(
          (h) =>
            h.poId === r.po.id &&
            h.allocationId === r.allocation.id &&
            h.thresholdDays === r.thresholdDays,
        ),
    );
  }, [dueReminders, state.poReminderHistory]);

  // Automatically record triggered reminders & open popup only once per threshold
  useEffect(() => {
    if (unshownReminders.length === 0) return;
    recordPOReminderTriggered(
      unshownReminders.map((r) => ({
        poId: r.po.id,
        poNumber: r.po.poNumber,
        allocationId: r.allocation.id,
        employeeId: r.allocation.employeeId,
        thresholdDays: r.thresholdDays,
        action: 'Triggered',
      })),
    );
    setReminderModalOpen(true);
  }, [unshownReminders, recordPOReminderTriggered]);

  const singlePOs = useMemo(
    () => state.purchaseOrders.filter((p) => p.poType === 'Single'),
    [state.purchaseOrders],
  );
  const groupPOs = useMemo(
    () => state.purchaseOrders.filter((p) => p.poType === 'Group'),
    [state.purchaseOrders],
  );

  const matchesFilters = (po: PurchaseOrder, alloc: POAllocation) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      alloc.employeeName.toLowerCase().includes(q) ||
      alloc.employeeId.toLowerCase().includes(q) ||
      po.poNumber.toLowerCase().includes(q) ||
      po.clientName.toLowerCase().includes(q) ||
      alloc.reportingManager.toLowerCase().includes(q) ||
      alloc.remarks.toLowerCase().includes(q);

    const matchesClient = clientFilter === 'All' || po.clientId === clientFilter;

    const remDays = getRemainingDays(alloc.poEndDate);
    let matchesStatus = true;
    if (statusFilter === 'Active') {
      matchesStatus = po.status === 'Active' && (Number.isNaN(remDays) || remDays >= 0);
    } else if (statusFilter === 'Expiring Soon') {
      matchesStatus = po.status === 'Active' && !Number.isNaN(remDays) && remDays >= 0 && remDays <= 30;
    } else if (statusFilter === 'Renewal In Progress') {
      matchesStatus = po.status === 'Renewal In Progress';
    } else if (statusFilter === 'Expired') {
      matchesStatus = po.status === 'Expired' || (!Number.isNaN(remDays) && remDays < 0);
    }

    return matchesSearch && matchesClient && matchesStatus;
  };

  // Single PO rows: 1 allocation per Single PO, sorted with reminder records at top
  const filteredSingleRows = useMemo(() => {
    const rows: { po: PurchaseOrder; alloc: POAllocation }[] = [];
    for (const po of singlePOs) {
      for (const alloc of po.allocations) {
        if (matchesFilters(po, alloc)) {
          rows.push({ po, alloc });
        }
      }
    }
    return rows.sort((a, b) => {
      const getRank = (item: { po: PurchaseOrder; alloc: POAllocation }) => {
        const d = getRemainingDays(item.alloc.poEndDate);
        if (item.po.status === 'Active' && !Number.isNaN(d) && d >= 0 && d <= 30) return d;
        if (item.po.status === 'Expired' || (!Number.isNaN(d) && d < 0)) return 31;
        if (item.po.status === 'Renewal In Progress') return 32;
        return 1000 + (Number.isNaN(d) ? 9999 : d);
      };
      return getRank(a) - getRank(b);
    });
  }, [singlePOs, search, clientFilter, statusFilter]);

  // Group POs with filtered allocations, sorted with reminder records at top
  const filteredGroupPOs = useMemo(() => {
    return groupPOs
      .map((po) => ({
        po,
        allocations: po.allocations.filter((alloc) => matchesFilters(po, alloc)),
      }))
      .filter((item) => item.allocations.length > 0)
      .sort((a, b) => {
        const getRank = (po: PurchaseOrder) => {
          const d = getRemainingDays(po.poEndDate);
          if (po.status === 'Active' && !Number.isNaN(d) && d >= 0 && d <= 30) return d;
          if (po.status === 'Expired' || (!Number.isNaN(d) && d < 0)) return 31;
          if (po.status === 'Renewal In Progress') return 32;
          return 1000 + (Number.isNaN(d) ? 9999 : d);
        };
        return getRank(a.po) - getRank(b.po);
      });
  }, [groupPOs, search, clientFilter, statusFilter]);

  const filteredAllPOs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.purchaseOrders
      .filter((po) => {
        const matchesSearch =
          !q ||
          (po.poId || '').toLowerCase().includes(q) ||
          po.poNumber.toLowerCase().includes(q) ||
          po.clientName.toLowerCase().includes(q) ||
          (po.project || '').toLowerCase().includes(q) ||
          po.allocations.some(
            (a) =>
              a.employeeName.toLowerCase().includes(q) ||
              a.employeeId.toLowerCase().includes(q),
          );
        const matchesClient = clientFilter === 'All' || po.clientId === clientFilter;
        const remDays = getRemainingDays(po.poEndDate);
        let matchesStatus = true;
        if (statusFilter === 'Active') {
          matchesStatus = po.status === 'Active' && (Number.isNaN(remDays) || remDays >= 0);
        } else if (statusFilter === 'Expiring Soon') {
          matchesStatus =
            po.status === 'Active' && !Number.isNaN(remDays) && remDays >= 0 && remDays <= 30;
        } else if (statusFilter === 'Renewal In Progress') {
          matchesStatus = po.status === 'Renewal In Progress';
        } else if (statusFilter === 'Expired') {
          matchesStatus = po.status === 'Expired' || (!Number.isNaN(remDays) && remDays < 0);
        }
        return matchesSearch && matchesClient && matchesStatus;
      })
      .sort((a, b) => {
        const getSortRank = (po: PurchaseOrder) => {
          const d = getRemainingDays(po.poEndDate);
          if (po.status === 'Active' && !Number.isNaN(d) && d >= 0 && d <= 30) {
            return d; // 0..30: most urgent expiry reminder first
          }
          if (po.status === 'Expired' || (!Number.isNaN(d) && d < 0)) {
            return 31;
          }
          if (po.status === 'Renewal In Progress') {
            return 32;
          }
          return 1000 + (Number.isNaN(d) ? 9999 : d);
        };
        return getSortRank(a) - getSortRank(b);
      });
  }, [state.purchaseOrders, search, clientFilter, statusFilter]);

  const totalItems =
    activeTab === 'All'
      ? filteredAllPOs.length
      : activeTab === 'Single'
        ? filteredSingleRows.length
        : filteredGroupPOs.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);

  const paginatedAllPOs = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAllPOs.slice(start, start + pageSize);
  }, [filteredAllPOs, safePage, pageSize]);

  const paginatedSingleRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredSingleRows.slice(start, start + pageSize);
  }, [filteredSingleRows, safePage, pageSize]);

  const paginatedGroupPOs = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredGroupPOs.slice(start, start + pageSize);
  }, [filteredGroupPOs, safePage, pageSize]);

  const openEmployee360 = (alloc: POAllocation) => {
    const emp =
      state.masterEmployees.find((e) => e.id === alloc.employeeRecordId) ||
      state.masterEmployees.find((e) => e.employeeId === alloc.employeeId) ||
      null;
    if (emp) {
      setProfileEmployee(emp);
    }
  };

  const handleExportCsv = () => {
    if (activeTab === 'All') {
      exportToCsv(
        'purchase_orders.csv',
        [
          { key: 'poId', label: 'PO ID', getValue: (r) => r.poId || '' },
          { key: 'clientName', label: 'Client', getValue: (r) => r.clientName },
          { key: 'poNumber', label: 'PO Number', getValue: (r) => r.poNumber },
          { key: 'poType', label: 'Type', getValue: (r) => `${r.poType} PO` },
          { key: 'project', label: 'Project', getValue: (r) => r.project || '' },
          { key: 'poStartDate', label: 'Start Date', getValue: (r) => r.poStartDate },
          { key: 'poEndDate', label: 'End Date', getValue: (r) => r.poEndDate },
          { key: 'amount', label: 'Amount', getValue: (r) => r.amount ?? 0 },
          { key: 'status', label: 'Status', getValue: (r) => r.status },
        ],
        filteredAllPOs,
      );
      return;
    }

    const rows =
      activeTab === 'Single'
        ? filteredSingleRows
        : filteredGroupPOs.flatMap(({ po, allocations }) =>
            allocations.map((alloc) => ({ po, alloc })),
          );

    exportToCsv(
      activeTab === 'Single' ? 'single_po_allocations.csv' : 'group_po_allocations.csv',
      [
        { key: 'poNumber', label: 'PO Number', getValue: (r) => r.po.poNumber },
        {
          key: 'clientName',
          label: 'Client Name',
          getValue: (r) => {
            const client = state.clients.find((c) => c.clientId === r.po.clientId);
            return client ? client.clientName : r.po.clientName;
          },
        },
        {
          key: 'projectName',
          label: 'Project Name',
          getValue: (r) => r.po.project?.trim() || 'Not Assigned',
        },
        { key: 'employeeName', label: 'Employee Name', getValue: (r) => r.alloc.employeeName },
        { key: 'employeeId', label: 'Employee ID', getValue: (r) => r.alloc.employeeId },
        { key: 'poStartDate', label: 'PO Start Date', getValue: (r) => r.alloc.poStartDate },
        { key: 'poEndDate', label: 'PO End Date', getValue: (r) => r.alloc.poEndDate },
        { key: 'billRate', label: 'Bill Rate', getValue: (r) => r.alloc.billRate },
        {
          key: 'reportingManager',
          label: 'Reporting Manager',
          getValue: (r) => r.alloc.reportingManager,
        },
        { key: 'remarks', label: 'Remarks', getValue: (r) => r.alloc.remarks },
        { key: 'status', label: 'PO Status', getValue: (r) => r.po.status },
      ],
      rows,
    );
  };

  const renderExpiryPill = (po: PurchaseOrder, endDate: string, alloc?: POAllocation) => {
    if (po.status === 'Renewal In Progress') {
      return null;
    }

    const days = getRemainingDays(endDate);
    let label: string | null = null;
    let badgeClass = '';
    let reminderTitle = '';
    let reminderDetail = '';

    if (!Number.isNaN(days) && days < 0) {
      label = 'Expired';
      badgeClass = 'border-red-200 bg-red-50 text-red-700';
      reminderTitle = 'PO Expired';
      reminderDetail = `${po.poNumber} (${po.clientName}) expired ${Math.abs(days)} day(s) ago on ${formatDate(endDate)}.`;
    } else if (!Number.isNaN(days) && days <= 7) {
      label = days === 0 ? 'Expires Today' : `${days}d left`;
      badgeClass = 'border-red-200 bg-red-50 text-red-700';
      reminderTitle = '7-Day PO Expiry Reminder';
      reminderDetail = `${po.poNumber} (${po.clientName}) expires in ${days} day(s) on ${formatDate(endDate)}.`;
    } else if (!Number.isNaN(days) && days <= 15) {
      label = `${days}d left`;
      badgeClass = 'border-amber-200 bg-amber-50 text-amber-700';
      reminderTitle = '15-Day PO Expiry Reminder';
      reminderDetail = `${po.poNumber} (${po.clientName}) expires in ${days} day(s) on ${formatDate(endDate)}.`;
    } else if (!Number.isNaN(days) && days <= 30) {
      label = `${days}d left`;
      badgeClass = 'border-blue-200 bg-blue-50 text-blue-700';
      reminderTitle = '30-Day PO Expiry Reminder';
      reminderDetail = `${po.poNumber} (${po.clientName}) expires in ${days} day(s) on ${formatDate(endDate)}.`;
    }

    if (!label) return null;

    const empNames = alloc
      ? `${alloc.employeeName} (${alloc.employeeId})`
      : po.allocations.map((a) => a.employeeName).join(', ');

    return (
      <span className="group/pill relative ml-1.5 inline-flex items-center">
        <span
          className={`inline-flex cursor-help items-center rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${badgeClass}`}
        >
          {label}
        </span>
        <span className="pointer-events-none invisible absolute left-0 top-full z-50 mt-1.5 w-64 rounded-md border border-neutral-200 bg-neutral-900 px-3 py-2 text-[11px] leading-relaxed text-white shadow-lg opacity-0 transition-opacity group-hover/pill:visible group-hover/pill:opacity-100 whitespace-normal">
          <span className="block font-semibold text-amber-300">{reminderTitle}</span>
          <span className="mt-0.5 block text-neutral-100">{reminderDetail}</span>
          {empNames && (
            <span className="mt-1 block text-neutral-300">
              Employee(s): {empNames}
            </span>
          )}
        </span>
      </span>
    );
  };

  const buildPOSummaryActions = (po: PurchaseOrder): ActionMenuItem[] => [
    {
      label: 'View PO',
      icon: <Eye className="w-3.5 h-3.5" />,
      onClick: () => setViewingPOId(po.id),
    },
    {
      label: 'Edit PO',
      icon: <Pencil className="w-3.5 h-3.5" />,
      onClick: () => {
        setEditingPO(po);
        setFormOpen(true);
      },
    },
    {
      label: 'Allocate Emp',
      icon: <UserPlus className="w-3.5 h-3.5" />,
      onClick: () => {
        if (po.poType === 'Group') {
          setEditingPO({
            ...po,
            allocations: [
              ...po.allocations,
              {
                id: `poa-new-${Date.now()}`,
                employeeRecordId: '',
                employeeId: '',
                employeeName: '',
                poStartDate: po.poStartDate,
                poEndDate: po.poEndDate,
                billRate: '',
                reportingManager: '',
                remarks: '',
              },
            ],
          });
        } else {
          setEditingPO(po);
        }
        setFormOpen(true);
      },
    },
    {
      label: 'Upload PO Document',
      icon: <Upload className="w-3.5 h-3.5" />,
      onClick: () => setUploadPOId(po.id),
    },
    {
      label: 'View History',
      icon: <History className="w-3.5 h-3.5" />,
      onClick: () => setHistoryPOId(po.id),
    },
  ];

  const buildAllocationActions = (po: PurchaseOrder, alloc: POAllocation): ActionMenuItem[] => [
    {
      label: 'View PO',
      icon: <Eye className="w-3.5 h-3.5" />,
      onClick: () => setViewingPOId(po.id),
    },
    {
      label: 'Edit PO',
      icon: <Pencil className="w-3.5 h-3.5" />,
      onClick: () => {
        setEditingPO(po);
        setFormOpen(true);
      },
    },
    {
      label: 'Allocate Emp',
      icon: <UserPlus className="w-3.5 h-3.5" />,
      onClick: () => {
        if (po.poType === 'Group') {
          setEditingPO({
            ...po,
            allocations: [
              ...po.allocations,
              {
                id: `poa-new-${Date.now()}`,
                employeeRecordId: '',
                employeeId: '',
                employeeName: '',
                poStartDate: po.poStartDate,
                poEndDate: po.poEndDate,
                billRate: '',
                reportingManager: '',
                remarks: '',
              },
            ],
          });
        } else {
          setEditingPO(po);
        }
        setFormOpen(true);
      },
    },
    {
      label: 'View Emp',
      icon: <User className="w-3.5 h-3.5" />,
      onClick: () => openEmployee360(alloc),
    },
    {
      label: 'Upload PO Document',
      icon: <Upload className="w-3.5 h-3.5" />,
      onClick: () => setUploadPOId(po.id),
    },
    {
      label: 'View History',
      icon: <History className="w-3.5 h-3.5" />,
      onClick: () => setHistoryPOId(po.id),
    },
  ];

  const renderEmployeeTableHeaders = (includeActions = true, includePOCols = true) => (
    <thead>
      <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
        {includePOCols && (
          <>
            <th className="sticky left-0 z-20 w-[150px] min-w-[150px] bg-neutral-50 px-3 py-2.5 whitespace-nowrap">
              PO Number
            </th>
            <th className="sticky left-[150px] z-20 w-[150px] min-w-[150px] bg-neutral-50 px-3 py-2.5 whitespace-nowrap border-r border-neutral-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
              Client Name
            </th>
            <th className="w-[180px] px-3 py-2.5 whitespace-nowrap">Project Name</th>
          </>
        )}
        <th className="w-[125px] px-3 py-2.5 whitespace-nowrap">Employee ID</th>
        <th className="w-[175px] px-3 py-2.5 whitespace-nowrap">Employee Name</th>
        <th className="w-[115px] px-3 py-2.5 whitespace-nowrap">PO Start Date</th>
        <th className="w-[170px] px-3 py-2.5 whitespace-nowrap">PO End Date</th>
        <th className="w-[140px] px-3 py-2.5 whitespace-nowrap">Bill Rate</th>
        <th className="w-[145px] px-3 py-2.5 whitespace-nowrap">Reporting Manager</th>
        <th className="min-w-[200px] px-3 py-2.5 whitespace-nowrap">Remarks</th>
        {includeActions && (
          <th className="sticky right-0 z-20 w-16 bg-neutral-50 px-3 py-2.5 text-right border-l border-neutral-200 shadow-[-2px_0_4px_-2px_rgba(0,0,0,0.06)]">
            Actions
          </th>
        )}
      </tr>
    </thead>
  );

  const renderAllocationRow = (
    po: PurchaseOrder,
    alloc: POAllocation,
    showPoMeta: boolean,
    includeActions = true,
    includePOCols = true,
  ) => {
    const linkedClient = state.clients.find((c) => c.clientId === po.clientId);
    const resolvedClientName = linkedClient ? linkedClient.clientName : po.clientName;
    const resolvedProjectName = po.project?.trim() || 'Not Assigned';

    return (
      <tr key={alloc.id} className="group hover:bg-neutral-50 align-middle">
        {includePOCols && (
          <>
            <td className="sticky left-0 z-10 w-[150px] min-w-[150px] bg-white group-hover:bg-neutral-50 px-3 py-2.5 font-medium whitespace-nowrap">
              <button
                type="button"
                onClick={() => setViewingPOId(po.id)}
                className="text-neutral-900 hover:text-blue-700 hover:underline text-left"
              >
                {po.poNumber}
              </button>
            </td>
            <td className="sticky left-[150px] z-10 w-[150px] min-w-[150px] bg-white group-hover:bg-neutral-50 px-3 py-2.5 whitespace-nowrap border-r border-neutral-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
              <button
                type="button"
                onClick={() => {
                  navigate(`/clients/${linkedClient ? linkedClient.id : po.clientId}`);
                }}
                className="font-medium text-blue-700 hover:text-blue-900 hover:underline text-left"
              >
                {resolvedClientName}
              </button>
            </td>
            <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
              {resolvedProjectName}
            </td>
          </>
        )}
        <td className="px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
          {alloc.employeeId}
        </td>
        <td className="px-3 py-2.5 whitespace-nowrap">
          <button
            type="button"
            onClick={() => openEmployee360(alloc)}
            className="font-medium text-blue-700 hover:text-blue-900 hover:underline text-left"
          >
            {alloc.employeeName}
          </button>
          {showPoMeta && (
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-neutral-500">
              <button
                type="button"
                onClick={() => setViewingPOId(po.id)}
                className="hover:text-neutral-900 hover:underline"
              >
                {po.poNumber}
              </button>
              <span>·</span>
              <span>{resolvedClientName}</span>
            </div>
          )}
        </td>
        <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
          {formatDate(alloc.poStartDate)}
        </td>
        <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
          {formatDate(alloc.poEndDate)}
          {renderExpiryPill(po, alloc.poEndDate, alloc)}
        </td>
        <td className="px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
          {alloc.billRate}
        </td>
        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
          {alloc.reportingManager || '—'}
        </td>
        <td className="px-3 py-2.5 text-neutral-600 align-middle">
          <div className="max-w-[280px] whitespace-normal break-words leading-snug">
            {alloc.remarks || '—'}
          </div>
        </td>
        {includeActions && (
          <td className="sticky right-0 z-10 w-16 bg-white group-hover:bg-neutral-50 px-3 py-2.5 text-right whitespace-nowrap border-l border-neutral-200 shadow-[-2px_0_4px_-2px_rgba(0,0,0,0.06)]">
            <ActionMenu items={buildAllocationActions(po, alloc)} />
          </td>
        )}
      </tr>
    );
  };

  if (formOpen) {
    return (
      <POFormDrawer
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingPO(null);
        }}
        poIdPreview={nextPOIdPreview}
        poNumberPreview={nextPONumberPreview}
        defaultPoType={activeTab === 'Group' ? 'Group' : 'Single'}
        editingPO={editingPO}
        onSave={(form) => {
          if (editingPO) {
            return updatePurchaseOrder(editingPO.id, form);
          }
          return addPurchaseOrder(form);
        }}
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-neutral-950 tracking-tight">
            Purchase Orders (PO)
          </h1>
          <p className="text-xs text-neutral-500">
            Manage Single PO and Group PO employee allocations and expiry reminders.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {dueReminders.length > 0 && (
            <button
              type="button"
              onClick={() => setReminderModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
            >
              <Bell className="w-3.5 h-3.5" />
              Expiry Reminders ({dueReminders.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditingPO(null);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Plus className="w-3.5 h-3.5" />
            Add PO
          </button>
        </div>
      </div>

      {/* Top Selectable Options: All POs | Single PO | Group PO */}
      <div
        role="tablist"
        aria-label="PO Type"
        className="inline-flex rounded-md border border-neutral-200 bg-white p-1 gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'All'}
          onClick={() => {
            setActiveTab('All');
            setPage(1);
          }}
          className={`inline-flex items-center gap-1.5 rounded px-3.5 py-1.5 text-xs font-medium transition-colors ${
            activeTab === 'All'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-neutral-700 hover:bg-neutral-100'
          }`}
        >
          All POs
          <span
            className={`ml-0.5 rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
              activeTab === 'All'
                ? 'bg-blue-500 text-white'
                : 'bg-neutral-100 text-neutral-600'
            }`}
          >
            {state.purchaseOrders.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'Single'}
          onClick={() => {
            setActiveTab('Single');
            setPage(1);
          }}
          className={`inline-flex items-center gap-1.5 rounded px-3.5 py-1.5 text-xs font-medium transition-colors ${
            activeTab === 'Single'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-neutral-700 hover:bg-neutral-100'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          Single PO
          <span
            className={`ml-0.5 rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
              activeTab === 'Single'
                ? 'bg-blue-500 text-white'
                : 'bg-neutral-100 text-neutral-600'
            }`}
          >
            {singlePOs.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'Group'}
          onClick={() => {
            setActiveTab('Group');
            setPage(1);
          }}
          className={`inline-flex items-center gap-1.5 rounded px-3.5 py-1.5 text-xs font-medium transition-colors ${
            activeTab === 'Group'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-neutral-700 hover:bg-neutral-100'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          Group PO
          <span
            className={`ml-0.5 rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
              activeTab === 'Group'
                ? 'bg-blue-500 text-white'
                : 'bg-neutral-100 text-neutral-600'
            }`}
          >
            {groupPOs.length}
          </span>
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search employee, ID, PO #, client..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <select
            value={clientFilter}
            onChange={(e) => {
              setClientFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by client"
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="All">All Clients</option>
            {state.clients.map((c) => (
              <option key={c.id} value={c.clientId}>
                {c.clientName}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as ExpiryFilter);
              setPage(1);
            }}
            aria-label="Filter by PO status"
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Expiring Soon">Expiring Soon (≤ 30 days)</option>
            <option value="Renewal In Progress">Renewal In Progress</option>
            <option value="Expired">Expired</option>
          </select>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-slate-500" />
          Export CSV
        </button>
      </div>

      {/* Content Area: All POs Summary | Single PO Table | Group PO Tables */}
      {activeTab === 'All' ? (
        <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                  <th className="sticky left-0 z-20 w-[145px] min-w-[145px] bg-neutral-50 px-3 py-2.5 whitespace-nowrap">
                    PO ID
                  </th>
                  <th className="sticky left-[145px] z-20 min-w-[140px] bg-neutral-50 px-3 py-2.5 whitespace-nowrap border-r border-neutral-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                    Client
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap">PO Number</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Type</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Project</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Start/End Date</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Amount</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                  <th className="sticky right-0 z-20 w-16 bg-neutral-50 px-3 py-2.5 text-right border-l border-neutral-200 shadow-[-2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 text-xs">
                {paginatedAllPOs.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-3 py-10 text-center text-neutral-500">
                      No Purchase Orders found matching your criteria.
                    </td>
                  </tr>
                ) : (
                  paginatedAllPOs.map((po) => (
                    <tr key={po.id} className="group hover:bg-neutral-50 align-middle">
                      <td className="sticky left-0 z-10 w-[145px] min-w-[145px] bg-white group-hover:bg-neutral-50 px-3 py-2.5 font-medium whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setViewingPOId(po.id)}
                          className="text-blue-700 hover:text-blue-900 hover:underline"
                        >
                          {po.poId || po.poNumber}
                        </button>
                      </td>
                      <td className="sticky left-[145px] z-10 min-w-[140px] bg-white group-hover:bg-neutral-50 px-3 py-2.5 font-medium whitespace-nowrap border-r border-neutral-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                        <button
                          type="button"
                          onClick={() => {
                            const matched = state.clients.find(
                              (c) =>
                                c.clientId === po.clientId ||
                                c.clientName.toLowerCase() === po.clientName.toLowerCase(),
                            );
                            navigate(`/clients/${matched ? matched.id : po.clientId}`);
                          }}
                          className="text-blue-700 hover:text-blue-900 hover:underline text-left"
                        >
                          {po.clientName}
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                        {po.poNumber}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            po.poType === 'Group'
                              ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                              : 'border-neutral-200 bg-neutral-100 text-neutral-700'
                          }`}
                        >
                          {po.poType} PO
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                        {po.project || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-neutral-700 whitespace-nowrap">
                        {formatDate(po.poStartDate)} – {formatDate(po.poEndDate)}
                        {renderExpiryPill(po, po.poEndDate)}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                        {po.amount ? formatINR(po.amount) : '—'}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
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
                      <td className="sticky right-0 z-10 w-16 bg-white group-hover:bg-neutral-50 px-3 py-2.5 text-right whitespace-nowrap border-l border-neutral-200 shadow-[-2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                        <ActionMenu items={buildPOSummaryActions(po)} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={safePage}
            pageSize={pageSize}
            totalItems={totalItems}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>
      ) : activeTab === 'Single' ? (
        <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              {renderEmployeeTableHeaders(true, true)}
              <tbody className="divide-y divide-neutral-200 text-xs">
                {paginatedSingleRows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-3 py-10 text-center text-neutral-500">
                      No Single PO employee allocations found matching your criteria.
                    </td>
                  </tr>
                ) : (
                  paginatedSingleRows.map(({ po, alloc }) =>
                    renderAllocationRow(po, alloc, false, true, true),
                  )
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={safePage}
            pageSize={pageSize}
            totalItems={totalItems}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>
      ) : (
        <div className="space-y-4">
          {paginatedGroupPOs.length === 0 ? (
            <div className="rounded-md border border-neutral-200 bg-white px-4 py-10 text-center text-xs text-neutral-500">
              No Group PO records found matching your criteria.
            </div>
          ) : (
            paginatedGroupPOs.map(({ po, allocations }) => (
              <div
                key={po.id}
                className="overflow-hidden rounded-md border border-neutral-200 bg-white"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 bg-neutral-50 px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-neutral-950">{po.poNumber}</span>
                    <span className="text-neutral-400">·</span>
                    <span className="font-medium text-neutral-800">{po.clientName}</span>
                    <span className="text-neutral-400">·</span>
                    <span className="text-neutral-600">
                      {allocations.length} Employee{allocations.length === 1 ? '' : 's'}
                    </span>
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
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setViewingPOId(po.id)}
                      className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-800 hover:bg-neutral-100"
                    >
                      <Eye className="w-3 h-3" />
                      View PO
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPO(po);
                        setFormOpen(true);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-800 hover:bg-neutral-100"
                    >
                      <Pencil className="w-3 h-3" />
                      Edit
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    {renderEmployeeTableHeaders(true, true)}
                    <tbody className="divide-y divide-neutral-200 text-xs">
                      {allocations.map((alloc) => renderAllocationRow(po, alloc, false, true, true))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}

          <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
            <Pagination
              currentPage={safePage}
              pageSize={pageSize}
              totalItems={totalItems}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          </div>
        </div>
      )}

      {/* View PO Details Centered Modal */}
      {viewingPO && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setViewingPOId(null)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${viewingPO.poNumber} (${viewingPO.poType} PO)`}
            className="relative z-10 flex max-h-[88vh] w-full max-w-4xl flex-col rounded-md border border-neutral-200 bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-3.5">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-neutral-950 truncate">
                  {viewingPO.poNumber} ({viewingPO.poType} PO)
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5 truncate">
                  {viewingPO.clientName} ({viewingPO.clientId})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingPOId(null)}
                aria-label="Close modal"
                className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-xs">
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded border border-neutral-200 p-3">
                  <dt className="text-[11px] text-neutral-500">PO ID</dt>
                  <dd className="mt-0.5 font-semibold text-neutral-950">
                    {viewingPO.poId || viewingPO.poNumber}
                  </dd>
                </div>
                <div className="rounded border border-neutral-200 p-3">
                  <dt className="text-[11px] text-neutral-500">PO Number</dt>
                  <dd className="mt-0.5 font-semibold text-neutral-950">{viewingPO.poNumber}</dd>
                </div>
                <div className="rounded border border-neutral-200 p-3">
                  <dt className="text-[11px] text-neutral-500">PO Type</dt>
                  <dd className="mt-0.5 font-medium text-neutral-950">{viewingPO.poType} PO</dd>
                </div>
                <div className="rounded border border-neutral-200 p-3">
                  <dt className="text-[11px] text-neutral-500">Status</dt>
                  <dd className="mt-0.5 font-medium text-neutral-950">{viewingPO.status}</dd>
                </div>
                <div className="rounded border border-neutral-200 p-3">
                  <dt className="text-[11px] text-neutral-500">Project</dt>
                  <dd className="mt-0.5 font-medium text-neutral-950">
                    {viewingPO.project || '—'}
                  </dd>
                </div>
                <div className="rounded border border-neutral-200 p-3">
                  <dt className="text-[11px] text-neutral-500">Amount</dt>
                  <dd className="mt-0.5 font-medium text-neutral-950">
                    {viewingPO.amount ? formatINR(viewingPO.amount) : '—'}
                  </dd>
                </div>
                <div className="rounded border border-neutral-200 p-3">
                  <dt className="text-[11px] text-neutral-500">PO Start Date</dt>
                  <dd className="mt-0.5 font-medium text-neutral-950">
                    {formatDate(viewingPO.poStartDate)}
                  </dd>
                </div>
                <div className="rounded border border-neutral-200 p-3">
                  <dt className="text-[11px] text-neutral-500">PO End Date</dt>
                  <dd className="mt-0.5 font-medium text-neutral-950">
                    {formatDate(viewingPO.poEndDate)}
                  </dd>
                </div>
              </dl>

              <div>
                <h3 className="text-xs font-semibold text-neutral-900 mb-2">
                  Allocated Employees ({viewingPO.allocations.length})
                </h3>
                <div className="overflow-x-auto rounded border border-neutral-200">
                  <table className="w-full border-collapse text-left">
                    {renderEmployeeTableHeaders(false, false)}
                    <tbody className="divide-y divide-neutral-200 text-xs">
                      {viewingPO.allocations.map((alloc) =>
                        renderAllocationRow(viewingPO, alloc, false, false, false),
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-neutral-200 bg-neutral-50 px-5 py-3 rounded-b-md">
              <button
                type="button"
                onClick={() => setViewingPOId(null)}
                className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
              >
                Close
              </button>
              {viewingPO.status !== 'Renewal In Progress' && (
                <button
                  type="button"
                  onClick={() => markPORenewalInProgress(viewingPO.id)}
                  className="inline-flex items-center gap-1.5 rounded border border-blue-300 bg-blue-50 px-3.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Mark Renewal In Progress
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const target = viewingPO;
                  setViewingPOId(null);
                  setEditingPO(target);
                  setFormOpen(true);
                }}
                className="rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                Edit PO
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload PO Document Centered Modal */}
      {uploadPO && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setUploadPOId(null)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`PO Documents — ${uploadPO.poNumber}`}
            className="relative z-10 flex max-h-[85vh] w-full max-w-lg flex-col rounded-md border border-neutral-200 bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-3.5">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-neutral-950 truncate">
                  PO Documents — {uploadPO.poNumber}
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5 truncate">
                  {uploadPO.clientName} · {uploadPO.poType} PO
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploadPOId(null)}
                aria-label="Close modal"
                className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-xs">
              <div className="rounded border border-dashed border-neutral-300 bg-neutral-50 p-4 text-center space-y-2">
                <Upload className="w-5 h-5 text-blue-600 mx-auto" />
                <div className="font-medium text-neutral-900">
                  Upload signed PO or SOW document
                </div>
                <p className="text-[11px] text-neutral-500">
                  PDF, DOCX, XLSX, or image files supported.
                </p>
                <input
                  ref={poFileInputRef}
                  type="file"
                  className="hidden"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file || !uploadPO) return;
                    try {
                      const fileId = `po-doc-${uploadPO.id}-${Date.now()}`;
                      const stored = await saveFileToStore(fileId, file);
                      uploadPODocument(uploadPO.id, stored);
                    } catch {
                      pushToast('error', 'Upload Failed', 'Unable to store PO document.');
                    } finally {
                      e.target.value = '';
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => poFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Choose File
                </button>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-neutral-900 mb-2">
                  Uploaded Documents ({uploadPO.documents?.length ?? 0})
                </h4>
                {!uploadPO.documents || uploadPO.documents.length === 0 ? (
                  <p className="text-neutral-500">No PO documents uploaded yet.</p>
                ) : (
                  <div className="divide-y divide-neutral-200 rounded border border-neutral-200">
                    {uploadPO.documents.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-2 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-neutral-900 truncate">{doc.name}</div>
                          <div className="text-[11px] text-neutral-500">
                            {formatDateTime(doc.uploadedAt)}
                          </div>
                        </div>
                        {doc.fileId && (
                          <button
                            type="button"
                            onClick={async () => {
                              const record = await getFileFromStore(doc.fileId!);
                              if (!record) {
                                pushToast('error', 'File Not Found', 'Document binary not found.');
                                return;
                              }
                              const url = URL.createObjectURL(record.blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = doc.name;
                              a.click();
                              URL.revokeObjectURL(url);
                            }}
                            className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2 py-1 text-[11px] font-medium text-neutral-800 hover:bg-neutral-50 shrink-0"
                          >
                            <Download className="w-3 h-3" />
                            Download
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-neutral-200 bg-neutral-50 px-5 py-3 rounded-b-md">
              <button
                type="button"
                onClick={() => setUploadPOId(null)}
                className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PO Activity History Centered Modal */}
      {historyPO && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setHistoryPOId(null)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`History — ${historyPO.poNumber}`}
            className="relative z-10 flex max-h-[85vh] w-full max-w-lg flex-col rounded-md border border-neutral-200 bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-3.5">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-neutral-950 truncate">
                  History — {historyPO.poNumber}
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5 truncate">
                  {historyPO.clientName} · {historyPO.poType} PO
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryPOId(null)}
                aria-label="Close modal"
                className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {resolvedPOHistory.length === 0 ? (
                <p className="text-xs text-neutral-500">No activity recorded yet.</p>
              ) : (
                <ol className="relative border-l border-neutral-200 ml-2.5 space-y-4">
                  {[...resolvedPOHistory]
                    .sort(
                      (a, b) =>
                        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
                    )
                    .map((entry) => (
                      <li key={entry.id} className="pl-4">
                        <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-blue-600" />
                        <div className="text-xs font-semibold text-neutral-950">
                          {entry.action}
                        </div>
                        {entry.description && (
                          <p className="text-xs text-neutral-600 mt-0.5">{entry.description}</p>
                        )}
                        <div className="mt-1 flex items-center gap-1 text-[11px] text-neutral-500">
                          <Clock className="w-3 h-3" />
                          <span>{formatDateTime(entry.timestamp)}</span>
                        </div>
                      </li>
                    ))}
                </ol>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-neutral-200 bg-neutral-50 px-5 py-3 rounded-b-md">
              <button
                type="button"
                onClick={() => setHistoryPOId(null)}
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

      {/* Automatic PO Expiry Reminder Popup */}
      <POExpiryReminderModal
        open={reminderModalOpen}
        reminders={dueReminders}
        onClose={() => setReminderModalOpen(false)}
        onViewPO={(po) => {
          setReminderModalOpen(false);
          setActiveTab(po.poType);
          setViewingPOId(po.id);
        }}
        onMarkRenewalInProgress={(reminder) => {
          markPORenewalInProgress(
            reminder.po.id,
            reminder.allocation.id,
            reminder.thresholdDays,
          );
        }}
        onDismiss={(reminder) => {
          dismissPOReminder(
            reminder.po.id,
            reminder.allocation.id,
            reminder.thresholdDays,
          );
        }}
      />
    </div>
  );
};
