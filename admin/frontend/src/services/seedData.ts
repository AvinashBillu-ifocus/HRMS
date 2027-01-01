import type {
  ClientTimesheetSubmission,
  ClientTimesheetTemplate,
  HRMSState,
  JoiningCandidate,
  OfferedCandidate,
  TimesheetEntryCode,
  TimesheetRecord,
} from '../types/hrms';
import { convertAmountToIndianWords } from '../utils/numberToWords';
import { REAL_CLIENTS, REAL_MASTER_EMPLOYEES, REAL_PURCHASE_ORDERS } from './realSeedData';
import { getMonthWorkingDates } from '../utils/timesheetUtils';
import {
  populateEmploymentLetterTemplate,
  populateOfferTemplate,
  REQUIRED_ONBOARDING_FORMS,
} from '../templates/offerLetterTemplate';
import { buildEmploymentPdfFileName, buildOfferPdfFileName } from './pdfService';

import { masterEmployeesSeed } from '../data/workbookSeed';
import { getFullName } from '../utils/formatters';

// The original December fixtures predate the workbook roster. Only repair those
// exact sample identities, never a real submission or a different submitter.
const legacyTimesheets = [
  { id: 'ts-1', record: 'emp-1', code: 'IFS-EMP-1001', name: 'Ananya Rao', submission: 'tsa-2' },
  { id: 'ts-2', record: 'emp-2', code: 'IFS-EMP-1002', name: 'Siddharth Verma', submission: 'tsa-6' },
  { id: 'ts-3', record: 'emp-4', code: 'IFS-EMP-1004', name: 'Arjun Reddy', submission: '' },
];

// Reset only the original December demo submission. Later submissions have their own audit IDs.
function restoreJayanthDraft(record: TimesheetRecord): TimesheetRecord {
  if (record.id !== 'ts-1' || record.month !== '2026-12' || record.employeeId !== '20261778' ||
      record.status !== 'Manager Approval' ||
      record.auditHistory.map(entry => entry.id).join(',') !== 'tsa-1,tsa-2,tsa-3,tsa-4') return record;

  return {
    ...record,
    status: 'Draft',
    submittedAt: undefined,
    financeReviewedBy: undefined,
    financeVerifiedAt: undefined,
    financeRemarks: undefined,
    auditHistory: record.auditHistory.slice(0, 1),
    updatedAt: record.createdAt,
  };
}

export function resolveSeedTimesheets(records: TimesheetRecord[], employees: HRMSState['masterEmployees']) {
  return records.map(record => {
    const legacy = legacyTimesheets.find(sample =>
      record.month === '2026-12' && record.id === sample.id && record.employeeRecordId === sample.record &&
      record.employeeId === sample.code && record.employeeName === sample.name
    );
    if (!legacy || employees.some(employee => employee.employeeId === legacy.code)) return record;
    const employee = employees.find(item => item.id === record.employeeRecordId);
    if (!employee || !masterEmployeesSeed.some(item => item.id === employee.id && item.employeeId === employee.employeeId)) {
      return record;
    }
    const employeeName = getFullName(employee);
    const selfSubmitted = record.submittedByEmployeeId === legacy.code && record.submittedByEmployeeName === legacy.name;
    return {
      ...record,
      employeeId: employee.employeeId,
      employeeName,
      designation: employee.designation,
      department: employee.department,
      reportingManager: employee.reportingManager,
      submittedByEmployeeId: selfSubmitted ? employee.employeeId : record.submittedByEmployeeId,
      submittedByEmployeeName: selfSubmitted ? employeeName : record.submittedByEmployeeName,
      auditHistory: record.auditHistory.map(entry =>
        selfSubmitted && entry.id === legacy.submission && entry.action === 'Submitted' && entry.modifiedBy === legacy.name
          ? { ...entry, modifiedBy: employeeName }
          : entry
      ),
    };
  }).map(restoreJayanthDraft);
}

function getTodayIso(): string {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${mm}-${dd}`;
}

function buildGeneratedOffer(candidate: OfferedCandidate) {
  const text = populateOfferTemplate(candidate);
  return {
    offerNumber: candidate.offerNumber,
    generatedAt: new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString(),
    renderedHtml: text,
    renderedText: text,
    fileName: buildOfferPdfFileName(candidate),
  };
}

function buildSeedTimesheetEntries(
  month: string,
  overrides: Record<string, TimesheetEntryCode | ''> = {},
  defaultCode: TimesheetEntryCode | '' = '8hrs',
): Record<string, TimesheetEntryCode | ''> {
  const entries: Record<string, TimesheetEntryCode | ''> = {};
  for (const key of getMonthWorkingDates(month)) {
    if (key in overrides) {
      entries[key] = overrides[key];
    } else {
      const day = new Date(`${key}T00:00:00`).getDay();
      const isWeekend = day === 0 || day === 6;
      entries[key] = isWeekend ? '' : defaultCode;
    }
  }
  return entries;
}

export function createManagerApprovalSeedTimesheet(
  hoursAgoFn: (h: number) => string = (h) => new Date(Date.now() - h * 60 * 60 * 1000).toISOString(),
): TimesheetRecord {
  const month = '2026-12';
  const emp = REAL_MASTER_EMPLOYEES[2];
  const empName = `${emp.firstName} ${emp.lastName}`.trim();
  return {
    id: 'ts-4',
    month,
    employeeRecordId: emp.id,
    employeeId: emp.employeeId,
    employeeName: empName,
    designation: emp.designation,
    department: emp.department,
    reportingManager: emp.reportingManager,
    status: 'Manager Approval',
    entries: buildSeedTimesheetEntries(month, {
      '2026-12-18': 'SL',
    }),
    submittedByEmployeeId: emp.employeeId,
    submittedByEmployeeName: empName,
    submittedAt: hoursAgoFn(14),
    financeReviewedBy: 'Finance Team',
    financeVerifiedAt: hoursAgoFn(6),
    financeRemarks: 'Entries verified by Finance',
    auditHistory: [
      {
        id: 'tsa-8',
        action: 'Draft Generated',
        modifiedBy: 'Priya Nair (HR)',
        modifiedAt: hoursAgoFn(72),
        reason: 'Month-end draft calendar issued',
      },
      {
        id: 'tsa-9',
        action: 'Submitted',
        modifiedBy: empName,
        modifiedAt: hoursAgoFn(14),
      },
      {
        id: 'tsa-10',
        action: 'Finance Verified',
        modifiedBy: 'Finance Team',
        modifiedAt: hoursAgoFn(6),
        reason: 'Entries verified by Finance',
      },
      {
        id: 'tsa-11',
        action: 'Forwarded to Manager',
        modifiedBy: 'Finance Team',
        modifiedAt: hoursAgoFn(6),
        reason: `Assigned to ${emp.reportingManager}`,
      },
    ],
    createdAt: hoursAgoFn(72),
    updatedAt: hoursAgoFn(6),
  };
}

const TARGET_BILLING_EMPLOYEES = [
  'jayanth kumar m',
  'mahipal .',
  'a harshitha',
  'shafeena shaikh',
  'rahul singhania',
  'sagara h s',
];

export function createApprovedBillingSeedTimesheets(
  hoursAgoFn: (h: number) => string = (h) => new Date(Date.now() - h * 60 * 60 * 1000).toISOString(),
): TimesheetRecord[] {
  const month = '2026-12';
  const leaveDays = ['2026-12-11', '2026-12-16', '2026-12-22', '2026-12-09', '2026-12-24', '2026-12-18'];
  const selectedEmployees = TARGET_BILLING_EMPLOYEES.map((targetName) =>
    REAL_MASTER_EMPLOYEES.find(
      (emp) => `${emp.firstName} ${emp.lastName}`.trim().toLowerCase() === targetName,
    ),
  ).filter((emp): emp is (typeof REAL_MASTER_EMPLOYEES)[number] => Boolean(emp));

  return selectedEmployees.map((emp, idx) => {
    const empName = `${emp.firstName} ${emp.lastName}`.trim();
    const idNum = idx + 1;
    const overrides: Record<string, TimesheetEntryCode | ''> =
      idx % 2 === 0 ? { [leaveDays[idx]]: 'AL' } : { [leaveDays[idx]]: 'SL' };
    return {
      id: `ts-b${idNum}`,
      month,
      employeeRecordId: emp.id,
      employeeId: emp.employeeId,
      employeeName: empName,
      designation: emp.designation,
      department: emp.department,
      reportingManager: emp.reportingManager,
      status: 'Approved',
      entries: buildSeedTimesheetEntries(month, overrides),
      submittedByEmployeeId: emp.employeeId,
      submittedByEmployeeName: empName,
      submittedAt: hoursAgoFn(24 + idx),
      financeReviewedBy: 'Finance Team',
      financeVerifiedAt: hoursAgoFn(12 + idx),
      financeRemarks: 'Entries verified by Finance',
      managerReviewedBy: emp.reportingManager,
      managerReviewedAt: hoursAgoFn(2 + idx),
      managerRemarks: 'Approved for billing',
      auditHistory: [
        {
          id: `tsa-b${idNum}-1`,
          action: 'Draft Generated',
          modifiedBy: 'Priya Nair (HR)',
          modifiedAt: hoursAgoFn(72),
          reason: 'Month-end draft calendar issued',
        },
        {
          id: `tsa-b${idNum}-2`,
          action: 'Submitted',
          modifiedBy: empName,
          modifiedAt: hoursAgoFn(24 + idx),
        },
        {
          id: `tsa-b${idNum}-3`,
          action: 'Finance Verified',
          modifiedBy: 'Finance Team',
          modifiedAt: hoursAgoFn(12 + idx),
          reason: 'Entries verified by Finance',
        },
        {
          id: `tsa-b${idNum}-4`,
          action: 'Approved',
          modifiedBy: emp.reportingManager,
          modifiedAt: hoursAgoFn(2 + idx),
          reason: 'Approved by Manager & ready for Billing',
        },
      ],
      createdAt: hoursAgoFn(72),
      updatedAt: hoursAgoFn(2 + idx),
    };
  });
}

function createSeedTimesheets(hoursAgoFn: (h: number) => string): TimesheetRecord[] {
  const month = '2026-12';
  const e1 = REAL_MASTER_EMPLOYEES[0];
  const e2 = REAL_MASTER_EMPLOYEES[1];
  const e3 = REAL_MASTER_EMPLOYEES[3];
  const nameOf = (e: typeof e1) => `${e.firstName} ${e.lastName}`.trim();
  return [
    {
      id: 'ts-1',
      month,
      employeeRecordId: e1.id,
      employeeId: e1.employeeId,
      employeeName: nameOf(e1),
      designation: e1.designation,
      department: e1.department,
      reportingManager: e1.reportingManager,
      status: 'Draft',
      entries: buildSeedTimesheetEntries(month, {}, ''),
      submittedByEmployeeId: e1.employeeId,
      submittedByEmployeeName: nameOf(e1),
      auditHistory: [
        {
          id: 'tsa-1',
          action: 'Draft Generated',
          modifiedBy: 'Priya Nair (HR)',
          modifiedAt: hoursAgoFn(72),
          reason: 'Month-end draft calendar issued',
        },
      ],
      createdAt: hoursAgoFn(72),
      updatedAt: hoursAgoFn(72),
    },
    {
      id: 'ts-2',
      month,
      employeeRecordId: e2.id,
      employeeId: e2.employeeId,
      employeeName: nameOf(e2),
      designation: e2.designation,
      department: e2.department,
      reportingManager: e2.reportingManager,
      status: 'Employee Submitted',
      entries: buildSeedTimesheetEntries(month, {
        '2026-12-14': 'AL',
        '2026-12-15': 'AL',
      }),
      submittedByEmployeeId: e2.employeeId,
      submittedByEmployeeName: nameOf(e2),
      submittedAt: hoursAgoFn(10),
      auditHistory: [
        {
          id: 'tsa-5',
          action: 'Draft Generated',
          modifiedBy: 'Priya Nair (HR)',
          modifiedAt: hoursAgoFn(72),
          reason: 'Month-end draft calendar issued',
        },
        {
          id: 'tsa-6',
          action: 'Submitted',
          modifiedBy: nameOf(e2),
          modifiedAt: hoursAgoFn(10),
        },
      ],
      createdAt: hoursAgoFn(72),
      updatedAt: hoursAgoFn(10),
    },
    {
      id: 'ts-3',
      month,
      employeeRecordId: e3.id,
      employeeId: e3.employeeId,
      employeeName: nameOf(e3),
      designation: e3.designation,
      department: e3.department,
      reportingManager: e3.reportingManager,
      status: 'Draft',
      entries: buildSeedTimesheetEntries(month, {}, ''),
      submittedByEmployeeId: e3.employeeId,
      submittedByEmployeeName: nameOf(e3),
      auditHistory: [
        {
          id: 'tsa-7',
          action: 'Draft Generated',
          modifiedBy: 'Priya Nair (HR)',
          modifiedAt: hoursAgoFn(72),
          reason: 'Month-end draft calendar issued',
        },
      ],
      createdAt: hoursAgoFn(72),
      updatedAt: hoursAgoFn(36),
    },
    createManagerApprovalSeedTimesheet(hoursAgoFn),
    ...createApprovedBillingSeedTimesheets(hoursAgoFn),
  ];
}

function createSeedClientTemplates(hoursAgoFn: (h: number) => string): ClientTimesheetTemplate[] {
  return [
    {
      id: 'ctpl-1',
      clientId: 'IFS-CLT-2026-017',
      clientName: 'Sony',
      templateName: 'Sony Monthly Attendance Sheet',
      version: 1,
      isActive: true,
      fileName: 'Sony_Timesheet_Template_v1.xlsx',
      sheets: [
        {
          name: 'Timesheet',
          headers: ['Date', 'Day', 'Attendance Code', 'Task / Notes', 'Billable Hours'],
          sampleRows: [
            ['01 Dec 2026', 'Tuesday', '8hrs', 'SARD Engineering', 8],
            ['02 Dec 2026', 'Wednesday', '8hrs', 'QA Automation', 8],
          ],
          columns: [
            { id: 'col-1', header: 'Date', mode: 'readonly' },
            { id: 'col-2', header: 'Day', mode: 'readonly' },
            {
              id: 'col-3',
              header: 'Attendance Code',
              mode: 'editable',
              options: ['8hrs', 'SL', 'AL', 'ONL'],
            },
            { id: 'col-4', header: 'Task / Notes', mode: 'editable' },
            {
              id: 'col-5',
              header: 'Billable Hours',
              mode: 'calculated',
              formula: 'HOURS_BY_CODE',
            },
          ],
        },
      ],
      createdBy: 'Priya Nair (HR)',
      createdAt: hoursAgoFn(96),
      updatedAt: hoursAgoFn(96),
    },
    {
      id: 'ctpl-2',
      clientId: 'IFS-CLT-2026-001',
      clientName: 'Adnet',
      templateName: 'Adnet Staffing Timesheet',
      version: 1,
      isActive: true,
      fileName: 'Adnet_Timesheet_Template_v1.xlsx',
      sheets: [
        {
          name: 'Monthly Log',
          headers: ['Date', 'Day', 'Entry', 'Project Module', 'Payable Hours'],
          sampleRows: [['01 Dec 2026', 'Tuesday', '8hrs', 'Python & AWS', 8]],
          columns: [
            { id: 'col-1', header: 'Date', mode: 'readonly' },
            { id: 'col-2', header: 'Day', mode: 'readonly' },
            {
              id: 'col-3',
              header: 'Entry',
              mode: 'editable',
              options: ['8hrs', 'SL', 'AL', 'ONL'],
            },
            { id: 'col-4', header: 'Project Module', mode: 'editable' },
            {
              id: 'col-5',
              header: 'Payable Hours',
              mode: 'calculated',
              formula: 'HOURS_BY_CODE',
            },
          ],
        },
      ],
      createdBy: 'Priya Nair (HR)',
      createdAt: hoursAgoFn(80),
      updatedAt: hoursAgoFn(80),
    },
  ];
}

function createSeedClientSubmissions(): ClientTimesheetSubmission[] {
  return [];
}

export function createSeedState(): HRMSState {
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 60 * 60 * 1000).toISOString();

  const candidate1: OfferedCandidate = {
    id: 'can-1',
    candidateId: 'IFS-CAN-2026-001',
    responseToken: 'tok-can-2026-001',
    salutation: 'Mr.',
    firstName: 'Aarav',
    lastName: 'Sharma',
    fatherName: 'Rajesh Sharma',
    email: 'aarav.sharma@example.com',
    phone: '9876543210',
    addressLine1: '42, Indiranagar 2nd Stage',
    addressLine2: 'Near Metro Station',
    city: 'Bengaluru',
    state: 'Karnataka',
    pinCode: '560038',
    designation: 'Senior Frontend Engineer',
    annualCtc: 1650000,
    annualCtcWords: convertAmountToIndianWords(1650000),
    dateOfJoining: '2027-01-11',
    offerLetterDate: '2026-12-22',
    offerNumber: 'IFS/HR/2026/OL-001',
    status: 'Letter Generation',
    generatedOffer: null,
    createdAt: hoursAgo(48),
    updatedAt: hoursAgo(12),
  };

  const candidate2Base: OfferedCandidate = {
    id: 'can-2',
    candidateId: 'IFS-CAN-2026-002',
    responseToken: 'tok-can-2026-002',
    salutation: 'Ms.',
    firstName: 'Divya',
    lastName: 'Krishnan',
    fatherName: 'Suresh Krishnan',
    email: 'divya.krishnan@example.com',
    phone: '9845123456',
    addressLine1: '18, Anna Nagar West',
    addressLine2: 'Block C, 4th Avenue',
    city: 'Chennai',
    state: 'Tamil Nadu',
    pinCode: '600040',
    designation: 'QA Automation Lead',
    annualCtc: 1320000,
    annualCtcWords: convertAmountToIndianWords(1320000),
    dateOfJoining: '2027-01-18',
    offerLetterDate: '2026-12-21',
    offerNumber: 'IFS/HR/2026/OL-002',
    status: 'Awaiting Response',
    generatedOffer: null,
    offerSentAt: hoursAgo(26),
    createdAt: hoursAgo(50),
    updatedAt: hoursAgo(26),
  };
  candidate2Base.generatedOffer = buildGeneratedOffer(candidate2Base);

  const candidate3: OfferedCandidate = {
    id: 'can-3',
    candidateId: 'IFS-CAN-2026-003',
    responseToken: 'tok-can-2026-003',
    salutation: 'Mr.',
    firstName: 'Rohan',
    lastName: 'Deshmukh',
    fatherName: 'Vinay Deshmukh',
    email: 'rohan.deshmukh@example.com',
    phone: '9765432109',
    addressLine1: '204, Baner Road',
    addressLine2: 'Opposite Orchid Residency',
    city: 'Pune',
    state: 'Maharashtra',
    pinCode: '411045',
    designation: 'Product Designer',
    annualCtc: 1180000,
    annualCtcWords: convertAmountToIndianWords(1180000),
    dateOfJoining: '2027-01-25',
    offerLetterDate: '2026-12-23',
    offerNumber: 'IFS/HR/2026/OL-003',
    status: 'Awaiting Response',
    generatedOffer: null,
    offerSentAt: hoursAgo(5),
    createdAt: hoursAgo(12),
    updatedAt: hoursAgo(5),
  };
  candidate3.generatedOffer = {
    offerNumber: candidate3.offerNumber,
    generatedAt: hoursAgo(6),
    renderedHtml: populateOfferTemplate(candidate3),
    renderedText: populateOfferTemplate(candidate3),
    fileName: buildOfferPdfFileName(candidate3),
  };

  const candidate4: OfferedCandidate = {
    id: 'can-4',
    candidateId: 'IFS-CAN-2026-004',
    responseToken: 'tok-can-2026-004',
    salutation: 'Ms.',
    firstName: 'Sneha',
    lastName: 'Patel',
    fatherName: 'Mahesh Patel',
    email: 'sneha.patel@example.com',
    phone: '9898112233',
    addressLine1: '77, Satellite Road',
    addressLine2: 'Shyamal Cross',
    city: 'Ahmedabad',
    state: 'Gujarat',
    pinCode: '380015',
    designation: 'Backend Developer',
    annualCtc: 1400000,
    annualCtcWords: convertAmountToIndianWords(1400000),
    dateOfJoining: '2027-01-12',
    offerLetterDate: '2026-12-18',
    offerNumber: 'IFS/HR/2026/OL-004',
    status: 'Rejected',
    generatedOffer: null,
    offerSentAt: hoursAgo(96),
    respondedAt: hoursAgo(40),
    createdAt: hoursAgo(120),
    updatedAt: hoursAgo(40),
  };

  // +5 Offered Candidates
  const offeredExtra1: OfferedCandidate = {
    id: 'can-6',
    candidateId: 'IFS-CAN-2026-006',
    responseToken: 'tok-can-2026-006',
    salutation: 'Mr.',
    firstName: 'Nikhil',
    lastName: 'Joshi',
    fatherName: 'Ramesh Joshi',
    email: 'nikhil.joshi@example.com',
    phone: '9811223344',
    addressLine1: '29, Koramangala 4th Block',
    addressLine2: '80 Feet Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    pinCode: '560034',
    designation: 'Full Stack Developer',
    annualCtc: 1550000,
    annualCtcWords: convertAmountToIndianWords(1550000),
    dateOfJoining: '2027-01-19',
    offerLetterDate: '2026-12-23',
    offerNumber: 'IFS/HR/2026/OL-006',
    status: 'Letter Generation',
    generatedOffer: null,
    createdAt: hoursAgo(10),
    updatedAt: hoursAgo(8),
  };

  const offeredExtra2: OfferedCandidate = {
    id: 'can-7',
    candidateId: 'IFS-CAN-2026-007',
    responseToken: 'tok-can-2026-007',
    salutation: 'Ms.',
    firstName: 'Kavya',
    lastName: 'Iyer',
    fatherName: 'Subramanian Iyer',
    email: 'kavya.iyer@example.com',
    phone: '9822334455',
    addressLine1: '11, Mylapore',
    addressLine2: 'Luz Church Road',
    city: 'Chennai',
    state: 'Tamil Nadu',
    pinCode: '600004',
    designation: 'Business Analyst',
    annualCtc: 1120000,
    annualCtcWords: convertAmountToIndianWords(1120000),
    dateOfJoining: '2027-01-22',
    offerLetterDate: '2026-12-22',
    offerNumber: 'IFS/HR/2026/OL-007',
    status: 'Send',
    generatedOffer: null,
    createdAt: hoursAgo(20),
    updatedAt: hoursAgo(4),
  };
  offeredExtra2.generatedOffer = {
    offerNumber: offeredExtra2.offerNumber,
    generatedAt: hoursAgo(4),
    renderedHtml: populateOfferTemplate(offeredExtra2),
    renderedText: populateOfferTemplate(offeredExtra2),
    fileName: buildOfferPdfFileName(offeredExtra2),
  };

  const offeredExtra3: OfferedCandidate = {
    id: 'can-8',
    candidateId: 'IFS-CAN-2026-008',
    responseToken: 'tok-can-2026-008',
    salutation: 'Mr.',
    firstName: 'Harsh',
    lastName: 'Kulkarni',
    fatherName: 'Anil Kulkarni',
    email: 'harsh.kulkarni@example.com',
    phone: '9833445566',
    addressLine1: '54, Kothrud',
    addressLine2: 'Paud Road',
    city: 'Pune',
    state: 'Maharashtra',
    pinCode: '411038',
    designation: 'React Native Developer',
    annualCtc: 1280000,
    annualCtcWords: convertAmountToIndianWords(1280000),
    dateOfJoining: '2027-02-01',
    offerLetterDate: '2026-12-21',
    offerNumber: 'IFS/HR/2026/OL-008',
    status: 'Awaiting Response',
    generatedOffer: null,
    offerSentAt: hoursAgo(9),
    createdAt: hoursAgo(30),
    updatedAt: hoursAgo(9),
  };
  offeredExtra3.generatedOffer = {
    offerNumber: offeredExtra3.offerNumber,
    generatedAt: hoursAgo(10),
    renderedHtml: populateOfferTemplate(offeredExtra3),
    renderedText: populateOfferTemplate(offeredExtra3),
    fileName: buildOfferPdfFileName(offeredExtra3),
  };

  const offeredExtra4: OfferedCandidate = {
    id: 'can-9',
    candidateId: 'IFS-CAN-2026-009',
    responseToken: 'tok-can-2026-009',
    salutation: 'Ms.',
    firstName: 'Ishita',
    lastName: 'Banerjee',
    fatherName: 'Sujit Banerjee',
    email: 'ishita.banerjee@example.com',
    phone: '9844556677',
    addressLine1: '63, Salt Lake Sector V',
    addressLine2: 'Near Karunamoyee',
    city: 'Kolkata',
    state: 'West Bengal',
    pinCode: '700091',
    designation: 'Data Engineer',
    annualCtc: 1620000,
    annualCtcWords: convertAmountToIndianWords(1620000),
    dateOfJoining: '2027-02-05',
    offerLetterDate: '2026-12-23',
    offerNumber: 'IFS/HR/2026/OL-009',
    status: 'Letter Generation',
    generatedOffer: null,
    createdAt: hoursAgo(6),
    updatedAt: hoursAgo(6),
  };

  const offeredExtra5: OfferedCandidate = {
    id: 'can-10',
    candidateId: 'IFS-CAN-2026-010',
    responseToken: 'tok-can-2026-010',
    salutation: 'Mr.',
    firstName: 'Pranav',
    lastName: 'Bhat',
    fatherName: 'Narayan Bhat',
    email: 'pranav.bhat@example.com',
    phone: '9855667788',
    addressLine1: '17, Jayanagar 3rd Block',
    addressLine2: '10th Main',
    city: 'Bengaluru',
    state: 'Karnataka',
    pinCode: '560011',
    designation: 'Cloud Architect',
    annualCtc: 2250000,
    annualCtcWords: convertAmountToIndianWords(2250000),
    dateOfJoining: '2027-01-28',
    offerLetterDate: '2026-12-19',
    offerNumber: 'IFS/HR/2026/OL-010',
    status: 'Rejected',
    generatedOffer: null,
    offerSentAt: hoursAgo(80),
    respondedAt: hoursAgo(30),
    createdAt: hoursAgo(96),
    updatedAt: hoursAgo(30),
  };

  const joinCandidateBase: OfferedCandidate = {
    id: 'can-5',
    candidateId: 'IFS-CAN-2026-005',
    responseToken: 'tok-can-2026-005',
    salutation: 'Mr.',
    firstName: 'Karthik',
    lastName: 'Menon',
    fatherName: 'Prakash Menon',
    email: 'karthik.menon@example.com',
    phone: '9444556677',
    addressLine1: '12, MG Road',
    addressLine2: 'Ravipuram',
    city: 'Kochi',
    state: 'Kerala',
    pinCode: '682016',
    designation: 'DevOps Engineer',
    annualCtc: 1500000,
    annualCtcWords: convertAmountToIndianWords(1500000),
    dateOfJoining: '2027-01-04',
    offerLetterDate: '2026-12-14',
    offerNumber: 'IFS/HR/2026/OL-005',
    status: 'Accepted',
    generatedOffer: null,
    offerSentAt: hoursAgo(168),
    respondedAt: hoursAgo(72),
    createdAt: hoursAgo(200),
    updatedAt: hoursAgo(72),
  };
  const joinCandidateOffer = {
    offerNumber: joinCandidateBase.offerNumber,
    generatedAt: hoursAgo(170),
    renderedHtml: populateOfferTemplate(joinCandidateBase),
    renderedText: populateOfferTemplate(joinCandidateBase),
    fileName: buildOfferPdfFileName(joinCandidateBase),
  };

  const makeJoiningCandidate = (
    num: number,
    salutation: OfferedCandidate['salutation'],
    firstName: string,
    lastName: string,
    fatherName: string,
    email: string,
    phone: string,
    addressLine1: string,
    city: string,
    state: string,
    pinCode: string,
    designation: string,
    annualCtc: number,
    doj: string,
    joiningStatus: JoiningCandidate['joiningStatus'],
  ): JoiningCandidate => {
    const cid = `IFS-CAN-2026-${String(num).padStart(3, '0')}`;
    const offerNo = `IFS/HR/2026/OL-${String(num).padStart(3, '0')}`;
    const base: OfferedCandidate = {
      id: `can-${num}`,
      candidateId: cid,
      responseToken: `tok-can-2026-${String(num).padStart(3, '0')}`,
      salutation,
      firstName,
      lastName,
      fatherName,
      email,
      phone,
      addressLine1,
      addressLine2: '',
      city,
      state,
      pinCode,
      designation,
      annualCtc,
      annualCtcWords: convertAmountToIndianWords(annualCtc),
      dateOfJoining: doj,
      offerLetterDate: '2026-12-12',
      offerNumber: offerNo,
      status: 'Accepted',
      generatedOffer: null,
      offerSentAt: hoursAgo(140),
      respondedAt: hoursAgo(96),
      createdAt: hoursAgo(160),
      updatedAt: hoursAgo(24),
    };
    const offerDoc = {
      offerNumber: offerNo,
      generatedAt: hoursAgo(142),
      renderedHtml: populateOfferTemplate(base),
      renderedText: populateOfferTemplate(base),
      fileName: buildOfferPdfFileName(base),
    };
    const docsSent =
      joiningStatus === 'Awaiting Documents' ||
      joiningStatus === 'Employment Letter' ||
      joiningStatus === 'Joined' ||
      joiningStatus === 'Awaiting Joining';
    const docsReceived =
      joiningStatus === 'Employment Letter' || joiningStatus === 'Joined' || joiningStatus === 'Awaiting Joining';
    const elSent = joiningStatus === 'Employment Letter';

    const jc: JoiningCandidate = {
      ...base,
      generatedOffer: offerDoc,
      joiningStatus,
      actualJoiningDate: doj,
      acceptedAt: hoursAgo(96),
      joiningConfirmedAt:
        joiningStatus === 'Joined' || joiningStatus === 'Employment Letter'
          ? hoursAgo(12)
          : undefined,
      documentsToken: `doc-${cid.toLowerCase()}`,
      documentsEmailSentAt: docsSent ? hoursAgo(70) : undefined,
      documentsReceivedAt: docsReceived ? hoursAgo(36) : undefined,
      documentChecks: REQUIRED_ONBOARDING_FORMS.map((label, idx) => ({
        id: `doc-${idx + 1}`,
        label,
        verified: docsReceived,
        mandatory: true,
        status: docsReceived ? 'Verified' : 'Pending',
        submittedAt: docsReceived ? hoursAgo(40) : undefined,
      })),
      generatedEmploymentLetter: null,
      employmentLetterSentAt: elSent ? hoursAgo(18) : undefined,
      history: [
        { id: `h-${num}-1`, action: 'Offer letter generated', description: offerDoc.fileName, timestamp: hoursAgo(142) },
        { id: `h-${num}-2`, action: 'Offer letter sent', description: `Sent to ${email}`, timestamp: hoursAgo(140) },
        { id: `h-${num}-3`, action: 'Offer accepted', description: 'Candidate accepted offer.', timestamp: hoursAgo(96) },
        { id: `h-${num}-4`, action: 'Candidate moved to Candidate Join', description: 'Onboarding started.', timestamp: hoursAgo(96) },
      ],
    };

    if (docsSent) {
      jc.history!.push({
        id: `h-${num}-5`,
        action: 'Document request email sent',
        description: `Sent to ${email} with NDA and forms.`,
        timestamp: hoursAgo(70),
      });
    }
    if (docsReceived) {
      jc.history!.push({
        id: `h-${num}-6`,
        action: 'Documents received',
        description: 'Required joining documents verified.',
        timestamp: hoursAgo(36),
      });
    }
    if (elSent) {
      const elFileName = buildEmploymentPdfFileName(jc);
      jc.generatedEmploymentLetter = {
        letterNumber: offerNo.replace('/OL-', '/EL-'),
        confirmedDoj: doj,
        generatedAt: hoursAgo(20),
        renderedText: populateEmploymentLetterTemplate(jc),
        fileName: elFileName,
      };
      jc.history!.push(
        { id: `h-${num}-7`, action: 'Employment letter generated', description: elFileName, timestamp: hoursAgo(20) },
        { id: `h-${num}-8`, action: 'Employment letter sent', description: `Sent to ${email} (DOJ: ${doj})`, timestamp: hoursAgo(18) },
      );
    }

    return jc;
  };

  const joinExtra1 = makeJoiningCandidate(11, 'Ms.', 'Tanvi', 'Rao', 'Suresh Rao', 'tanvi.rao@example.com', '9866778899', '91, Jubilee Hills', 'Hyderabad', 'Telangana', '500033', 'UI Engineer', 1240000, '2027-01-06', 'Awaiting Documents');
  const joinExtra2 = makeJoiningCandidate(12, 'Mr.', 'Varun', 'Menon', 'Rajiv Menon', 'varun.menon@example.com', '9877889900', '14, Panampilly Nagar', 'Kochi', 'Kerala', '682036', 'Node.js Developer', 1350000, '2027-01-08', 'Employment Letter');
  const joinExtra3 = makeJoiningCandidate(13, 'Ms.', 'Pooja', 'Hegde', 'Kiran Hegde', 'pooja.hegde@example.com', '9888990011', '22, Malleshwaram', 'Bengaluru', 'Karnataka', '560003', 'QA Engineer', 980000, '2027-01-11', 'Awaiting Joining');
  const joinExtra4 = makeJoiningCandidate(14, 'Mr.', 'Aditya', 'Kapoor', 'Mohan Kapoor', 'aditya.kapoor@example.com', '9899001122', '48, Sector 62', 'Noida', 'Uttar Pradesh', '201309', 'Scrum Master', 1780000, '2027-01-15', 'Email for Documents');
  const joinExtra5 = makeJoiningCandidate(15, 'Ms.', 'Shreya', 'Kulkarni', 'Deepak Kulkarni', 'shreya.kulkarni@example.com', '9711223344', '73, Viman Nagar', 'Pune', 'Maharashtra', '411014', 'Security Analyst', 1520000, '2027-01-20', 'Awaiting Joining');

  // +3 Candidates with all steps completed and DOJ = today (ready to click Joined)
  const todayIso = getTodayIso();
  const joinToday1 = makeJoiningCandidate(16, 'Mr.', 'Rahul', 'Nair', 'Suresh Nair', 'rahul.nair@example.com', '9722334455', '21, Koramangala 6th Block', 'Bengaluru', 'Karnataka', '560095', 'Senior React Developer', 1680000, todayIso, 'Awaiting Joining');
  const joinToday2 = makeJoiningCandidate(17, 'Ms.', 'Anjali', 'Desai', 'Prakash Desai', 'anjali.desai@example.com', '9733445566', '45, Navrangpura', 'Ahmedabad', 'Gujarat', '380009', 'Technical Lead', 2050000, todayIso, 'Awaiting Joining');
  const joinToday3 = makeJoiningCandidate(18, 'Mr.', 'Manish', 'Tiwari', 'Rakesh Tiwari', 'manish.tiwari@example.com', '9744556677', '88, Madhapur Main Road', 'Hyderabad', 'Telangana', '500081', 'Automation QA Engineer', 1290000, todayIso, 'Awaiting Joining');

  return {
    offeredCandidates: [
      candidate1,
      candidate2Base,
      candidate3,
      candidate4,
      offeredExtra1,
      offeredExtra2,
      offeredExtra3,
      offeredExtra4,
      offeredExtra5,
    ],
    joiningCandidates: [
      joinToday1,
      joinToday2,
      joinToday3,
      {
        ...joinCandidateBase,
        generatedOffer: joinCandidateOffer,
        joiningStatus: 'Email for Documents',
        actualJoiningDate: '2027-01-04',
        acceptedAt: hoursAgo(72),
        documentChecks: REQUIRED_ONBOARDING_FORMS.map((label, idx) => ({
          id: `doc-${idx + 1}`,
          label,
          verified: false,
        })),
        generatedEmploymentLetter: null,
        history: [
          {
            id: 'hist-j1',
            action: 'Offer accepted',
            description: 'Candidate accepted offer via response link.',
            timestamp: hoursAgo(72),
          },
          {
            id: 'hist-j2',
            action: 'Candidate moved to Candidate Join',
            description: 'Record transferred from Offered Candidates to Candidate Join (Step 1: Email for Documents).',
            timestamp: hoursAgo(72),
          },
        ],
      },
      joinExtra1,
      joinExtra2,
      joinExtra3,
      joinExtra4,
      joinExtra5,
      {
        id: 'join-9', candidateId: 'IFS-CAN-2026-109', responseToken: 'tok-join-2026-109',
        salutation: 'Mr.', firstName: 'Nikhil', lastName: 'Joshi', fatherName: 'Ramesh Joshi',
        email: 'nikhil.joshi.join@example.com', phone: '9700112233',
        addressLine1: '27, Indiranagar', addressLine2: '',
        city: 'Bengaluru', state: 'Karnataka', pinCode: '560038',
        designation: 'Full Stack Developer', annualCtc: 1620000,
        annualCtcWords: 'Sixteen Lakh Twenty Thousand Rupees Only',
        dateOfJoining: '2027-03-08', offerLetterDate: '2026-12-02',
        offerNumber: 'IFS/HR/2026/OL-109', joiningStatus: 'Email for Documents',
        actualJoiningDate: '2027-03-08', acceptedAt: now.toISOString(),
        respondedAt: now.toISOString(), documentsToken: 'doc-ifs-can-2026-109',
        documentChecks: REQUIRED_ONBOARDING_FORMS.map((label, idx) => ({ id: `doc-109-${idx + 1}`, label, verified: false, mandatory: true, status: 'Pending' as const })),
        sentDocumentIds: [], generatedEmploymentLetter: null, generatedOffer: null,
        createdAt: now.toISOString(), updatedAt: now.toISOString(), history: [],
      },
      {
        id: 'join-10', candidateId: 'IFS-CAN-2026-110', responseToken: 'tok-join-2026-110',
        salutation: 'Ms.', firstName: 'Megha', lastName: 'Iyer', fatherName: 'Vijay Iyer',
        email: 'megha.iyer@example.com', phone: '9690223344',
        addressLine1: '18, Adyar', addressLine2: '',
        city: 'Chennai', state: 'Tamil Nadu', pinCode: '600020',
        designation: 'Cloud Engineer', annualCtc: 1750000,
        annualCtcWords: 'Seventeen Lakh Fifty Thousand Rupees Only',
        dateOfJoining: '2027-03-15', offerLetterDate: '2026-12-01',
        offerNumber: 'IFS/HR/2026/OL-110', joiningStatus: 'Email for Documents',
        actualJoiningDate: '2027-03-15', acceptedAt: now.toISOString(),
        respondedAt: now.toISOString(), documentsToken: 'doc-ifs-can-2026-110',
        documentChecks: REQUIRED_ONBOARDING_FORMS.map((label, idx) => ({ id: `doc-110-${idx + 1}`, label, verified: false, mandatory: true, status: 'Pending' as const })),
        sentDocumentIds: [], generatedEmploymentLetter: null, generatedOffer: null,
        createdAt: now.toISOString(), updatedAt: now.toISOString(), history: [],
      },
    ],
    masterEmployees: REAL_MASTER_EMPLOYEES,
    changeRequests: [
      {
        id: 'cr-1',
        employeeId: REAL_MASTER_EMPLOYEES[0]?.employeeId ?? '20261778',
        requestedAt: hoursAgo(14),
        reason: 'Shifted to a new residence and updated mobile number.',
        status: 'Pending',
        changes: [
          {
            field: 'phone',
            label: 'Phone Number',
            previousValue: '9900112244',
            requestedValue: '9988776655',
          },
          {
            field: 'addressLine1',
            label: 'Address Line 1',
            previousValue: '14, Whitefield Main Road',
            requestedValue: '502, Bellandur Eco Space Enclave',
          },
          {
            field: 'pinCode',
            label: 'PIN Code',
            previousValue: '560066',
            requestedValue: '560103',
          },
        ],
      },
    ],
    emailLogs: [
      {
        id: 'mail-1',
        candidateId: 'IFS-CAN-2026-002',
        to: 'divya.krishnan@example.com',
        subject: 'Offer of Employment – iFocus Systec',
        body: 'Dear Divya Krishnan,\n\nWe are pleased to offer you the position of QA Automation Lead at iFocus Systec.\n\nPlease review your offer letter and confirm your acceptance within 24 hours.\n\nRegards,\nHR Team\niFocus Systec',
        type: 'offer',
        sentAt: hoursAgo(26),
        responseUrl: '/offer-response/tok-can-2026-002',
      },
      {
        id: 'mail-2',
        candidateId: 'IFS-CAN-2026-003',
        to: 'rohan.deshmukh@example.com',
        subject: 'Offer of Employment – iFocus Systec',
        body: 'Dear Rohan Deshmukh,\n\nWe are pleased to offer you the position of Product Designer at iFocus Systec.\n\nPlease review your offer letter and confirm your acceptance within 24 hours.\n\nRegards,\nHR Team\niFocus Systec',
        type: 'offer',
        sentAt: hoursAgo(5),
        responseUrl: '/offer-response/tok-can-2026-003',
      },
    ],
    clients: REAL_CLIENTS,
    purchaseOrders: REAL_PURCHASE_ORDERS,
    poReminderHistory: [],
    timesheets: createSeedTimesheets(hoursAgo),
    clientTemplates: createSeedClientTemplates(hoursAgo),
    clientTimesheetSubmissions: createSeedClientSubmissions(),
    counters: {
      candidateSeq: 30,
      offerSeq: 30,
      employeeSeq: 1001 + REAL_MASTER_EMPLOYEES.length,
      clientSeq: REAL_CLIENTS.length + 1,
      poSeq: REAL_PURCHASE_ORDERS.length + 1,
    }
  };
}
