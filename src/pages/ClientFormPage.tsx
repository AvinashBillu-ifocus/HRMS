import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import type { ClientFormData } from '../types/hrms';
import { getFullName, isValidEmail, isValidGstNo } from '../utils/formatters';

const KIND_OPTIONS = ['Client', 'Vendor', 'Partner', 'Internal'];
const IFOCUS_LOCATIONS = [
  'Bengaluru',
  'Chennai',
  'Hyderabad',
  'Mumbai',
  'Pune',
  'Delhi NCR',
  'Multiple Locations',
];
const INDIAN_STATES = [
  'Karnataka',
  'Maharashtra',
  'Tamil Nadu',
  'Telangana',
  'Delhi',
  'Gujarat',
  'Haryana',
  'Kerala',
  'Rajasthan',
  'Uttar Pradesh',
  'West Bengal',
];
const BILLING_ENTITIES = [
  'iFocus Systec India Pvt Ltd',
  'iFocus Systec Global Pte Ltd',
  'iFocus Systec Inc',
];
const CURRENCY_OPTIONS = ['INR', 'USD', 'EUR', 'GBP', 'SGD'];
const BUSINESS_UNITS = [
  'Staffing & Consulting',
  'Engineering Services',
  'QA & Automation',
  'Digital Transformation',
  'Enterprise ERP',
];
const INVOICE_DELIVERY_OPTIONS = ['E-mail', 'Client Portal', 'Physical & E-mail'];
const WORKWEEK_OPTIONS = ['Mon – Fri (5 days)', 'Mon – Sat (6 days)', 'Sun – Thu (5 days)'];
const HOLIDAY_CALENDAR_OPTIONS = [
  'Start a new client calendar',
  'India Standard Holiday Calendar',
  'Bengaluru Location Calendar',
  'Client Custom Calendar',
];
const ACCESS_TEMPLATE_OPTIONS = [
  'Standard Client Access',
  'Restricted Finance Access',
  'Delivery Manager Full Access',
];

const TIMESHEET_FILLING_OPTIONS = [
  'Employees fill their timesheets individually',
  'Timesheet received from the client',
  'Both: employees fill, some timesheets come from the client',
];
const TIMESHEET_FORMAT_OPTIONS = [
  'Normal format',
  'Client format',
  'Normal format and client format',
];
const TIMESHEET_APPROVAL_OPTIONS = [
  'Employee takes approval from the client manager',
  'We fill the timesheet and share it with the invoice',
  'Approved timesheet received from the client (revalidated against leave)',
];
const INVOICE_PREP_OPTIONS = ['Normal invoice', 'Invoice based on SAP ID', 'Excel format'];
const INVOICE_BULK_OPTIONS = ['Individually', 'Bulk invoice'];
const INVOICE_APPLIES_OPTIONS = [
  'Allowance',
  'Client ID',
  'Manually add one leave from iFocus',
];

export const ClientFormPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { state, nextClientIdPreview, addClient, updateClient, pushToast } = useHRMS();

  const existingClient = useMemo(
    () => (id ? state.clients.find((c) => c.id === id) ?? null : null),
    [id, state.clients],
  );

  const ownerOptions = useMemo(() => {
    const set = new Set<string>([
      'Priya Nair',
      'Vikram Kulkarni',
      'Ananya Rao',
      'Shreeranjini H N',
      'Roopashree M',
      'Divya A',
      'Arjun T R',
    ]);
    for (const emp of state.masterEmployees) {
      set.add(getFullName(emp));
      if (emp.reportingManager) set.add(emp.reportingManager);
    }
    return Array.from(set).sort();
  }, [state.masterEmployees]);

  const [form, setForm] = useState<ClientFormData>(() => {
    if (existingClient) {
      return {
        clientName: existingClient.clientName,
        legalName: existingClient.legalName ?? '',
        kind: existingClient.kind ?? 'Client',
        shortName: existingClient.shortName ?? '',
        industry: existingClient.industry ?? '',
        website: existingClient.website ?? '',
        emailDomains: existingClient.emailDomains ?? '',
        contactPerson: existingClient.contactPerson ?? '',
        email: existingClient.email ?? '',
        addressLine1: existingClient.addressLine1 ?? '',
        addressLine2: existingClient.addressLine2 ?? '',
        city: existingClient.city ?? '',
        state: existingClient.state ?? '',
        pinCode: existingClient.pinCode ?? '',
        country: existingClient.country ?? 'India',
        servingLocations: existingClient.servingLocations ?? '',
        location: existingClient.location ?? '',
        gstNo: existingClient.gstNo ?? '',
        panNo: existingClient.panNo ?? '',
        placeOfSupply: existingClient.placeOfSupply ?? '',
        billingLegalEntity: existingClient.billingLegalEntity ?? '',
        currency: existingClient.currency ?? 'INR',
        businessUnit: existingClient.businessUnit ?? '',
        invoiceDelivery: existingClient.invoiceDelivery ?? 'E-mail',
        paymentTermsDays: existingClient.paymentTermsDays ?? '30',
        agreementStartDate: existingClient.agreementStartDate ?? '',
        agreementEndDate: existingClient.agreementEndDate ?? '',
        notes: existingClient.notes ?? '',
        timesheetFillingMode:
          existingClient.timesheetFillingMode ?? TIMESHEET_FILLING_OPTIONS[0],
        timesheetFormat: existingClient.timesheetFormat ?? TIMESHEET_FORMAT_OPTIONS[0],
        timesheetApprovalMode:
          existingClient.timesheetApprovalMode ?? TIMESHEET_APPROVAL_OPTIONS[0],
        workweek: existingClient.workweek ?? '',
        holidayCalendar: existingClient.holidayCalendar ?? 'Start a new client calendar',
        followWhoFillsTimesheet: existingClient.followWhoFillsTimesheet ?? true,
        timesheetRemarks: existingClient.timesheetRemarks ?? '',
        invoicePreparation: existingClient.invoicePreparation ?? INVOICE_PREP_OPTIONS[0],
        invoiceBulkMode: existingClient.invoiceBulkMode ?? 'Individually',
        invoicingApplies: existingClient.invoicingApplies ?? [],
        adm: existingClient.adm ?? '',
        accountManager: existingClient.accountManager ?? '',
        pnlOwner: existingClient.pnlOwner ?? '',
        defaultReportingManager: existingClient.defaultReportingManager ?? '',
        defaultTimesheetManager: existingClient.defaultTimesheetManager ?? '',
        accessTemplate: existingClient.accessTemplate ?? '',
        status: existingClient.status,
      };
    }

    return {
      clientName: '',
      legalName: '',
      kind: 'Client',
      shortName: '',
      industry: '',
      website: '',
      emailDomains: '',
      contactPerson: '',
      email: '',
      addressLine1: '',
      addressLine2: '',
      city: '',
      state: '',
      pinCode: '',
      country: 'India',
      servingLocations: '',
      location: '',
      gstNo: '',
      panNo: '',
      placeOfSupply: '',
      billingLegalEntity: '',
      currency: 'INR',
      businessUnit: '',
      invoiceDelivery: 'E-mail',
      paymentTermsDays: '30',
      agreementStartDate: '',
      agreementEndDate: '',
      notes: '',
      timesheetFillingMode: TIMESHEET_FILLING_OPTIONS[0],
      timesheetFormat: TIMESHEET_FORMAT_OPTIONS[0],
      timesheetApprovalMode: TIMESHEET_APPROVAL_OPTIONS[0],
      workweek: '',
      holidayCalendar: 'Start a new client calendar',
      followWhoFillsTimesheet: true,
      timesheetRemarks: '',
      invoicePreparation: INVOICE_PREP_OPTIONS[0],
      invoiceBulkMode: 'Individually',
      invoicingApplies: [],
      adm: '',
      accountManager: '',
      pnlOwner: '',
      defaultReportingManager: '',
      defaultTimesheetManager: '',
      accessTemplate: '',
      status: 'Active',
    };
  });

  const [dirty, setDirty] = useState(false);

  const updateField = <K extends keyof ClientFormData>(key: K, value: ClientFormData[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const toggleApplies = (label: string) => {
    const current = form.invoicingApplies ?? [];
    const next = current.includes(label)
      ? current.filter((item) => item !== label)
      : [...current, label];
    updateField('invoicingApplies', next);
  };

  const handleSave = (submitForApproval: boolean) => {
    if (!form.clientName.trim()) {
      pushToast('error', 'Client name is required');
      return;
    }
    if (submitForApproval && !form.adm?.trim()) {
      pushToast('error', 'ADM (account delivery manager) is required');
      return;
    }
    if (form.email.trim() && !isValidEmail(form.email.trim())) {
      pushToast('error', 'Please enter a valid contact email address');
      return;
    }
    if (form.gstNo.trim() && !isValidGstNo(form.gstNo.trim())) {
      pushToast('error', 'Please enter a valid 15-character GSTIN');
      return;
    }

    const composedLocation =
      form.location.trim() ||
      [form.city?.trim(), form.state?.trim()].filter(Boolean).join(', ') ||
      form.servingLocations?.trim() ||
      form.country?.trim() ||
      'India';

    const payload: ClientFormData = {
      ...form,
      location: composedLocation,
      contactPerson: form.contactPerson.trim() || form.adm?.trim() || 'Client Contact',
      email:
        form.email.trim() ||
        `contact@${form.clientName.trim().toLowerCase().replace(/[^a-z0-9]/g, '') || 'client'}.com`,
      status: submitForApproval ? 'Active' : 'Inactive',
    };

    if (existingClient) {
      const res = updateClient(existingClient.id, payload);
      if (res.success) navigate('/clients');
    } else {
      const res = addClient(payload);
      if (res.success) navigate('/clients');
    }
  };

  return (
    <div className="space-y-4 pb-20">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/clients')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Clients
          </button>
          <div>
            <h1 className="text-lg font-bold text-slate-900 tracking-tight">
              {existingClient ? `Edit Client — ${existingClient.clientName}` : 'Add Client'}
            </h1>
            <p className="text-xs text-slate-500">
              Client ID: {existingClient ? existingClient.clientId : nextClientIdPreview}
            </p>
          </div>
        </div>
      </div>

      {/* Main Full-Page Form Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-6">
        {/* 1. Basic details */}
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Basic details</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Client name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={form.clientName}
                onChange={(e) => updateField('clientName', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Legal name</label>
              <input
                type="text"
                value={form.legalName ?? ''}
                onChange={(e) => updateField('legalName', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kind <span className="text-red-500">*</span>
              </label>
              <select
                value={form.kind ?? 'Client'}
                onChange={(e) => updateField('kind', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {KIND_OPTIONS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Short name</label>
              <input
                type="text"
                value={form.shortName ?? ''}
                onChange={(e) => updateField('shortName', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Industry</label>
              <input
                type="text"
                value={form.industry ?? ''}
                onChange={(e) => updateField('industry', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Website</label>
              <input
                type="text"
                value={form.website ?? ''}
                onChange={(e) => updateField('website', e.target.value)}
                placeholder="https://example.com"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                E-mail domains
              </label>
              <input
                type="text"
                value={form.emailDomains ?? ''}
                onChange={(e) => updateField('emailDomains', e.target.value)}
                placeholder="example.com; example.in"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Contact person
              </label>
              <input
                type="text"
                value={form.contactPerson}
                onChange={(e) => updateField('contactPerson', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Contact email
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => updateField('email', e.target.value)}
                placeholder="contact@example.com"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>
        </section>

        <hr className="border-slate-200" />

        {/* 2. Address & tax */}
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Address &amp; tax</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Address line 1
              </label>
              <input
                type="text"
                value={form.addressLine1 ?? ''}
                onChange={(e) => updateField('addressLine1', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Address line 2
              </label>
              <input
                type="text"
                value={form.addressLine2 ?? ''}
                onChange={(e) => updateField('addressLine2', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
              <input
                type="text"
                value={form.city ?? ''}
                onChange={(e) => updateField('city', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">State</label>
              <input
                type="text"
                value={form.state ?? ''}
                onChange={(e) => updateField('state', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">PIN code</label>
              <input
                type="text"
                value={form.pinCode ?? ''}
                onChange={(e) => updateField('pinCode', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Country</label>
              <input
                type="text"
                value={form.country ?? 'India'}
                onChange={(e) => updateField('country', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                iFocus locations serving this client
              </label>
              <select
                value={form.servingLocations ?? ''}
                onChange={(e) => updateField('servingLocations', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="">Select location...</option>
                {IFOCUS_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">GSTIN</label>
              <input
                type="text"
                value={form.gstNo}
                onChange={(e) => updateField('gstNo', e.target.value.toUpperCase())}
                placeholder="29ABCDE1234F1Z5"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">PAN</label>
              <input
                type="text"
                value={form.panNo ?? ''}
                onChange={(e) => updateField('panNo', e.target.value.toUpperCase())}
                placeholder="ABCDE1234F"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Place of supply (state)
              </label>
              <select
                value={form.placeOfSupply ?? ''}
                onChange={(e) => updateField('placeOfSupply', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="">Select state...</option>
                {INDIAN_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        <hr className="border-slate-200" />

        {/* 3. Billing & contract */}
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Billing &amp; contract</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Billing legal entity
              </label>
              <select
                value={form.billingLegalEntity ?? ''}
                onChange={(e) => updateField('billingLegalEntity', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="">Select legal entity...</option>
                {BILLING_ENTITIES.map((ent) => (
                  <option key={ent} value={ent}>
                    {ent}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Currency <span className="text-red-500">*</span>
              </label>
              <select
                value={form.currency ?? 'INR'}
                onChange={(e) => updateField('currency', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {CURRENCY_OPTIONS.map((cur) => (
                  <option key={cur} value={cur}>
                    {cur}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Business unit
              </label>
              <select
                value={form.businessUnit ?? ''}
                onChange={(e) => updateField('businessUnit', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="">Select business unit...</option>
                {BUSINESS_UNITS.map((bu) => (
                  <option key={bu} value={bu}>
                    {bu}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Invoice delivery <span className="text-red-500">*</span>
              </label>
              <select
                value={form.invoiceDelivery ?? 'E-mail'}
                onChange={(e) => updateField('invoiceDelivery', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {INVOICE_DELIVERY_OPTIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment terms (days)
              </label>
              <input
                type="number"
                value={form.paymentTermsDays ?? '30'}
                onChange={(e) => updateField('paymentTermsDays', e.target.value)}
                placeholder="30"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Contract start
              </label>
              <input
                type="date"
                value={form.agreementStartDate}
                onChange={(e) => updateField('agreementStartDate', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Contract end
              </label>
              <input
                type="date"
                value={form.agreementEndDate}
                onChange={(e) => updateField('agreementEndDate', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
              <textarea
                rows={3}
                value={form.notes ?? ''}
                onChange={(e) => updateField('notes', e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>
        </section>

        <hr className="border-slate-200" />

        {/* 4. Timesheet rules */}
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
                    checked={form.timesheetFillingMode === opt}
                    onChange={() => updateField('timesheetFillingMode', opt)}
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
                    checked={form.timesheetFormat === opt}
                    onChange={() => updateField('timesheetFormat', opt)}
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
                    checked={form.timesheetApprovalMode === opt}
                    onChange={() => updateField('timesheetApprovalMode', opt)}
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
                value={form.workweek ?? ''}
                onChange={(e) => updateField('workweek', e.target.value)}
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
                value={form.holidayCalendar ?? 'Start a new client calendar'}
                onChange={(e) => updateField('holidayCalendar', e.target.value)}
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
              checked={form.followWhoFillsTimesheet ?? true}
              onChange={(e) => updateField('followWhoFillsTimesheet', e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>Follow &quot;who fills the timesheet&quot; when timesheets are generated</span>
          </label>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Remarks</label>
            <textarea
              rows={3}
              value={form.timesheetRemarks ?? ''}
              onChange={(e) => updateField('timesheetRemarks', e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </section>

        <hr className="border-slate-200" />

        {/* 5. Invoicing rules */}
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
                    checked={form.invoicePreparation === opt}
                    onChange={() => updateField('invoicePreparation', opt)}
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
                    checked={form.invoiceBulkMode === opt}
                    onChange={() => updateField('invoiceBulkMode', opt)}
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
                      checked={(form.invoicingApplies ?? []).includes(opt)}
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

        {/* 6. Owners */}
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Owners</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ADM (account delivery manager) <span className="text-red-500">*</span>
              </label>
              <select
                value={form.adm ?? ''}
                onChange={(e) => updateField('adm', e.target.value)}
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
                value={form.accountManager ?? ''}
                onChange={(e) => updateField('accountManager', e.target.value)}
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
                value={form.pnlOwner ?? ''}
                onChange={(e) => updateField('pnlOwner', e.target.value)}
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

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Default reporting manager
              </label>
              <select
                value={form.defaultReportingManager ?? ''}
                onChange={(e) => updateField('defaultReportingManager', e.target.value)}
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
                value={form.defaultTimesheetManager ?? ''}
                onChange={(e) => updateField('defaultTimesheetManager', e.target.value)}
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
                value={form.accessTemplate ?? ''}
                onChange={(e) => updateField('accessTemplate', e.target.value)}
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
          </div>
        </section>
      </div>

      {/* Bottom Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3 shadow-sm">
        <span className="text-xs text-slate-500">
          {dirty ? 'Unsaved changes' : 'Ready'}
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/clients')}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => handleSave(false)}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
          >
            Save draft
          </button>
          <button
            type="button"
            onClick={() => handleSave(true)}
            className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            Save and submit for approval
          </button>
        </div>
      </div>
    </div>
  );
};
