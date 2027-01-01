import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Briefcase,
  Building2,
  CreditCard,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  History,
  IndianRupee,
  MapPin,
  Phone,
  User,
  Users,
} from 'lucide-react';
import type { MasterEmployee } from '../../types/hrms';
import { formatDate, formatDateTime, formatINR, getFullName } from '../../utils/formatters';
import { generateOfferLetterPdf } from '../../services/pdfService';
import { useHRMS } from '../../context/HRMSContext';

interface EmployeeMasterDetailViewProps {
  employee: MasterEmployee;
  onBack: () => void;
  onEdit: (emp: MasterEmployee) => void;
  onOpenDocuments: (emp: MasterEmployee) => void;
  onOpenHistory: (emp: MasterEmployee) => void;
}

type DetailTab = 'details' | 'reporting' | 'family' | 'history' | 'documents';

interface FieldItem {
  label: string;
  value: string;
  isStatus?: boolean;
  subtext?: string;
}

function getInitials(emp: MasterEmployee): string {
  const first = emp.firstName?.trim()?.[0] ?? '';
  const last = emp.lastName?.trim()?.[0] ?? '';
  return `${first}${last}`.toUpperCase() || 'EM';
}

function statusPillClasses(status: string): string {
  if (status === 'Active') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (status === 'On Notice') return 'bg-amber-50 text-amber-700 border-amber-200';
  return 'bg-neutral-100 text-neutral-600 border-neutral-200';
}

export const EmployeeMasterDetailView: React.FC<EmployeeMasterDetailViewProps> = ({
  employee,
  onBack,
  onEdit,
  onOpenDocuments,
  onOpenHistory,
}) => {
  const { pushToast } = useHRMS();
  const [activeTab, setActiveTab] = useState<DetailTab>('details');
  const [showAmounts, setShowAmounts] = useState(false);
  const [hideEmptyFields, setHideEmptyFields] = useState(false);

  const fullName = getFullName(employee);
  const isBillable = Boolean(employee.poNumber || employee.clientName);

  const filterFields = (items: FieldItem[]) =>
    hideEmptyFields ? items.filter((item) => item.value && item.value !== '—') : items;

  const employeeFields = useMemo(
    () =>
      filterFields([
        { label: 'Emp Name', value: fullName },
        { label: 'Emp ID', value: employee.employeeId },
        { label: 'Status', value: employee.employmentStatus, isStatus: true },
        { label: 'Salutation', value: employee.salutation || '—' },
        { label: 'Date of Birth', value: employee.dateOfBirth ? formatDate(employee.dateOfBirth) : '—' },
        { label: 'Gender', value: employee.gender || '—' },
        { label: 'PAN Number', value: employee.panNumber || '—' },
      ]),
    [employee, fullName, hideEmptyFields],
  );

  const employmentFields = useMemo(
    () =>
      filterFields([
        {
          label: 'DOJ',
          value: employee.dateOfJoining ? formatDate(employee.dateOfJoining) : '—',
          subtext: employee.dateOfJoining ? `Joining: ${employee.dateOfJoining}` : undefined,
        },
        { label: 'Division', value: employee.department || '—' },
        { label: 'Job Title', value: employee.designation || '—' },
        { label: 'Employment Type', value: employee.employmentType || '—' },
        { label: "Manager's Name", value: employee.reportingManager || '—' },
        { label: 'Work Location / Place', value: employee.workLocation || '—' },
        { label: 'Client / Cost Center', value: employee.clientName || '—' },
        { label: 'PO Number', value: employee.poNumber || '—' },
        { label: 'Billable', value: isBillable ? 'Billable' : 'Non-Billable' },
      ]),
    [employee, isBillable, hideEmptyFields],
  );

  const contactFields = useMemo(
    () =>
      filterFields([
        { label: 'Email Address', value: employee.email || '—' },
        { label: 'Mobile Number', value: employee.phone || '—' },
      ]),
    [employee, hideEmptyFields],
  );

  const addressFields = useMemo(
    () =>
      filterFields([
        { label: 'Address Line 1', value: employee.addressLine1 || '—' },
        { label: 'Address Line 2', value: employee.addressLine2 || '—' },
        { label: 'City', value: employee.city || '—' },
        { label: 'State', value: employee.state || '—' },
        { label: 'PIN Code', value: employee.pinCode || '—' },
      ]),
    [employee, hideEmptyFields],
  );

  const compensationFields = useMemo(
    () =>
      filterFields([
        { label: 'Annual CTC', value: showAmounts ? formatINR(employee.annualCtc) : '••••••' },
        { label: 'Monthly Gross', value: showAmounts ? formatINR(employee.monthlyGross) : '••••••' },
        { label: 'Basic Salary', value: showAmounts ? formatINR(employee.basicSalary) : '••••••' },
        { label: 'HRA', value: showAmounts ? formatINR(employee.hra) : '••••••' },
        {
          label: 'Special Allowance',
          value: showAmounts ? formatINR(employee.specialAllowance) : '••••••',
        },
        {
          label: 'Annual CTC in Words',
          value: showAmounts ? employee.annualCtcWords || '—' : '••••••',
        },
      ]),
    [employee, showAmounts, hideEmptyFields],
  );

  const bankFields = useMemo(
    () =>
      filterFields([
        { label: 'Bank Name', value: employee.bankName || '—' },
        { label: 'Account Number', value: employee.accountNumber || '—' },
        { label: 'IFSC Code', value: employee.ifscCode || '—' },
      ]),
    [employee, hideEmptyFields],
  );

  const renderSectionCard = (
    title: string,
    icon: React.ReactNode,
    items: FieldItem[],
  ) => (
    <section className="rounded-lg border border-neutral-200 bg-white overflow-hidden">
      <div className="flex items-center justify-between border-b border-neutral-100 bg-neutral-50/70 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-blue-600">{icon}</span>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-800">
            {title}
          </h3>
        </div>
        <span className="text-xs font-medium text-neutral-400">{items.length}</span>
      </div>
      <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {items.length === 0 ? (
          <div className="col-span-full py-4 text-center text-xs text-neutral-400">
            No fields to display.
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.label}
              className="rounded-md border border-neutral-200 bg-white px-3 py-2.5 transition-colors hover:border-neutral-300"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-neutral-500">{item.label}</span>
                <button
                  type="button"
                  onClick={() => onEdit(employee)}
                  title={`Edit ${item.label}`}
                  className="text-neutral-300 hover:text-blue-600 transition-colors"
                >
                  <Edit3 className="w-3 h-3" />
                </button>
              </div>
              <div className="mt-1">
                {item.isStatus ? (
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusPillClasses(item.value)}`}
                  >
                    {item.value}
                  </span>
                ) : (
                  <div className="text-xs font-semibold text-neutral-900 break-words">
                    {item.value}
                  </div>
                )}
              </div>
              {item.subtext && (
                <div className="mt-0.5 text-[10px] text-neutral-400">{item.subtext}</div>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      {/* Top Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <button
            type="button"
            onClick={onBack}
            className="text-neutral-500 hover:text-neutral-900 font-medium"
          >
            Employees
          </button>
          <span className="text-neutral-400">/</span>
          <span className="font-semibold text-neutral-950">Employee Master</span>
        </div>
      </div>

      {/* Tabs & Actions Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-2">
        <div className="flex flex-wrap items-center gap-5">
          {(
            [
              { id: 'details', label: 'Details' },
              { id: 'reporting', label: 'Reporting & owners' },
              { id: 'family', label: 'Family' },
              { id: 'history', label: 'History' },
              { id: 'documents', label: 'Documents' },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative pb-2 text-xs font-medium transition-colors ${
                  active
                    ? 'text-blue-600 after:absolute after:bottom-[-9px] after:left-0 after:right-0 after:h-0.5 after:bg-blue-600'
                    : 'text-neutral-600 hover:text-neutral-950'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAmounts((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
          >
            {showAmounts ? (
              <EyeOff className="w-3.5 h-3.5 text-neutral-500" />
            ) : (
              <Eye className="w-3.5 h-3.5 text-neutral-500" />
            )}
            {showAmounts ? 'Hide amounts' : 'Show amounts'}
          </button>

          <button
            type="button"
            onClick={() => onEdit(employee)}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Request change
          </button>

          <button
            type="button"
            onClick={() => onOpenHistory(employee)}
            className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
          >
            <History className="w-3.5 h-3.5 text-neutral-500" />
            Activity Log
          </button>
        </div>
      </div>

      {/* Employee Summary Header Card + Hide Empty Fields Toggle */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex-1 rounded-xl border border-neutral-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
              {getInitials(employee)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-neutral-950 truncate">{fullName}</h2>
                <span
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusPillClasses(employee.employmentStatus)}`}
                >
                  {employee.employmentStatus}
                </span>
              </div>
              <p className="text-xs text-neutral-500 mt-0.5">
                {employee.employeeId} · {employee.designation}
              </p>

              <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-neutral-100 pt-3">
                <div>
                  <div className="text-[11px] text-neutral-400">Client</div>
                  <div className="text-xs font-semibold text-neutral-900 mt-0.5">
                    {employee.clientName || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-neutral-400">Joined</div>
                  <div className="text-xs font-semibold text-neutral-900 mt-0.5">
                    {employee.dateOfJoining ? formatDate(employee.dateOfJoining) : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-neutral-400">Manager</div>
                  <div className="text-xs font-semibold text-neutral-900 mt-0.5">
                    {employee.reportingManager || '—'}
                  </div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                    isBillable
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-neutral-200 bg-neutral-100 text-neutral-600'
                  }`}
                >
                  {isBillable ? 'Billable' : 'Non-Billable'}
                </span>
                {employee.department && (
                  <span className="inline-flex items-center rounded-md border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[11px] font-medium text-neutral-700">
                    Tag: {employee.department}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Hide empty fields toggle */}
        <div className="flex items-center gap-2.5 self-start lg:self-center shrink-0 px-1">
          <button
            type="button"
            role="switch"
            aria-checked={hideEmptyFields}
            onClick={() => setHideEmptyFields((prev) => !prev)}
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
              hideEmptyFields ? 'bg-blue-600' : 'bg-neutral-300'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                hideEmptyFields ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>
          <span className="text-xs font-medium text-neutral-700">Hide empty fields</span>
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === 'details' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <div className="space-y-4">
            {renderSectionCard('EMPLOYEE', <User className="w-4 h-4" />, employeeFields)}
            {renderSectionCard('CONTACT', <Phone className="w-4 h-4" />, contactFields)}
            {renderSectionCard('ADDRESS', <MapPin className="w-4 h-4" />, addressFields)}
          </div>
          <div className="space-y-4">
            {renderSectionCard('EMPLOYMENT', <Briefcase className="w-4 h-4" />, employmentFields)}
            {renderSectionCard(
              'COMPENSATION',
              <IndianRupee className="w-4 h-4" />,
              compensationFields,
            )}
            {renderSectionCard('BANK DETAILS', <CreditCard className="w-4 h-4" />, bankFields)}
          </div>
        </div>
      )}

      {activeTab === 'reporting' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {renderSectionCard('REPORTING & OWNERS', <Building2 className="w-4 h-4" />, [
            { label: 'Client / Cost Center', value: employee.clientName || '—' },
            { label: 'PO Number', value: employee.poNumber || '—' },
            { label: 'Reporting Manager', value: employee.reportingManager || '—' },
            { label: 'Division', value: employee.department || '—' },
            { label: 'Work Location', value: employee.workLocation || '—' },
            { label: 'Billable Status', value: isBillable ? 'Billable' : 'Non-Billable' },
          ])}
        </div>
      )}

      {activeTab === 'family' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {renderSectionCard('FAMILY DETAILS', <Users className="w-4 h-4" />, [
            { label: "Father's Name", value: employee.fatherName || '—' },
            { label: 'Gender', value: employee.gender || '—' },
            {
              label: 'Date of Birth',
              value: employee.dateOfBirth ? formatDate(employee.dateOfBirth) : '—',
            },
          ])}
        </div>
      )}

      {activeTab === 'history' && (
        <section className="rounded-lg border border-neutral-200 bg-white p-4">
          <div className="flex items-center justify-between border-b border-neutral-100 pb-2.5 mb-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-800">
              Activity History
            </h3>
            <button
              type="button"
              onClick={() => onOpenHistory(employee)}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              Open Full Activity Drawer
            </button>
          </div>
          {!employee.history || employee.history.length === 0 ? (
            <p className="text-xs text-neutral-500 py-4">No activity history recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {employee.history.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-md border border-neutral-200 px-3 py-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-900">{entry.action}</span>
                    <span className="text-[11px] text-neutral-400">
                      {formatDateTime(entry.timestamp)}
                    </span>
                  </div>
                  {entry.description && (
                    <p className="text-neutral-600 mt-0.5">{entry.description}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === 'documents' && (
        <section className="rounded-lg border border-neutral-200 bg-white p-4">
          <div className="flex items-center justify-between border-b border-neutral-100 pb-2.5 mb-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-800">
              Employee Documents ({employee.documents.length})
            </h3>
            <button
              type="button"
              onClick={() => onOpenDocuments(employee)}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              Manage Documents
            </button>
          </div>
          {employee.documents.length === 0 ? (
            <p className="text-xs text-neutral-500 py-4">No documents uploaded.</p>
          ) : (
            <div className="space-y-2">
              {employee.documents.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-neutral-200 px-3 py-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-neutral-900 truncate">
                        {doc.name}
                      </div>
                      <div className="text-[11px] text-neutral-500">{doc.type}</div>
                    </div>
                  </div>
                  {doc.offerDocument && (
                    <button
                      type="button"
                      onClick={() => {
                        generateOfferLetterPdf(
                          {
                            id: employee.id,
                            candidateId: employee.candidateId || employee.employeeId,
                            salutation: employee.salutation,
                            firstName: employee.firstName,
                            lastName: employee.lastName,
                            fatherName: employee.fatherName,
                            email: employee.email,
                            phone: employee.phone,
                            addressLine1: employee.addressLine1,
                            addressLine2: employee.addressLine2,
                            city: employee.city,
                            state: employee.state,
                            pinCode: employee.pinCode,
                            designation: employee.designation,
                            annualCtc: employee.annualCtc,
                            annualCtcWords: employee.annualCtcWords,
                            dateOfJoining: employee.dateOfJoining,
                            offerLetterDate: doc.uploadedAt.split('T')[0],
                            offerNumber: doc.offerDocument!.offerNumber,
                            status: 'Accepted',
                            generatedOffer: doc.offerDocument!,
                            createdAt: employee.createdAt,
                            updatedAt: employee.updatedAt,
                          },
                          true,
                        );
                        pushToast('success', 'PDF Downloaded', `${doc.name} downloaded.`);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
