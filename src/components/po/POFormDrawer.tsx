import React, { useEffect, useState } from 'react';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { useHRMS } from '../../context/HRMSContext';
import type {
  POAllocationFormInput,
  POFormData,
  POStatus,
  POType,
  PurchaseOrder,
} from '../../types/hrms';
import { getFullName } from '../../utils/formatters';

interface POFormDrawerProps {
  open: boolean;
  onClose: () => void;
  poIdPreview: string;
  poNumberPreview: string;
  defaultPoType: POType;
  editingPO?: PurchaseOrder | null;
  onSave: (form: POFormData) => { success: boolean; error?: string };
}

const STATUS_OPTIONS: POStatus[] = ['Active', 'Renewal In Progress', 'Expired'];

function createEmptyAllocation(startDate = '', endDate = ''): POAllocationFormInput {
  return {
    employeeRecordId: '',
    poStartDate: startDate,
    poEndDate: endDate,
    billRate: '',
    reportingManager: '',
    remarks: '',
  };
}

function createInitialForm(
  poIdPreview: string,
  poNumberPreview: string,
  defaultPoType: POType,
  editingPO?: PurchaseOrder | null,
): POFormData {
  if (editingPO) {
    return {
      poId: editingPO.poId || poIdPreview,
      poNumber: editingPO.poNumber,
      poType: editingPO.poType,
      clientId: editingPO.clientId,
      project: editingPO.project || '',
      poStartDate: editingPO.poStartDate,
      poEndDate: editingPO.poEndDate,
      amount: editingPO.amount ? String(editingPO.amount) : '',
      status: editingPO.status,
      allocations: editingPO.allocations.map((a) => ({
        id: a.id,
        employeeRecordId: a.employeeRecordId,
        poStartDate: a.poStartDate,
        poEndDate: a.poEndDate,
        billRate: a.billRate,
        reportingManager: a.reportingManager,
        remarks: a.remarks,
      })),
    };
  }
  return {
    poId: poIdPreview,
    poNumber: poNumberPreview,
    poType: defaultPoType,
    clientId: '',
    project: '',
    poStartDate: '',
    poEndDate: '',
    amount: '',
    status: 'Active',
    allocations: [createEmptyAllocation()],
  };
}

export const POFormDrawer: React.FC<POFormDrawerProps> = ({
  open,
  onClose,
  poIdPreview,
  poNumberPreview,
  defaultPoType,
  editingPO,
  onSave,
}) => {
  const { state } = useHRMS();
  const [form, setForm] = useState<POFormData>(() =>
    createInitialForm(poIdPreview, poNumberPreview, defaultPoType, editingPO),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setForm(createInitialForm(poIdPreview, poNumberPreview, defaultPoType, editingPO));
      setErrors({});
      setSubmitError(null);
    }
  }, [open, poIdPreview, poNumberPreview, defaultPoType, editingPO]);

  const clearError = (key: string) => {
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    if (submitError) setSubmitError(null);
  };

  const handlePoTypeChange = (nextType: POType) => {
    setForm((prev) => ({
      ...prev,
      poType: nextType,
      allocations:
        nextType === 'Single'
          ? [prev.allocations[0] || createEmptyAllocation(prev.poStartDate, prev.poEndDate)]
          : prev.allocations.length > 0
            ? prev.allocations
            : [createEmptyAllocation(prev.poStartDate, prev.poEndDate)],
    }));
  };

  const updateAllocation = (
    index: number,
    patch: Partial<POAllocationFormInput>,
  ) => {
    setForm((prev) => ({
      ...prev,
      allocations: prev.allocations.map((a, idx) => (idx === index ? { ...a, ...patch } : a)),
    }));
  };

  const handleEmployeeSelect = (index: number, empRecordId: string) => {
    const emp = state.masterEmployees.find((e) => e.id === empRecordId);
    const current = form.allocations[index];
    updateAllocation(index, {
      employeeRecordId: empRecordId,
      reportingManager: current.reportingManager || emp?.reportingManager || '',
      poStartDate: current.poStartDate || form.poStartDate,
      poEndDate: current.poEndDate || form.poEndDate,
    });
    clearError(`alloc_${index}_employee`);
  };

  const validate = (): boolean => {
    const nextErrors: Record<string, string> = {};

    if (!form.poNumber.trim()) nextErrors.poNumber = 'PO Number is required.';
    if (!form.clientId) nextErrors.clientId = 'Client is required.';
    if (!form.poStartDate) nextErrors.poStartDate = 'PO Start Date is required.';
    if (!form.poEndDate) {
      nextErrors.poEndDate = 'PO End Date is required.';
    } else if (form.poStartDate && form.poEndDate < form.poStartDate) {
      nextErrors.poEndDate = 'PO End Date cannot be before Start Date.';
    }

    const seenEmployees = new Set<string>();
    form.allocations.forEach((alloc, idx) => {
      if (!alloc.employeeRecordId) {
        nextErrors[`alloc_${idx}_employee`] = 'Select an employee.';
      } else if (seenEmployees.has(alloc.employeeRecordId)) {
        nextErrors[`alloc_${idx}_employee`] = 'Duplicate employee in the same PO.';
      } else {
        seenEmployees.add(alloc.employeeRecordId);
      }

      const start = alloc.poStartDate || form.poStartDate;
      const end = alloc.poEndDate || form.poEndDate;
      if (!start) nextErrors[`alloc_${idx}_start`] = 'Start date is required.';
      if (!end) {
        nextErrors[`alloc_${idx}_end`] = 'End date is required.';
      } else if (start && end < start) {
        nextErrors[`alloc_${idx}_end`] = 'End date cannot be before start date.';
      }

      if (!alloc.billRate.trim()) {
        nextErrors[`alloc_${idx}_billRate`] = 'Bill rate is required.';
      }
      if (!alloc.reportingManager.trim()) {
        nextErrors[`alloc_${idx}_manager`] = 'Reporting manager is required.';
      }
    });

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    const result = onSave(form);
    if (result.success) {
      onClose();
    } else if (result.error) {
      setSubmitError(result.error);
    }
  };

  const inputClass = (errKey?: string) =>
    `w-full rounded border px-2.5 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:outline-none ${
      errKey && errors[errKey]
        ? 'border-red-500 focus:border-red-600'
        : 'border-neutral-300 focus:border-blue-600'
    }`;

  const labelClass = 'block text-[11px] font-medium text-neutral-700 mb-1';

  if (!open) return null;

  return (
    <div className="mx-auto max-w-[1400px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <div>
            <h1 className="text-lg font-semibold text-neutral-950 tracking-tight">
              {editingPO ? `Edit ${editingPO.poNumber}` : 'Add Purchase Order (PO)'}
            </h1>
            <p className="text-xs text-neutral-500">
              {editingPO
                ? `${editingPO.poType} PO — ${editingPO.clientName}`
                : 'Create a Single PO or Group PO and allocate employees.'}
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-md border border-neutral-200 bg-white">
        <form id="po-form" onSubmit={handleSubmit} noValidate className="p-5 space-y-5">
        {submitError && (
          <div
            role="alert"
            className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            {submitError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="poId" className={labelClass}>
              PO ID
            </label>
            <input
              id="poId"
              type="text"
              readOnly
              value={form.poId}
              className="w-full rounded border border-neutral-200 bg-neutral-100 px-2.5 py-1.5 text-xs font-medium text-neutral-700 cursor-not-allowed"
            />
          </div>

          <div>
            <label htmlFor="poProject" className={labelClass}>
              Project
            </label>
            <input
              id="poProject"
              type="text"
              value={form.project}
              onChange={(e) => setForm((prev) => ({ ...prev, project: e.target.value }))}
              placeholder="e.g. SARD Engineering & QA"
              className={inputClass()}
            />
          </div>

          <div>
            <label htmlFor="poAmount" className={labelClass}>
              Amount (INR)
            </label>
            <input
              id="poAmount"
              type="number"
              min={0}
              value={form.amount}
              onChange={(e) => setForm((prev) => ({ ...prev, amount: e.target.value }))}
              placeholder="e.g. 3180000"
              className={inputClass()}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="poType" className={labelClass}>
              PO Type <span className="text-red-600">*</span>
            </label>
            <select
              id="poType"
              value={form.poType}
              onChange={(e) => handlePoTypeChange(e.target.value as POType)}
              className={inputClass()}
            >
              <option value="Single">Single PO</option>
              <option value="Group">Group PO</option>
            </select>
          </div>

          <div>
            <label htmlFor="poNumber" className={labelClass}>
              PO Number <span className="text-red-600">*</span>
            </label>
            <input
              id="poNumber"
              type="text"
              value={form.poNumber}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, poNumber: e.target.value }));
                clearError('poNumber');
              }}
              placeholder="e.g. PO-2026-006"
              className={inputClass('poNumber')}
            />
            {errors.poNumber && (
              <p className="mt-1 text-[11px] text-red-600">{errors.poNumber}</p>
            )}
          </div>

          <div>
            <label htmlFor="poStatus" className={labelClass}>
              Status
            </label>
            <select
              id="poStatus"
              value={form.status}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, status: e.target.value as POStatus }))
              }
              className={inputClass()}
            >
              {STATUS_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="poClient" className={labelClass}>
              Client <span className="text-red-600">*</span>
            </label>
            <select
              id="poClient"
              value={form.clientId}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, clientId: e.target.value }));
                clearError('clientId');
              }}
              className={inputClass('clientId')}
            >
              <option value="">Select Client</option>
              {state.clients.map((client) => (
                <option key={client.id} value={client.clientId}>
                  {client.clientName} ({client.clientId})
                </option>
              ))}
            </select>
            {errors.clientId && (
              <p className="mt-1 text-[11px] text-red-600">{errors.clientId}</p>
            )}
          </div>

          <div>
            <label htmlFor="poStartDate" className={labelClass}>
              PO Start Date <span className="text-red-600">*</span>
            </label>
            <input
              id="poStartDate"
              type="date"
              value={form.poStartDate}
              onChange={(e) => {
                const val = e.target.value;
                setForm((prev) => ({
                  ...prev,
                  poStartDate: val,
                  allocations: prev.allocations.map((a) => ({
                    ...a,
                    poStartDate: a.poStartDate || val,
                  })),
                }));
                clearError('poStartDate');
              }}
              className={inputClass('poStartDate')}
            />
            {errors.poStartDate && (
              <p className="mt-1 text-[11px] text-red-600">{errors.poStartDate}</p>
            )}
          </div>

          <div>
            <label htmlFor="poEndDate" className={labelClass}>
              PO End Date <span className="text-red-600">*</span>
            </label>
            <input
              id="poEndDate"
              type="date"
              value={form.poEndDate}
              onChange={(e) => {
                const val = e.target.value;
                setForm((prev) => ({
                  ...prev,
                  poEndDate: val,
                  allocations: prev.allocations.map((a) => ({
                    ...a,
                    poEndDate: a.poEndDate || val,
                  })),
                }));
                clearError('poEndDate');
              }}
              className={inputClass('poEndDate')}
            />
            {errors.poEndDate && (
              <p className="mt-1 text-[11px] text-red-600">{errors.poEndDate}</p>
            )}
          </div>
        </div>

        {/* Employee Allocations */}
        <div className="border-t border-neutral-200 pt-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-neutral-900">
                Allocated Employees ({form.allocations.length})
              </h3>
              <p className="text-[11px] text-neutral-500">
                {form.poType === 'Single'
                  ? 'Single PO allocates exactly one employee.'
                  : 'Group PO can allocate multiple employees under this PO.'}
              </p>
            </div>
            {form.poType === 'Group' && (
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    allocations: [
                      ...prev.allocations,
                      createEmptyAllocation(prev.poStartDate, prev.poEndDate),
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
              >
                <Plus className="w-3 h-3" />
                Add Employee
              </button>
            )}
          </div>

          <div className="space-y-3">
            {form.allocations.map((alloc, idx) => (
              <div
                key={alloc.id || idx}
                className="rounded-md border border-neutral-200 bg-neutral-50/70 p-3 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-600">
                    Allocation #{idx + 1}
                  </span>
                  {form.poType === 'Group' && form.allocations.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          allocations: prev.allocations.filter((_, i) => i !== idx),
                        }))
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 hover:text-red-700"
                    >
                      <Trash2 className="w-3 h-3" />
                      Remove
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>
                      Employee <span className="text-red-600">*</span>
                    </label>
                    <select
                      value={alloc.employeeRecordId}
                      onChange={(e) => handleEmployeeSelect(idx, e.target.value)}
                      className={inputClass(`alloc_${idx}_employee`)}
                    >
                      <option value="">Select Employee</option>
                      {state.masterEmployees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {getFullName(emp)} ({emp.employeeId})
                        </option>
                      ))}
                    </select>
                    {errors[`alloc_${idx}_employee`] && (
                      <p className="mt-1 text-[11px] text-red-600">
                        {errors[`alloc_${idx}_employee`]}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className={labelClass}>
                      Reporting Manager <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={alloc.reportingManager}
                      onChange={(e) => {
                        updateAllocation(idx, { reportingManager: e.target.value });
                        clearError(`alloc_${idx}_manager`);
                      }}
                      placeholder="e.g. Shreeranjini H N"
                      className={inputClass(`alloc_${idx}_manager`)}
                    />
                    {errors[`alloc_${idx}_manager`] && (
                      <p className="mt-1 text-[11px] text-red-600">
                        {errors[`alloc_${idx}_manager`]}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className={labelClass}>
                      PO Start Date <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="date"
                      value={alloc.poStartDate}
                      onChange={(e) => {
                        updateAllocation(idx, { poStartDate: e.target.value });
                        clearError(`alloc_${idx}_start`);
                      }}
                      className={inputClass(`alloc_${idx}_start`)}
                    />
                    {errors[`alloc_${idx}_start`] && (
                      <p className="mt-1 text-[11px] text-red-600">
                        {errors[`alloc_${idx}_start`]}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className={labelClass}>
                      PO End Date <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="date"
                      value={alloc.poEndDate}
                      onChange={(e) => {
                        updateAllocation(idx, { poEndDate: e.target.value });
                        clearError(`alloc_${idx}_end`);
                      }}
                      className={inputClass(`alloc_${idx}_end`)}
                    />
                    {errors[`alloc_${idx}_end`] && (
                      <p className="mt-1 text-[11px] text-red-600">
                        {errors[`alloc_${idx}_end`]}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className={labelClass}>
                      Bill Rate <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={alloc.billRate}
                      onChange={(e) => {
                        updateAllocation(idx, { billRate: e.target.value });
                        clearError(`alloc_${idx}_billRate`);
                      }}
                      placeholder="e.g. ₹2,59,000 / month"
                      className={inputClass(`alloc_${idx}_billRate`)}
                    />
                    {errors[`alloc_${idx}_billRate`] && (
                      <p className="mt-1 text-[11px] text-red-600">
                        {errors[`alloc_${idx}_billRate`]}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className={labelClass}>Remarks</label>
                    <input
                      type="text"
                      value={alloc.remarks}
                      onChange={(e) => updateAllocation(idx, { remarks: e.target.value })}
                      placeholder="Optional PO notes or SOW reference"
                      className={inputClass()}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </form>

      <div className="flex items-center justify-end gap-2 border-t border-neutral-200 bg-neutral-50 px-5 py-3 rounded-b-md">
        <button
          type="button"
          onClick={onClose}
          className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
        >
          Cancel
        </button>
        <button
          type="submit"
          form="po-form"
          className="rounded bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
        >
          Save PO
        </button>
      </div>
    </div>
    </div>
  );
};
