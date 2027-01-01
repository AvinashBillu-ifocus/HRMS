export type Salutation = 'Mr.' | 'Ms.' | 'Mrs.' | 'Dr.';

export type OfferStatus =
  | 'Letter Generation'
  | 'Send'
  | 'Awaiting Response'
  | 'Accepted'
  | 'Rejected';

export type JoiningWorkflowStatus =
  | 'Email for Documents'
  | 'Awaiting Documents'
  | 'Map Client & PO'
  | 'Awaiting Joining'
  | 'Joined'
  | 'Employment Letter'
  | 'Master Employee';

export type EmploymentStatus = 'Active' | 'On Notice' | 'Inactive';

export type ClientStatus = 'Active' | 'Inactive';

export type POType = 'Single' | 'Group';

export type POStatus = 'Active' | 'Renewal In Progress' | 'Expired';

export type POReminderThreshold = 30 | 15 | 7;

export interface POAllocation {
  id: string;
  employeeRecordId: string;
  employeeId: string;
  employeeName: string;
  poStartDate: string;
  poEndDate: string;
  billRate: string;
  reportingManager: string;
  remarks: string;
}

export interface PODocument {
  id: string;
  name: string;
  fileId?: string;
  mimeType?: string;
  size?: number;
  uploadedAt: string;
}

export interface PurchaseOrder {
  id: string;
  poId?: string;
  poNumber: string;
  poType: POType;
  clientId: string;
  clientName: string;
  project?: string;
  poStartDate: string;
  poEndDate: string;
  amount?: number;
  status: POStatus;
  allocations: POAllocation[];
  documents?: PODocument[];
  history?: ActivityHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface POAllocationFormInput {
  id?: string;
  employeeRecordId: string;
  poStartDate: string;
  poEndDate: string;
  billRate: string;
  reportingManager: string;
  remarks: string;
}

export interface POFormData {
  poId: string;
  poNumber: string;
  poType: POType;
  clientId: string;
  project: string;
  poStartDate: string;
  poEndDate: string;
  amount: string;
  status: POStatus;
  allocations: POAllocationFormInput[];
}

export interface POReminderHistoryEntry {
  id: string;
  poId: string;
  poNumber: string;
  allocationId: string;
  employeeId: string;
  thresholdDays: POReminderThreshold;
  action: 'Triggered' | 'Dismissed' | 'Renewal In Progress';
  triggeredAt: string;
  dismissedAt?: string;
}

export interface ClientExtendedFields {
  legalName?: string;
  kind?: string;
  shortName?: string;
  industry?: string;
  website?: string;
  emailDomains?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  pinCode?: string;
  country?: string;
  servingLocations?: string;
  panNo?: string;
  placeOfSupply?: string;
  billingLegalEntity?: string;
  currency?: string;
  businessUnit?: string;
  invoiceDelivery?: string;
  paymentTermsDays?: string;
  notes?: string;
  timesheetFillingMode?: string;
  timesheetFormat?: string;
  timesheetApprovalMode?: string;
  workweek?: string;
  holidayCalendar?: string;
  followWhoFillsTimesheet?: boolean;
  timesheetRemarks?: string;
  invoicePreparation?: string;
  invoiceBulkMode?: string;
  invoicingApplies?: string[];
  adm?: string;
  accountManager?: string;
  pnlOwner?: string;
  defaultReportingManager?: string;
  defaultTimesheetManager?: string;
  accessTemplate?: string;
}

export interface ClientFormData extends ClientExtendedFields {
  clientName: string;
  location: string;
  agreementStartDate: string;
  agreementEndDate: string;
  contactPerson: string;
  email: string;
  gstNo: string;
  status: ClientStatus;
}

export interface Client extends ClientExtendedFields {
  id: string;
  clientId: string;
  clientName: string;
  location: string;
  agreementStartDate: string;
  agreementEndDate: string;
  contactPerson: string;
  email: string;
  contactNumber?: string;
  gstNo: string;
  monthlyBilling?: number;
  documents?: PODocument[];
  history?: ActivityHistoryEntry[];
  status: ClientStatus;
  createdAt: string;
  updatedAt: string;
}

export interface GeneratedOfferDocument {
  offerNumber: string;
  generatedAt: string;
  renderedHtml: string;
  renderedText: string;
  fileName: string;
}

export interface OfferLetterDraft {
  offerReference: string;
  offerDate: string;
  salutation: Salutation;
  candidateName: string;
  relationshipType: 'C/O' | 'S/O' | 'D/O';
  parentName: string;
  addressLine1: string;
  addressLine2: string;
  landmark: string;
  city: string;
  district: string;
  state: string;
  pinCode: string;
  country: string;
  designation: string;
  joiningDate: string;
  workLocation: string;
  annualCtc: number;
  annualCtcWords: string;
  basic: number;
  hra: number;
  specialAllowance: number;
  bonus: number;
  pf: number;
  esi: number;
  gratuity: number;
  mediclaim: number;
  employmentTerms: {
    commencementDate: string;
    workLocation: string;
    clientLocation: string;
    probationMonths: number;
    minimumServingMonths: number;
    noticeDays: number;
    workStartTime: string;
    workEndTime: string;
    lunchBreak: string;
    workingDays: string;
    retirementAge: number;
    reimbursementPeriod: string;
  };
  clauses: string[];
  joiningDocuments: string[];
  company: {
    legalName: string;
    address: string;
    city: string;
    state: string;
    pinCode: string;
    telephone: string;
    cin: string;
    hrEmail: string;
    signatoryName: string;
    signatoryDesignation: string;
  };
  renderedHtml: string;
  updatedAt: string;
}

export interface GeneratedEmploymentDocument {
  templateName?: string;
  letterNumber: string;
  confirmedDoj: string;
  generatedAt: string;
  renderedText: string;
  fileName: string;
}

export interface SimulatedEmailLog {
  id: string;
  candidateId: string;
  to: string;
  subject: string;
  body: string;
  type: 'offer' | 'reminder' | 'documents_request' | 'employment_letter' | 'joining_reminder' | 'employee_reminder';
  sentAt: string;
  attachments?: string[];
  responseUrl?: string;
}

export interface CandidateFormData {
  salutation: Salutation;
  firstName: string;
  lastName: string;
  fatherName: string;
  email: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pinCode: string;
  designation: string;
  annualCtc: string;
  dateOfJoining: string;
  offerLetterDate: string;
}

export interface OfferedCandidate {
  id: string;
  candidateId: string;
  responseToken?: string;
  salutation: Salutation;
  firstName: string;
  lastName: string;
  fatherName: string;
  email: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pinCode: string;
  designation: string;
  annualCtc: number;
  annualCtcWords: string;
  dateOfJoining: string;
  offerLetterDate: string;
  offerNumber: string;
  status: OfferStatus;
  generatedOffer: GeneratedOfferDocument | null;
  offerDraft?: OfferLetterDraft;
  offerSentAt?: string;
  reminderSentAt?: string;
  respondedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type DocumentVerificationStatus =
  | 'Pending'
  | 'Received'
  | 'Verified'
  | 'Correction Required';

export interface StoredFileRef {
  fileId: string;
  fileName: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
}

export interface ActivityHistoryEntry {
  id: string;
  action: string;
  description?: string;
  timestamp: string;
}

export interface JoiningDocumentCheck {
  id: string;
  label: string;
  verified: boolean;
  mandatory?: boolean;
  isAdditional?: boolean;
  status?: DocumentVerificationStatus;
  originalFile?: StoredFileRef;
  submittedFile?: StoredFileRef;
  previousVersions?: StoredFileRef[];
  submittedAt?: string;
  correctionReason?: string;
  fileName?: string;
  uploadedAt?: string;
}

export interface JoiningCandidate extends Omit<OfferedCandidate, 'status'> {
  joiningStatus: JoiningWorkflowStatus;
  actualJoiningDate: string;
  joiningConfirmedAt?: string;
  acceptedAt: string;
  clientId?: string;
  clientName?: string;
  poId?: string;
  poNumber?: string;
  documentsToken?: string;
  documentChecks: JoiningDocumentCheck[];
  sentDocumentIds?: string[];
  documentsEmailSentAt?: string;
  documentsReceivedAt?: string;
  generatedEmploymentLetter: GeneratedEmploymentDocument | null;
  employmentLetterSentAt?: string;
  employeeId?: string;
  history?: ActivityHistoryEntry[];
}

export interface EmployeeDocument {
  id: string;
  name: string;
  type: string;
  uploadedAt: string;
  offerDocument?: GeneratedOfferDocument;
  employmentDocument?: GeneratedEmploymentDocument;
}

export interface ChangeRequestField {
  field: string;
  label: string;
  previousValue: string;
  requestedValue: string;
}

export interface EmployeeChangeRequest {
  id: string;
  employeeId: string;
  requestedAt: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  changes: ChangeRequestField[];
  reviewedAt?: string;
}

export interface ResignationDetails {
  id: string;
  resignedOn: string;
  lastWorkingDay: string;
  noticePeriodDays: number;
  reason: string;
  status: 'Under Review' | 'Accepted' | 'Withdrawn';
  comments: string;
}

export interface MasterEmployee {
  id: string;
  employeeId: string;
  candidateId?: string;
  clientId?: string;
  clientName?: string;
  poId?: string;
  poNumber?: string;
  salutation: Salutation;
  firstName: string;
  lastName: string;
  fatherName: string;
  dateOfBirth: string;
  gender: string;
  email: string;
  phone: string;
  designation: string;
  department: string;
  dateOfJoining: string;
  employmentStatus: EmploymentStatus;
  employmentType: string;
  reportingManager: string;
  workLocation: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pinCode: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  panNumber: string;
  annualCtc: number;
  annualCtcWords: string;
  monthlyGross: number;
  basicSalary: number;
  hra: number;
  specialAllowance: number;
  documents: EmployeeDocument[];
  history?: ActivityHistoryEntry[];
  resignation?: ResignationDetails;
  createdAt: string;
  updatedAt: string;
}

export type TimesheetEntryCode = '8hrs' | 'SL' | 'AL' | 'ONL' | 'P' | 'A' | 'H';

export type BillingStatus = 'Pending' | 'Ready for Billing' | 'Billed';

export type TimesheetStatus =
  | 'Draft'
  | 'Employee Submitted'
  | 'Finance Review'
  | 'Returned to Employee'
  | 'Finance Verified'
  | 'Manager Approval'
  | 'Client Approval'
  | 'Approved'
  | 'Rejected';

export interface TimesheetAuditEntry {
  id: string;
  action:
    | 'Draft Generated'
    | 'Draft Saved'
    | 'Submitted'
    | 'Resubmitted'
    | 'Entry Corrected'
    | 'Returned to Employee'
    | 'Finance Verified'
    | 'Forwarded to Manager'
    | 'Sent to Manager'
    | 'Approved'
    | 'Rejected';
  dateKey?: string;
  oldValue?: string;
  newValue?: string;
  modifiedBy: string;
  modifiedAt: string;
  reason?: string;
}

export interface TimesheetRecord {
  id: string;
  month: string; // YYYY-MM
  employeeRecordId: string;
  employeeId: string;
  employeeName: string;
  designation: string;
  department: string;
  reportingManager: string;
  status: TimesheetStatus;
  billingStatus?: BillingStatus;
  entries: Record<string, TimesheetEntryCode | ''>;
  portalDays?: Record<string, { label: string; status: string; code: TimesheetEntryCode }>;
  employeeEntries?: Record<string, TimesheetEntryCode | ''>;
  submittedByEmployeeId: string;
  submittedByEmployeeName: string;
  submittedAt?: string;
  financeRemarks?: string;
  financeReviewedBy?: string;
  financeVerifiedAt?: string;
  managerRemarks?: string;
  managerReviewedBy?: string;
  managerReviewedAt?: string;
  sentToManagerAt?: string;
  sentToManagerEmail?: string;
  clientRemarks?: string;
  clientReviewedBy?: string;
  clientReviewedAt?: string;
  auditHistory: TimesheetAuditEntry[];
  createdAt: string;
  updatedAt: string;
}

export type ClientTemplateColumnMode = 'editable' | 'readonly' | 'calculated';

export interface ClientTemplateColumnConfig {
  id: string;
  header: string;
  mode: ClientTemplateColumnMode;
  options?: string[];
  formula?: string;
}

export interface ClientTemplateMergeRange {
  s: { r: number; c: number };
  e: { r: number; c: number };
}

export interface ClientTemplateCellStyle {
  bg?: string;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  fontSize?: number;
  align?: string;
  vAlign?: string;
  wrapText?: boolean;
  borders?: {
    top?: string;
    right?: string;
    bottom?: string;
    left?: string;
  };
}

export interface ClientTemplateSheet {
  name: string;
  headers: string[];
  sampleRows: (string | number)[][];
  columns: ClientTemplateColumnConfig[];
  rawRows?: (string | number)[][];
  merges?: ClientTemplateMergeRange[];
  formulas?: Record<string, string>;
  cellStyles?: Record<string, ClientTemplateCellStyle>;
  colWidths?: number[];
  rowHeights?: number[];
  dataValidations?: Record<string, string[]>;
}

export interface ClientTimesheetTemplate {
  id: string;
  clientId: string;
  clientName: string;
  month?: string;
  startDate?: string;
  endDate?: string;
  templateName: string;
  version: number;
  isActive: boolean;
  fileName: string;
  originalFileBase64?: string;
  sheets: ClientTemplateSheet[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClientTimesheetSubmission {
  id: string;
  month: string;
  clientId: string;
  clientName: string;
  templateId: string;
  templateName: string;
  templateVersion: number;
  employeeRecordId: string;
  employeeId: string;
  employeeName: string;
  reportingManager: string;
  status: TimesheetStatus;
  billingStatus?: BillingStatus;
  rows: Record<string, string | number>[];
  gridRows?: (string | number)[][];
  submittedByEmployeeId: string;
  submittedByEmployeeName: string;
  submittedAt?: string;
  financeRemarks?: string;
  financeReviewedBy?: string;
  financeVerifiedAt?: string;
  managerRemarks?: string;
  managerReviewedBy?: string;
  managerReviewedAt?: string;
  sentToManagerAt?: string;
  sentToManagerEmail?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TimesheetUploadRecord {
  id: string;
  clientId: string;
  clientName: string;
  month: string;
  format: 'Normal' | 'Client Format';
  fileName: string;
  originalFileBase64: string;
  remarks?: string;
  uploadedBy: string;
  uploadedAt: string;
  matchedEmployeeCount: number;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

export interface HRMSState {
  rejectedSamplesAdded?: boolean;
  offeredCandidates: OfferedCandidate[];
  joiningCandidates: JoiningCandidate[];
  masterEmployees: MasterEmployee[];
  clients: Client[];
  purchaseOrders: PurchaseOrder[];
  poReminderHistory: POReminderHistoryEntry[];
  timesheets: TimesheetRecord[];
  clientTemplates: ClientTimesheetTemplate[];
  clientTimesheetSubmissions: ClientTimesheetSubmission[];
  timesheetUploads?: TimesheetUploadRecord[];
  changeRequests: EmployeeChangeRequest[];
  emailLogs: SimulatedEmailLog[];
  counters: {
    candidateSeq: number;
    offerSeq: number;
    employeeSeq: number;
    clientSeq?: number;
    poSeq?: number;
  };
}
