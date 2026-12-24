import React, { useMemo, useRef, useState } from 'react';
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
  Search,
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
import { HistoryDrawer } from '../components/ui/HistoryDrawer';
import { generateOfferLetterPdf } from '../services/pdfService';

const COLUMNS: ColumnOption[] = [
  { key: 'employeeId', label: 'Employee ID', required: true },
  { key: 'name', label: 'Employee Name', required: true },
  { key: 'designation', label: 'Designation' },
  { key: 'department', label: 'Department' },
  { key: 'contact', label: 'Email & Phone' },
  { key: 'dateOfJoining', label: 'Date of Joining' },
  { key: 'employmentStatus', label: 'Employment Status' },
  { key: 'actions', label: 'Actions', required: true },
];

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

  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [visibleColumns, setVisibleColumns] = useState<string[]>(COLUMNS.map((c) => c.key));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [profileEmployeeId, setProfileEmployeeId] = useState<string | null>(null);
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

  const departments = useMemo(() => {
    const unique = new Set(state.masterEmployees.map((e) => e.department));
    return Array.from(unique).sort();
  }, [state.masterEmployees]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.masterEmployees.filter((e) => {
      const fullName = getFullName(e).toLowerCase();
      const matchesSearch =
        !q ||
        e.employeeId.toLowerCase().includes(q) ||
        fullName.includes(q) ||
        e.designation.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.phone.toLowerCase().includes(q);
      const matchesDept = departmentFilter === 'All' || e.department === departmentFilter;
      const matchesStatus = statusFilter === 'All' || e.employmentStatus === statusFilter;
      return matchesSearch && matchesDept && matchesStatus;
    }).sort((a, b) => {
      const hasAlert = (emp: MasterEmployee) =>
        isBirthdayTomorrow(emp.dateOfBirth) ||
        Boolean(getPendingChangeRequestForEmployee(emp.employeeId)) ||
        Boolean(emp.resignation);
      const aAlert = hasAlert(a) ? 0 : 1;
      const bAlert = hasAlert(b) ? 0 : 1;
      return aAlert - bAlert;
    });
  }, [state.masterEmployees, search, departmentFilter, statusFilter, getPendingChangeRequestForEmployee]);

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
        { key: 'employeeId', label: 'Employee ID', getValue: (r) => r.employeeId },
        { key: 'name', label: 'Employee Name', getValue: (r) => getFullName(r) },
        { key: 'designation', label: 'Designation', getValue: (r) => r.designation },
        { key: 'department', label: 'Department', getValue: (r) => r.department },
        { key: 'email', label: 'Email', getValue: (r) => r.email },
        { key: 'phone', label: 'Phone', getValue: (r) => r.phone },
        { key: 'dateOfJoining', label: 'Date of Joining', getValue: (r) => r.dateOfJoining },
        { key: 'employmentStatus', label: 'Employment Status', getValue: (r) => r.employmentStatus },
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
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold text-neutral-950 tracking-tight">
          Master Employee
        </h1>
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
              placeholder="Search ID, name, role, email..."
              className="w-full rounded border border-neutral-300 bg-white pl-8 pr-2.5 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <select
            value={departmentFilter}
            onChange={(e) => {
              setDepartmentFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by department"
            className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
          >
            <option value="All">All Departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by employment status"
            className="rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="On Notice">On Notice</option>
            <option value="Inactive">Inactive</option>
          </select>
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
                {showCol('employeeId') && <th className="px-3 py-2.5">Employee ID</th>}
                {showCol('name') && <th className="px-3 py-2.5">Employee Name</th>}
                {showCol('designation') && <th className="px-3 py-2.5">Designation</th>}
                {showCol('department') && <th className="px-3 py-2.5">Department</th>}
                {showCol('contact') && <th className="px-3 py-2.5">Email &amp; Phone</th>}
                {showCol('dateOfJoining') && <th className="px-3 py-2.5">Date of Joining</th>}
                {showCol('employmentStatus') && (
                  <th className="px-3 py-2.5">Employment Status</th>
                )}
                {showCol('actions') && <th className="px-3 py-2.5 text-right w-16">Actions</th>}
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
                    <tr key={emp.id} className="hover:bg-neutral-50/80">
                      {showCol('employeeId') && (
                        <td className="px-3 py-2.5 font-medium text-neutral-900 whitespace-nowrap">
                          {emp.employeeId}
                        </td>
                      )}
                      {showCol('name') && (
                        <td className="px-3 py-2.5 whitespace-nowrap">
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
                      {showCol('contact') && (
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="text-neutral-900">{emp.email}</div>
                          <div className="text-[11px] text-neutral-500">{emp.phone}</div>
                        </td>
                      )}
                      {showCol('dateOfJoining') && (
                        <td className="px-3 py-2.5 text-neutral-800 whitespace-nowrap">
                          {formatDate(emp.dateOfJoining)}
                        </td>
                      )}
                      {showCol('employmentStatus') && (
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="inline-flex items-center rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[11px] font-medium text-neutral-800">
                            {emp.employmentStatus}
                          </span>
                        </td>
                      )}
                      {showCol('actions') && (
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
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

      {/* Employee Complete Profile Drawer */}
      <Drawer
        open={Boolean(profileEmployee)}
        onClose={() => setProfileEmployeeId(null)}
        title={profileEmployee ? getFullName(profileEmployee) : 'Employee Profile'}
        subtitle={
          profileEmployee
            ? `${profileEmployee.employeeId} — ${profileEmployee.designation} (${profileEmployee.department})`
            : undefined
        }
        widthClass="max-w-2xl"
        footer={
          <button
            type="button"
            onClick={() => setProfileEmployeeId(null)}
            className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
          >
            Close
          </button>
        }
      >
        {profileEmployee && (
          <div className="space-y-5">
            <section className="rounded border border-neutral-200 bg-white p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 border-b border-neutral-100 pb-2 mb-3">
                Personal Information
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {renderInfoRow('Full Name', `${profileEmployee.salutation} ${getFullName(profileEmployee)}`)}
                {renderInfoRow("Father's Name", profileEmployee.fatherName)}
                {renderInfoRow('Date of Birth', formatDate(profileEmployee.dateOfBirth))}
                {renderInfoRow('Gender', profileEmployee.gender)}
                {renderInfoRow('PAN Number', profileEmployee.panNumber)}
              </div>
            </section>

            <section className="rounded border border-neutral-200 bg-white p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 border-b border-neutral-100 pb-2 mb-3">
                Contact Information
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {renderInfoRow('Email Address', profileEmployee.email)}
                {renderInfoRow('Phone Number', profileEmployee.phone)}
              </div>
            </section>

            <section className="rounded border border-neutral-200 bg-white p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 border-b border-neutral-100 pb-2 mb-3">
                Employment Details
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {renderInfoRow('Employee ID', profileEmployee.employeeId)}
                {renderInfoRow('Designation', profileEmployee.designation)}
                {renderInfoRow('Department', profileEmployee.department)}
                {renderInfoRow('Date of Joining', formatDate(profileEmployee.dateOfJoining))}
                {renderInfoRow('Employment Status', profileEmployee.employmentStatus)}
                {renderInfoRow('Employment Type', profileEmployee.employmentType)}
                {renderInfoRow('Reporting Manager', profileEmployee.reportingManager)}
                {renderInfoRow('Work Location', profileEmployee.workLocation)}
              </div>
            </section>

            <section className="rounded border border-neutral-200 bg-white p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 border-b border-neutral-100 pb-2 mb-3">
                Address Details
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {renderInfoRow('Address Line 1', profileEmployee.addressLine1)}
                {renderInfoRow('Address Line 2', profileEmployee.addressLine2)}
                {renderInfoRow('City', profileEmployee.city)}
                {renderInfoRow('State', profileEmployee.state)}
                {renderInfoRow('PIN Code', profileEmployee.pinCode)}
              </div>
            </section>

            <section className="rounded border border-neutral-200 bg-white p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 border-b border-neutral-100 pb-2 mb-3">
                Bank Details
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {renderInfoRow('Bank Name', profileEmployee.bankName)}
                {renderInfoRow('Account Number', profileEmployee.accountNumber)}
                {renderInfoRow('IFSC Code', profileEmployee.ifscCode)}
              </div>
            </section>

            <section className="rounded border border-neutral-200 bg-white p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 border-b border-neutral-100 pb-2 mb-3">
                Salary Details
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {renderInfoRow('Annual CTC', formatINR(profileEmployee.annualCtc))}
                {renderInfoRow('Monthly Gross', formatINR(profileEmployee.monthlyGross))}
                {renderInfoRow('Basic Salary', formatINR(profileEmployee.basicSalary))}
                {renderInfoRow('HRA', formatINR(profileEmployee.hra))}
                {renderInfoRow('Special Allowance', formatINR(profileEmployee.specialAllowance))}
                <div className="col-span-2 sm:col-span-3">
                  {renderInfoRow('Annual CTC in Words', profileEmployee.annualCtcWords)}
                </div>
              </div>
            </section>

            <section className="rounded border border-neutral-200 bg-white p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 border-b border-neutral-100 pb-2 mb-3">
                Documents and Letters
              </h3>
              {profileEmployee.documents.length === 0 ? (
                <p className="text-xs text-neutral-500">No documents attached.</p>
              ) : (
                <div className="divide-y divide-neutral-100">
                  {profileEmployee.documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between py-2 gap-3"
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
                      {doc.offerDocument && (
                        <button
                          type="button"
                          onClick={() => {
                            generateOfferLetterPdf(
                              {
                                id: profileEmployee.id,
                                candidateId: profileEmployee.candidateId || profileEmployee.employeeId,
                                salutation: profileEmployee.salutation,
                                firstName: profileEmployee.firstName,
                                lastName: profileEmployee.lastName,
                                fatherName: profileEmployee.fatherName,
                                email: profileEmployee.email,
                                phone: profileEmployee.phone,
                                addressLine1: profileEmployee.addressLine1,
                                addressLine2: profileEmployee.addressLine2,
                                city: profileEmployee.city,
                                state: profileEmployee.state,
                                pinCode: profileEmployee.pinCode,
                                designation: profileEmployee.designation,
                                annualCtc: profileEmployee.annualCtc,
                                annualCtcWords: profileEmployee.annualCtcWords,
                                dateOfJoining: profileEmployee.dateOfJoining,
                                offerLetterDate: doc.uploadedAt.split('T')[0],
                                offerNumber: doc.offerDocument!.offerNumber,
                                status: 'Accepted',
                                generatedOffer: doc.offerDocument!,
                                createdAt: profileEmployee.createdAt,
                                updatedAt: profileEmployee.updatedAt,
                              },
                              true,
                            );
                            pushToast('success', 'PDF Downloaded', `${doc.name} downloaded.`);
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
            </section>
          </div>
        )}
      </Drawer>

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
    </div>
  );
};
