import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Client, ClientFormData, ClientStatus } from '../../types/hrms';
import { isValidEmail, isValidGstNo } from '../../utils/formatters';

interface ClientFormDrawerProps {
  open: boolean;
  onClose: () => void;
  clientIdPreview: string;
  editingClient?: Client | null;
  onSave: (form: ClientFormData) => { success: boolean; error?: string };
}

const STATUS_OPTIONS: ClientStatus[] = ['Active', 'Inactive'];

function createInitialForm(client?: Client | null): ClientFormData {
  if (client) {
    return {
      clientName: client.clientName,
      location: client.location,
      agreementStartDate: client.agreementStartDate,
      agreementEndDate: client.agreementEndDate,
      contactPerson: client.contactPerson,
      email: client.email,
      gstNo: client.gstNo,
      status: client.status,
    };
  }
  return {
    clientName: '',
    location: '',
    agreementStartDate: '',
    agreementEndDate: '',
    contactPerson: '',
    email: '',
    gstNo: '',
    status: 'Active',
  };
}

export const ClientFormDrawer: React.FC<ClientFormDrawerProps> = ({
  open,
  onClose,
  clientIdPreview,
  editingClient,
  onSave,
}) => {
  const [form, setForm] = useState<ClientFormData>(() => createInitialForm(editingClient));
  const [errors, setErrors] = useState<Partial<Record<keyof ClientFormData, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setForm(createInitialForm(editingClient));
      setErrors({});
      setSubmitError(null);
    }
  }, [open, editingClient]);

  const updateField = <K extends keyof ClientFormData>(key: K, value: ClientFormData[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
    if (submitError) {
      setSubmitError(null);
    }
  };

  const validate = (): boolean => {
    const nextErrors: Partial<Record<keyof ClientFormData, string>> = {};

    if (!form.clientName.trim()) {
      nextErrors.clientName = 'Client name is required.';
    }
    if (!form.location.trim()) {
      nextErrors.location = 'Location is required.';
    }
    if (!form.contactPerson.trim()) {
      nextErrors.contactPerson = 'Contact person is required.';
    }
    if (!form.email.trim()) {
      nextErrors.email = 'Email address is required.';
    } else if (!isValidEmail(form.email)) {
      nextErrors.email = 'Enter a valid email address.';
    }

    if (form.gstNo.trim() && !isValidGstNo(form.gstNo)) {
      nextErrors.gstNo = 'Enter a valid 15-character GSTIN (e.g. 29AABCI1681G1Z9).';
    }

    if (
      form.agreementStartDate &&
      form.agreementEndDate &&
      form.agreementEndDate < form.agreementStartDate
    ) {
      nextErrors.agreementEndDate = 'Agreement end date cannot be before start date.';
    }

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

  const inputClass = (field: keyof ClientFormData) =>
    `w-full rounded border px-2.5 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:outline-none ${
      errors[field]
        ? 'border-red-500 focus:border-red-600'
        : 'border-neutral-300 focus:border-blue-600'
    }`;

  const labelClass = 'block text-[11px] font-medium text-neutral-700 mb-1';

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/45" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingClient ? 'Edit Client' : 'Add Client'}
        className="relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col rounded-md border border-neutral-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-neutral-950 truncate">
              {editingClient ? 'Edit Client' : 'Add Client'}
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5 truncate">
              {editingClient
                ? `${editingClient.clientId} — Update client details and agreement information.`
                : 'Fill in client details to register a new client record.'}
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

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <form id="client-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <div
            role="alert"
            className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            {submitError}
          </div>
        )}

        <div>
          <label className={labelClass}>Client ID</label>
          <input
            type="text"
            readOnly
            value={editingClient ? editingClient.clientId : clientIdPreview}
            className="w-full rounded border border-neutral-200 bg-neutral-100 px-2.5 py-1.5 text-xs font-medium text-neutral-700 cursor-not-allowed"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="clientName" className={labelClass}>
              Client Name <span className="text-red-600">*</span>
            </label>
            <input
              id="clientName"
              type="text"
              value={form.clientName}
              onChange={(e) => updateField('clientName', e.target.value)}
              placeholder="e.g. Infosys Technologies Ltd"
              className={inputClass('clientName')}
            />
            {errors.clientName && (
              <p className="mt-1 text-[11px] text-red-600">{errors.clientName}</p>
            )}
          </div>

          <div>
            <label htmlFor="location" className={labelClass}>
              Location <span className="text-red-600">*</span>
            </label>
            <input
              id="location"
              type="text"
              value={form.location}
              onChange={(e) => updateField('location', e.target.value)}
              placeholder="e.g. Bengaluru, Karnataka"
              className={inputClass('location')}
            />
            {errors.location && (
              <p className="mt-1 text-[11px] text-red-600">{errors.location}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="agreementStartDate" className={labelClass}>
              Agreement Start Date
            </label>
            <input
              id="agreementStartDate"
              type="date"
              value={form.agreementStartDate}
              onChange={(e) => updateField('agreementStartDate', e.target.value)}
              className={inputClass('agreementStartDate')}
            />
          </div>

          <div>
            <label htmlFor="agreementEndDate" className={labelClass}>
              Agreement End Date
            </label>
            <input
              id="agreementEndDate"
              type="date"
              value={form.agreementEndDate}
              onChange={(e) => updateField('agreementEndDate', e.target.value)}
              className={inputClass('agreementEndDate')}
            />
            {errors.agreementEndDate && (
              <p className="mt-1 text-[11px] text-red-600">{errors.agreementEndDate}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="contactPerson" className={labelClass}>
              Contact Person <span className="text-red-600">*</span>
            </label>
            <input
              id="contactPerson"
              type="text"
              value={form.contactPerson}
              onChange={(e) => updateField('contactPerson', e.target.value)}
              placeholder="e.g. Suresh Menon"
              className={inputClass('contactPerson')}
            />
            {errors.contactPerson && (
              <p className="mt-1 text-[11px] text-red-600">{errors.contactPerson}</p>
            )}
          </div>

          <div>
            <label htmlFor="clientEmail" className={labelClass}>
              Email <span className="text-red-600">*</span>
            </label>
            <input
              id="clientEmail"
              type="email"
              value={form.email}
              onChange={(e) => updateField('email', e.target.value)}
              placeholder="e.g. contact@client.com"
              className={inputClass('email')}
            />
            {errors.email && <p className="mt-1 text-[11px] text-red-600">{errors.email}</p>}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="gstNo" className={labelClass}>
              GST No.
            </label>
            <input
              id="gstNo"
              type="text"
              maxLength={15}
              value={form.gstNo}
              onChange={(e) => updateField('gstNo', e.target.value.toUpperCase())}
              placeholder="e.g. 29AABCI1681G1Z9"
              className={`${inputClass('gstNo')} uppercase`}
            />
            {errors.gstNo && <p className="mt-1 text-[11px] text-red-600">{errors.gstNo}</p>}
          </div>

          <div>
            <label htmlFor="clientStatus" className={labelClass}>
              Status
            </label>
            <select
              id="clientStatus"
              value={form.status}
              onChange={(e) => updateField('status', e.target.value as ClientStatus)}
              className={inputClass('status')}
            >
              {STATUS_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>
        </div>
      </form>
        </div>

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
            form="client-form"
            className="rounded bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
};
