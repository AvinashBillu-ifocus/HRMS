import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  Cake,
  Download,
  Eye,
  FileText,
  FolderOpen,
  History,
  LogOut,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import type {
  ActivityHistoryEntry,
  EmployeeChangeRequest,
  EmployeeDocument,
  MasterEmployee,
} from '../types/hrms';
import {
  formatDate,
  formatDateTime,
  formatINR,
  getFullName,
  isBirthdayTomorrow,
} from '../utils/formatters';
import { exportToCsv } from '../utils/csvExport';
import { ColumnSelector, type ColumnOption } from '../components/ui/ColumnSelector';
import { Pagination } from '../components/ui/Pagination';
import { ActionMenu } from '../components/ui/ActionMenu';
import { Drawer } from '../components/ui/Drawer';
import { EmployeeMasterDetailView } from '../components/employees/EmployeeMasterDetailView';
import { AlertButton } from '../components/ui/AlertButton';
import { AddEmployeeDialog } from '../components/employees/AddEmployeeDialog';
import { HistoryDrawer } from '../components/ui/HistoryDrawer';
import { generateOfferLetterPdf } from '../services/pdfService';

const COLUMNS: ColumnOption[] = [
  { key: 'employeeId', label: 'Emp ID', required: true },
  { key: 'name', label: 'Emp Name', required: true },
  { key: 'employmentStatus', label: 'Status', required: true },
  { key: 'clientName', label: 'Client / Cost Center', required: true },
  { key: 'designation', label: 'Job Title', required: true },
  { key: 'department', label: 'Division', required: true },
  { key: 'dateOfJoining', label: 'DOJ', required: true },
  { key: 'email', label: 'Email', required: true },
  { key: 'phone', label: 'Mobile Number', required: true },
  { key: 'poStartDate', label: 'PO Start Date', required: true },
  { key: 'poEndDate', label: 'PO End Date', required: true },
  { key: 'billable', label: 'Billable', required: true },
  { key: 'workLocation', label: 'Place', required: true },
  { key: 'poNumber', label: 'PO Number' },
  { key: 'reportingManager', label: 'Reporting Manager' },
  { key: 'annualCtc', label: 'Annual CTC' },
  { key: 'monthlyGross', label: 'Monthly Gross' },
  { key: 'gender', label: 'Gender' },
  { key: 'dateOfBirth', label: 'DOB' },
  { key: 'fatherName', label: 'Father Name' },
  { key: 'panNumber', label: 'PAN Number' },
  { key: 'bankName', label: 'Bank Name' },
  { key: 'city', label: 'City' },
  { key: 'state', label: 'State' },
  { key: 'employmentType', label: 'Employment Type' },
  { key: 'actions', label: 'Actions', required: true },
];

const NON_BILLABLE_CLIENTS = new Set([
  'Business Manager',
  'Corporate Office',
  'Management',
  'Recruitment',
  'Sales & Marketing',
  'TestServ',
  'QwikHire',
]);

const getBillableLabel = (emp: MasterEmployee): 'Yes' | 'No' =>
  emp.department === 'Staffing' ||
  (Boolean(emp.clientName) && !NON_BILLABLE_CLIENTS.has(emp.clientName!))
    ? 'Yes'
    : 'No';

interface EmployeeFilterValues {
  status: string;
  gender: string;
  actions: 'All' | 'Resignations' | 'Change Requests' | 'Birthdays';
  client: string;
  billable: string;
  ctcMin: string;
  ctcMax: string;
  division: string;
  location: string;
  designation: string;
  reportingManager: string;
  joinedFrom: string;
  joinedTo: string;
}

const DEFAULT_FILTERS: EmployeeFilterValues = {
  status: 'All',
  gender: 'All',
  actions: 'All',
  client: 'All',
  billable: 'All',
  ctcMin: '',
  ctcMax: '',
  division: 'All',
  location: 'All',
  designation: 'All',
  reportingManager: 'All',
  joinedFrom: '',
  joinedTo: '',
};

export const MasterEmployeePage: React.FC = () => {
  const {
    state,
    reviewChangeRequest,
    getPendingChangeRequestForEmployee,
    updateMasterEmployee,
    uploadMasterEmployeeDocument,
    sendEmployeeReminder,
    pushToast,
  } = useHRMS();

  const [addingEmployee, setAddingEmployee] = useState(false);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<EmployeeFilterValues>(DEFAULT_FILTERS);
  const [draftFilters, setDraftFilters] = useState<EmployeeFilterValues>(DEFAULT_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterSearch, setFilterSearch] = useState('');
  const filtersRef = useRef<HTMLDivElement>(null);
  const [visibleColumns, setVisibleColumns] = useState<string[]>(
    COLUMNS.filter((c) => c.required).map((c) => c.key),
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    if (!filtersOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (filtersRef.current && !filtersRef.current.contains(e.target as Node)) {
        setFiltersOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [filtersOpen]);

  const navigate = useNavigate();
  const leaveProfileId = useLocation().state?.leaveProfileId as string | undefined;
  const [selectedProfileId, setProfileEmployeeId] = useState<string | null>(null);
  const profileEmployeeId = selectedProfileId ?? leaveProfileId;
  const [birthdayEmployee, setBirthdayEmployee] = useState<MasterEmployee | null>(null);
  const [activeChangeRequest, setActiveChangeRequest] = useState<EmployeeChangeRequest | null>(null);
  const [resignationEmployee, setResignationEmployee] = useState<MasterEmployee | null>(null);

  // Actions Menu drawers state
  const [editEmployeeId, setEditEmployeeId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    designation: '',
    department: '',
    workLocation: '',
    reportingManager: '',
    annualCtc: '',
  });
  const [docsEmployeeId, setDocsEmployeeId] = useState<string | null>(null);
  const [docPreviewTitle, setDocPreviewTitle] = useState<string | null>(null);
  const [docPreviewText, setDocPreviewText] = useState('');
  const [reminderEmployeeId, setReminderEmployeeId] = useState<string | null>(null);
  const [reminderSubject, setReminderSubject] = useState('');
  const [reminderBody, setReminderBody] = useState('');
  const [historyEmployeeId, setHistoryEmployeeId] = useState<string | null>(null);
  const docFileInputRef = useRef<HTMLInputElement>(null);

  const editEmployee = useMemo(
    () => state.masterEmployees.find((e) => e.id === editEmployeeId) ?? null,
    [state.masterEmployees, editEmployeeId],
  );
  const docsEmployee = useMemo(
    () => state.masterEmployees.find((e) => e.id === docsEmployeeId) ?? null,
    [state.masterEmployees, docsEmployeeId],
  );
  const reminderEmployee = useMemo(
    () => state.masterEmployees.find((e) => e.id === reminderEmployeeId) ?? null,
    [state.masterEmployees, reminderEmployeeId],
  );
  const historyEmployee = useMemo(
    () => state.masterEmployees.find((e) => e.id === historyEmployeeId) ?? null,
    [state.masterEmployees, historyEmployeeId],
  );

  const resolvedEmployeeHistory = useMemo((): ActivityHistoryEntry[] => {
    if (!historyEmployee) return [];
    const base: ActivityHistoryEntry[] = [...(historyEmployee.history || [])];
    const hasAction = (keyword: string) =>
      base.some((entry) => entry.action.toLowerCase().includes(keyword.toLowerCase()));

    const pushUnique = (entry: ActivityHistoryEntry) => {
      const duplicate = base.some(
        (existing) =>
          existing.action.toLowerCase() === entry.action.toLowerCase() &&
          (existing.description || '').toLowerCase() === (entry.description || '').toLowerCase(),
      );
      if (!duplicate) base.push(entry);
    };

    // Backfill from simulated email logs (offer, reminders, document requests, employment letter)
    const emailTypeLabel: Record<string, string> = {
      offer: 'Offer letter sent',
      reminder: 'Offer reminder email sent',
      documents_request: 'Document request email sent',
      employment_letter: 'Employment letter sent',
      joining_reminder: 'Joining reminder sent',
      employee_reminder: 'Reminder sent',
    };

    state.emailLogs
      .filter(
        (log) =>
          (historyEmployee.candidateId && log.candidateId === historyEmployee.candidateId) ||
          log.candidateId === historyEmployee.employeeId ||
          log.to.toLowerCase() === historyEmployee.email.toLowerCase(),
      )
      .forEach((log) => {
        const label = emailTypeLabel[log.type] || 'Email sent';
        const alreadyLogged = base.some(
          (entry) =>
            entry.action.toLowerCase().includes(label.toLowerCase()) &&
            Math.abs(new Date(entry.timestamp).getTime() - new Date(log.sentAt).getTime()) < 60000,
        );
        if (!alreadyLogged) {
          pushUnique({
            id: `log-hist-${log.id}`,
            action: label,
            description: `${log.subject} (to ${log.to})`,
            timestamp: log.sentAt,
          });
        }
      });

    // Backfill from stored documents & letters
    const onboardingDocs: EmployeeDocument[] = [];
    historyEmployee.documents.forEach((doc) => {
      const lowerType = doc.type.toLowerCase();
      if (lowerType.includes('offer') && !hasAction('offer letter generated')) {
        pushUnique({
          id: `doc-hist-${doc.id}`,
          action: 'Offer letter generated',
          description: doc.name,
          timestamp: doc.uploadedAt,
        });
      } else if (lowerType.includes('employment') && !hasAction('employment letter generated')) {
        pushUnique({
          id: `doc-hist-${doc.id}`,
          action: 'Employment letter generated',
          description: doc.name,
          timestamp: doc.uploadedAt,
        });
      } else if (lowerType.includes('appointment') && !hasAction('appointment letter')) {
        pushUnique({
          id: `doc-hist-${doc.id}`,
          action: 'Appointment letter issued',
          description: doc.name,
          timestamp: doc.uploadedAt,
        });
      } else if (lowerType.includes('resignation') && !hasAction('resignation mail')) {
        pushUnique({
          id: `doc-hist-${doc.id}`,
          action: 'Resignation mail received',
          description: doc.name,
          timestamp: doc.uploadedAt,
        });
      } else if (lowerType.includes('onboarding')) {
        onboardingDocs.push(doc);
      } else if (lowerType.includes('employee document') && !hasAction('document uploaded')) {
        pushUnique({
          id: `doc-hist-${doc.id}`,
          action: 'Document uploaded',
          description: doc.name,
          timestamp: doc.uploadedAt,
        });
      }
    });

    if (onboardingDocs.length > 0 && !hasAction('documents received')) {
      pushUnique({
        id: `doc-onboard-${historyEmployee.id}`,
        action: 'Documents received',
        description: `${onboardingDocs.length} onboarding document(s) verified: ${onboardingDocs.map((d) => d.name).join(', ')}`,
        timestamp: onboardingDocs[0].uploadedAt,
      });
    }

    // Backfill change requests
    state.changeRequests
      .filter((r) => r.employeeId === historyEmployee.employeeId)
      .forEach((r) => {
        pushUnique({
          id: `cr-hist-${r.id}`,
          action: `Change request submitted (${r.status})`,
          description: r.reason,
          timestamp: r.requestedAt,
        });
        if (r.reviewedAt && r.status !== 'Pending') {
          pushUnique({
            id: `cr-rev-${r.id}`,
            action: `Change request ${r.status.toLowerCase()}`,
            description: r.reason,
            timestamp: r.reviewedAt,
          });
        }
      });

    // Backfill resignation details
    if (historyEmployee.resignation && !hasAction('resignation submitted')) {
      pushUnique({
        id: `res-hist-${historyEmployee.resignation.id}`,
        action: 'Resignation submitted',
        description: `Last working day: ${formatDate(historyEmployee.resignation.lastWorkingDay)} · Notice: ${historyEmployee.resignation.noticePeriodDays} days (${historyEmployee.resignation.status})`,
        timestamp: historyEmployee.resignation.resignedOn,
      });
    }

    // Backfill joining confirmation
    if (!hasAction('joining confirmed')) {
      pushUnique({
        id: `join-hist-${historyEmployee.id}`,
        action: 'Joining confirmed',
        description: `Employee ID ${historyEmployee.employeeId} created (DOJ: ${formatDate(historyEmployee.dateOfJoining)}).`,
        timestamp: historyEmployee.dateOfJoining || historyEmployee.createdAt,
      });
    }

    return base;
  }, [historyEmployee, state.emailLogs, state.changeRequests]);

  const openEditEmployee = (emp: MasterEmployee) => {
    setEditForm({
      firstName: emp.firstName,
      lastName: emp.lastName,
      email: emp.email,
      phone: emp.phone,
      designation: emp.designation,
      department: emp.department,
      workLocation: emp.workLocation,
      reportingManager: emp.reportingManager,
      annualCtc: String(emp.annualCtc),
    });
    setEditEmployeeId(emp.id);
  };

  const openEmployeeReminder = (emp: MasterEmployee) => {
    const hasPendingBankOrPan =
      emp.bankName === 'Pending Verification' || emp.panNumber === 'Pending';
    setReminderSubject(
      hasPendingBankOrPan
        ? 'Reminder – Pending Employee KYC & Bank Details'
        : 'Reminder – Employee Document Update',
    );
    setReminderBody(
      hasPendingBankOrPan
        ? `Dear ${getFullName(emp)},\n\nKindly submit your pending bank account details and PAN verification documents so we can complete your employee record.\n\nRegards,\nHR Team\niFocus Systec`
        : `Dear ${getFullName(emp)},\n\nThis is a reminder regarding pending employee documents or profile actions in your iFocus Systec record.\n\nPlease reach out to HR once completed.\n\nRegards,\nHR Team\niFocus Systec`,
    );
    setReminderEmployeeId(emp.id);
  };

  const downloadEmployeeDoc = (emp: MasterEmployee, doc: EmployeeDocument) => {
    if (doc.offerDocument) {
      generateOfferLetterPdf(
        {
          id: emp.id,
          candidateId: emp.candidateId || emp.employeeId,
          salutation: emp.salutation,
          firstName: emp.firstName,
          lastName: emp.lastName,
          fatherName: emp.fatherName,
          email: emp.email,
          phone: emp.phone,
          addressLine1: emp.addressLine1,
          addressLine2: emp.addressLine2,
          city: emp.city,
          state: emp.state,
          pinCode: emp.pinCode,
          designation: emp.designation,
          annualCtc: emp.annualCtc,
          annualCtcWords: emp.annualCtcWords,
          dateOfJoining: emp.dateOfJoining,
          offerLetterDate: doc.uploadedAt.split('T')[0],
          offerNumber: doc.offerDocument.offerNumber,
          status: 'Accepted',
          generatedOffer: doc.offerDocument,
          createdAt: emp.createdAt,
          updatedAt: emp.updatedAt,
        },
        true,
      );
      pushToast('success', 'PDF Downloaded', `${doc.name} downloaded.`);
      return;
    }
    const content = doc.employmentDocument
      ? doc.employmentDocument.renderedText
      : `${doc.name}\nType: ${doc.type}\nEmployee: ${getFullName(emp)} (${emp.employeeId})\nUploaded: ${formatDate(doc.uploadedAt)}`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.name.endsWith('.pdf') && !doc.offerDocument ? `${doc.name}.txt` : doc.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    pushToast('success', 'Document Downloaded', `${doc.name} downloaded.`);
  };

  const filterOptions = useMemo(() => {
    const uniq = (vals: (string | undefined)[]) =>
      Array.from(new Set(vals.map((v) => (v || '').trim()).filter(Boolean))).sort();
    return {
      statuses: uniq(state.masterEmployees.map((e) => e.employmentStatus)),
      genders: uniq(state.masterEmployees.map((e) => e.gender)),
      clients: uniq(state.masterEmployees.map((e) => e.clientName)),
      divisions: uniq(state.masterEmployees.map((e) => e.department)),
      locations: uniq(state.masterEmployees.map((e) => e.workLocation)),
      designations: uniq(state.masterEmployees.map((e) => e.designation)),
      reportingManagers: uniq(state.masterEmployees.map((e) => e.reportingManager)),
    };
  }, [state.masterEmployees]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.status !== 'All') count += 1;
    if (filters.gender !== 'All') count += 1;
    if (filters.actions !== 'All') count += 1;
    if (filters.client !== 'All') count += 1;
    if (filters.billable !== 'All') count += 1;
    if (filters.ctcMin.trim() || filters.ctcMax.trim()) count += 1;
    if (filters.division !== 'All') count += 1;
    if (filters.location !== 'All') count += 1;
    if (filters.designation !== 'All') count += 1;
    if (filters.reportingManager !== 'All') count += 1;
    if (filters.joinedFrom || filters.joinedTo) count += 1;
    return count;
  }, [filters]);

  const alerts = useMemo(() => {
    const groups = {
      Resignations: new Set<string>(),
      'Change Requests': new Set<string>(),
      Birthdays: new Set<string>(),
    };
    for (const employee of state.masterEmployees) {
      if (employee.resignation) groups.Resignations.add(employee.id);
      if (getPendingChangeRequestForEmployee(employee.employeeId)) groups['Change Requests'].add(employee.id);
      if (isBirthdayTomorrow(employee.dateOfBirth)) groups.Birthdays.add(employee.id);
    }
    return groups;
  }, [state.masterEmployees, getPendingChangeRequestForEmployee]);

  useEffect(() => {
    if (filters.actions !== 'All' && !alerts[filters.actions].size) {
      setFilters((current) => ({ ...current, actions: 'All' }));
      setPage(1);
    }
  }, [alerts, filters.actions]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minCtc = filters.ctcMin.trim() ? Number(filters.ctcMin) : null;
    const maxCtc = filters.ctcMax.trim() ? Number(filters.ctcMax) : null;

    return state.masterEmployees
      .filter((e) => {
        const fullName = getFullName(e).toLowerCase();
        const matchesSearch =
          !q ||
          e.employeeId.toLowerCase().includes(q) ||
          fullName.includes(q) ||
          e.designation.toLowerCase().includes(q) ||
          e.department.toLowerCase().includes(q) ||
          (e.clientName || '').toLowerCase().includes(q) ||
          e.email.toLowerCase().includes(q) ||
          e.phone.toLowerCase().includes(q) ||
          (e.workLocation || '').toLowerCase().includes(q);
        const matchesStatus = filters.status === 'All' || e.employmentStatus === filters.status;
        const matchesGender = filters.gender === 'All' || e.gender === filters.gender;
        const matchesActions = filters.actions === 'All' || alerts[filters.actions].has(e.id);
        const matchesClient =
          filters.client === 'All' || (e.clientName || '') === filters.client;
        const matchesBillable =
          filters.billable === 'All' || getBillableLabel(e) === filters.billable;
        const matchesCtc =
          (minCtc === null || Number.isNaN(minCtc) || e.annualCtc >= minCtc) &&
          (maxCtc === null || Number.isNaN(maxCtc) || e.annualCtc <= maxCtc);
        const matchesDivision =
          filters.division === 'All' || e.department === filters.division;
        const matchesLocation =
          filters.location === 'All' || e.workLocation === filters.location;
        const matchesDesignation =
          filters.designation === 'All' || e.designation === filters.designation;
        const matchesManager =
          filters.reportingManager === 'All' ||
          e.reportingManager === filters.reportingManager;
        const matchesJoinedFrom =
          !filters.joinedFrom || (e.dateOfJoining && e.dateOfJoining >= filters.joinedFrom);
        const matchesJoinedTo =
          !filters.joinedTo || (e.dateOfJoining && e.dateOfJoining <= filters.joinedTo);

        return (
          matchesSearch &&
          matchesStatus &&
          matchesGender &&
          matchesActions &&
          matchesClient &&
          matchesBillable &&
          matchesCtc &&
          matchesDivision &&
          matchesLocation &&
          matchesDesignation &&
          matchesManager &&
          matchesJoinedFrom &&
          matchesJoinedTo
        );
      })
      .sort((a, b) => {
        const hasAlert = (emp: MasterEmployee) => Object.values(alerts).some((group) => group.has(emp.id));
        const getSortRank = (emp: MasterEmployee) => {
          if (hasAlert(emp)) return 0;
          if (emp.employmentStatus === 'Inactive') return 2;
          return 1;
        };
        return getSortRank(a) - getSortRank(b);
      });
  }, [state.masterEmployees, search, filters, alerts]);

  const totalPages = Math.max(1, Math.ceil(filteredEmployees.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredEmployees.slice(start, start + pageSize);
  }, [filteredEmployees, safePage, pageSize]);

  const profileEmployee = useMemo(
    () => state.masterEmployees.find((e) => e.id === profileEmployeeId) ?? null,
    [state.masterEmployees, profileEmployeeId],
  );

  const toggleColumn = (key: string) => {
    setVisibleColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const handleExportCsv = () => {
    exportToCsv(
      'master_employees.csv',
      [
        { key: 'employeeId', label: 'Emp ID', getValue: (r) => r.employeeId },
        { key: 'name', label: 'Emp Name', getValue: (r) => getFullName(r) },
        { key: 'employmentStatus', label: 'Status', getValue: (r) => r.employmentStatus },
        { key: 'clientName', label: 'Client / Cost Center', getValue: (r) => r.clientName || '' },
        { key: 'designation', label: 'Job Title', getValue: (r) => r.designation },
        { key: 'department', label: 'Division', getValue: (r) => r.department },
        { key: 'dateOfJoining', label: 'DOJ', getValue: (r) => r.dateOfJoining },
        { key: 'email', label: 'Email', getValue: (r) => r.email },
        { key: 'phone', label: 'Mobile Number', getValue: (r) => r.phone },
        {
          key: 'poStartDate',
          label: 'PO Start Date',
          getValue: (r) => state.purchaseOrders.find((po) => po.poNumber === r.poNumber)?.poStartDate || '',
        },
        {
          key: 'poEndDate',
          label: 'PO End Date',
          getValue: (r) => state.purchaseOrders.find((po) => po.poNumber === r.poNumber)?.poEndDate || '',
        },
        { key: 'billable', label: 'Billable', getValue: (r) => getBillableLabel(r) },
        { key: 'workLocation', label: 'Place', getValue: (r) => r.workLocation || r.city },
        { key: 'poNumber', label: 'PO Number', getValue: (r) => r.poNumber || '' },
        { key: 'reportingManager', label: 'Reporting Manager', getValue: (r) => r.reportingManager },
        { key: 'annualCtc', label: 'Annual CTC', getValue: (r) => r.annualCtc },
        { key: 'monthlyGross', label: 'Monthly Gross', getValue: (r) => r.monthlyGross },
        { key: 'gender', label: 'Gender', getValue: (r) => r.gender },
        { key: 'dateOfBirth', label: 'DOB', getValue: (r) => r.dateOfBirth },
        { key: 'fatherName', label: 'Father Name', getValue: (r) => r.fatherName },
        { key: 'panNumber', label: 'PAN Number', getValue: (r) => r.panNumber },
        { key: 'bankName', label: 'Bank Name', getValue: (r) => r.bankName },
        { key: 'city', label: 'City', getValue: (r) => r.city },
        { key: 'state', label: 'State', getValue: (r) => r.state },
        { key: 'employmentType', label: 'Employment Type', getValue: (r) => r.employmentType },
      ],
      filteredEmployees,
    );
  };

  const showCol = (key: string) => visibleColumns.includes(key);

  const renderInfoRow = (label: string, value: string | number) => (
    <div>
      <div className="text-[11px] text-neutral-500">{label}</div>
      <div className="text-xs font-medium text-neutral-900 mt-0.5 break-words">{value || '—'}</div>
    </div>
  );

  return (
    <>
      {profileEmployee ? (
        <EmployeeMasterDetailView
          employee={profileEmployee}
          onBack={() => leaveProfileId ? navigate(-1) : setProfileEmployeeId(null)}
          onEdit={(emp) => openEditEmployee(emp)}
          onOpenDocuments={(emp) => setDocsEmployeeId(emp.id)}
          onOpenHistory={(emp) => setHistoryEmployeeId(emp.id)}
        />
      ) : (
        <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold text-neutral-950 tracking-tight">
          Master Employee
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          {(Object.keys(alerts) as (keyof typeof alerts)[]).map((action) => (
            <AlertButton
              key={action}
              label={action}
              count={alerts[action].size}
              icon={action === 'Resignations' ? LogOut : action === 'Birthdays' ? Cake : AlertCircle}
              iconClassName={action === 'Birthdays' ? 'text-blue-600' : 'text-red-600'}
              active={filters.actions === action}
              onClick={() => {
                setSearch('');
                setFilters({ ...DEFAULT_FILTERS, actions: filters.actions === action ? 'All' : action });
                setPage(1);
              }}
            />
          ))}
          <button type="button" onClick={() => setAddingEmployee(true)}
            className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700">
            <Plus className="size-3.5" /> Add Employee
          </button>
        </div>
      </div>

      {addingEmployee && <AddEmployeeDialog
        onClose={() => setAddingEmployee(false)}
        onSaved={() => {
          setAddingEmployee(false);
          setSearch('');
          setFilters(DEFAULT_FILTERS);
          setPage(1);
        }}
      />}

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
              placeholder="Search ID, name, client, role, email..."
              className="w-full rounded border border-neutral-300 bg-white pl-8 pr-2.5 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {/* Filters Popover */}
          <div className="relative" ref={filtersRef}>
            <button
              type="button"
              onClick={() => {
                if (!filtersOpen) {
                  setDraftFilters(filters);
                  setFilterSearch('');
                }
                setFiltersOpen((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                activeFilterCount > 0
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Filters
              {activeFilterCount > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-semibold text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>

            {filtersOpen && (() => {
              const fq = filterSearch.trim().toLowerCase();
              const showField = (label: string) => !fq || label.toLowerCase().includes(fq);
              const showEmployeeGroup =
                showField('Status') || showField('Gender') || showField('Actions');
              const showClientGroup =
                showField('Client') || showField('Billable') || showField('Annual CTC');
              const showOrgGroup =
                showField('Division') ||
                showField('Location') ||
                showField('Job Title') ||
                showField('Reporting manager');
              const showDatesGroup = showField('Joined');

              return (
                <div className="absolute left-0 mt-1.5 z-40 w-[520px] max-w-[92vw] rounded-lg border border-neutral-200 bg-white shadow-xl">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-100">
                    <span className="text-sm font-semibold text-neutral-900">Filters</span>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftFilters(DEFAULT_FILTERS);
                        setFilters(DEFAULT_FILTERS);
                        setPage(1);
                      }}
                      className="text-xs font-medium text-neutral-500 hover:text-neutral-900"
                    >
                      Clear all
                    </button>
                  </div>

                  <div className="px-4 pt-3 pb-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={filterSearch}
                        onChange={(e) => setFilterSearch(e.target.value)}
                        placeholder="Add filter: find a filter by name"
                        className="w-full rounded-md border border-blue-500 bg-white pl-8 pr-3 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div className="max-h-[380px] overflow-y-auto px-4 py-2 space-y-4">
                    {showEmployeeGroup && (
                      <div className="space-y-2.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                          EMPLOYEE
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {showField('Status') && (
                            <div>
                              <label className="block text-xs font-medium text-neutral-700 mb-1">
                                Status
                              </label>
                              <select
                                value={draftFilters.status}
                                onChange={(e) =>
                                  setDraftFilters((p) => ({ ...p, status: e.target.value }))
                                }
                                className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                              >
                                <option value="All">All</option>
                                {filterOptions.statuses.map((s) => (
                                  <option key={s} value={s}>
                                    {s}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                          {showField('Gender') && (
                            <div>
                              <label className="block text-xs font-medium text-neutral-700 mb-1">
                                Gender
                              </label>
                              <select
                                value={draftFilters.gender}
                                onChange={(e) =>
                                  setDraftFilters((p) => ({ ...p, gender: e.target.value }))
                                }
                                className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                              >
                                <option value="All">All</option>
                                {filterOptions.genders.map((g) => (
                                  <option key={g} value={g}>
                                    {g}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                          {showField('Actions') && (
                            <div>
                              <label className="block text-xs font-medium text-neutral-700 mb-1">
                                Actions
                              </label>
                              <select
                                value={draftFilters.actions}
                                onChange={(e) =>
                                  setDraftFilters((p) => ({
                                    ...p,
                                    actions: e.target.value as EmployeeFilterValues['actions'],
                                  }))
                                }
                                className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                              >
                                <option value="All">All</option>
                                <option value="Resignations">Resignations</option>
                                <option value="Change Requests">Change Requests</option>
                                <option value="Birthdays">Birthdays</option>
                              </select>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {showClientGroup && (
                      <div className="space-y-2.5 border-t border-neutral-100 pt-3">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                          CLIENT &amp; BILLING
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {showField('Client') && (
                            <div>
                              <label className="block text-xs font-medium text-neutral-700 mb-1">
                                Client
                              </label>
                              <select
                                value={draftFilters.client}
                                onChange={(e) =>
                                  setDraftFilters((p) => ({ ...p, client: e.target.value }))
                                }
                                className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                              >
                                <option value="All">All</option>
                                {filterOptions.clients.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                          {showField('Billable') && (
                            <div>
                              <label className="block text-xs font-medium text-neutral-700 mb-1">
                                Billable
                              </label>
                              <select
                                value={draftFilters.billable}
                                onChange={(e) =>
                                  setDraftFilters((p) => ({ ...p, billable: e.target.value }))
                                }
                                className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                              >
                                <option value="All">All</option>
                                <option value="Yes">Yes</option>
                                <option value="No">No</option>
                              </select>
                            </div>
                          )}
                          {showField('Annual CTC') && (
                            <div className="sm:col-span-2">
                              <label className="block text-xs font-medium text-neutral-700 mb-1">
                                Annual CTC
                              </label>
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  value={draftFilters.ctcMin}
                                  onChange={(e) =>
                                    setDraftFilters((p) => ({ ...p, ctcMin: e.target.value }))
                                  }
                                  placeholder="Min"
                                  className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                                />
                                <span className="text-neutral-400 text-xs">–</span>
                                <input
                                  type="number"
                                  value={draftFilters.ctcMax}
                                  onChange={(e) =>
                                    setDraftFilters((p) => ({ ...p, ctcMax: e.target.value }))
                                  }
                                  placeholder="Max"
                                  className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {showOrgGroup && (
                      <div className="space-y-2.5 border-t border-neutral-100 pt-3">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                          ORGANISATION
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {showField('Division') && (
                            <div>
                              <label className="block text-xs font-medium text-neutral-700 mb-1">
                                Division
                              </label>
                              <select
                                value={draftFilters.division}
                                onChange={(e) =>
                                  setDraftFilters((p) => ({ ...p, division: e.target.value }))
                                }
                                className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                              >
                                <option value="All">All</option>
                                {filterOptions.divisions.map((d) => (
                                  <option key={d} value={d}>
                                    {d}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                          {showField('Location') && (
                            <div>
                              <label className="block text-xs font-medium text-neutral-700 mb-1">
                                Location
                              </label>
                              <select
                                value={draftFilters.location}
                                onChange={(e) =>
                                  setDraftFilters((p) => ({ ...p, location: e.target.value }))
                                }
                                className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                              >
                                <option value="All">All</option>
                                {filterOptions.locations.map((loc) => (
                                  <option key={loc} value={loc}>
                                    {loc}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                          {showField('Job Title') && (
                            <div>
                              <label className="block text-xs font-medium text-neutral-700 mb-1">
                                Job Title
                              </label>
                              <select
                                value={draftFilters.designation}
                                onChange={(e) =>
                                  setDraftFilters((p) => ({ ...p, designation: e.target.value }))
                                }
                                className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                              >
                                <option value="All">All</option>
                                {filterOptions.designations.map((des) => (
                                  <option key={des} value={des}>
                                    {des}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                          {showField('Reporting manager') && (
                            <div>
                              <label className="block text-xs font-medium text-neutral-700 mb-1">
                                Reporting manager
                              </label>
                              <select
                                value={draftFilters.reportingManager}
                                onChange={(e) =>
                                  setDraftFilters((p) => ({
                                    ...p,
                                    reportingManager: e.target.value,
                                  }))
                                }
                                className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                              >
                                <option value="All">All</option>
                                {filterOptions.reportingManagers.map((rm) => (
                                  <option key={rm} value={rm}>
                                    {rm}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {showDatesGroup && (
                      <div className="space-y-2.5 border-t border-neutral-100 pt-3 pb-1">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                          DATES
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-neutral-700 mb-1">
                            Joined
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="date"
                              value={draftFilters.joinedFrom}
                              onChange={(e) =>
                                setDraftFilters((p) => ({ ...p, joinedFrom: e.target.value }))
                              }
                              className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                            />
                            <input
                              type="date"
                              value={draftFilters.joinedTo}
                              onChange={(e) =>
                                setDraftFilters((p) => ({ ...p, joinedTo: e.target.value }))
                              }
                              className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {!showEmployeeGroup && !showClientGroup && !showOrgGroup && !showDatesGroup && (
                      <div className="py-6 text-center text-xs text-neutral-500">
                        No matching filters found.
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2 border-t border-neutral-200 bg-neutral-50 px-4 py-2.5 rounded-b-lg">
                    <button
                      type="button"
                      onClick={() => setFiltersOpen(false)}
                      className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFilters(draftFilters);
                        setPage(1);
                        setFiltersOpen(false);
                      }}
                      className="rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>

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
      </div>

      {/* Table — Alerts appear inline beside the Employee Name, no separate alert columns */}
      <div className="overflow-hidden rounded-md border border-neutral-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                {showCol('employeeId') && (
                  <th className="sticky left-0 z-20 w-[130px] min-w-[130px] bg-neutral-50 px-3 py-2.5 whitespace-nowrap">
                    Emp ID
                  </th>
                )}
                {showCol('name') && (
                  <th
                    className={`sticky z-20 min-w-[185px] bg-neutral-50 px-3 py-2.5 whitespace-nowrap border-r border-neutral-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)] ${
                      showCol('employeeId') ? 'left-[130px]' : 'left-0'
                    }`}
                  >
                    Emp Name
                  </th>
                )}
                {showCol('employmentStatus') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                )}
                {showCol('clientName') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Client / Cost Center</th>
                )}
                {showCol('designation') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Job Title</th>
                )}
                {showCol('department') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Division</th>
                )}
                {showCol('dateOfJoining') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">DOJ</th>
                )}
                {showCol('email') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Email</th>
                )}
                {showCol('phone') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Mobile Number</th>
                )}
                {showCol('poStartDate') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">PO Start Date</th>
                )}
                {showCol('poEndDate') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">PO End Date</th>
                )}
                {showCol('billable') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Billable</th>
                )}
                {showCol('workLocation') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Place</th>
                )}
                {showCol('poNumber') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">PO Number</th>
                )}
                {showCol('reportingManager') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Reporting Manager</th>
                )}
                {showCol('annualCtc') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Annual CTC</th>
                )}
                {showCol('monthlyGross') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Monthly Gross</th>
                )}
                {showCol('gender') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Gender</th>
                )}
                {showCol('dateOfBirth') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">DOB</th>
                )}
                {showCol('fatherName') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Father Name</th>
                )}
                {showCol('panNumber') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">PAN Number</th>
                )}
                {showCol('bankName') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Bank Name</th>
                )}
                {showCol('city') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">City</th>
                )}
                {showCol('state') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">State</th>
                )}
                {showCol('employmentType') && (
                  <th className="px-3 py-2.5 whitespace-nowrap">Employment Type</th>
                )}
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
                    No employees found matching your criteria.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((emp) => {
                  const hasBirthdayTomorrow = isBirthdayTomorrow(emp.dateOfBirth);
                  const pendingChangeReq = getPendingChangeRequestForEmployee(emp.employeeId);
                  const hasResignation = Boolean(emp.resignation);

                  return (
                    <tr key={emp.id} className="group hover:bg-neutral-50">
                      {showCol('employeeId') && (
                        <td className="sticky left-0 z-10 w-[130px] min-w-[130px] bg-white group-hover:bg-neutral-50 px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                          {emp.employeeId}
                        </td>
                      )}
                      {showCol('name') && (
                        <td
                          className={`sticky z-10 min-w-[185px] bg-white group-hover:bg-neutral-50 px-3 py-2.5 whitespace-nowrap border-r border-neutral-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)] ${
                            showCol('employeeId') ? 'left-[130px]' : 'left-0'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setProfileEmployeeId(emp.id)}
                              className="font-medium text-blue-700 hover:underline"
                            >
                              {getFullName(emp)}
                            </button>

                            {hasBirthdayTomorrow && (
                              <button
                                type="button"
                                title="Upcoming Birthday"
                                onClick={() => setBirthdayEmployee(emp)}
                                className="inline-flex items-center justify-center w-4 h-4 text-blue-600 hover:text-blue-800 cursor-pointer"
                              >
                                <Cake className="w-4 h-4" />
                              </button>
                            )}

                            {pendingChangeReq && (
                              <button
                                type="button"
                                title="Pending Change Request"
                                onClick={() => setActiveChangeRequest(pendingChangeReq)}
                                className="inline-flex items-center justify-center w-4 h-4 text-red-600 hover:text-red-800 cursor-pointer"
                              >
                                <AlertCircle className="w-4 h-4" />
                              </button>
                            )}

                            {hasResignation && (
                              <button
                                type="button"
                                title="Resignation Submitted"
                                onClick={() => setResignationEmployee(emp)}
                                className="inline-flex items-center justify-center w-4 h-4 text-red-600 hover:text-red-800 cursor-pointer"
                              >
                                <LogOut className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                      {showCol('employmentStatus') && (
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="inline-flex items-center rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[11px] font-medium text-neutral-800">
                            {emp.employmentStatus}
                          </span>
                        </td>
                      )}
                      {showCol('clientName') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {emp.clientName || '—'}
                        </td>
                      )}
                      {showCol('designation') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {emp.designation}
                        </td>
                      )}
                      {showCol('department') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {emp.department}
                        </td>
                      )}
                      {showCol('dateOfJoining') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {formatDate(emp.dateOfJoining)}
                        </td>
                      )}
                      {showCol('email') && (
                        <td className="px-3 py-2.5 text-neutral-900 whitespace-nowrap">
                          {emp.email}
                        </td>
                      )}
                      {showCol('phone') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {emp.phone}
                        </td>
                      )}
                      {showCol('poStartDate') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {formatDate(state.purchaseOrders.find((po) => po.poNumber === emp.poNumber)?.poStartDate)}
                        </td>
                      )}
                      {showCol('poEndDate') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {formatDate(state.purchaseOrders.find((po) => po.poNumber === emp.poNumber)?.poEndDate)}
                        </td>
                      )}
                      {showCol('billable') && (
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium ${
                              getBillableLabel(emp) === 'Yes'
                                ? 'border-green-200 bg-green-50 text-green-700'
                                : 'border-neutral-200 bg-neutral-50 text-neutral-700'
                            }`}
                          >
                            {getBillableLabel(emp)}
                          </span>
                        </td>
                      )}
                      {showCol('workLocation') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {emp.workLocation || emp.city || '—'}
                        </td>
                      )}
                      {showCol('poNumber') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {emp.poNumber || '—'}
                        </td>
                      )}
                      {showCol('reportingManager') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {emp.reportingManager || '—'}
                        </td>
                      )}
                      {showCol('annualCtc') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {emp.annualCtc ? formatINR(emp.annualCtc) : '—'}
                        </td>
                      )}
                      {showCol('monthlyGross') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {emp.monthlyGross ? formatINR(emp.monthlyGross) : '—'}
                        </td>
                      )}
                      {showCol('gender') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {emp.gender || '—'}
                        </td>
                      )}
                      {showCol('dateOfBirth') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {emp.dateOfBirth ? formatDate(emp.dateOfBirth) : '—'}
                        </td>
                      )}
                      {showCol('fatherName') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {emp.fatherName || '—'}
                        </td>
                      )}
                      {showCol('panNumber') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {emp.panNumber || '—'}
                        </td>
                      )}
                      {showCol('bankName') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {emp.bankName || '—'}
                        </td>
                      )}
                      {showCol('city') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {emp.city || '—'}
                        </td>
                      )}
                      {showCol('state') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {emp.state || '—'}
                        </td>
                      )}
                      {showCol('employmentType') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {emp.employmentType || '—'}
                        </td>
                      )}
                      {showCol('actions') && (
                        <td className="sticky right-0 z-10 w-16 bg-white group-hover:bg-neutral-50 px-3 py-2.5 text-right whitespace-nowrap border-l border-neutral-200 shadow-[-2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                          <ActionMenu
                            ariaLabel={`Actions for ${getFullName(emp)}`}
                            items={[
                              {
                                label: 'View',
                                icon: <Eye className="w-3.5 h-3.5" />,
                                onClick: () => setProfileEmployeeId(emp.id),
                              },
                              {
                                label: 'Edit',
                                icon: <Pencil className="w-3.5 h-3.5" />,
                                onClick: () => openEditEmployee(emp),
                              },
                              {
                                label: 'Documents',
                                icon: <FolderOpen className="w-3.5 h-3.5" />,
                                onClick: () => {
                                  setDocPreviewTitle(null);
                                  setDocsEmployeeId(emp.id);
                                },
                              },
                              {
                                label: 'Send Reminder',
                                icon: <Bell className="w-3.5 h-3.5" />,
                                onClick: () => openEmployeeReminder(emp),
                              },
                              {
                                label: 'History',
                                icon: <History className="w-3.5 h-3.5" />,
                                onClick: () => setHistoryEmployeeId(emp.id),
                              },
                            ]}
                          />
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
          totalItems={filteredEmployees.length}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
        </div>
        </div>
      )}

      {/* Birthday Alert Dialog */}
      {birthdayEmployee && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setBirthdayEmployee(null)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Birthday Alert"
            className="relative z-10 w-full max-w-sm rounded-md border border-neutral-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
              <div className="flex items-center gap-2">
                <Cake className="w-4 h-4 text-blue-600" />
                <h3 className="text-sm font-semibold text-neutral-950">Upcoming Birthday</h3>
              </div>
              <button
                type="button"
                onClick={() => setBirthdayEmployee(null)}
                className="text-neutral-400 hover:text-neutral-700 p-0.5 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-4 py-4 text-xs text-neutral-700 space-y-1.5">
              <p>
                <span className="font-semibold text-neutral-950">
                  {getFullName(birthdayEmployee)}
                </span>{' '}
                ({birthdayEmployee.employeeId}) has a birthday tomorrow.
              </p>
              <p>Date of Birth: {formatDate(birthdayEmployee.dateOfBirth)}</p>
              <p>Department: {birthdayEmployee.department}</p>
            </div>
            <div className="flex justify-end border-t border-neutral-100 bg-neutral-50 px-4 py-2.5 rounded-b-md">
              <button
                type="button"
                onClick={() => setBirthdayEmployee(null)}
                className="rounded border border-neutral-300 bg-white px-3 py-1 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change Request Review Dialog */}
      {activeChangeRequest && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setActiveChangeRequest(null)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Employee Change Request"
            className="relative z-10 w-full max-w-lg rounded-md border border-neutral-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-neutral-950">Change Request</h3>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  {activeChangeRequest.employeeId} · Requested{' '}
                  {formatDateTime(activeChangeRequest.requestedAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveChangeRequest(null)}
                className="text-neutral-400 hover:text-neutral-700 p-0.5 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-4 space-y-3 text-xs">
              <p className="text-neutral-700">
                <span className="font-medium text-neutral-900">Reason:</span>{' '}
                {activeChangeRequest.reason}
              </p>

              <div className="overflow-hidden rounded border border-neutral-200">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-600">
                      <th className="px-3 py-2">Field</th>
                      <th className="px-3 py-2">Previous Value</th>
                      <th className="px-3 py-2">Requested Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {activeChangeRequest.changes.map((c) => (
                      <tr key={c.field}>
                        <td className="px-3 py-2 font-medium text-neutral-900">{c.label}</td>
                        <td className="px-3 py-2 text-neutral-600">{c.previousValue}</td>
                        <td className="px-3 py-2 font-medium text-blue-700">{c.requestedValue}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-neutral-100 bg-neutral-50 px-5 py-3 rounded-b-md">
              <button
                type="button"
                onClick={() => {
                  reviewChangeRequest(activeChangeRequest.id, 'Rejected');
                  setActiveChangeRequest(null);
                }}
                className="rounded border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
              >
                Reject
              </button>
              <button
                type="button"
                onClick={() => {
                  reviewChangeRequest(activeChangeRequest.id, 'Approved');
                  setActiveChangeRequest(null);
                }}
                className="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                Approve
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Resignation Details Dialog */}
      {resignationEmployee && resignationEmployee.resignation && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setResignationEmployee(null)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Resignation Details"
            className="relative z-10 w-full max-w-md rounded-md border border-neutral-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <LogOut className="w-4 h-4 text-red-600" />
                <div>
                  <h3 className="text-sm font-semibold text-neutral-950">Resignation Details</h3>
                  <p className="text-[11px] text-neutral-500">
                    {getFullName(resignationEmployee)} ({resignationEmployee.employeeId})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResignationEmployee(null)}
                className="text-neutral-400 hover:text-neutral-700 p-0.5 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                {renderInfoRow('Resigned On', formatDate(resignationEmployee.resignation.resignedOn))}
                {renderInfoRow(
                  'Last Working Day',
                  formatDate(resignationEmployee.resignation.lastWorkingDay),
                )}
                {renderInfoRow(
                  'Notice Period',
                  `${resignationEmployee.resignation.noticePeriodDays} Days`,
                )}
                {renderInfoRow('Review Status', resignationEmployee.resignation.status)}
              </div>
              <div>
                <div className="text-[11px] text-neutral-500">Reason</div>
                <div className="text-xs text-neutral-900 mt-0.5">
                  {resignationEmployee.resignation.reason}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-neutral-500">Comments</div>
                <div className="text-xs text-neutral-900 mt-0.5">
                  {resignationEmployee.resignation.comments}
                </div>
              </div>
            </div>
            <div className="flex justify-end border-t border-neutral-100 bg-neutral-50 px-5 py-2.5 rounded-b-md">
              <button
                type="button"
                onClick={() => setResignationEmployee(null)}
                className="rounded border border-neutral-300 bg-white px-3 py-1 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden file input for simulated employee document upload */}
      <input
        ref={docFileInputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && docsEmployee) {
            uploadMasterEmployeeDocument(docsEmployee.id, file.name, 'Employee Document');
          }
          e.target.value = '';
        }}
      />

      {/* Edit Employee Drawer */}
      <Drawer
        open={Boolean(editEmployee)}
        onClose={() => setEditEmployeeId(null)}
        title="Edit Employee"
        subtitle={
          editEmployee ? `${getFullName(editEmployee)} — ${editEmployee.employeeId}` : undefined
        }
        widthClass="max-w-lg"
        footer={
          editEmployee && (
            <>
              <button
                type="button"
                onClick={() => setEditEmployeeId(null)}
                className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  updateMasterEmployee(editEmployee.id, {
                    firstName: editForm.firstName.trim(),
                    lastName: editForm.lastName.trim(),
                    email: editForm.email.trim(),
                    phone: editForm.phone.trim(),
                    designation: editForm.designation.trim(),
                    department: editForm.department.trim(),
                    workLocation: editForm.workLocation.trim(),
                    reportingManager: editForm.reportingManager.trim(),
                    annualCtc: Number(editForm.annualCtc) || editEmployee.annualCtc,
                  });
                  setEditEmployeeId(null);
                }}
                className="rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                Save Changes
              </button>
            </>
          )
        }
      >
        {editEmployee && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">First Name</label>
                <input
                  type="text"
                  value={editForm.firstName}
                  onChange={(e) => setEditForm((p) => ({ ...p, firstName: e.target.value }))}
                  className="w-full rounded border border-neutral-300 px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">Last Name</label>
                <input
                  type="text"
                  value={editForm.lastName}
                  onChange={(e) => setEditForm((p) => ({ ...p, lastName: e.target.value }))}
                  className="w-full rounded border border-neutral-300 px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">Email</label>
                <input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))}
                  className="w-full rounded border border-neutral-300 px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">Phone</label>
                <input
                  type="tel"
                  value={editForm.phone}
                  onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
                  className="w-full rounded border border-neutral-300 px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">Designation</label>
                <input
                  type="text"
                  value={editForm.designation}
                  onChange={(e) => setEditForm((p) => ({ ...p, designation: e.target.value }))}
                  className="w-full rounded border border-neutral-300 px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">Department</label>
                <input
                  type="text"
                  value={editForm.department}
                  onChange={(e) => setEditForm((p) => ({ ...p, department: e.target.value }))}
                  className="w-full rounded border border-neutral-300 px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">Work Location</label>
                <input
                  type="text"
                  value={editForm.workLocation}
                  onChange={(e) => setEditForm((p) => ({ ...p, workLocation: e.target.value }))}
                  className="w-full rounded border border-neutral-300 px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-700 mb-1">Reporting Manager</label>
                <input
                  type="text"
                  value={editForm.reportingManager}
                  onChange={(e) => setEditForm((p) => ({ ...p, reportingManager: e.target.value }))}
                  className="w-full rounded border border-neutral-300 px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">Annual CTC (INR)</label>
              <input
                type="number"
                value={editForm.annualCtc}
                onChange={(e) => setEditForm((p) => ({ ...p, annualCtc: e.target.value }))}
                className="w-full rounded border border-neutral-300 px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>
        )}
      </Drawer>

      {/* Employee Documents Drawer (includes transferred Offer & Employment Letters) */}
      <Drawer
        open={Boolean(docsEmployee)}
        onClose={() => {
          setDocsEmployeeId(null);
          setDocPreviewTitle(null);
        }}
        title="Employee Documents"
        subtitle={
          docsEmployee ? `${getFullName(docsEmployee)} — ${docsEmployee.employeeId}` : undefined
        }
        widthClass="max-w-2xl"
        footer={
          docsEmployee && (
            <>
              <button
                type="button"
                onClick={() => docFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded border border-blue-600 bg-white px-3.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Document
              </button>
              <button
                type="button"
                onClick={() => {
                  setDocsEmployeeId(null);
                  setDocPreviewTitle(null);
                }}
                className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
              >
                Close
              </button>
            </>
          )
        }
      >
        {docsEmployee && (
          <div className="space-y-4">
            {docsEmployee.documents.length === 0 ? (
              <p className="text-xs text-neutral-500">No documents available.</p>
            ) : (
              <div className="rounded border border-neutral-200 bg-white divide-y divide-neutral-200">
                {docsEmployee.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-neutral-900 truncate">
                          {doc.name}
                        </div>
                        <div className="text-[11px] text-neutral-500">
                          {doc.type} · {formatDate(doc.uploadedAt)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setDocPreviewTitle(doc.name);
                          setDocPreviewText(
                            doc.offerDocument?.renderedText ||
                              doc.employmentDocument?.renderedText ||
                              `${doc.name}\nType: ${doc.type}\nEmployee: ${getFullName(docsEmployee)} (${docsEmployee.employeeId})\nUploaded: ${formatDate(doc.uploadedAt)}`,
                          );
                        }}
                        className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2 py-1 text-[11px] font-medium text-neutral-800 hover:bg-neutral-50"
                      >
                        <Eye className="w-3 h-3" />
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadEmployeeDoc(docsEmployee, doc)}
                        className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2 py-1 text-[11px] font-medium text-neutral-800 hover:bg-neutral-50"
                      >
                        <Download className="w-3 h-3" />
                        Download
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {docPreviewTitle && (
              <div className="rounded border border-neutral-200 bg-neutral-50 p-4">
                <div className="flex items-center justify-between border-b border-neutral-200 pb-2 mb-2">
                  <span className="text-xs font-semibold text-neutral-900">{docPreviewTitle}</span>
                  <button
                    type="button"
                    onClick={() => setDocPreviewTitle(null)}
                    className="text-[11px] text-blue-700 hover:underline"
                  >
                    Hide preview
                  </button>
                </div>
                <div className="whitespace-pre-wrap text-xs text-neutral-800 leading-relaxed">
                  {docPreviewText}
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Send Reminder Drawer */}
      <Drawer
        open={Boolean(reminderEmployee)}
        onClose={() => setReminderEmployeeId(null)}
        title="Send Reminder"
        subtitle={
          reminderEmployee
            ? `${getFullName(reminderEmployee)} — ${reminderEmployee.employeeId}`
            : undefined
        }
        widthClass="max-w-xl"
        footer={
          reminderEmployee && (
            <>
              <button
                type="button"
                onClick={() => setReminderEmployeeId(null)}
                className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  sendEmployeeReminder(reminderEmployee.id, reminderSubject, reminderBody);
                  setReminderEmployeeId(null);
                }}
                className="rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                Send Reminder
              </button>
            </>
          )
        }
      >
        {reminderEmployee && (
          <div className="space-y-4 text-xs">
            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                Employee Email
              </label>
              <input
                type="email"
                readOnly
                value={reminderEmployee.email}
                className="w-full rounded border border-neutral-200 bg-neutral-100 px-2.5 py-1.5 text-xs text-neutral-700"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">Subject</label>
              <input
                type="text"
                value={reminderSubject}
                onChange={(e) => setReminderSubject(e.target.value)}
                className="w-full rounded border border-neutral-300 px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                Email Content (Simulated)
              </label>
              <textarea
                rows={7}
                value={reminderBody}
                onChange={(e) => setReminderBody(e.target.value)}
                className="w-full rounded border border-neutral-300 px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>
        )}
      </Drawer>

      {/* Employee Activity History Drawer */}
      <HistoryDrawer
        open={Boolean(historyEmployee)}
        onClose={() => setHistoryEmployeeId(null)}
        title="Activity History"
        subtitle={
          historyEmployee
            ? `${getFullName(historyEmployee)} — ${historyEmployee.employeeId}`
            : undefined
        }
        entries={resolvedEmployeeHistory}
      />
    </>
  );
};
