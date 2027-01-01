import React, { useEffect } from 'react';
import { Download, FileText, X } from 'lucide-react';
import type { MasterEmployee } from '../../types/hrms';
import { formatDate, formatINR, getFullName } from '../../utils/formatters';
import { generateOfferLetterPdf } from '../../services/pdfService';
import { useHRMS } from '../../context/HRMSContext';

interface EmployeeProfileDrawerProps {
  employee: MasterEmployee | null;
  onClose: () => void;
}

function renderInfoRow(label: string, value: string | number) {
  return (
    <div>
      <div className="text-[11px] font-medium text-neutral-500">{label}</div>
      <div className="text-xs font-medium text-neutral-900 mt-0.5 break-words">
        {value || '—'}
      </div>
    </div>
  );
}

export const EmployeeProfileDrawer: React.FC<EmployeeProfileDrawerProps> = ({
  employee,
  onClose,
}) => {
  const { pushToast } = useHRMS();

  useEffect(() => {
    if (!employee) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [employee, onClose]);

  if (!employee) return null;

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/45" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={getFullName(employee)}
        className="relative z-10 flex max-h-[88vh] w-full max-w-3xl flex-col rounded-md border border-neutral-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-neutral-950 truncate">
              {getFullName(employee)}
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5 truncate">
              {employee.employeeId} — {employee.designation} ({employee.department})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          <section className="rounded border border-neutral-200 bg-white p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 border-b border-neutral-100 pb-2 mb-3">
              Personal Information
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {renderInfoRow('Full Name', `${employee.salutation} ${getFullName(employee)}`)}
              {renderInfoRow("Father's Name", employee.fatherName)}
              {renderInfoRow('Date of Birth', formatDate(employee.dateOfBirth))}
              {renderInfoRow('Gender', employee.gender)}
              {renderInfoRow('PAN Number', employee.panNumber)}
            </div>
          </section>

          <section className="rounded border border-neutral-200 bg-white p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 border-b border-neutral-100 pb-2 mb-3">
              Contact Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {renderInfoRow('Email Address', employee.email)}
              {renderInfoRow('Phone Number', employee.phone)}
            </div>
          </section>

          <section className="rounded border border-neutral-200 bg-white p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 border-b border-neutral-100 pb-2 mb-3">
              Employment Details
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {renderInfoRow('Employee ID', employee.employeeId)}
              {renderInfoRow('Designation', employee.designation)}
              {renderInfoRow('Department', employee.department)}
              {renderInfoRow('Date of Joining', formatDate(employee.dateOfJoining))}
              {renderInfoRow('Employment Status', employee.employmentStatus)}
              {renderInfoRow('Employment Type', employee.employmentType)}
              {renderInfoRow('Reporting Manager', employee.reportingManager)}
              {renderInfoRow('Work Location', employee.workLocation)}
            </div>
          </section>

          <section className="rounded border border-neutral-200 bg-white p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 border-b border-neutral-100 pb-2 mb-3">
              Address Details
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {renderInfoRow('Address Line 1', employee.addressLine1)}
              {renderInfoRow('Address Line 2', employee.addressLine2)}
              {renderInfoRow('City', employee.city)}
              {renderInfoRow('State', employee.state)}
              {renderInfoRow('PIN Code', employee.pinCode)}
            </div>
          </section>

          <section className="rounded border border-neutral-200 bg-white p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 border-b border-neutral-100 pb-2 mb-3">
              Bank Details
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {renderInfoRow('Bank Name', employee.bankName)}
              {renderInfoRow('Account Number', employee.accountNumber)}
              {renderInfoRow('IFSC Code', employee.ifscCode)}
            </div>
          </section>

          <section className="rounded border border-neutral-200 bg-white p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 border-b border-neutral-100 pb-2 mb-3">
              Salary Details
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {renderInfoRow('Annual CTC', formatINR(employee.annualCtc))}
              {renderInfoRow('Monthly Gross', formatINR(employee.monthlyGross))}
              {renderInfoRow('Basic Salary', formatINR(employee.basicSalary))}
              {renderInfoRow('HRA', formatINR(employee.hra))}
              {renderInfoRow('Special Allowance', formatINR(employee.specialAllowance))}
              <div className="col-span-2 sm:col-span-3">
                {renderInfoRow('Annual CTC in Words', employee.annualCtcWords)}
              </div>
            </div>
          </section>

          <section className="rounded border border-neutral-200 bg-white p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-700 border-b border-neutral-100 pb-2 mb-3">
              Documents and Letters
            </h3>
            {employee.documents.length === 0 ? (
              <p className="text-xs text-neutral-500">No documents attached.</p>
            ) : (
              <div className="divide-y divide-neutral-100">
                {employee.documents.map((doc) => (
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

        <div className="flex items-center justify-end gap-2 border-t border-neutral-200 bg-neutral-50 px-5 py-3 rounded-b-md">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
