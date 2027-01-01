import { useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { useHRMS } from '../../context/HRMSContext';
import type { EmploymentStatus, MasterEmployee, Salutation } from '../../types/hrms';
import { getFullName, isValidEmail, isValidPhone, isValidPinCode } from '../../utils/formatters';
import { Drawer } from '../ui/Drawer';

const control = 'mt-1 block h-9 w-full rounded border border-neutral-300 bg-white px-2.5 text-xs font-normal text-neutral-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';
const section = 'grid gap-3 sm:grid-cols-2 md:grid-cols-3';
const heading = 'col-span-full border-b border-neutral-200 pb-2 text-sm font-semibold text-neutral-900';

function Field({ label, name, required = true, ...props }: InputHTMLAttributes<HTMLInputElement> & {
  name: keyof MasterEmployee;
  label: string;
}) {
  return <label>{label}{required && ' *'}
    <input name={name} required={required} className={control} {...props} />
  </label>;
}

export function AddEmployeeDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { state, addMasterEmployee } = useHRMS();
  const [error, setError] = useState('');
  const [clientName, setClientName] = useState('');
  const client = state.clients.find((c) => c.clientName === clientName);
  const orders = state.purchaseOrders.filter((po) => po.status !== 'Expired' &&
    (po.clientName === clientName || po.clientId === client?.id));
  const today = new Date().toLocaleDateString('sv-SE');
  const suggestions = {
    clientName: [...state.clients.filter((c) => c.status === 'Active').map((c) => c.clientName),
      ...state.masterEmployees.map((e) => e.clientName)],
    department: state.masterEmployees.map((e) => e.department),
    designation: state.masterEmployees.map((e) => e.designation),
    reportingManager: state.masterEmployees.filter((e) => e.employmentStatus === 'Active').map(getFullName),
    workLocation: state.masterEmployees.map((e) => e.workLocation),
    employmentType: state.masterEmployees.map((e) => e.employmentType),
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const text = (key: keyof MasterEmployee) => String(fields.get(key) ?? '').trim();
    for (const field of form.querySelectorAll<HTMLInputElement>('[required]')) {
      if (!field.value.trim()) {
        field.focus();
        return setError('Complete all required fields.');
      }
    }
    if (!isValidEmail(text('email'))) return setError('Enter a valid email address.');
    if (!/^[+0-9 ()-]+$/.test(text('phone')) || !isValidPhone(text('phone'))) {
      return setError('Enter a phone number with 10 to 12 digits.');
    }
    if (!isValidPinCode(text('pinCode'))) return setError('Enter a six-digit PIN code.');
    if (text('dateOfBirth') >= text('dateOfJoining')) return setError('Date of birth must be before the joining date.');
    const po = orders.find((order) => order.id === text('poId'));
    const result = addMasterEmployee({
      salutation: text('salutation') as Salutation,
      firstName: text('firstName'), lastName: text('lastName'), fatherName: text('fatherName'),
      dateOfBirth: text('dateOfBirth'), gender: text('gender'), email: text('email'), phone: text('phone'),
      designation: text('designation'), department: text('department'), dateOfJoining: text('dateOfJoining'),
      employmentStatus: text('employmentStatus') as EmploymentStatus, employmentType: text('employmentType'),
      reportingManager: text('reportingManager'), workLocation: text('workLocation'),
      clientId: client?.id, clientName: text('clientName'), poId: po?.id, poNumber: po?.poNumber,
      addressLine1: text('addressLine1'), addressLine2: text('addressLine2'), city: text('city'),
      state: text('state'), pinCode: text('pinCode'), bankName: text('bankName'), accountNumber: text('accountNumber'),
      ifscCode: text('ifscCode').toUpperCase(), panNumber: text('panNumber').toUpperCase(),
      annualCtc: Number(text('annualCtc')),
    });
    if (result.error) return setError(result.error);
    onSaved();
  }

  return (
    <Drawer open centered widthClass="max-w-3xl" onClose={onClose} title="Add Employee"
      subtitle="Fields marked * are required. An employee ID will be assigned on save."
      footer={<>
        {error && <p role="alert" className="mr-auto text-xs text-red-700">{error}</p>}
        <button type="button" className="rounded border bg-white px-3 py-2 text-xs hover:bg-neutral-100" onClick={onClose}>Cancel</button>
        <button type="submit" form="add-master-employee" className="rounded bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700">Save</button>
      </>}>
      <form id="add-master-employee" onSubmit={submit} onInput={() => setError('')}
        className="space-y-5 text-xs font-medium text-neutral-700">
        {Object.entries(suggestions).map(([key, options]) => (
          <datalist key={key} id={`employee-${key}`}>
            {[...new Set(options.filter(Boolean))].sort().map((value) => <option key={value} value={value} />)}
          </datalist>
        ))}
        <section className={section}>
          <h3 className={heading}>Personal and contact details</h3>
          <label>Salutation *
            <select required name="salutation" className={control} defaultValue="">
              <option value="">Select</option><option>Mr.</option><option>Ms.</option><option>Mrs.</option><option>Dr.</option>
            </select>
          </label>
          <Field label="First name" name="firstName" />
          <Field label="Last name" name="lastName" required={false} />
          <Field label="Father’s name" name="fatherName" />
          <Field label="Date of birth" name="dateOfBirth" type="date" max={today} />
          <label>Gender *
            <select required name="gender" className={control} defaultValue="">
              <option value="">Select</option><option>Female</option><option>Male</option><option>Other</option><option>Prefer not to say</option>
            </select>
          </label>
          <Field label="Email" name="email" type="email" />
          <Field label="Phone" name="phone" type="tel" />
          <Field label="PAN number" name="panNumber" pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]" placeholder="ABCDE1234F" />
        </section>
        <section className={section}>
          <h3 className={heading}>Employment</h3>
          <Field label="Job title" name="designation" list="employee-designation" />
          <Field label="Division" name="department" list="employee-department" />
          <Field label="Date of joining" name="dateOfJoining" type="date" />
          <label>Status *
            <select name="employmentStatus" className={control} required>
              <option>Active</option><option>On Notice</option><option>Inactive</option>
            </select>
          </label>
          <Field label="Employment type" name="employmentType" list="employee-employmentType" defaultValue="Full-Time" />
          <Field label="Reporting manager" name="reportingManager" list="employee-reportingManager" />
          <Field label="Work location" name="workLocation" list="employee-workLocation" />
          <Field label="Client / Cost center" name="clientName" list="employee-clientName"
            value={clientName} onChange={(e) => setClientName(e.target.value)} />
          <label>PO number
            <select key={clientName} className={control} name="poId" disabled={!orders.length}>
              <option value="">Unassigned</option>
              {orders.map((po) => <option key={po.id} value={po.id}>{po.poNumber}</option>)}
            </select>
          </label>
        </section>
        <section className={section}>
          <h3 className={heading}>Address</h3>
          <Field label="Address line 1" name="addressLine1" />
          <Field label="Address line 2" name="addressLine2" required={false} />
          <Field label="City" name="city" />
          <Field label="State" name="state" />
          <Field label="PIN code" name="pinCode" inputMode="numeric" pattern="[0-9]{6}" />
        </section>
        <section className={section}>
          <h3 className={heading}>Bank and compensation</h3>
          <Field label="Bank name" name="bankName" />
          <Field label="Account number" name="accountNumber" inputMode="numeric" pattern="[0-9]+" />
          <Field label="IFSC code" name="ifscCode" pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}" placeholder="ABCD0123456" />
          <Field label="Annual CTC (₹)" name="annualCtc" type="number" min="1" step="0.01" />
        </section>
      </form>
    </Drawer>
  );
}
