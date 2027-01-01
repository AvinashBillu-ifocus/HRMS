import React, { useEffect, useState } from 'react';
import { Drawer } from '../ui/Drawer';
import type { CandidateFormData, OfferedCandidate, Salutation } from '../../types/hrms';
import { isValidEmail, isValidPhone, isValidPinCode } from '../../utils/formatters';

interface CandidateFormDrawerProps {
  open: boolean;
  onClose: () => void;
  candidateIdPreview: string;
  editingCandidate?: OfferedCandidate | null;
  onSave: (form: CandidateFormData) => void;
}

const SALUTATIONS: Salutation[] = ['Mr.', 'Ms.', 'Mrs.', 'Dr.'];

function createInitialForm(candidate?: OfferedCandidate | null): CandidateFormData {
  if (candidate) {
    return {
      salutation: candidate.salutation,
      firstName: candidate.firstName,
      lastName: candidate.lastName,
      fatherName: candidate.fatherName,
      email: candidate.email,
      phone: candidate.phone,
      addressLine1: candidate.addressLine1,
      addressLine2: candidate.addressLine2,
      city: candidate.city,
      state: candidate.state,
      pinCode: candidate.pinCode,
      designation: candidate.designation,
      annualCtc: String(candidate.annualCtc),
      dateOfJoining: candidate.dateOfJoining,
      offerLetterDate: candidate.offerLetterDate,
    };
  }
  const today = new Date().toISOString().split('T')[0];
  return {
    salutation: 'Mr.',
    firstName: '',
    lastName: '',
    fatherName: '',
    email: '',
    phone: '',
    addressLine1: '',
    addressLine2: '',
    city: '',
    state: '',
    pinCode: '',
    designation: '',
    annualCtc: '',
    dateOfJoining: '',
    offerLetterDate: today,
  };
}

export const CandidateFormDrawer: React.FC<CandidateFormDrawerProps> = ({
  open,
  onClose,
  candidateIdPreview,
  editingCandidate,
  onSave,
}) => {
  const [form, setForm] = useState<CandidateFormData>(() => createInitialForm(editingCandidate));
  const [errors, setErrors] = useState<Partial<Record<keyof CandidateFormData, string>>>({});

  useEffect(() => {
    if (open) {
      setForm(createInitialForm(editingCandidate));
      setErrors({});
    }
  }, [open, editingCandidate]);

  const updateField = <K extends keyof CandidateFormData>(key: K, value: CandidateFormData[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const validate = (): boolean => {
    const nextErrors: Partial<Record<keyof CandidateFormData, string>> = {};

    if (!form.firstName.trim()) nextErrors.firstName = 'First name is required.';
    if (!form.lastName.trim()) nextErrors.lastName = 'Last name is required.';
    if (!form.salutation) nextErrors.salutation = 'Salutation is required.';
    if (!form.fatherName.trim()) nextErrors.fatherName = "Father's name is required.";

    if (!form.email.trim()) {
      nextErrors.email = 'Email address is required.';
    } else if (!isValidEmail(form.email)) {
      nextErrors.email = 'Enter a valid email address.';
    }

    if (!form.phone.trim()) {
      nextErrors.phone = 'Phone number is required.';
    } else if (!isValidPhone(form.phone)) {
      nextErrors.phone = 'Enter a valid 10-digit phone number.';
    }

    if (!form.addressLine1.trim()) nextErrors.addressLine1 = 'Address Line 1 is required.';
    if (!form.city.trim()) nextErrors.city = 'City is required.';
    if (!form.state.trim()) nextErrors.state = 'State is required.';

    if (!form.pinCode.trim()) {
      nextErrors.pinCode = 'PIN code is required.';
    } else if (!isValidPinCode(form.pinCode)) {
      nextErrors.pinCode = 'PIN code must be 6 digits.';
    }

    if (!form.designation.trim()) nextErrors.designation = 'Designation is required.';
    if (!form.offerLetterDate) nextErrors.offerLetterDate = 'Offer letter date is required.';

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    onSave(form);
    onClose();
  };

  const inputClass = (field: keyof CandidateFormData) =>
    `w-full rounded border px-2.5 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:outline-none ${
      errors[field]
        ? 'border-red-500 focus:border-red-600'
        : 'border-neutral-300 focus:border-blue-600'
    }`;

  const labelClass = 'block text-[11px] font-medium text-neutral-700 mb-1';

  return (
    <Drawer
      centered={Boolean(editingCandidate)}
      open={open}
      onClose={onClose}
      title={editingCandidate ? 'Edit Offered Employee' : 'Add Offered Employee'}
      subtitle={
        editingCandidate
          ? `${editingCandidate.candidateId} — Editing offer-relevant details invalidates a previously generated offer letter.`
          : 'Fill in candidate details to create a new offered employee record.'
      }
      widthClass="max-w-2xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="offered-candidate-form"
            className="rounded bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            Save
          </button>
        </>
      }
    >
      <form id="offered-candidate-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={labelClass}>Candidate ID</label>
            <input
              type="text"
              value={editingCandidate ? editingCandidate.candidateId : candidateIdPreview}
              readOnly
              className="w-full rounded border border-neutral-200 bg-neutral-100 px-2.5 py-1.5 text-xs font-medium text-neutral-600 cursor-not-allowed"
            />
          </div>
          <div>
            <label className={labelClass}>
              Salutation <span className="text-red-600">*</span>
            </label>
            <select
              value={form.salutation}
              onChange={(e) => updateField('salutation', e.target.value as Salutation)}
              className={inputClass('salutation')}
            >
              {SALUTATIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>
              First Name <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={form.firstName}
              onChange={(e) => updateField('firstName', e.target.value)}
              placeholder="e.g. Aarav"
              className={inputClass('firstName')}
            />
            {errors.firstName && <p className="text-[11px] text-red-600 mt-0.5">{errors.firstName}</p>}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>
              Last Name <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={form.lastName}
              onChange={(e) => updateField('lastName', e.target.value)}
              placeholder="e.g. Sharma"
              className={inputClass('lastName')}
            />
            {errors.lastName && <p className="text-[11px] text-red-600 mt-0.5">{errors.lastName}</p>}
          </div>
          <div>
            <label className={labelClass}>
              Father&apos;s Name <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={form.fatherName}
              onChange={(e) => updateField('fatherName', e.target.value)}
              placeholder="e.g. Rajesh Sharma"
              className={inputClass('fatherName')}
            />
            {errors.fatherName && <p className="text-[11px] text-red-600 mt-0.5">{errors.fatherName}</p>}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>
              Email Address <span className="text-red-600">*</span>
            </label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => updateField('email', e.target.value)}
              placeholder="candidate@example.com"
              className={inputClass('email')}
            />
            {errors.email && <p className="text-[11px] text-red-600 mt-0.5">{errors.email}</p>}
          </div>
          <div>
            <label className={labelClass}>
              Phone Number <span className="text-red-600">*</span>
            </label>
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => updateField('phone', e.target.value)}
              placeholder="10-digit mobile number"
              className={inputClass('phone')}
            />
            {errors.phone && <p className="text-[11px] text-red-600 mt-0.5">{errors.phone}</p>}
          </div>
        </div>

        <div className="border-t border-neutral-200 pt-3">
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className={labelClass}>
                Address Line 1 <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={form.addressLine1}
                onChange={(e) => updateField('addressLine1', e.target.value)}
                placeholder="House / Flat No., Street"
                className={inputClass('addressLine1')}
              />
              {errors.addressLine1 && (
                <p className="text-[11px] text-red-600 mt-0.5">{errors.addressLine1}</p>
              )}
            </div>
            <div>
              <label className={labelClass}>Address Line 2</label>
              <input
                type="text"
                value={form.addressLine2}
                onChange={(e) => updateField('addressLine2', e.target.value)}
                placeholder="Landmark / Locality (optional)"
                className={inputClass('addressLine2')}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={labelClass}>
                  City <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={form.city}
                  onChange={(e) => updateField('city', e.target.value)}
                  placeholder="Bengaluru"
                  className={inputClass('city')}
                />
                {errors.city && <p className="text-[11px] text-red-600 mt-0.5">{errors.city}</p>}
              </div>
              <div>
                <label className={labelClass}>
                  State <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={form.state}
                  onChange={(e) => updateField('state', e.target.value)}
                  placeholder="Karnataka"
                  className={inputClass('state')}
                />
                {errors.state && <p className="text-[11px] text-red-600 mt-0.5">{errors.state}</p>}
              </div>
              <div>
                <label className={labelClass}>
                  PIN Code <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={form.pinCode}
                  onChange={(e) => updateField('pinCode', e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="560038"
                  className={inputClass('pinCode')}
                />
                {errors.pinCode && <p className="text-[11px] text-red-600 mt-0.5">{errors.pinCode}</p>}
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-neutral-200 pt-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>
                Designation <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={form.designation}
                onChange={(e) => updateField('designation', e.target.value)}
                placeholder="e.g. Senior Frontend Engineer"
                className={inputClass('designation')}
              />
              {errors.designation && (
                <p className="text-[11px] text-red-600 mt-0.5">{errors.designation}</p>
              )}
            </div>
            <div>
              <label className={labelClass}>
                Offer Letter Date <span className="text-red-600">*</span>
              </label>
              <input
                type="date"
                value={form.offerLetterDate}
                onChange={(e) => updateField('offerLetterDate', e.target.value)}
                className={inputClass('offerLetterDate')}
              />
              {errors.offerLetterDate && (
                <p className="text-[11px] text-red-600 mt-0.5">{errors.offerLetterDate}</p>
              )}
            </div>
          </div>
        </div>
      </form>
    </Drawer>
  );
};
