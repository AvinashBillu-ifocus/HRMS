import React from 'react';
import type { ClientExtendedFields } from '../../types/hrms';

export const WORKWEEK_OPTIONS = [
  'Mon – Fri (5 days)',
  'Mon – Sat (6 days)',
  'Sun – Thu (5 days)',
];

export const HOLIDAY_CALENDAR_OPTIONS = [
  'Start a new client calendar',
  'India Standard Holiday Calendar',
  'Bengaluru Location Calendar',
  'Client Custom Calendar',
];

export const ACCESS_TEMPLATE_OPTIONS = [
  'Standard Client Access',
  'Restricted Finance Access',
  'Delivery Manager Full Access',
];

export const TIMESHEET_FILLING_OPTIONS = [
  'Employees fill their timesheets individually',
  'Timesheet received from the client',
  'Both: employees fill, some timesheets come from the client',
];

export const TIMESHEET_FORMAT_OPTIONS = [
  'Normal format',
  'Client format',
  'Normal format and client format',
];

export const TIMESHEET_APPROVAL_OPTIONS = [
  'Employee takes approval from the client manager',
  'We fill the timesheet and share it with the invoice',
  'Approved timesheet received from the client (revalidated against leave)',
];

export const INVOICE_PREP_OPTIONS = [
  'Normal invoice',
  'Invoice based on SAP ID',
  'Excel format',
];

export const INVOICE_BULK_OPTIONS = ['Individually', 'Bulk invoice'];

export const INVOICE_APPLIES_OPTIONS = [
  'Allowance',
  'Client ID',
  'Manually add one leave from iFocus',
];

interface ClientRulesSectionProps {
  values: ClientExtendedFields;
  ownerOptions: string[];
  showExtendedOwners?: boolean;
  disabled?: boolean;
  onChange: <K extends keyof ClientExtendedFields>(
    key: K,
    value: ClientExtendedFields[K],
  ) => void;
}

export const ClientRulesSection: React.FC<ClientRulesSectionProps> = ({
  values,
  ownerOptions,
  showExtendedOwners = false,
  disabled = false,
  onChange,
}) => {
  const toggleApplies = (label: string) => {
    if (disabled) return;
    const current = values.invoicingApplies ?? [];
    const next = current.includes(label)
      ? current.filter((item) => item !== label)
      : [...current, label];
    onChange('invoicingApplies', next);
  };

  return (
    <fieldset disabled={disabled} className="space-y-6 disabled:opacity-90">
      {/* Timesheet rules */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Timesheet rules</h2>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3 text-xs">
          <div className="space-y-2">
            <div className="font-medium text-slate-700">
              Individually / bulk / client sharing <span className="text-red-500">*</span>
            </div>
            {TIMESHEET_FILLING_OPTIONS.map((opt) => (
              <label key={opt} className="flex items-start gap-2 cursor-pointer text-slate-800">
                <input
                  type="radio"
                  name="timesheetFillingMode"
                  checked={(values.timesheetFillingMode ?? TIMESHEET_FILLING_OPTIONS[0]) === opt}
                  onChange={() => onChange('timesheetFillingMode', opt)}
                  className="mt-0.5 text-blue-600 focus:ring-blue-500"
                />
                <span>{opt}</span>
              </label>
            ))}
          </div>

          <div className="space-y-2">
            <div className="font-medium text-slate-700">
              Format <span className="text-red-500">*</span>
            </div>
            {TIMESHEET_FORMAT_OPTIONS.map((opt) => (
              <label key={opt} className="flex items-start gap-2 cursor-pointer text-slate-800">
                <input
                  type="radio"
                  name="timesheetFormat"
                  checked={(values.timesheetFormat ?? TIMESHEET_FORMAT_OPTIONS[0]) === opt}
                  onChange={() => onChange('timesheetFormat', opt)}
                  className="mt-0.5 text-blue-600 focus:ring-blue-500"
                />
                <span>{opt}</span>
              </label>
            ))}
          </div>

          <div className="space-y-2">
            <div className="font-medium text-slate-700">
              Approval from the client <span className="text-red-500">*</span>
            </div>
            {TIMESHEET_APPROVAL_OPTIONS.map((opt) => (
              <label key={opt} className="flex items-start gap-2 cursor-pointer text-slate-800">
                <input
                  type="radio"
                  name="timesheetApprovalMode"
                  checked={(values.timesheetApprovalMode ?? TIMESHEET_APPROVAL_OPTIONS[0]) === opt}
                  onChange={() => onChange('timesheetApprovalMode', opt)}
                  className="mt-0.5 text-blue-600 focus:ring-blue-500"
                />
                <span>{opt}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Workweek</label>
            <select
              value={values.workweek ?? ''}
              onChange={(e) => onChange('workweek', e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Select workweek...</option>
              {WORKWEEK_OPTIONS.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Holiday calendar <span className="text-red-500">*</span>
            </label>
            <select
              value={values.holidayCalendar ?? 'Start a new client calendar'}
              onChange={(e) => onChange('holidayCalendar', e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {HOLIDAY_CALENDAR_OPTIONS.map((hc) => (
                <option key={hc} value={hc}>
                  {hc}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={values.followWhoFillsTimesheet ?? true}
            onChange={(e) => onChange('followWhoFillsTimesheet', e.target.checked)}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          <span>Follow &quot;who fills the timesheet&quot; when timesheets are generated</span>
        </label>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Remarks</label>
          <textarea
            rows={3}
            value={values.timesheetRemarks ?? ''}
            onChange={(e) => onChange('timesheetRemarks', e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>
      </section>

      <hr className="border-slate-200" />

      {/* Invoicing rules */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Invoicing rules</h2>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3 text-xs">
          <div className="space-y-2">
            <div className="font-medium text-slate-700">
              Invoice preparation <span className="text-red-500">*</span>
            </div>
            {INVOICE_PREP_OPTIONS.map((opt) => (
              <label key={opt} className="flex items-start gap-2 cursor-pointer text-slate-800">
                <input
                  type="radio"
                  name="invoicePreparation"
                  checked={(values.invoicePreparation ?? INVOICE_PREP_OPTIONS[0]) === opt}
                  onChange={() => onChange('invoicePreparation', opt)}
                  className="mt-0.5 text-blue-600 focus:ring-blue-500"
                />
                <span>{opt}</span>
              </label>
            ))}
          </div>

          <div className="space-y-2">
            <div className="font-medium text-slate-700">
              Bulk / individually <span className="text-red-500">*</span>
            </div>
            {INVOICE_BULK_OPTIONS.map((opt) => (
              <label key={opt} className="flex items-start gap-2 cursor-pointer text-slate-800">
                <input
                  type="radio"
                  name="invoiceBulkMode"
                  checked={(values.invoiceBulkMode ?? 'Individually') === opt}
                  onChange={() => onChange('invoiceBulkMode', opt)}
                  className="mt-0.5 text-blue-600 focus:ring-blue-500"
                />
                <span>{opt}</span>
              </label>
            ))}
          </div>

          <div className="space-y-2">
            <div className="font-medium text-slate-700">Tick what applies</div>
            <div className="flex flex-wrap gap-3 rounded-lg border border-slate-200 p-3">
              {INVOICE_APPLIES_OPTIONS.map((opt) => (
                <label
                  key={opt}
                  className="inline-flex items-center gap-2 cursor-pointer text-slate-800"
                >
                  <input
                    type="checkbox"
                    checked={(values.invoicingApplies ?? []).includes(opt)}
                    onChange={() => toggleApplies(opt)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>{opt}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      </section>

      <hr className="border-slate-200" />

      {/* Owners */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Owners</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              ADM (account delivery manager) <span className="text-red-500">*</span>
            </label>
            <select
              value={values.adm ?? ''}
              onChange={(e) => onChange('adm', e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Select ADM...</option>
              {ownerOptions.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Account manager
            </label>
            <select
              value={values.accountManager ?? ''}
              onChange={(e) => onChange('accountManager', e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Select account manager...</option>
              {ownerOptions.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">P&amp;L owner</label>
            <select
              value={values.pnlOwner ?? ''}
              onChange={(e) => onChange('pnlOwner', e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Select P&amp;L owner...</option>
              {ownerOptions.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </div>

          {showExtendedOwners && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Default reporting manager
                </label>
                <select
                  value={values.defaultReportingManager ?? ''}
                  onChange={(e) => onChange('defaultReportingManager', e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Select reporting manager...</option>
                  {ownerOptions.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Default timesheet manager
                </label>
                <select
                  value={values.defaultTimesheetManager ?? ''}
                  onChange={(e) => onChange('defaultTimesheetManager', e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Select timesheet manager...</option>
                  {ownerOptions.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Access template
                </label>
                <select
                  value={values.accessTemplate ?? ''}
                  onChange={(e) => onChange('accessTemplate', e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Select access template...</option>
                  {ACCESS_TEMPLATE_OPTIONS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>
      </section>
    </fieldset>
  );
};
