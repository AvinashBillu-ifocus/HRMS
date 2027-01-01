import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type {
  ActivityHistoryEntry,
  CandidateFormData,
  Client,
  ClientFormData,
  ClientTemplateColumnConfig,
  ClientTemplateSheet,
  ClientTimesheetSubmission,
  ClientTimesheetTemplate,
  EmployeeChangeRequest,
  EmployeeDocument,
  HRMSState,
  JoiningCandidate,
  JoiningWorkflowStatus,
  MasterEmployee,
  OfferLetterDraft,
  OfferedCandidate,
  POFormData,
  POReminderHistoryEntry,
  POReminderThreshold,
  PurchaseOrder,
  SimulatedEmailLog,
  StoredFileRef,
  TimesheetEntryCode,
  TimesheetRecord,
  ToastMessage,
} from '../types/hrms';
import { deleteFileFromStore } from '../services/fileStore';
import {
  generateCandidateId,
  generateClientId,
  generateEmployeeId,
  generateOfferNumber,
  generatePOId,
  generatePONumber,
  STORAGE_KEY,
  loadHRMSState,
  saveHRMSState,
} from '../services/storageService';
import { convertAmountToIndianWords } from '../utils/numberToWords';
import { formatDate, getFullName, isOfferReminderDue } from '../utils/formatters';
import {
  createEmptyEntriesForMonth,
  formatMonthLabel,
  getMandatoryWorkingDates,
  getMonthWorkingDates,
} from '../utils/timesheetUtils';
import { requiredJoiningDocuments } from '../templates/onboardingForms';
import {
  buildDocumentsRequestEmail,
  buildEmploymentLetterEmailContent,
  buildOfferEmailContent,
  buildReminderEmailContent,
  populateEmploymentLetterTemplate,
  populateOfferTemplate,
  REQUIRED_ONBOARDING_FORMS,
} from '../templates/offerLetterTemplate';
import {
  buildEmploymentPdfFileName,
  generateOfferLetterPdf,
} from '../services/pdfService';

interface CandidateResponseResult {
  success: boolean;
  alreadyResponded?: boolean;
  status?: 'Accepted' | 'Rejected';
  error?: string;
}

interface HRMSContextValue {
  state: HRMSState;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (type: ToastMessage['type'], title: string, description?: string) => void;
  nextCandidateIdPreview: string;
  addOfferedCandidate: (form: CandidateFormData) => OfferedCandidate;
  updateOfferedCandidate: (id: string, form: CandidateFormData) => { invalidatedOffer: boolean };
  saveOfferDraft: (id: string, draft: OfferLetterDraft) => { success: boolean; error?: string };
  deleteOfferedCandidate: (id: string) => void;
  generateOfferForCandidate: (id: string) => { success: boolean; error?: string };
  sendOfferForCandidate: (id: string) => { success: boolean; responseUrl?: string; error?: string };
  sendOfferReminder: (id: string) => { success: boolean; error?: string };
  submitCandidateOfferResponse: (
    token: string,
    decision: 'Accepted' | 'Rejected',
  ) => CandidateResponseResult;
  updateJoiningDoj: (id: string, newDoj: string) => { invalidatedEmploymentLetter: boolean };
  updateJoiningCandidate: (id: string, form: CandidateFormData) => void;
  uploadJoiningDocument: (candidateId: string, docId: string, fileName: string) => void;
  addHrJoiningAttachment: (candidateId: string, label: string, fileRef: StoredFileRef) => void;
  replaceHrJoiningAttachment: (candidateId: string, docId: string, fileRef: StoredFileRef) => void;
  removeHrJoiningAttachment: (candidateId: string, docId: string) => void;
  submitCandidateDocuments: (
    token: string,
    submittedByDocId: Record<string, StoredFileRef>,
    additionalDocs: { label: string; fileRef: StoredFileRef }[],
  ) => { success: boolean; error?: string };
  verifyJoiningDocument: (candidateId: string, docId: string) => void;
  requestDocumentCorrection: (candidateId: string, docId: string, reason: string) => void;
  sendJoiningReminder: (id: string, subject: string, body: string) => { success: boolean; error?: string };
  sendDocumentsRequestEmail: (id: string, subject: string, body: string, selectedDocIds?: string[]) => { success: boolean; error?: string };
  confirmDocumentsReceived: (id: string, verifiedDocIds: string[]) => { success: boolean; error?: string };
  mapCandidateClientPo: (id: string, clientName: string, poNumber: string) => { success: boolean; error?: string };
  generateEmploymentLetter: (id: string, letter?: { text: string; templateName: string }) => { success: boolean; error?: string };
  sendEmploymentLetter: (id: string) => { success: boolean; error?: string };
  markCandidateJoined: (id: string, actualJoiningDate?: string) => { success: boolean; employeeId?: string; error?: string };
  addMasterEmployee: (input: NewMasterEmployee) => { error?: string };
  updateMasterEmployee: (id: string, patch: Partial<MasterEmployee>) => void;
  uploadMasterEmployeeDocument: (empId: string, name: string, type: string) => void;
  sendEmployeeReminder: (empId: string, subject: string, body: string) => { success: boolean; error?: string };
  reviewChangeRequest: (requestId: string, decision: 'Approved' | 'Rejected') => void;
  getPendingChangeRequestForEmployee: (employeeId: string) => EmployeeChangeRequest | undefined;
  nextClientIdPreview: string;
  addClient: (form: ClientFormData) => { success: boolean; client?: Client; error?: string };
  updateClient: (id: string, form: ClientFormData) => { success: boolean; error?: string };
  toggleClientStatus: (id: string) => void;
  uploadClientDocument: (clientId: string, fileRef: StoredFileRef) => void;
  nextPOIdPreview: string;
  nextPONumberPreview: string;
  addPurchaseOrder: (form: POFormData) => { success: boolean; po?: PurchaseOrder; error?: string };
  updatePurchaseOrder: (id: string, form: POFormData) => { success: boolean; error?: string };
  uploadPODocument: (poId: string, fileRef: StoredFileRef) => void;
  markPORenewalInProgress: (
    poId: string,
    allocationId?: string,
    thresholdDays?: POReminderThreshold,
  ) => void;
  recordPOReminderTriggered: (
    entries: Omit<POReminderHistoryEntry, 'id' | 'triggeredAt'>[],
  ) => void;
  dismissPOReminder: (
    poId: string,
    allocationId: string,
    thresholdDays: POReminderThreshold,
  ) => void;
  generateDraftTimesheetsForMonth: (
    month: string,
    employeeRecordId?: string,
  ) => { createdCount: number; skippedCount: number };
  saveTimesheetDraft: (timesheetId: string, entries: Record<string, TimesheetEntryCode | ''>) => void;
  submitTimesheet: (
    timesheetId: string,
    entries: Record<string, TimesheetEntryCode | ''>,
  ) => { success: boolean; missingDates?: string[]; error?: string };
  correctTimesheetEntry: (
    timesheetId: string,
    dateKey: string,
    newValue: TimesheetEntryCode | '',
    reason?: string,
  ) => { success: boolean; error?: string };
  returnTimesheetToEmployee: (
    timesheetId: string,
    remarks: string,
  ) => { success: boolean; error?: string };
  verifyAndForwardTimesheet: (
    timesheetId: string,
    remarks?: string,
  ) => { success: boolean; error?: string };
  sendTimesheetToManager: (
    timesheetId: string,
    remarks?: string,
  ) => { success: boolean; error?: string; mailtoUrl?: string };
  reviewTimesheetByManager: (
    timesheetId: string,
    decision: 'Approved' | 'Rejected',
    remarks: string,
  ) => { success: boolean; error?: string };
  reviewTimesheetByClient: (
    timesheetId: string,
    decision: 'Approved' | 'Rejected',
    remarks: string,
    clientReviewer?: string,
  ) => { success: boolean; error?: string };
  saveClientTemplate: (input: {
    clientId: string;
    month?: string;
    startDate?: string;
    endDate?: string;
    templateName: string;
    fileName: string;
    originalFileBase64?: string;
    sheets: ClientTemplateSheet[];
    setActive?: boolean;
    isReplace?: boolean;
  }) => { success: boolean; template?: ClientTimesheetTemplate; error?: string };
  deleteClientTemplate: (templateId: string) => { success: boolean; error?: string };
  setActiveClientTemplate: (templateId: string) => void;
  updateClientTemplateColumns: (
    templateId: string,
    sheetIndex: number,
    columns: ClientTemplateColumnConfig[],
  ) => void;
  updateClientTemplateGrid: (
    templateId: string,
    sheetIndex: number,
    rawRows: (string | number)[][],
  ) => void;
  generateClientTimesheetDrafts: (
    clientId: string,
    month: string,
    employeeRecordId?: string,
  ) => { createdCount: number; skippedCount: number };
  saveClientTimesheetDraft: (
    submissionId: string,
    rows: Record<string, string | number>[],
    gridRows?: (string | number)[][],
  ) => void;
  submitClientTimesheet: (
    submissionId: string,
    rows: Record<string, string | number>[],
    gridRows?: (string | number)[][],
  ) => { success: boolean; error?: string };
  reviewClientTimesheetFinance: (
    submissionId: string,
    decision: 'Return' | 'Verify',
    remarks: string,
  ) => { success: boolean; error?: string };
  reviewClientTimesheetManager: (
    submissionId: string,
    decision: 'Approved' | 'Rejected',
    remarks: string,
  ) => { success: boolean; error?: string };
  uploadTimesheetBatch: (input: {
    clientId: string;
    month: string;
    format: 'Normal' | 'Client Format';
    fileName: string;
    originalFileBase64: string;
    remarks?: string;
    employeeEntries: {
      employeeRecordId: string;
      employeeId: string;
      employeeName: string;
      entries?: Record<string, TimesheetEntryCode | ''>;
      rows?: Record<string, string | number>[];
      gridRows?: (string | number)[][];
    }[];
  }) => { success: boolean; error?: string };
}

const HRMSContext = createContext<HRMSContextValue | undefined>(undefined);

type NewMasterEmployee = Omit<MasterEmployee,
  'id' | 'employeeId' | 'createdAt' | 'updatedAt' | 'history' | 'documents' | 'annualCtcWords' |
  'monthlyGross' | 'basicSalary' | 'hra' | 'specialAllowance' | 'resignation' | 'candidateId'>;

function salaryBreakdown(annualCtc: number) {
  const monthlyGross = Math.round((annualCtc / 12) * 0.92);
  const basicSalary = Math.round(monthlyGross * 0.5);
  const hra = Math.round(monthlyGross * 0.25);
  return { monthlyGross, basicSalary, hra, specialAllowance: monthlyGross - basicSalary - hra };
}

function createHistoryEntry(action: string, description?: string, timestamp?: string): ActivityHistoryEntry {
  return {
    id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    action,
    description,
    timestamp: timestamp || new Date().toISOString(),
  };
}

function createResponseToken(candidateId: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `tok-${candidateId.toLowerCase()}-${rand}`;
}

export const HRMSProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [initial] = useState(() => {
    try {
      return loadHRMSState();
    } catch (error) {
      console.error('HRMS storage initialization failed', error);
      return null;
    }
  });
  if (!initial) {
    return <div role="alert" className="mx-auto max-w-xl p-8">
      <h1 className="font-semibold">HRMS could not safely load the saved records.</h1>
      <p>Keep the browser data intact. Back up the v8 and v13 storage entries and check
        for invalid data or insufficient browser storage before reloading.</p>
    </div>;
  }
  return <LoadedHRMSProvider initial={initial}>{children}</LoadedHRMSProvider>;
};

function LoadedHRMSProvider({ initial, children }: { initial: HRMSState; children: React.ReactNode }) {
  const [state, setState] = useState(initial);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    [],
  );

  const persistJoiningStatus = useCallback(
    (candidateId: string, status: JoiningWorkflowStatus, clientName = '', poNumber = '') => {
      void fetch('/api/joining/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ candidateId, status, clientName, poNumber }),
      }).catch(() => {
        pushToast('error', 'Backend Persistence Failed', `Could not persist ${status} for ${candidateId}.`);
      });
    },
    [pushToast],
  );

  const saveFailureReported = useRef(false);
  const externalState = useRef<HRMSState | null>(null);
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== STORAGE_KEY || !event.newValue || saveFailureReported.current) return;
      try {
        const next = loadHRMSState();
        externalState.current = next;
        setState(next);
      } catch {
        pushToast('error', 'Unable to refresh timesheets', 'Check browser storage and reload.');
      }
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [pushToast]);
  useEffect(() => {
    if (state === initial || state === externalState.current) return;
    const saved = saveHRMSState(state);
    if (!saved && !saveFailureReported.current) {
      pushToast('error', 'Changes not saved', 'Check browser storage and other open HRMS tabs before continuing.');
    }
    saveFailureReported.current = !saved;
  }, [state, initial, pushToast]);

  useEffect(() => {
    setState((prev) => {
      let changed = false;
      const joiningCandidates = prev.joiningCandidates.map((candidate) => {
        let normalizedStatus: JoiningWorkflowStatus;
        if (
          candidate.joiningConfirmedAt &&
          candidate.documentsReceivedAt &&
          candidate.clientName?.trim() &&
          candidate.poNumber?.trim()
        ) {
          normalizedStatus = 'Joined';
        } else if (
          candidate.documentsReceivedAt &&
          candidate.clientName?.trim() &&
          candidate.poNumber?.trim()
        ) {
          normalizedStatus = 'Awaiting Joining';
        } else if (candidate.documentsReceivedAt) {
          normalizedStatus = 'Map Client & PO';
        } else if (candidate.documentsEmailSentAt) {
          normalizedStatus = 'Awaiting Documents';
        } else {
          normalizedStatus = 'Email for Documents';
        }

        if (candidate.joiningStatus === normalizedStatus) return candidate;
        changed = true;
        return {
          ...candidate,
          joiningStatus: normalizedStatus,
          history: [
            ...(candidate.history || []),
            createHistoryEntry(
              'Workflow status normalized',
              `Status set to ${normalizedStatus} based on completed operations.`,
              new Date().toISOString(),
            ),
          ],
          updatedAt: new Date().toISOString(),
        };
      });
      return changed ? { ...prev, joiningCandidates } : prev;
    });
  }, []);

  useEffect(() => {
    void fetch('/api/joining/status')
      .then((response) => response.ok ? response.json() : [])
      .then((records: Array<{ candidateId?: string; status?: JoiningWorkflowStatus; clientName?: string; poNumber?: string }>) => {
        if (!Array.isArray(records) || records.length === 0) return;
        setState((prev) => ({
          ...prev,
          joiningCandidates: prev.joiningCandidates.map((candidate) => {
            const record = records.find((item) => item.candidateId === candidate.candidateId);
            if (!record) return candidate;
            let actualStatus: JoiningWorkflowStatus = 'Email for Documents';
            if (candidate.joiningConfirmedAt && candidate.documentsReceivedAt && (record.clientName || candidate.clientName) && (record.poNumber || candidate.poNumber)) {
              actualStatus = 'Joined';
            } else if (candidate.documentsReceivedAt && (record.clientName || candidate.clientName) && (record.poNumber || candidate.poNumber)) {
              actualStatus = 'Awaiting Joining';
            } else if (candidate.documentsReceivedAt) {
              actualStatus = 'Map Client & PO';
            } else if (candidate.documentsEmailSentAt) {
              actualStatus = 'Awaiting Documents';
            }
            return {
              ...candidate,
              joiningStatus: actualStatus,
              clientName: record.clientName || candidate.clientName,
              poNumber: record.poNumber || candidate.poNumber,
              updatedAt: new Date().toISOString(),
            };
          }),
        }));
      })
      .catch(() => undefined);
  }, []);

  // 24-hour simulated reminder check on load and every 30s while open
  const checkPendingReminders = useCallback(() => {
    setState((prev) => {
      let changed = false;
      const newLogs: SimulatedEmailLog[] = [];
      const remindedNames: string[] = [];

      const updatedOffered = prev.offeredCandidates.map((candidate) => {
        if (
          candidate.status === 'Awaiting Response' &&
          isOfferReminderDue(candidate.offerSentAt, candidate.reminderSentAt)
        ) {
          changed = true;
          const nowIso = new Date().toISOString();
          const emailContent = buildReminderEmailContent(candidate);
          newLogs.push({
            id: `mail-rem-${Date.now()}-${candidate.candidateId}`,
            candidateId: candidate.candidateId,
            to: candidate.email,
            subject: emailContent.subject,
            body: emailContent.body,
            type: 'reminder',
            sentAt: nowIso,
          });
          remindedNames.push(getFullName(candidate));
          return {
            ...candidate,
            reminderSentAt: nowIso,
            updatedAt: nowIso,
          };
        }
        return candidate;
      });

      if (!changed) return prev;

      window.setTimeout(() => {
        pushToast(
          'info',
          'Simulated 24-Hour Reminder Sent',
          `Pending offer reminder simulated for: ${remindedNames.join(', ')}.`,
        );
      }, 300);

      return {
        ...prev,
        offeredCandidates: updatedOffered,
        emailLogs: [...newLogs, ...prev.emailLogs],
      };
    });
  }, [pushToast]);

  useEffect(() => {
    checkPendingReminders();
    const interval = window.setInterval(checkPendingReminders, 30000);
    return () => window.clearInterval(interval);
  }, [checkPendingReminders]);

  const addOfferedCandidate = useCallback(
    (form: CandidateFormData): OfferedCandidate => {
      const ctcValue = Number(form.annualCtc);
      const nowIso = new Date().toISOString();
      const candidateId = generateCandidateId(state.counters.candidateSeq);
      const newCandidate: OfferedCandidate = {
        id: `can-${Date.now()}`,
        candidateId,
        responseToken: createResponseToken(candidateId),
        salutation: form.salutation,
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        fatherName: form.fatherName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        addressLine1: form.addressLine1.trim(),
        addressLine2: form.addressLine2.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
        pinCode: form.pinCode.trim(),
        designation: form.designation.trim(),
        annualCtc: ctcValue,
        annualCtcWords: convertAmountToIndianWords(ctcValue),
        dateOfJoining: form.dateOfJoining,
        offerLetterDate: form.offerLetterDate,
        offerNumber: generateOfferNumber(state.counters.offerSeq),
        status: 'Letter Generation',
        generatedOffer: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setState((prev) => ({
        ...prev,
        offeredCandidates: [newCandidate, ...prev.offeredCandidates],
        counters: {
          ...prev.counters,
          candidateSeq: prev.counters.candidateSeq + 1,
          offerSeq: prev.counters.offerSeq + 1,
        },
      }));

      pushToast(
        'success',
        'Candidate Added',
        `${getFullName(newCandidate)} (${newCandidate.candidateId}) has been saved.`,
      );
      return newCandidate;
    },
    [state.counters.candidateSeq, state.counters.offerSeq, pushToast],
  );

  const updateOfferedCandidate = useCallback(
    (id: string, form: CandidateFormData): { invalidatedOffer: boolean } => {
      let invalidatedOffer = false;
      const ctcValue = Number(form.annualCtc);
      const nowIso = new Date().toISOString();

      setState((prev) => {
        const updated = prev.offeredCandidates.map((c) => {
          if (c.id !== id) return c;
          const offerRelevantChanged =
            c.salutation !== form.salutation ||
            c.firstName !== form.firstName.trim() ||
            c.lastName !== form.lastName.trim() ||
            c.fatherName !== form.fatherName.trim() ||
            c.addressLine1 !== form.addressLine1.trim() ||
            c.addressLine2 !== form.addressLine2.trim() ||
            c.city !== form.city.trim() ||
            c.state !== form.state.trim() ||
            c.pinCode !== form.pinCode.trim() ||
            c.designation !== form.designation.trim() ||
            c.annualCtc !== ctcValue ||
            c.dateOfJoining !== form.dateOfJoining ||
            c.offerLetterDate !== form.offerLetterDate ||
            c.email !== form.email.trim();

          const shouldInvalidate = Boolean(c.generatedOffer) && offerRelevantChanged;
          if (shouldInvalidate) invalidatedOffer = true;

          return {
            ...c,
            salutation: form.salutation,
            firstName: form.firstName.trim(),
            lastName: form.lastName.trim(),
            fatherName: form.fatherName.trim(),
            email: form.email.trim(),
            phone: form.phone.trim(),
            addressLine1: form.addressLine1.trim(),
            addressLine2: form.addressLine2.trim(),
            city: form.city.trim(),
            state: form.state.trim(),
            pinCode: form.pinCode.trim(),
            designation: form.designation.trim(),
            annualCtc: ctcValue,
            annualCtcWords: convertAmountToIndianWords(ctcValue),
            dateOfJoining: form.dateOfJoining,
            offerLetterDate: form.offerLetterDate,
            generatedOffer: shouldInvalidate ? null : c.generatedOffer,
            offerSentAt: shouldInvalidate ? undefined : c.offerSentAt,
            reminderSentAt: shouldInvalidate ? undefined : c.reminderSentAt,
            status:
              shouldInvalidate && c.status === 'Awaiting Response'
                ? 'Letter Generation'
                : c.status,
            updatedAt: nowIso,
          };
        });
        return { ...prev, offeredCandidates: updated };
      });

      pushToast(
        'success',
        'Candidate Updated',
        invalidatedOffer
          ? 'Changes saved. Previously generated offer letter was invalidated and must be regenerated.'
          : 'Candidate details have been updated.',
      );
      return { invalidatedOffer };
    },
    [pushToast],
  );

  const saveOfferDraft = useCallback(
    (id: string, draft: OfferLetterDraft): { success: boolean; error?: string } => {
      const candidate = state.offeredCandidates.find((c) => c.id === id);
      if (!candidate) return { success: false, error: 'Candidate not found.' };

      const nameParts = draft.candidateName.trim().split(/\s+/);
      const regenerating = candidate.status === 'Rejected';
      const renewal = regenerating ? {
        responseToken: createResponseToken(candidate.candidateId),
        offerSentAt: undefined,
        reminderSentAt: undefined,
        respondedAt: undefined,
      } : {};
      const firstName = nameParts.shift() || '';
      const lastName = nameParts.join(' ') || firstName;
      const cleanedRenderedHtml = draft.renderedHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const renderedText =
        cleanedRenderedHtml && !/^https?:|^data:|^blob:/i.test(cleanedRenderedHtml)
          ? cleanedRenderedHtml
          : populateOfferTemplate({
            ...candidate,
            salutation: draft.salutation,
            firstName,
            lastName,
            fatherName: draft.parentName,
            addressLine1: draft.addressLine1,
            addressLine2: draft.addressLine2,
            city: draft.city,
            state: draft.state,
            pinCode: draft.pinCode,
            designation: draft.designation,
            annualCtc: draft.annualCtc,
            annualCtcWords: draft.annualCtcWords,
            dateOfJoining: draft.joiningDate,
            offerLetterDate: draft.offerDate,
            offerNumber: draft.offerReference,
          });
      const nowIso = new Date().toISOString();

      setState((prev) => ({
        ...prev,
        counters: regenerating
          ? { ...prev.counters, offerSeq: prev.counters.offerSeq + 1 }
          : prev.counters,
        offeredCandidates: prev.offeredCandidates.map((c) => {
          if (c.id !== id) return c;
          return {
            ...c,
            ...renewal,
            salutation: draft.salutation,
            firstName,
            lastName,
            fatherName: draft.parentName,
            addressLine1: draft.addressLine1,
            addressLine2: draft.addressLine2,
            city: draft.city,
            state: draft.state,
            pinCode: draft.pinCode,
            designation: draft.designation,
            annualCtc: draft.annualCtc,
            annualCtcWords: draft.annualCtcWords,
            dateOfJoining: draft.joiningDate,
            offerLetterDate: draft.offerDate,
            offerNumber: draft.offerReference,
            offerDraft: draft,
            status: c.status === 'Awaiting Response' ? c.status : 'Send',
            generatedOffer: {
              offerNumber: draft.offerReference,
              generatedAt: nowIso,
              renderedHtml: draft.renderedHtml,
              renderedText,
              fileName: `Offer_Letter_${c.candidateId}_${firstName}_${lastName}.pdf`.replace(/\s+/g, '_'),
            },
            updatedAt: nowIso,
          };
        }),
      }));

      pushToast(
        'success',
        'Offer Letter Generated',
        regenerating
          ? 'Review the new PDF under View Offer, then select Send in the status menu.'
          : 'The latest offer letter draft was generated and saved.',
      );
      return { success: true };
    },
    [state.offeredCandidates, pushToast],
  );

  const deleteOfferedCandidate = useCallback(
    (id: string) => {
      const target = state.offeredCandidates.find((c) => c.id === id);
      if (!target) return;

      setState((prev) => ({
        ...prev,
        offeredCandidates: prev.offeredCandidates.filter((c) => c.id !== id),
        emailLogs: prev.emailLogs.filter(
          (log) => !(log.candidateId === target.candidateId && log.type === 'reminder'),
        ),
      }));

      pushToast(
        'success',
        'Candidate Deleted',
        `${getFullName(target)} and any pending reminders were removed.`,
      );
    },
    [state.offeredCandidates, pushToast],
  );

  const generateOfferForCandidate = useCallback(
    (id: string): { success: boolean; error?: string } => {
      const candidate = state.offeredCandidates.find((c) => c.id === id);
      if (!candidate) return { success: false, error: 'Candidate not found.' };

      try {
        const renderedText = populateOfferTemplate(candidate);
        const fileName = generateOfferLetterPdf(candidate, false);
        const nowIso = new Date().toISOString();

        setState((prev) => ({
          ...prev,
          offeredCandidates: prev.offeredCandidates.map((c) =>
            c.id === id
              ? {
                ...c,
                status: 'Send',
                generatedOffer: {
                  offerNumber: c.offerNumber,
                  generatedAt: nowIso,
                  renderedHtml: renderedText,
                  renderedText,
                  fileName,
                },
                updatedAt: nowIso,
              }
              : c,
          ),
        }));

        pushToast(
          'success',
          'Offer Letter Generated',
          `Offer letter ready (${fileName}). Status updated to Send.`,
        );
        return { success: true };
      } catch {
        pushToast('error', 'PDF Generation Failed', 'Unable to generate offer letter PDF.');
        return { success: false, error: 'PDF generation failed.' };
      }
    },
    [state.offeredCandidates, pushToast],
  );

  const sendOfferForCandidate = useCallback(
    (id: string): { success: boolean; responseUrl?: string; error?: string } => {
      const candidate = state.offeredCandidates.find((c) => c.id === id);
      if (!candidate) return { success: false, error: 'Candidate not found.' };
      if (candidate.status === 'Rejected' || !candidate.generatedOffer) {
        return { success: false, error: 'Please generate the offer letter before sending.' };
      }
      if (candidate.status === 'Awaiting Response' && candidate.offerSentAt) {
        return { success: false, error: 'Offer letter has already been sent to this candidate.' };
      }

      const nowIso = new Date().toISOString();
      const emailContent = buildOfferEmailContent(candidate);
      const emailLog: SimulatedEmailLog = {
        id: `mail-off-${Date.now()}`,
        candidateId: candidate.candidateId,
        to: candidate.email,
        subject: emailContent.subject,
        body: emailContent.body,
        type: 'offer',
        sentAt: nowIso,
        attachments: [candidate.generatedOffer.fileName],
        responseUrl: emailContent.responseUrl,
      };

      setState((prev) => ({
        ...prev,
        offeredCandidates: prev.offeredCandidates.map((c) =>
          c.id === id
            ? {
              ...c,
              status: 'Awaiting Response',
              offerSentAt: nowIso,
              reminderSentAt: undefined,
              updatedAt: nowIso,
            }
            : c,
        ),
        emailLogs: [emailLog, ...prev.emailLogs],
      }));

      pushToast(
        'success',
        'Simulated Offer Email Sent',
        `Sent to ${candidate.email} with Accept & Reject links. Status set to Awaiting Response.`,
      );
      return { success: true, responseUrl: emailContent.responseUrl };
    },
    [state.offeredCandidates, pushToast],
  );

  const sendOfferReminder = useCallback(
    (id: string): { success: boolean; error?: string } => {
      const candidate = state.offeredCandidates.find((c) => c.id === id);
      if (!candidate) return { success: false, error: 'Candidate not found.' };
      if (candidate.status !== 'Awaiting Response') {
        return { success: false, error: 'Reminder can only be sent while awaiting response.' };
      }
      if (
        candidate.reminderSentAt &&
        Date.now() - new Date(candidate.reminderSentAt).getTime() < 60 * 1000
      ) {
        pushToast(
          'info',
          'Reminder Recently Sent',
          `A reminder email was just sent to ${candidate.email}. Please wait a minute before sending again.`,
        );
        return { success: false, error: 'Reminder recently sent.' };
      }

      const nowIso = new Date().toISOString();
      const emailContent = buildReminderEmailContent(candidate);
      const emailLog: SimulatedEmailLog = {
        id: `mail-rem-manual-${Date.now()}`,
        candidateId: candidate.candidateId,
        to: candidate.email,
        subject: emailContent.subject,
        body: emailContent.body,
        type: 'reminder',
        sentAt: nowIso,
        responseUrl: emailContent.responseUrl,
      };

      setState((prev) => ({
        ...prev,
        offeredCandidates: prev.offeredCandidates.map((c) =>
          c.id === id ? { ...c, reminderSentAt: nowIso, updatedAt: nowIso } : c,
        ),
        emailLogs: [emailLog, ...prev.emailLogs],
      }));

      pushToast(
        'success',
        'Simulated Reminder Sent',
        `Reminder email simulated for ${candidate.email}.`,
      );
      return { success: true };
    },
    [state.offeredCandidates, pushToast],
  );

  const submitCandidateOfferResponse = useCallback(
    (token: string, decision: 'Accepted' | 'Rejected'): CandidateResponseResult => {
      const alreadyJoined = state.joiningCandidates.find((jc) => jc.responseToken === token);
      if (alreadyJoined) {
        return {
          success: false,
          alreadyResponded: true,
          status: 'Accepted',
          error: 'You have already accepted this offer.',
        };
      }

      const candidate = state.offeredCandidates.find((c) => c.responseToken === token);
      if (!candidate) {
        return {
          success: false,
          error: 'Invalid or expired offer response link.',
        };
      }

      if (candidate.status === 'Rejected') {
        return {
          success: false,
          alreadyResponded: true,
          status: 'Rejected',
          error: 'You have already rejected this offer.',
        };
      }

      if (candidate.status !== 'Awaiting Response') {
        return {
          success: false,
          error: 'This offer has not been sent for response yet.',
        };
      }

      const nowIso = new Date().toISOString();

      if (decision === 'Accepted') {
        setState((prev) => {
          const duplicateExists = prev.joiningCandidates.some(
            (jc) => jc.candidateId === candidate.candidateId,
          );
          const { status: _ignored, ...rest } = candidate;
          const joiningEntry: JoiningCandidate = {
            ...rest,
            joiningStatus: 'Email for Documents',
            actualJoiningDate: candidate.dateOfJoining,
            acceptedAt: nowIso,
            respondedAt: nowIso,
            documentsToken: `doc-${candidate.candidateId.toLowerCase()}`,
            documentChecks: REQUIRED_ONBOARDING_FORMS.map((label, idx) => ({
              id: `doc-${idx + 1}`,
              label,
              verified: false,
              mandatory: true,
              status: 'Pending',
            })),
            generatedEmploymentLetter: null,
            history: [
              ...(candidate.generatedOffer
                ? [
                  createHistoryEntry(
                    'Offer letter generated',
                    candidate.generatedOffer.fileName,
                    candidate.generatedOffer.generatedAt,
                  ),
                ]
                : []),
              ...(candidate.offerSentAt
                ? [
                  createHistoryEntry(
                    'Offer letter sent',
                    `Sent to ${candidate.email}`,
                    candidate.offerSentAt,
                  ),
                ]
                : []),
              ...(candidate.reminderSentAt
                ? [
                  createHistoryEntry(
                    'Offer reminder email sent',
                    `Sent to ${candidate.email}`,
                    candidate.reminderSentAt,
                  ),
                ]
                : []),
              createHistoryEntry('Offer accepted', 'Candidate accepted the offer via response page.', nowIso),
              createHistoryEntry(
                'Candidate moved to Candidate Join',
                'Record transferred from Offered Candidates (Step 1: Email for Documents).',
                nowIso,
              ),
            ],
            updatedAt: nowIso,
          };

          return {
            ...prev,
            offeredCandidates: prev.offeredCandidates.filter((c) => c.id !== candidate.id),
            joiningCandidates: duplicateExists
              ? prev.joiningCandidates
              : [joiningEntry, ...prev.joiningCandidates],
            emailLogs: prev.emailLogs.filter(
              (log) => !(log.candidateId === candidate.candidateId && log.type === 'reminder'),
            ),
          };
        });

        pushToast(
          'success',
          'Offer Accepted by Candidate',
          `${getFullName(candidate)} accepted the offer and moved to Candidate Join.`,
        );
        return { success: true, status: 'Accepted' };
      }

      setState((prev) => ({
        ...prev,
        offeredCandidates: prev.offeredCandidates.map((c) =>
          c.id === candidate.id
            ? {
              ...c,
              status: 'Rejected',
              respondedAt: nowIso,
              reminderSentAt: undefined,
              updatedAt: nowIso,
            }
            : c,
        ),
        emailLogs: prev.emailLogs.filter(
          (log) => !(log.candidateId === candidate.candidateId && log.type === 'reminder'),
        ),
      }));

      pushToast(
        'error',
        'Offer Rejected by Candidate',
        `${getFullName(candidate)} rejected the offer.`,
      );
      return { success: true, status: 'Rejected' };
    },
    [state.offeredCandidates, state.joiningCandidates, pushToast],
  );

  // ---------------- Candidate Join 3-Step Workflow ----------------

  const updateJoiningDoj = useCallback(
    (id: string, newDoj: string): { invalidatedEmploymentLetter: boolean } => {
      let invalidated = false;
      const nowIso = new Date().toISOString();

      setState((prev) => ({
        ...prev,
        joiningCandidates: prev.joiningCandidates.map((jc) => {
          if (jc.id !== id) return jc;
          const dojChanged = jc.actualJoiningDate !== newDoj;
          const shouldInvalidate = Boolean(jc.generatedEmploymentLetter) && dojChanged;
          if (shouldInvalidate) invalidated = true;

          return {
            ...jc,
            actualJoiningDate: newDoj,
            generatedEmploymentLetter: shouldInvalidate ? null : jc.generatedEmploymentLetter,
            employmentLetterSentAt: shouldInvalidate ? undefined : jc.employmentLetterSentAt,
            joiningStatus:
              shouldInvalidate && (jc.joiningStatus === 'Awaiting Joining' || jc.joiningStatus === 'Joined')
                ? 'Joined'
                : jc.joiningStatus,
            history: dojChanged
              ? [
                ...(jc.history || []),
                createHistoryEntry(
                  'DOJ updated',
                  `Confirmed DOJ changed to ${newDoj || 'unset'}${shouldInvalidate ? ' (employment letter invalidated)' : ''}.`,
                  nowIso,
                ),
              ]
              : jc.history,
            updatedAt: nowIso,
          };
        }),
      }));

      if (invalidated) {
        pushToast(
          'info',
          'DOJ Updated — Regeneration Required',
          'Employment letter was invalidated because the confirmed DOJ changed.',
        );
      }
      return { invalidatedEmploymentLetter: invalidated };
    },
    [pushToast],
  );

  const updateJoiningCandidate = useCallback(
    (id: string, form: CandidateFormData) => {
      const nowIso = new Date().toISOString();
      const ctcValue = Number(form.annualCtc);
      setState((prev) => ({
        ...prev,
        joiningCandidates: prev.joiningCandidates.map((jc) => {
          if (jc.id !== id) return jc;
          const dojChanged = jc.actualJoiningDate !== form.dateOfJoining;
          const shouldInvalidate = Boolean(jc.generatedEmploymentLetter) && dojChanged;
          return {
            ...jc,
            salutation: form.salutation,
            firstName: form.firstName.trim(),
            lastName: form.lastName.trim(),
            fatherName: form.fatherName.trim(),
            email: form.email.trim(),
            phone: form.phone.trim(),
            addressLine1: form.addressLine1.trim(),
            addressLine2: form.addressLine2.trim(),
            city: form.city.trim(),
            state: form.state.trim(),
            pinCode: form.pinCode.trim(),
            designation: form.designation.trim(),
            annualCtc: ctcValue,
            annualCtcWords: convertAmountToIndianWords(ctcValue),
            dateOfJoining: form.dateOfJoining,
            actualJoiningDate: form.dateOfJoining,
            offerLetterDate: form.offerLetterDate,
            generatedEmploymentLetter: shouldInvalidate ? null : jc.generatedEmploymentLetter,
            employmentLetterSentAt: shouldInvalidate ? undefined : jc.employmentLetterSentAt,
            history: [
              ...(jc.history || []),
              createHistoryEntry('Candidate details updated', 'Candidate record edited from Candidate Join.', nowIso),
            ],
            updatedAt: nowIso,
          };
        }),
      }));
      pushToast('success', 'Candidate Updated', 'Candidate details have been updated.');
    },
    [pushToast],
  );

  const uploadJoiningDocument = useCallback(
    (candidateId: string, docId: string, fileName: string) => {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        joiningCandidates: prev.joiningCandidates.map((jc) =>
          jc.id === candidateId
            ? {
              ...jc,
              documentChecks: jc.documentChecks.map((d) =>
                d.id === docId
                  ? { ...d, verified: true, status: 'Verified', fileName, uploadedAt: nowIso }
                  : d,
              ),
              history: [
                ...(jc.history || []),
                createHistoryEntry('Document uploaded', `Uploaded "${fileName}".`, nowIso),
              ],
              updatedAt: nowIso,
            }
            : jc,
        ),
      }));
      pushToast('success', 'Document Uploaded', `${fileName} saved (simulated upload).`);
    },
    [pushToast],
  );

  const addHrJoiningAttachment = useCallback(
    (candidateId: string, label: string, fileRef: StoredFileRef) => {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        joiningCandidates: prev.joiningCandidates.map((jc) =>
          jc.id === candidateId
            ? {
              ...jc,
              documentChecks: [
                ...jc.documentChecks,
                {
                  id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  label,
                  verified: false,
                  mandatory: true,
                  status: 'Pending',
                  originalFile: fileRef,
                },
              ],
              updatedAt: nowIso,
            }
            : jc,
        ),
      }));
      pushToast('success', 'Attachment Added', `"${fileRef.fileName}" attached.`);
    },
    [pushToast],
  );

  const replaceHrJoiningAttachment = useCallback(
    (candidateId: string, docId: string, fileRef: StoredFileRef) => {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        joiningCandidates: prev.joiningCandidates.map((jc) => {
          if (jc.id !== candidateId) return jc;
          return {
            ...jc,
            documentChecks: jc.documentChecks.map((d) => {
              if (d.id !== docId) return d;
              if (d.originalFile?.fileId) void deleteFileFromStore(d.originalFile.fileId);
              return { ...d, originalFile: fileRef };
            }),
            updatedAt: nowIso,
          };
        }),
      }));
      pushToast('success', 'Attachment Replaced', `Replaced with "${fileRef.fileName}".`);
    },
    [pushToast],
  );

  const removeHrJoiningAttachment = useCallback(
    (candidateId: string, docId: string) => {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        joiningCandidates: prev.joiningCandidates.map((jc) => {
          if (jc.id !== candidateId) return jc;
          const target = jc.documentChecks.find((d) => d.id === docId);
          if (target?.originalFile?.fileId) void deleteFileFromStore(target.originalFile.fileId);
          return {
            ...jc,
            documentChecks: jc.documentChecks.filter((d) => d.id !== docId),
            updatedAt: nowIso,
          };
        }),
      }));
      pushToast('info', 'Attachment Removed', 'Attachment removed from the document list.');
    },
    [pushToast],
  );

  const submitCandidateDocuments = useCallback(
    (
      token: string,
      submittedByDocId: Record<string, StoredFileRef>,
      additionalDocs: { label: string; fileRef: StoredFileRef }[],
    ): { success: boolean; error?: string } => {
      const candidate = state.joiningCandidates.find(
        (jc) =>
          jc.documentsToken === token ||
          `doc-${jc.candidateId.toLowerCase()}` === token,
      );
      if (!candidate) return { success: false, error: 'Invalid or expired document submission link.' };

      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        joiningCandidates: prev.joiningCandidates.map((jc) => {
          if (jc.id !== candidate.id) return jc;
          const updatedChecks = jc.documentChecks.map((d) => {
            const incoming = submittedByDocId[d.id];
            if (!incoming) return d;
            const prevVersions = d.submittedFile
              ? [...(d.previousVersions || []), d.submittedFile]
              : d.previousVersions;
            return {
              ...d,
              submittedFile: incoming,
              fileName: incoming.fileName,
              submittedAt: nowIso,
              uploadedAt: nowIso,
              previousVersions: prevVersions,
              status: 'Received' as const,
              correctionReason: undefined,
            };
          });

          const appendedAdditional = additionalDocs.map((item, idx) => ({
            id: `doc-add-${Date.now()}-${idx}`,
            label: item.label.trim() || item.fileRef.fileName,
            verified: false,
            mandatory: false,
            isAdditional: true,
            status: 'Received' as const,
            submittedFile: item.fileRef,
            fileName: item.fileRef.fileName,
            submittedAt: nowIso,
            uploadedAt: nowIso,
          }));

          return {
            ...jc,
            documentChecks: [...updatedChecks, ...appendedAdditional],
            history: [
              ...(jc.history || []),
              createHistoryEntry(
                'Documents submitted',
                `Candidate submitted ${Object.keys(submittedByDocId).length + additionalDocs.length} document(s) via submission link.`,
                nowIso,
              ),
            ],
            updatedAt: nowIso,
          };
        }),
      }));

      pushToast(
        'success',
        'Documents Submitted',
        `${getFullName(candidate)} submitted joining documents for HR verification.`,
      );
      return { success: true };
    },
    [state.joiningCandidates, pushToast],
  );

  const verifyJoiningDocument = useCallback(
    (candidateId: string, docId: string) => {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        joiningCandidates: prev.joiningCandidates.map((jc) => {
          if (jc.id !== candidateId) return jc;
          const updatedChecks = jc.documentChecks.map((d) =>
            d.id === docId
              ? { ...d, verified: true, status: 'Verified' as const, correctionReason: undefined }
              : d,
          );
          const nextHistory = [
            ...(jc.history || []),
            createHistoryEntry(
              'Document verified',
              `Verified "${jc.documentChecks.find((d) => d.id === docId)?.label || 'document'}".`,
              nowIso,
            ),
          ];

          return {
            ...jc,
            documentChecks: updatedChecks,
            history: nextHistory,
            updatedAt: nowIso,
          };
        }),
      }));
      pushToast('success', 'Document Verified', 'Document status updated to Verified.');
    },
    [pushToast],
  );

  const requestDocumentCorrection = useCallback(
    (candidateId: string, docId: string, reason: string) => {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        joiningCandidates: prev.joiningCandidates.map((jc) => {
          if (jc.id !== candidateId) return jc;
          const docLabel = jc.documentChecks.find((d) => d.id === docId)?.label || 'document';
          return {
            ...jc,
            documentChecks: jc.documentChecks.map((d) =>
              d.id === docId
                ? {
                  ...d,
                  verified: false,
                  status: 'Correction Required' as const,
                  correctionReason: reason.trim(),
                }
                : d,
            ),
            documentsReceivedAt: undefined,
            joiningStatus: 'Awaiting Documents',
            history: [
              ...(jc.history || []),
              createHistoryEntry(
                'Correction requested',
                `Requested correction for "${docLabel}": ${reason.trim()}`,
                nowIso,
              ),
            ],
            updatedAt: nowIso,
          };
        }),
      }));
      pushToast('error', 'Correction Requested', 'Candidate can resubmit the corrected document.');
    },
    [pushToast],
  );

  const sendJoiningReminder = useCallback(
    (id: string, subject: string, body: string): { success: boolean; error?: string } => {
      const candidate = state.joiningCandidates.find((jc) => jc.id === id);
      if (!candidate) return { success: false, error: 'Candidate not found.' };
      const nowIso = new Date().toISOString();
      const log: SimulatedEmailLog = {
        id: `mail-jrem-${Date.now()}`,
        candidateId: candidate.candidateId,
        to: candidate.email,
        subject: subject.trim(),
        body: body.trim(),
        type: 'joining_reminder',
        sentAt: nowIso,
      };

      setState((prev) => ({
        ...prev,
        joiningCandidates: prev.joiningCandidates.map((jc) =>
          jc.id === id
            ? {
              ...jc,
              history: [
                ...(jc.history || []),
                createHistoryEntry('Reminder sent', `Simulated reminder sent: "${subject.trim()}".`, nowIso),
              ],
              updatedAt: nowIso,
            }
            : jc,
        ),
        emailLogs: [log, ...prev.emailLogs],
      }));

      pushToast('success', 'Reminder Sent', `Simulated reminder email sent to ${candidate.email}.`);
      return { success: true };
    },
    [state.joiningCandidates, pushToast],
  );

  const sendDocumentsRequestEmail = useCallback(
    (
      id: string,
      subject: string,
      body: string,
      selectedDocIds?: string[],
    ): { success: boolean; error?: string } => {
      const candidate = state.joiningCandidates.find((jc) => jc.id === id);
      if (!candidate) return { success: false, error: 'Candidate not found.' };

      const nowIso = new Date().toISOString();
      const emailDefaults = buildDocumentsRequestEmail(candidate);

      const selected = selectedDocIds && selectedDocIds.length > 0 ? selectedDocIds : candidate.documentChecks.map((d) => d.id);
      const selectedDocs = candidate.documentChecks.filter((d) => selected.includes(d.id));
      const forms = selectedDocs.map((d) => d.label);

      const log: SimulatedEmailLog = {
        id: `mail-doc-${Date.now()}`,
        candidateId: candidate.candidateId,
        to: candidate.email,
        subject: subject.trim() || emailDefaults.subject,
        body: body.trim() || emailDefaults.body,
        type: 'documents_request',
        sentAt: nowIso,
        attachments: forms,
      };

      setState((prev) => ({
        ...prev,
        joiningCandidates: prev.joiningCandidates.map((jc) =>
          jc.id === id
            ? {
              ...jc,
              joiningStatus: 'Awaiting Documents',
              documentsToken: jc.documentsToken || `doc-${jc.candidateId.toLowerCase()}`,
              sentDocumentIds: selected,
              documentsEmailSentAt: nowIso,
              history: [
                ...(jc.history || []),
                createHistoryEntry(
                  'Document request email sent',
                  `Sent to ${jc.email} with ${selectedDocs.length} attachment(s) and submission link.`,
                  nowIso,
                ),
              ],
              updatedAt: nowIso,
            }
            : jc,
        ),
        emailLogs: [log, ...prev.emailLogs],
      }));

      pushToast(
        'success',
        'Simulated Document Request Sent',
        `Sent to ${candidate.email} with NDA and required forms. Status set to Awaiting Documents.`,
      );
      persistJoiningStatus(candidate.candidateId, 'Awaiting Documents', candidate.clientName, candidate.poNumber);
      return { success: true };
    },
    [state.joiningCandidates, persistJoiningStatus, pushToast],
  );

  const confirmDocumentsReceived = useCallback(
    (
      id: string,
      verifiedDocIds: string[],
    ): { success: boolean; error?: string } => {
      const candidate = state.joiningCandidates.find((jc) => jc.id === id);
      if (!candidate) return { success: false, error: 'Candidate not found.' };
      if (!candidate.documentsEmailSentAt) {
        return { success: false, error: 'Send the document request email first.' };
      }
      const required = requiredJoiningDocuments(candidate);
      if (!required.length || !required.every((doc) => verifiedDocIds.includes(doc.id))) {
        return { success: false, error: 'Select all required documents before confirming receipt.' };
      }

      const nextStatus = candidate.clientName?.trim() && candidate.poNumber?.trim()
        ? 'Awaiting Joining'
        : 'Map Client & PO';
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        joiningCandidates: prev.joiningCandidates.map((jc) =>
          jc.id === id
            ? {
              ...jc,
              joiningStatus: nextStatus,
              documentsReceivedAt: nowIso,
              documentChecks: jc.documentChecks.map((doc) =>
                required.some((item) => item.id === doc.id) ? { ...doc, verified: true } : doc,
              ),
              history: [
                ...(jc.history || []),
                createHistoryEntry(
                  'Documents received',
                  'Required joining documents and NDA confirmed as received.',
                  nowIso,
                ),
              ],
              updatedAt: nowIso,
            }
            : jc,
        ),
      }));

      pushToast(
        'success',
        'Documents Confirmed',
        `Required documents verified for ${getFullName(candidate)}. Next step is ${nextStatus}.`,
      );
      persistJoiningStatus(candidate.candidateId, nextStatus, candidate.clientName, candidate.poNumber);
      return { success: true };
    },
    [state.joiningCandidates, persistJoiningStatus, pushToast],
  );

  const mapCandidateClientPo = useCallback(
    (id: string, clientName: string, poNumber: string): { success: boolean; error?: string } => {
      const candidate = state.joiningCandidates.find((jc) => jc.id === id);
      if (!candidate) return { success: false, error: 'Candidate not found.' };
      if (!candidate.documentsReceivedAt) {
        return { success: false, error: 'Confirm documents received before mapping Client and PO.' };
      }

      const client = state.clients.find(
        (item) => item.clientName.trim().toLowerCase() === clientName.trim().toLowerCase(),
      );
      if (!client) return { success: false, error: 'Select an existing client.' };
      const purchaseOrder = state.purchaseOrders.find(
        (item) =>
          item.poNumber.trim().toLowerCase() === poNumber.trim().toLowerCase() &&
          (
            item.clientId === client.id ||
            item.clientName.trim().toLowerCase() === client.clientName.trim().toLowerCase()
          ),
      );
      if (!purchaseOrder) {
        return { success: false, error: 'Select a PO belonging to the selected client.' };
      }

      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        joiningCandidates: prev.joiningCandidates.map((jc) =>
          jc.id === id
            ? {
              ...jc,
              joiningStatus: 'Awaiting Joining',
              clientId: client.id,
              clientName: client.clientName,
              poId: purchaseOrder.id,
              poNumber: purchaseOrder.poNumber,
              history: [
                ...(jc.history || []),
                createHistoryEntry(
                  'Client and PO mapped',
                  `${client.clientName} — ${purchaseOrder.poNumber}`,
                  nowIso,
                ),
              ],
              updatedAt: nowIso,
            }
            : jc,
        ),
      }));
      pushToast(
        'success',
        'Client and PO Mapped',
        `${candidate.candidateId} mapped to ${client.clientName} — ${purchaseOrder.poNumber}.`,
      );
      persistJoiningStatus(candidate.candidateId, 'Awaiting Joining', client.clientName, purchaseOrder.poNumber);
      return { success: true };
    },
    [state.joiningCandidates, state.clients, state.purchaseOrders, persistJoiningStatus, pushToast],
  );

  const generateEmploymentLetter = useCallback(
    (id: string, letter?: { text: string; templateName: string }): { success: boolean; error?: string } => {
      const candidate = state.joiningCandidates.find((jc) => jc.id === id);
      if (!candidate) return { success: false, error: 'Candidate not found.' };
      if (!candidate.documentsReceivedAt) {
        return {
          success: false,
          error: 'Documents must be confirmed as received before generating the employment letter.',
        };
      }
      if (!candidate.actualJoiningDate?.trim()) {
        return {
          success: false,
          error: 'Please enter a valid confirmed DOJ before generating the employment letter.',
        };
      }
      if (!candidate.joiningConfirmedAt) {
        return {
          success: false,
          error: 'Confirm the candidate joined before generating the employment mail.',
        };
      }
      if (candidate.joiningStatus !== 'Joined') {
        return {
          success: false,
          error: 'The candidate must be confirmed as Joined before generating the employment mail.',
        };
      }

      try {
        const renderedText = letter?.text ?? populateEmploymentLetterTemplate(candidate);
        const fileName = buildEmploymentPdfFileName(candidate);
        const nowIso = new Date().toISOString();

        setState((prev) => ({
          ...prev,
          joiningCandidates: prev.joiningCandidates.map((jc) =>
            jc.id === id
              ? {
                ...jc,
                generatedEmploymentLetter: {
                  templateName: letter?.templateName,
                  letterNumber: jc.offerNumber.replace('/OL-', '/EL-'),
                  confirmedDoj: jc.actualJoiningDate,
                  generatedAt: nowIso,
                  renderedText,
                  fileName,
                },
                history: [
                  ...(jc.history || []),
                  createHistoryEntry(
                    'Employment letter generated',
                    `Generated PDF (${fileName}) for DOJ ${jc.actualJoiningDate}.`,
                    nowIso,
                  ),
                ],
                updatedAt: nowIso,
              }
              : jc,
          ),
        }));

        pushToast(
          'success',
          'Employment Letter Generated',
          `Employment letter ready (${fileName}). You can now send it.`,
        );
        return { success: true };
      } catch {
        pushToast('error', 'PDF Generation Failed', 'Could not generate employment letter PDF.');
        return { success: false, error: 'PDF generation failed.' };
      }
    },
    [state.joiningCandidates, pushToast],
  );

  const sendEmploymentLetter = useCallback(
    (id: string): { success: boolean; error?: string } => {
      const candidate = state.joiningCandidates.find((jc) => jc.id === id);
      if (!candidate) return { success: false, error: 'Candidate not found.' };
      if (!candidate.actualJoiningDate?.trim()) {
        return { success: false, error: 'A valid confirmed DOJ is required before sending.' };
      }
      if (!candidate.joiningConfirmedAt) {
        return { success: false, error: 'Confirm the candidate joined before sending the employment mail.' };
      }
      if (candidate.joiningStatus !== 'Joined') {
        return { success: false, error: 'The candidate must be confirmed as Joined before sending the employment mail.' };
      }
      if (!candidate.generatedEmploymentLetter) {
        return { success: false, error: 'Please generate the employment letter before sending.' };
      }
      if (candidate.generatedEmploymentLetter.confirmedDoj !== candidate.actualJoiningDate) {
        return {
          success: false,
          error: 'DOJ changed after generation. Regenerate the employment letter before sending.',
        };
      }

      const nowIso = new Date().toISOString();
      const emailContent = buildEmploymentLetterEmailContent(candidate);
      const log: SimulatedEmailLog = {
        id: `mail-emp-${Date.now()}`,
        candidateId: candidate.candidateId,
        to: candidate.email,
        subject: emailContent.subject,
        body: emailContent.body,
        type: 'employment_letter',
        sentAt: nowIso,
        attachments: [candidate.generatedEmploymentLetter.fileName],
      };

      const existingEmployee = state.masterEmployees.find(
        (employee) =>
          (candidate.candidateId && employee.candidateId === candidate.candidateId) ||
          employee.email.toLowerCase() === candidate.email.toLowerCase(),
      );

      if (existingEmployee) {
        setState((prev) => ({
          ...prev,
          joiningCandidates: prev.joiningCandidates.filter((jc) => jc.id !== id),
          emailLogs: [log, ...prev.emailLogs],
        }));
        pushToast(
          'info',
          'Already in Master Employee',
          `${getFullName(candidate)} already exists as ${existingEmployee.employeeId}. Duplicate prevented.`,
        );
        if (!candidate.generatedEmploymentLetter.templateName) persistJoiningStatus(candidate.candidateId, 'Master Employee', candidate.clientName, candidate.poNumber);
        return { success: true };
      }

      const empId = generateEmployeeId(state.counters.employeeSeq);
      const documents: EmployeeDocument[] = [];
      if (candidate.generatedOffer) {
        documents.push({
          id: `edoc-off-${Date.now()}`,
          name: candidate.generatedOffer.fileName,
          type: 'Offer Letter',
          uploadedAt: candidate.generatedOffer.generatedAt,
          offerDocument: candidate.generatedOffer,
        });
      }
      if (candidate.generatedEmploymentLetter) {
        documents.push({
          id: `edoc-emp-${Date.now()}`,
          name: candidate.generatedEmploymentLetter.fileName,
          type: 'Employment Letter',
          uploadedAt: candidate.generatedEmploymentLetter.generatedAt,
          employmentDocument: candidate.generatedEmploymentLetter,
        });
      }
      candidate.documentChecks.filter((doc) => doc.verified).forEach((doc, index) => {
        documents.push({
          id: `edoc-${Date.now()}-${index}`,
          name: doc.fileName || doc.label,
          type: 'Onboarding Document',
          uploadedAt: doc.uploadedAt || candidate.documentsReceivedAt || nowIso,
        });
      });

      const employee: MasterEmployee = {
        id: `emp-${Date.now()}`,
        employeeId: empId,
        candidateId: candidate.candidateId,
        clientId: candidate.clientId,
        clientName: candidate.clientName,
        poId: candidate.poId,
        poNumber: candidate.poNumber,
        salutation: candidate.salutation,
        firstName: candidate.firstName,
        lastName: candidate.lastName,
        fatherName: candidate.fatherName,
        dateOfBirth: '1996-05-14',
        gender: candidate.salutation === 'Ms.' || candidate.salutation === 'Mrs.' ? 'Female' : 'Male',
        email: candidate.email,
        phone: candidate.phone,
        designation: candidate.designation,
        department: 'Engineering',
        dateOfJoining: candidate.actualJoiningDate || candidate.dateOfJoining,
        employmentStatus: 'Active',
        employmentType: 'Full-Time',
        reportingManager: 'Pending Assignment',
        workLocation: candidate.city || 'Bengaluru',
        addressLine1: candidate.addressLine1,
        addressLine2: candidate.addressLine2,
        city: candidate.city,
        state: candidate.state,
        pinCode: candidate.pinCode,
        bankName: 'Pending Verification',
        accountNumber: 'Pending',
        ifscCode: 'Pending',
        panNumber: 'Pending',
        annualCtc: candidate.annualCtc,
        annualCtcWords: candidate.annualCtcWords,
        ...salaryBreakdown(candidate.annualCtc),
        documents,
        history: [
          ...(candidate.history || []),
          createHistoryEntry('Employment letter sent', `Transferred to Master Employee as ${empId}.`, nowIso),
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setState((prev) => ({
        ...prev,
        joiningCandidates: prev.joiningCandidates.filter((jc) => jc.id !== id),
        masterEmployees: [employee, ...prev.masterEmployees],
        counters: { ...prev.counters, employeeSeq: prev.counters.employeeSeq + 1 },
        emailLogs: [log, ...prev.emailLogs],
      }));

      pushToast(
        'success',
        'Simulated Employment Letter Sent',
        `Sent to ${candidate.email} with ${candidate.generatedEmploymentLetter.fileName}. Candidate transferred to Master Employee.`,
      );
      if (!candidate.generatedEmploymentLetter.templateName) persistJoiningStatus(candidate.candidateId, 'Master Employee', candidate.clientName, candidate.poNumber);
      return { success: true };
    },
    [state.joiningCandidates, state.masterEmployees, state.counters.employeeSeq, persistJoiningStatus, pushToast],
  );

  const markCandidateJoined = useCallback(
    (id: string, actualJoiningDate?: string): { success: boolean; employeeId?: string; error?: string } => {
      const candidate = state.joiningCandidates.find((jc) => jc.id === id);
      if (!candidate) return { success: false, error: 'Candidate not found.' };
      if (!candidate.documentsReceivedAt) {
        return { success: false, error: 'Documents must be confirmed before marking Joined.' };
      }
      if (!candidate.clientName || !candidate.poNumber) {
        return { success: false, error: 'Map Client and PO before marking Joined.' };
      }
      const confirmedDate = (actualJoiningDate || candidate.actualJoiningDate || candidate.dateOfJoining).trim();
      if (!confirmedDate) return { success: false, error: 'Enter the actual joining date.' };
      const today = new Date();
      const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      if (confirmedDate > todayIso) {
        return { success: false, error: 'Actual joining date cannot be a future date.' };
      }
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        joiningCandidates: prev.joiningCandidates.map((jc) =>
          jc.id === id
            ? {
              ...jc,
              joiningStatus: 'Joined',
              actualJoiningDate: confirmedDate,
              joiningConfirmedAt: nowIso,
              history: [
                ...(jc.history || []),
                createHistoryEntry('Candidate joined', 'HR confirmed candidate joining.', nowIso),
              ],
              updatedAt: nowIso,
            }
            : jc,
        ),
      }));

      pushToast(
        'success',
        'Candidate Marked Joined',
        `${getFullName(candidate)} joined the company. Employment Letter is now available.`,
      );
      persistJoiningStatus(candidate.candidateId, 'Joined', candidate.clientName, candidate.poNumber);
      return { success: true };
    },
    [state.joiningCandidates, persistJoiningStatus, pushToast],
  );

  const addMasterEmployee = (input: NewMasterEmployee): { error?: string } => {
    const duplicate = state.masterEmployees.find((emp) =>
      emp.email.trim().toLowerCase() === input.email.toLowerCase() ||
      emp.panNumber?.trim().toUpperCase() === input.panNumber);
    if (duplicate) return { error: `Email or PAN already belongs to employee ${duplicate.employeeId}.` };

    let seq = state.counters.employeeSeq;
    while (state.masterEmployees.some((emp) => emp.employeeId === generateEmployeeId(seq))) seq++;
    const employeeId = generateEmployeeId(seq);
    const now = new Date().toISOString();
    const employee: MasterEmployee = {
      ...input, id: `emp-${crypto.randomUUID()}`, employeeId,
      annualCtcWords: convertAmountToIndianWords(input.annualCtc),
      ...salaryBreakdown(input.annualCtc),
      documents: [], createdAt: now, updatedAt: now,
      history: [createHistoryEntry('Employee added', `Added directly to Master Employee as ${employeeId}.`, now)],
    };
    setState((prev) => ({
      ...prev,
      masterEmployees: [employee, ...prev.masterEmployees],
      counters: { ...prev.counters, employeeSeq: seq + 1 },
    }));
    pushToast('success', 'Employee Added', `${getFullName(employee)} (${employeeId}) added to Master Employee.`);
    return {};
  };

  const updateMasterEmployee = useCallback(
    (id: string, patch: Partial<MasterEmployee>) => {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        masterEmployees: prev.masterEmployees.map((emp) => {
          if (emp.id !== id) return emp;
          const nextCtc = patch.annualCtc ?? emp.annualCtc;
          return {
            ...emp,
            ...patch,
            annualCtcWords:
              patch.annualCtc !== undefined
                ? convertAmountToIndianWords(nextCtc)
                : emp.annualCtcWords,
            history: [
              ...(emp.history || []),
              createHistoryEntry('Employee details updated', 'Employee profile edited in Master Employee.', nowIso),
            ],
            updatedAt: nowIso,
          };
        }),
      }));
      pushToast('success', 'Employee Updated', 'Employee details have been saved.');
    },
    [pushToast],
  );

  const uploadMasterEmployeeDocument = useCallback(
    (empId: string, name: string, type: string) => {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        masterEmployees: prev.masterEmployees.map((emp) =>
          emp.id === empId
            ? {
              ...emp,
              documents: [
                ...emp.documents,
                {
                  id: `edoc-${Date.now()}`,
                  name,
                  type,
                  uploadedAt: nowIso,
                },
              ],
              history: [
                ...(emp.history || []),
                createHistoryEntry('Document uploaded', `Added "${name}" (${type}).`, nowIso),
              ],
              updatedAt: nowIso,
            }
            : emp,
        ),
      }));
      pushToast('success', 'Document Uploaded', `${name} added to employee documents.`);
    },
    [pushToast],
  );

  const sendEmployeeReminder = useCallback(
    (empId: string, subject: string, body: string): { success: boolean; error?: string } => {
      const emp = state.masterEmployees.find((e) => e.id === empId);
      if (!emp) return { success: false, error: 'Employee not found.' };
      const nowIso = new Date().toISOString();
      const log: SimulatedEmailLog = {
        id: `mail-erem-${Date.now()}`,
        candidateId: emp.employeeId,
        to: emp.email,
        subject: subject.trim(),
        body: body.trim(),
        type: 'employee_reminder',
        sentAt: nowIso,
      };
      setState((prev) => ({
        ...prev,
        masterEmployees: prev.masterEmployees.map((e) =>
          e.id === empId
            ? {
              ...e,
              history: [
                ...(e.history || []),
                createHistoryEntry('Reminder sent', `Simulated reminder sent: "${subject.trim()}".`, nowIso),
              ],
              updatedAt: nowIso,
            }
            : e,
        ),
        emailLogs: [log, ...prev.emailLogs],
      }));
      pushToast('success', 'Reminder Sent', `Simulated reminder sent to ${emp.email}.`);
      return { success: true };
    },
    [state.masterEmployees, pushToast],
  );

  // ---------------- Master Employee Change Requests ----------------

  const reviewChangeRequest = useCallback(
    (requestId: string, decision: 'Approved' | 'Rejected') => {
      const request = state.changeRequests.find((r) => r.id === requestId);
      if (!request || request.status !== 'Pending') return;
      const nowIso = new Date().toISOString();

      setState((prev) => {
        const updatedRequests = prev.changeRequests.map((r) =>
          r.id === requestId ? { ...r, status: decision, reviewedAt: nowIso } : r,
        );

        let updatedEmployees = prev.masterEmployees;
        updatedEmployees = prev.masterEmployees.map((emp) => {
          if (emp.employeeId !== request.employeeId) return emp;
          const patched = { ...emp, updatedAt: nowIso } as MasterEmployee & Record<string, unknown>;
          if (decision === 'Approved') {
            for (const change of request.changes) {
              if (change.field in patched) {
                patched[change.field] = change.requestedValue;
              }
            }
          }
          patched.history = [
            ...(emp.history || []),
            createHistoryEntry(
              `Change request ${decision.toLowerCase()}`,
              request.reason,
              nowIso,
            ),
          ];
          return patched;
        });

        return {
          ...prev,
          changeRequests: updatedRequests,
          masterEmployees: updatedEmployees,
        };
      });

      if (decision === 'Approved') {
        pushToast('success', 'Change Request Approved', `Employee ${request.employeeId} updated.`);
      } else {
        pushToast('error', 'Change Request Rejected', `Request for ${request.employeeId} rejected.`);
      }
    },
    [state.changeRequests, pushToast],
  );

  const getPendingChangeRequestForEmployee = useCallback(
    (employeeId: string) =>
      state.changeRequests.find((r) => r.employeeId === employeeId && r.status === 'Pending'),
    [state.changeRequests],
  );

  // ---------------- Client Management ----------------

  const resolveUniqueClientId = useCallback(
    (startSeq: number, existingClients: Client[]): { clientId: string; nextSeq: number } => {
      let seq = startSeq;
      let candidate = generateClientId(seq);
      const existingIds = new Set(existingClients.map((c) => c.clientId));
      while (existingIds.has(candidate)) {
        seq += 1;
        candidate = generateClientId(seq);
      }
      return { clientId: candidate, nextSeq: seq + 1 };
    },
    [],
  );

  const addClient = useCallback(
    (form: ClientFormData): { success: boolean; client?: Client; error?: string } => {
      const normalizedName = form.clientName.trim().toLowerCase();
      const normalizedGst = form.gstNo.trim().toUpperCase();

      const duplicateName = state.clients.find(
        (c) => c.clientName.trim().toLowerCase() === normalizedName,
      );
      if (duplicateName) {
        const msg = `Client "${duplicateName.clientName}" already exists (${duplicateName.clientId}).`;
        pushToast('error', 'Duplicate Client', msg);
        return { success: false, error: msg };
      }

      if (normalizedGst) {
        const duplicateGst = state.clients.find(
          (c) => c.gstNo.trim().toUpperCase() === normalizedGst,
        );
        if (duplicateGst) {
          const msg = `GST No. ${normalizedGst} is already registered to ${duplicateGst.clientName}.`;
          pushToast('error', 'Duplicate GST No.', msg);
          return { success: false, error: msg };
        }
      }

      const nowIso = new Date().toISOString();
      const { clientId, nextSeq } = resolveUniqueClientId(
        state.counters.clientSeq ?? 1,
        state.clients,
      );

      const newClient: Client = {
        ...form,
        id: `clt-${Date.now()}`,
        clientId,
        clientName: form.clientName.trim(),
        location: form.location.trim(),
        agreementStartDate: form.agreementStartDate,
        agreementEndDate: form.agreementEndDate,
        contactPerson: form.contactPerson.trim(),
        email: form.email.trim(),
        gstNo: normalizedGst,
        status: form.status,
        documents: [],
        history: [
          createHistoryEntry(
            'Client created',
            `${form.clientName.trim()} (${clientId}) registered.`,
            nowIso,
          ),
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setState((prev) => ({
        ...prev,
        clients: [newClient, ...prev.clients],
        counters: {
          ...prev.counters,
          clientSeq: nextSeq,
        },
      }));

      pushToast(
        'success',
        'Client Added',
        `${newClient.clientName} (${newClient.clientId}) has been saved.`,
      );
      return { success: true, client: newClient };
    },
    [state.clients, state.counters.clientSeq, resolveUniqueClientId, pushToast],
  );

  const updateClient = useCallback(
    (id: string, form: ClientFormData): { success: boolean; error?: string } => {
      const normalizedName = form.clientName.trim().toLowerCase();
      const normalizedGst = form.gstNo.trim().toUpperCase();

      const duplicateName = state.clients.find(
        (c) => c.id !== id && c.clientName.trim().toLowerCase() === normalizedName,
      );
      if (duplicateName) {
        const msg = `Another client named "${duplicateName.clientName}" already exists (${duplicateName.clientId}).`;
        pushToast('error', 'Duplicate Client', msg);
        return { success: false, error: msg };
      }

      if (normalizedGst) {
        const duplicateGst = state.clients.find(
          (c) => c.id !== id && c.gstNo.trim().toUpperCase() === normalizedGst,
        );
        if (duplicateGst) {
          const msg = `GST No. ${normalizedGst} is already registered to ${duplicateGst.clientName}.`;
          pushToast('error', 'Duplicate GST No.', msg);
          return { success: false, error: msg };
        }
      }

      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        clients: prev.clients.map((c) =>
          c.id === id
            ? {
              ...c,
              ...form,
              clientName: form.clientName.trim(),
              location: form.location.trim(),
              agreementStartDate: form.agreementStartDate,
              agreementEndDate: form.agreementEndDate,
              contactPerson: form.contactPerson.trim(),
              email: form.email.trim(),
              gstNo: normalizedGst,
              status: form.status,
              history: [
                ...(c.history || []),
                createHistoryEntry('Client updated', 'Client details updated.', nowIso),
              ],
              updatedAt: nowIso,
            }
            : c,
        ),
      }));

      pushToast('success', 'Client Updated', `${form.clientName.trim()} details have been saved.`);
      return { success: true };
    },
    [state.clients, pushToast],
  );

  const toggleClientStatus = useCallback(
    (id: string) => {
      const target = state.clients.find((c) => c.id === id);
      if (!target) return;
      const nextStatus = target.status === 'Active' ? 'Inactive' : 'Active';
      const nowIso = new Date().toISOString();

      setState((prev) => ({
        ...prev,
        clients: prev.clients.map((c) =>
          c.id === id
            ? {
              ...c,
              status: nextStatus,
              history: [
                ...(c.history || []),
                createHistoryEntry(
                  `Client ${nextStatus === 'Active' ? 'activated' : 'deactivated'}`,
                  `Status changed to ${nextStatus}.`,
                  nowIso,
                ),
              ],
              updatedAt: nowIso,
            }
            : c,
        ),
      }));

      pushToast(
        'success',
        `Client ${nextStatus === 'Active' ? 'Activated' : 'Deactivated'}`,
        `${target.clientName} (${target.clientId}) is now ${nextStatus}.`,
      );
    },
    [state.clients, pushToast],
  );

  const uploadClientDocument = useCallback(
    (clientId: string, fileRef: StoredFileRef) => {
      const target = state.clients.find((c) => c.id === clientId);
      if (!target) return;
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        clients: prev.clients.map((c) =>
          c.id === clientId
            ? {
              ...c,
              documents: [
                {
                  id: `cdoc-${Date.now()}`,
                  name: fileRef.fileName,
                  fileId: fileRef.fileId,
                  mimeType: fileRef.mimeType,
                  size: fileRef.size,
                  uploadedAt: nowIso,
                },
                ...(c.documents || []),
              ],
              history: [
                ...(c.history || []),
                createHistoryEntry(
                  'Document uploaded',
                  `Uploaded "${fileRef.fileName}".`,
                  nowIso,
                ),
              ],
              updatedAt: nowIso,
            }
            : c,
        ),
      }));
      pushToast(
        'success',
        'Document Uploaded',
        `${fileRef.fileName} attached to ${target.clientName}.`,
      );
    },
    [state.clients, pushToast],
  );

  const nextCandidateIdPreview = generateCandidateId(state.counters.candidateSeq);
  const nextClientIdPreview = resolveUniqueClientId(
    state.counters.clientSeq ?? 1,
    state.clients,
  ).clientId;

  // ---------------- Purchase Order (PO) Management ----------------

  const resolveUniquePONumber = useCallback(
    (startSeq: number, existingPOs: PurchaseOrder[]): { poNumber: string; nextSeq: number } => {
      let seq = startSeq;
      let candidate = generatePONumber(seq);
      const existingNums = new Set(existingPOs.map((p) => p.poNumber.toUpperCase()));
      while (existingNums.has(candidate.toUpperCase())) {
        seq += 1;
        candidate = generatePONumber(seq);
      }
      return { poNumber: candidate, nextSeq: seq + 1 };
    },
    [],
  );

  const buildAllocations = useCallback(
    (form: POFormData) =>
      form.allocations.map((alloc, idx) => {
        const emp = state.masterEmployees.find((e) => e.id === alloc.employeeRecordId);
        return {
          id: alloc.id || `poa-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          employeeRecordId: alloc.employeeRecordId,
          employeeId: emp?.employeeId || '',
          employeeName: emp ? getFullName(emp) : 'Unknown Employee',
          poStartDate: alloc.poStartDate || form.poStartDate,
          poEndDate: alloc.poEndDate || form.poEndDate,
          billRate: alloc.billRate.trim(),
          reportingManager: alloc.reportingManager.trim() || emp?.reportingManager || '',
          remarks:
            alloc.remarks.trim() ||
            `${form.project.trim() || 'PO'} Allocation`,
        };
      }),
    [state.masterEmployees],
  );

  const addPurchaseOrder = useCallback(
    (form: POFormData): { success: boolean; po?: PurchaseOrder; error?: string } => {
      const normalizedPoNum = form.poNumber.trim().toUpperCase();
      if (
        state.purchaseOrders.some((p) => p.poNumber.trim().toUpperCase() === normalizedPoNum)
      ) {
        const msg = `PO Number "${form.poNumber.trim()}" already exists.`;
        pushToast('error', 'Duplicate PO Number', msg);
        return { success: false, error: msg };
      }

      const client = state.clients.find((c) => c.clientId === form.clientId);
      if (!client) {
        const msg = 'Please select a valid client.';
        pushToast('error', 'Invalid Client', msg);
        return { success: false, error: msg };
      }

      if (form.poType === 'Single' && form.allocations.length !== 1) {
        const msg = 'Single PO must have exactly one allocated employee.';
        pushToast('error', 'Invalid Allocation', msg);
        return { success: false, error: msg };
      }

      if (form.poType === 'Group' && form.allocations.length === 0) {
        const msg = 'Group PO must have at least one allocated employee.';
        pushToast('error', 'Invalid Allocation', msg);
        return { success: false, error: msg };
      }

      const nowIso = new Date().toISOString();
      const { poNumber: autoPoNum, nextSeq } = resolveUniquePONumber(
        state.counters.poSeq ?? state.purchaseOrders.length + 1,
        state.purchaseOrders,
      );
      const poIdSeq = state.counters.poSeq ?? state.purchaseOrders.length + 1;
      const resolvedPoId = form.poId.trim() || generatePOId(poIdSeq);
      const parsedAmount = Number(String(form.amount || '').replace(/,/g, ''));

      const newPO: PurchaseOrder = {
        id: `po-${Date.now()}`,
        poId: resolvedPoId,
        poNumber: form.poNumber.trim() || autoPoNum,
        poType: form.poType,
        clientId: client.clientId,
        clientName: client.clientName,
        project: form.project.trim() || `${client.clientName} Staffing`,
        poStartDate: form.poStartDate,
        poEndDate: form.poEndDate,
        amount: Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0,
        status: form.status,
        allocations: buildAllocations(form),
        documents: [],
        history: [
          createHistoryEntry(
            'PO created',
            `${form.poType} PO created for ${client.clientName} with ${form.allocations.length} allocated employee(s).`,
            nowIso,
          ),
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setState((prev) => ({
        ...prev,
        purchaseOrders: [newPO, ...prev.purchaseOrders],
        counters: {
          ...prev.counters,
          poSeq: nextSeq,
        },
      }));

      pushToast(
        'success',
        'PO Created',
        `${newPO.poNumber} (${newPO.poType} PO) for ${newPO.clientName} has been saved.`,
      );
      return { success: true, po: newPO };
    },
    [
      state.purchaseOrders,
      state.clients,
      state.counters.poSeq,
      resolveUniquePONumber,
      buildAllocations,
      pushToast,
    ],
  );

  const updatePurchaseOrder = useCallback(
    (id: string, form: POFormData): { success: boolean; error?: string } => {
      const normalizedPoNum = form.poNumber.trim().toUpperCase();
      if (
        state.purchaseOrders.some(
          (p) => p.id !== id && p.poNumber.trim().toUpperCase() === normalizedPoNum,
        )
      ) {
        const msg = `Another PO with number "${form.poNumber.trim()}" already exists.`;
        pushToast('error', 'Duplicate PO Number', msg);
        return { success: false, error: msg };
      }

      const client = state.clients.find((c) => c.clientId === form.clientId);
      if (!client) {
        const msg = 'Please select a valid client.';
        pushToast('error', 'Invalid Client', msg);
        return { success: false, error: msg };
      }

      const nowIso = new Date().toISOString();
      const parsedAmount = Number(String(form.amount || '').replace(/,/g, ''));
      setState((prev) => ({
        ...prev,
        purchaseOrders: prev.purchaseOrders.map((p) =>
          p.id === id
            ? {
              ...p,
              poId: form.poId.trim() || p.poId,
              poNumber: form.poNumber.trim(),
              poType: form.poType,
              clientId: client.clientId,
              clientName: client.clientName,
              project: form.project.trim() || p.project,
              poStartDate: form.poStartDate,
              poEndDate: form.poEndDate,
              amount: Number.isFinite(parsedAmount) ? parsedAmount : p.amount,
              status: form.status,
              allocations: buildAllocations(form),
              history: [
                ...(p.history || []),
                createHistoryEntry(
                  'PO updated',
                  `Updated ${form.poType} PO details (${form.allocations.length} employee allocation(s)).`,
                  nowIso,
                ),
              ],
              updatedAt: nowIso,
            }
            : p,
        ),
      }));

      pushToast('success', 'PO Updated', `${form.poNumber.trim()} has been updated.`);
      return { success: true };
    },
    [state.purchaseOrders, state.clients, buildAllocations, pushToast],
  );

  const uploadPODocument = useCallback(
    (poId: string, fileRef: StoredFileRef) => {
      const target = state.purchaseOrders.find((p) => p.id === poId);
      if (!target) return;
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        purchaseOrders: prev.purchaseOrders.map((p) =>
          p.id === poId
            ? {
              ...p,
              documents: [
                {
                  id: `podoc-${Date.now()}`,
                  name: fileRef.fileName,
                  fileId: fileRef.fileId,
                  mimeType: fileRef.mimeType,
                  size: fileRef.size,
                  uploadedAt: nowIso,
                },
                ...(p.documents || []),
              ],
              history: [
                ...(p.history || []),
                createHistoryEntry(
                  'PO document uploaded',
                  `Uploaded "${fileRef.fileName}".`,
                  nowIso,
                ),
              ],
              updatedAt: nowIso,
            }
            : p,
        ),
      }));
      pushToast(
        'success',
        'PO Document Uploaded',
        `${fileRef.fileName} attached to ${target.poNumber}.`,
      );
    },
    [state.purchaseOrders, pushToast],
  );

  const markPORenewalInProgress = useCallback(
    (poId: string, allocationId?: string, thresholdDays?: POReminderThreshold) => {
      const target = state.purchaseOrders.find((p) => p.id === poId);
      if (!target) return;
      const nowIso = new Date().toISOString();

      setState((prev) => {
        const updatedPOs = prev.purchaseOrders.map((p) =>
          p.id === poId
            ? {
              ...p,
              status: 'Renewal In Progress' as const,
              history: [
                ...(p.history || []),
                createHistoryEntry(
                  'Renewal marked in progress',
                  'PO status updated to Renewal In Progress.',
                  nowIso,
                ),
              ],
              updatedAt: nowIso,
            }
            : p,
        );

        const newHistoryEntries: POReminderHistoryEntry[] = [];
        const targets = allocationId
          ? target.allocations.filter((a) => a.id === allocationId)
          : target.allocations;

        targets.forEach((alloc) => {
          newHistoryEntries.push({
            id: `porem-${Date.now()}-${alloc.id}-${Math.random().toString(36).slice(2, 6)}`,
            poId,
            poNumber: target.poNumber,
            allocationId: alloc.id,
            employeeId: alloc.employeeId,
            thresholdDays: thresholdDays ?? 30,
            action: 'Renewal In Progress',
            triggeredAt: nowIso,
            dismissedAt: nowIso,
          });
        });

        return {
          ...prev,
          purchaseOrders: updatedPOs,
          poReminderHistory: [...newHistoryEntries, ...prev.poReminderHistory],
        };
      });

      pushToast(
        'success',
        'Renewal Marked In Progress',
        `${target.poNumber} (${target.clientName}) marked as Renewal In Progress.`,
      );
    },
    [state.purchaseOrders, pushToast],
  );

  const recordPOReminderTriggered = useCallback(
    (entries: Omit<POReminderHistoryEntry, 'id' | 'triggeredAt'>[]) => {
      if (entries.length === 0) return;
      const nowIso = new Date().toISOString();
      setState((prev) => {
        const toAdd: POReminderHistoryEntry[] = [];
        for (const item of entries) {
          const alreadyLogged = prev.poReminderHistory.some(
            (h) =>
              h.poId === item.poId &&
              h.allocationId === item.allocationId &&
              h.thresholdDays === item.thresholdDays &&
              h.action === 'Triggered',
          );
          if (!alreadyLogged) {
            toAdd.push({
              ...item,
              id: `porem-${Date.now()}-${item.allocationId}-${Math.random().toString(36).slice(2, 6)}`,
              triggeredAt: nowIso,
            });
          }
        }
        if (toAdd.length === 0) return prev;
        return {
          ...prev,
          poReminderHistory: [...toAdd, ...prev.poReminderHistory],
        };
      });
    },
    [],
  );

  const dismissPOReminder = useCallback(
    (poId: string, allocationId: string, thresholdDays: POReminderThreshold) => {
      const target = state.purchaseOrders.find((p) => p.id === poId);
      const alloc = target?.allocations.find((a) => a.id === allocationId);
      const nowIso = new Date().toISOString();

      setState((prev) => {
        const alreadyDismissed = prev.poReminderHistory.some(
          (h) =>
            h.poId === poId &&
            h.allocationId === allocationId &&
            h.thresholdDays === thresholdDays &&
            (h.action === 'Dismissed' || h.action === 'Renewal In Progress'),
        );
        if (alreadyDismissed) return prev;
        return {
          ...prev,
          poReminderHistory: [
            {
              id: `porem-${Date.now()}-${allocationId}-${Math.random().toString(36).slice(2, 6)}`,
              poId,
              poNumber: target?.poNumber || '',
              allocationId,
              employeeId: alloc?.employeeId || '',
              thresholdDays,
              action: 'Dismissed',
              triggeredAt: nowIso,
              dismissedAt: nowIso,
            },
            ...prev.poReminderHistory,
          ],
        };
      });
    },
    [state.purchaseOrders],
  );

  const nextPOIdPreview = generatePOId(
    state.counters.poSeq ?? state.purchaseOrders.length + 1,
  );

  const nextPONumberPreview = resolveUniquePONumber(
    state.counters.poSeq ?? state.purchaseOrders.length + 1,
    state.purchaseOrders,
  ).poNumber;

  const generateDraftTimesheetsForMonth = useCallback(
    (month: string, employeeRecordId?: string): { createdCount: number; skippedCount: number } => {
      const nowIso = new Date().toISOString();
      const monthLabel = formatMonthLabel(month);
      const activeEmployees = state.masterEmployees.filter(
        (e) => e.employmentStatus === 'Active',
      );
      const existingEmpIds = new Set(
        state.timesheets.filter((t) => t.month === month).map((t) => t.employeeRecordId),
      );

      if (employeeRecordId && employeeRecordId !== 'ALL') {
        const targetEmp = activeEmployees.find((e) => e.id === employeeRecordId);
        if (!targetEmp) {
          pushToast('error', 'Only active employees can receive a draft timesheet');
          return { createdCount: 0, skippedCount: 0 };
        }
        const fullName = getFullName(targetEmp);
        if (existingEmpIds.has(targetEmp.id)) {
          pushToast(
            'info',
            `Timesheet already sent to ${fullName}`,
          );
          return { createdCount: 0, skippedCount: 1 };
        }
        const singleDraft: TimesheetRecord = {
          id: `ts-${Date.now()}-${targetEmp.id}-${Math.random().toString(36).slice(2, 6)}`,
          month,
          employeeRecordId: targetEmp.id,
          employeeId: targetEmp.employeeId,
          employeeName: fullName,
          designation: targetEmp.designation,
          department: targetEmp.department,
          reportingManager: targetEmp.reportingManager,
          status: 'Draft',
          entries: createEmptyEntriesForMonth(month),
          submittedByEmployeeId: targetEmp.employeeId,
          submittedByEmployeeName: fullName,
          auditHistory: [
            {
              id: `tsa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              action: 'Draft Generated',
              modifiedBy: 'Priya Nair (HR)',
              modifiedAt: nowIso,
              reason: 'Month-end draft calendar issued',
            },
          ],
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        setState((prev) => ({
          ...prev,
          timesheets: [singleDraft, ...prev.timesheets],
        }));
        pushToast(
          'success',
          `Draft Timesheet sent to ${fullName}`,
          `${monthLabel} draft timesheet sent.`,
        );
        return { createdCount: 1, skippedCount: 0 };
      }

      const toCreate: TimesheetRecord[] = [];
      for (const emp of activeEmployees) {
        if (existingEmpIds.has(emp.id)) continue;
        const fullName = getFullName(emp);
        toCreate.push({
          id: `ts-${Date.now()}-${emp.id}-${Math.random().toString(36).slice(2, 6)}`,
          month,
          employeeRecordId: emp.id,
          employeeId: emp.employeeId,
          employeeName: fullName,
          designation: emp.designation,
          department: emp.department,
          reportingManager: emp.reportingManager,
          status: 'Draft',
          entries: createEmptyEntriesForMonth(month),
          submittedByEmployeeId: emp.employeeId,
          submittedByEmployeeName: fullName,
          auditHistory: [
            {
              id: `tsa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              action: 'Draft Generated',
              modifiedBy: 'Priya Nair (HR)',
              modifiedAt: nowIso,
              reason: 'Month-end draft calendar issued',
            },
          ],
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      const skippedCount = activeEmployees.length - toCreate.length;
      if (toCreate.length > 0) {
        setState((prev) => ({
          ...prev,
          timesheets: [...toCreate, ...prev.timesheets],
        }));
        pushToast(
          'success',
          `Draft Timesheets sent to ${toCreate.length} active employee${toCreate.length === 1 ? '' : 's'}`,
          skippedCount > 0
            ? `${skippedCount} employee(s) already received ${monthLabel} timesheets.`
            : `${monthLabel} draft timesheets sent.`,
        );
      } else {
        pushToast(
          'info',
          'Timesheets already sent to all active employees',
          `All ${skippedCount} active employees already have ${monthLabel} timesheets.`,
        );
      }
      return { createdCount: toCreate.length, skippedCount };
    },
    [state.masterEmployees, state.timesheets, pushToast],
  );

  const saveTimesheetDraft = useCallback(
    (timesheetId: string, entries: Record<string, TimesheetEntryCode | ''>) => {
      const nowIso = new Date().toISOString();
      const target = state.timesheets.find((t) => t.id === timesheetId);
      if (!target) return;
      setState((prev) => ({
        ...prev,
        timesheets: prev.timesheets.map((t) =>
          t.id === timesheetId
            ? {
              ...t,
              entries: { ...entries },
              updatedAt: nowIso,
              auditHistory: [
                ...t.auditHistory,
                {
                  id: `tsa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  action: 'Draft Saved',
                  modifiedBy: t.employeeName,
                  modifiedAt: nowIso,
                },
              ],
            }
            : t,
        ),
      }));
      pushToast('success', 'Timesheet draft saved', `${target.employeeName} · ${target.month}`);
    },
    [state.timesheets, pushToast],
  );

  const submitTimesheet = useCallback(
    (
      timesheetId: string,
      entries: Record<string, TimesheetEntryCode | ''>,
    ): { success: boolean; missingDates?: string[]; error?: string } => {
      const target = state.timesheets.find((t) => t.id === timesheetId);
      if (!target) return { success: false, error: 'Timesheet not found.' };

      const workingDates = getMandatoryWorkingDates(target.month);
      const missingDates = workingDates.filter((d) => !entries[d]);
      if (missingDates.length > 0) {
        const msg = `${missingDates.length} working day(s) are missing entries. Complete all working dates before submitting.`;
        pushToast('error', 'Incomplete timesheet', msg);
        return { success: false, missingDates, error: msg };
      }

      const nowIso = new Date().toISOString();
      const isResubmit = target.status === 'Returned to Employee';
      setState((prev) => ({
        ...prev,
        timesheets: prev.timesheets.map((t) =>
          t.id === timesheetId
            ? {
              ...t,
              entries: { ...entries },
              employeeEntries: { ...entries },
              status: 'Employee Submitted',
              submittedByEmployeeId: t.employeeId,
              submittedByEmployeeName: t.employeeName,
              submittedAt: nowIso,
              updatedAt: nowIso,
              auditHistory: [
                ...t.auditHistory,
                {
                  id: `tsa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  action: isResubmit ? 'Resubmitted' : 'Submitted',
                  modifiedBy: t.employeeName,
                  modifiedAt: nowIso,
                },
              ],
            }
            : t,
        ),
      }));
      pushToast(
        'success',
        isResubmit ? 'Timesheet resubmitted' : 'Timesheet submitted for Finance Review',
        `${target.employeeName} · ${target.month}`,
      );
      return { success: true };
    },
    [state.timesheets, pushToast],
  );

  const correctTimesheetEntry = useCallback(
    (
      timesheetId: string,
      dateKey: string,
      newValue: TimesheetEntryCode | '',
      reason = '',
    ): { success: boolean; error?: string } => {
      const trimmedReason = reason.trim();
      const target = state.timesheets.find((t) => t.id === timesheetId);
      if (!target) return { success: false, error: 'Timesheet not found.' };

      const oldValue = target.entries[dateKey] || 'Unfilled';
      const displayNewValue = newValue || 'Cleared';
      if ((target.entries[dateKey] || '') === newValue) {
        return { success: false, error: 'Selected value matches existing entry.' };
      }

      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        timesheets: prev.timesheets.map((t) =>
          t.id === timesheetId
            ? {
              ...t,
              status: t.status === 'Employee Submitted' ? 'Finance Review' : t.status,
              employeeEntries: t.employeeEntries ?? { ...t.entries },
              entries: {
                ...t.entries,
                [dateKey]: newValue,
              },
              financeReviewedBy: 'Finance Team',
              updatedAt: nowIso,
              // Preserve submittedByEmployeeId & submittedByEmployeeName as original employee
              auditHistory: [
                ...t.auditHistory,
                {
                  id: `tsa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  action: 'Entry Corrected',
                  dateKey,
                  oldValue,
                  newValue: displayNewValue,
                  modifiedBy: 'Finance Team',
                  modifiedAt: nowIso,
                  reason: trimmedReason || undefined,
                },
              ],
            }
            : t,
        ),
      }));
      pushToast(
        'success',
        'Entry corrected & logged in audit history',
        `${dateKey}: ${oldValue} → ${newValue} (Original submitter preserved)`,
      );
      return { success: true };
    },
    [state.timesheets, pushToast],
  );

  const returnTimesheetToEmployee = useCallback(
    (timesheetId: string, remarks: string): { success: boolean; error?: string } => {
      const trimmed = remarks.trim();
      if (!trimmed) {
        pushToast('error', 'Remarks are required when returning a timesheet');
        return { success: false, error: 'Remarks are required.' };
      }
      const target = state.timesheets.find((t) => t.id === timesheetId);
      if (!target) return { success: false, error: 'Timesheet not found.' };

      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        timesheets: prev.timesheets.map((t) =>
          t.id === timesheetId
            ? {
              ...t,
              status: 'Returned to Employee',
              financeRemarks: trimmed,
              financeReviewedBy: 'Finance Team',
              updatedAt: nowIso,
              auditHistory: [
                ...t.auditHistory,
                {
                  id: `tsa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  action: 'Returned to Employee',
                  modifiedBy: 'Finance Team',
                  modifiedAt: nowIso,
                  reason: trimmed,
                },
              ],
            }
            : t,
        ),
      }));
      pushToast('info', 'Timesheet returned to employee', `${target.employeeName} · ${target.month}`);
      return { success: true };
    },
    [state.timesheets, pushToast],
  );

  const verifyAndForwardTimesheet = useCallback(
    (timesheetId: string, remarks?: string): { success: boolean; error?: string } => {
      const target = state.timesheets.find((t) => t.id === timesheetId);
      if (!target) return { success: false, error: 'Timesheet not found.' };

      const missingDates = getMandatoryWorkingDates(target.month).filter((d) => !target.entries[d]);
      if (missingDates.length > 0) {
        const msg = `${missingDates.length} working day(s) are still unfilled.`;
        pushToast('error', 'Cannot verify incomplete timesheet', msg);
        return { success: false, error: msg };
      }

      const nowIso = new Date().toISOString();
      const trimmedRemarks = remarks?.trim();
      setState((prev) => ({
        ...prev,
        timesheets: prev.timesheets.map((t) =>
          t.id === timesheetId
            ? {
              ...t,
              status: 'Manager Approval',
              financeRemarks: trimmedRemarks || t.financeRemarks,
              financeReviewedBy: 'Finance Team',
              financeVerifiedAt: nowIso,
              updatedAt: nowIso,
              auditHistory: [
                ...t.auditHistory,
                {
                  id: `tsa-${Date.now()}-v-${Math.random().toString(36).slice(2, 5)}`,
                  action: 'Finance Verified',
                  modifiedBy: 'Finance Team',
                  modifiedAt: nowIso,
                  reason: trimmedRemarks || 'Entries verified by Finance',
                },
                {
                  id: `tsa-${Date.now()}-f-${Math.random().toString(36).slice(2, 5)}`,
                  action: 'Forwarded to Manager',
                  modifiedBy: 'Finance Team',
                  modifiedAt: nowIso,
                  reason: `Assigned to ${t.reportingManager}`,
                },
              ],
            }
            : t,
        ),
      }));
      pushToast(
        'success',
        'Verified & forwarded to Reporting Manager',
        `${target.employeeName} → ${target.reportingManager}`,
      );
      return { success: true };
    },
    [state.timesheets, pushToast],
  );

  const sendTimesheetToManager = useCallback(
    (
      timesheetId: string,
      remarks?: string,
    ): { success: boolean; error?: string; mailtoUrl?: string } => {
      const target = state.timesheets.find((t) => t.id === timesheetId);
      if (!target) return { success: false, error: 'Timesheet not found.' };

      const managerName = target.reportingManager || 'Reporting Manager';
      const matchedManager = state.masterEmployees.find(
        (e) => `${e.firstName} ${e.lastName}`.trim().toLowerCase() === managerName.trim().toLowerCase(),
      );
      const managerEmail =
        matchedManager?.email ||
        `${managerName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '')}@ifocussystec.in`;

      const approveUrl = `${window.location.origin}/manager-timesheet-approve/${target.id}`;
      const trimmedRemarks = remarks?.trim();
      const subject = `Timesheet Approval Request: ${target.employeeName} (${target.employeeId}) - ${target.month}`;
      const bodyLines = [
        `Hi ${managerName},`,
        '',
        `Please review and approve the timesheet for ${target.employeeName} (${target.employeeId}) for ${target.month}.`,
        trimmedRemarks ? `Remarks: ${trimmedRemarks}` : '',
        '',
        `Approve / Review Timesheet: ${approveUrl}`,
        '',
        'Regards,',
        'iFocus Systec HRMS',
      ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''));
      const mailtoUrl = `mailto:${encodeURIComponent(managerEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyLines.join('\n'))}`;

      const nowIso = new Date().toISOString();
      const emailLog = {
        id: `mail-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        candidateId: target.employeeId,
        to: managerEmail,
        subject,
        body: bodyLines.join('\n'),
        type: 'offer' as const,
        sentAt: nowIso,
        responseUrl: approveUrl,
      };

      setState((prev) => ({
        ...prev,
        emailLogs: [emailLog, ...prev.emailLogs],
        timesheets: prev.timesheets.map((t) =>
          t.id === timesheetId
            ? {
                ...t,
                managerRemarks: trimmedRemarks || t.managerRemarks,
                sentToManagerAt: nowIso,
                sentToManagerEmail: managerEmail,
                updatedAt: nowIso,
                auditHistory: [
                  ...t.auditHistory,
                  {
                    id: `tsa-${Date.now()}-m-${Math.random().toString(36).slice(2, 5)}`,
                    action: 'Sent to Manager',
                    modifiedBy: 'Finance / HR Team',
                    modifiedAt: nowIso,
                    reason: `Email sent to ${managerName} (${managerEmail})`,
                  },
                ],
              }
            : t,
        ),
      }));

      const mailLink = document.createElement('a');
      mailLink.href = mailtoUrl;
      mailLink.click();

      pushToast('success', 'Sent to Manager', `Email opened for ${managerName} (${managerEmail})`);
      return { success: true, mailtoUrl };
    },
    [state.timesheets, state.masterEmployees, pushToast],
  );

  const reviewTimesheetByManager = useCallback(
    (
      timesheetId: string,
      decision: 'Approved' | 'Rejected',
      remarks: string,
    ): { success: boolean; error?: string } => {
      const trimmed = remarks.trim();
      if (decision === 'Rejected' && !trimmed) {
        pushToast('error', 'Remarks are required when rejecting a timesheet');
        return { success: false, error: 'Rejection remarks are required.' };
      }
      const target = state.timesheets.find((t) => t.id === timesheetId);
      if (!target) return { success: false, error: 'Timesheet not found.' };

      const nowIso = new Date().toISOString();
      const nextStatus = decision === 'Approved' ? 'Approved' : 'Rejected';
      setState((prev) => ({
        ...prev,
        timesheets: prev.timesheets.map((t) =>
          t.id === timesheetId
            ? {
                ...t,
                status: nextStatus,
                managerRemarks: trimmed || undefined,
                managerReviewedBy: t.reportingManager,
                managerReviewedAt: nowIso,
                updatedAt: nowIso,
                auditHistory: [
                  ...t.auditHistory,
                  {
                    id: `tsa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    action: decision,
                    modifiedBy: t.reportingManager,
                    modifiedAt: nowIso,
                    reason:
                      decision === 'Approved'
                        ? trimmed || 'Approved by Manager & ready for Billing'
                        : trimmed || undefined,
                  },
                ],
              }
            : t,
        ),
      }));
      pushToast(
        decision === 'Approved' ? 'success' : 'info',
        decision === 'Approved'
          ? 'Timesheet Approved & moved to Billing'
          : 'Timesheet rejected by Manager',
        `${target.employeeName} · ${target.month}`,
      );
      return { success: true };
    },
    [state.timesheets, pushToast],
  );

  const reviewTimesheetByClient = useCallback(
    (
      timesheetId: string,
      decision: 'Approved' | 'Rejected',
      remarks: string,
      clientReviewer = 'Client',
    ): { success: boolean; error?: string } => {
      const trimmed = remarks.trim();
      if (decision === 'Rejected' && !trimmed) {
        pushToast('error', 'Remarks are required when rejecting a timesheet');
        return { success: false, error: 'Rejection remarks are required.' };
      }
      const target = state.timesheets.find((t) => t.id === timesheetId);
      if (!target) return { success: false, error: 'Timesheet not found.' };

      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        timesheets: prev.timesheets.map((t) =>
          t.id === timesheetId
            ? {
                ...t,
                status: decision,
                clientRemarks: trimmed || undefined,
                clientReviewedBy: clientReviewer,
                clientReviewedAt: nowIso,
                updatedAt: nowIso,
                auditHistory: [
                  ...t.auditHistory,
                  {
                    id: `tsa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    action: decision,
                    modifiedBy: clientReviewer,
                    modifiedAt: nowIso,
                    reason: trimmed || (decision === 'Approved' ? 'Client approved timesheet' : undefined),
                  },
                ],
              }
            : t,
        ),
      }));
      pushToast(
        decision === 'Approved' ? 'success' : 'info',
        `Client ${decision.toLowerCase()} timesheet`,
        `${target.employeeName} · ${target.month}`,
      );
      return { success: true };
    },
    [state.timesheets, pushToast],
  );

  const saveClientTemplate = useCallback(
    (input: {
      clientId: string;
      month?: string;
      startDate?: string;
      endDate?: string;
      templateName: string;
      fileName: string;
      originalFileBase64?: string;
      sheets: ClientTemplateSheet[];
      setActive?: boolean;
      isReplace?: boolean;
    }): { success: boolean; template?: ClientTimesheetTemplate; error?: string } => {
      const client = state.clients.find((c) => c.clientId === input.clientId || c.id === input.clientId);
      if (!client) {
        pushToast('error', 'Please select a valid client');
        return { success: false, error: 'Client not found.' };
      }
      const trimmedName = input.templateName.trim();
      if (!trimmedName) {
        pushToast('error', 'Template name is required');
        return { success: false, error: 'Template name is required.' };
      }
      if (input.startDate && input.endDate && input.endDate < input.startDate) {
        pushToast('error', 'Timesheet End Date must be on or after Start Date');
        return { success: false, error: 'Invalid date range.' };
      }
      const existingForClient = state.clientTemplates.filter(
        (t) => t.clientId === client.clientId,
      );
      if (!input.isReplace && input.startDate && input.endDate) {
        const duplicateActive = existingForClient.find(
          (t) =>
            t.isActive &&
            t.startDate === input.startDate &&
            t.endDate === input.endDate,
        );
        if (duplicateActive) {
          pushToast(
            'error',
            `Active template already exists for ${client.clientName}`,
            `An active template (${duplicateActive.templateName} v${duplicateActive.version}) already covers ${input.startDate} to ${input.endDate}. Use Replace to upload a new version.`,
          );
          return {
            success: false,
            error: 'Duplicate active template for the same client and period.',
          };
        }
      }
      const maxVersion = existingForClient.reduce(
        (m, t) =>
          input.isReplace || t.templateName.toLowerCase() === trimmedName.toLowerCase()
            ? Math.max(m, t.version)
            : m,
        0,
      );
      const nextVersion = maxVersion + 1;
      const shouldActivate = input.setActive ?? true;
      const nowIso = new Date().toISOString();
      const derivedMonth = input.month || (input.startDate ? input.startDate.slice(0, 7) : undefined);

      const newTemplate: ClientTimesheetTemplate = {
        id: `ctpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        clientId: client.clientId,
        clientName: client.clientName,
        month: derivedMonth,
        startDate: input.startDate,
        endDate: input.endDate,
        templateName: trimmedName,
        version: nextVersion,
        isActive: shouldActivate,
        fileName: input.fileName,
        originalFileBase64: input.originalFileBase64,
        sheets: input.sheets,
        createdBy: 'Priya Nair (HR)',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setState((prev) => ({
        ...prev,
        clientTemplates: [
          newTemplate,
          ...prev.clientTemplates.map((t) =>
            shouldActivate &&
            t.clientId === client.clientId &&
            (!derivedMonth || !t.month || t.month === derivedMonth)
              ? { ...t, isActive: false }
              : t,
          ),
        ],
      }));
      pushToast(
        'success',
        `Saved ${client.clientName} template v${nextVersion}`,
        `${trimmedName}${derivedMonth ? ` · ${formatMonthLabel(derivedMonth)}` : ''}`,
      );
      return { success: true, template: newTemplate };
    },
    [state.clients, state.clientTemplates, pushToast],
  );

  const deleteClientTemplate = useCallback(
    (templateId: string): { success: boolean; error?: string } => {
      const target = state.clientTemplates.find((t) => t.id === templateId);
      if (!target) {
        return { success: false, error: 'Template not found.' };
      }
      const usedInSubmissions = state.clientTimesheetSubmissions.some(
        (s) => s.templateId === templateId,
      );
      if (usedInSubmissions) {
        pushToast(
          'error',
          'Cannot delete template',
          `${target.templateName} (v${target.version}) is already used in historical timesheets.`,
        );
        return {
          success: false,
          error: 'Template is already used in historical timesheets.',
        };
      }
      setState((prev) => ({
        ...prev,
        clientTemplates: prev.clientTemplates.filter((t) => t.id !== templateId),
      }));
      pushToast(
        'success',
        'Template deleted',
        `${target.templateName} (v${target.version}) removed.`,
      );
      return { success: true };
    },
    [state.clientTemplates, state.clientTimesheetSubmissions, pushToast],
  );

  const setActiveClientTemplate = useCallback(
    (templateId: string) => {
      const target = state.clientTemplates.find((t) => t.id === templateId);
      if (!target) return;
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        clientTemplates: prev.clientTemplates.map((t) => {
          if (t.id === templateId) {
            return { ...t, isActive: true, updatedAt: nowIso };
          }
          if (
            t.clientId === target.clientId &&
            t.clientName.toLowerCase() === target.clientName.toLowerCase() &&
            t.templateName.toLowerCase() === target.templateName.toLowerCase()
          ) {
            return { ...t, isActive: false };
          }
          return t;
        }),
      }));
      pushToast(
        'success',
        `Active template updated for ${target.clientName}`,
        `${target.templateName} (v${target.version})`,
      );
    },
    [state.clientTemplates, pushToast],
  );

  const updateClientTemplateColumns = useCallback(
    (templateId: string, sheetIndex: number, columns: ClientTemplateColumnConfig[]) => {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        clientTemplates: prev.clientTemplates.map((t) =>
          t.id === templateId
            ? {
                ...t,
                updatedAt: nowIso,
                sheets: t.sheets.map((s, idx) =>
                  idx === sheetIndex
                    ? { ...s, columns, headers: columns.map((c) => c.header) }
                    : s,
                ),
              }
            : t,
        ),
      }));
      pushToast('success', 'Template field configuration saved');
    },
    [pushToast],
  );

  const updateClientTemplateGrid = useCallback(
    (templateId: string, sheetIndex: number, rawRows: (string | number)[][]) => {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        clientTemplates: prev.clientTemplates.map((t) =>
          t.id === templateId
            ? {
                ...t,
                updatedAt: nowIso,
                sheets: t.sheets.map((s, idx) =>
                  idx === sheetIndex ? { ...s, rawRows } : s,
                ),
              }
            : t,
        ),
      }));
      pushToast('success', 'Template sheet changes saved');
    },
    [pushToast],
  );

  const generateClientTimesheetDrafts = useCallback(
    (
      clientId: string,
      month: string,
      employeeRecordId?: string,
    ): { createdCount: number; skippedCount: number } => {
      const client = state.clients.find((c) => c.clientId === clientId || c.id === clientId);
      if (!client) {
        pushToast('error', 'Client not found');
        return { createdCount: 0, skippedCount: 0 };
      }

      const activeTemplate =
        state.clientTemplates.find(
          (t) => t.clientId === client.clientId && t.month === month && t.isActive,
        ) ??
        state.clientTemplates.find((t) => t.clientId === client.clientId && t.month === month) ??
        state.clientTemplates.find((t) => t.clientId === client.clientId && t.isActive) ??
        state.clientTemplates.find((t) => t.clientId === client.clientId);

      if (!activeTemplate || activeTemplate.sheets.length === 0) {
        pushToast(
          'error',
          `No Excel template assigned for ${client.clientName}`,
          'Upload or activate a template for this client first.',
        );
        return { createdCount: 0, skippedCount: 0 };
      }

      // Identify employees allocated to this client from existing Purchase Orders
      const allocatedEmpIds = new Set<string>();
      for (const po of state.purchaseOrders) {
        if (po.clientId === client.clientId) {
          for (const alloc of po.allocations) {
            if (alloc.employeeRecordId) allocatedEmpIds.add(alloc.employeeRecordId);
          }
        }
      }

      const targetEmployees = state.masterEmployees.filter((emp) => {
        if (!allocatedEmpIds.has(emp.id)) return false;
        if (employeeRecordId && employeeRecordId !== 'ALL') {
          return emp.id === employeeRecordId;
        }
        return emp.employmentStatus === 'Active';
      });

      if (targetEmployees.length === 0) {
        pushToast(
          'info',
          `No allocated employees found for ${client.clientName}`,
          'Allocate employees to this client via PO Management first.',
        );
        return { createdCount: 0, skippedCount: 0 };
      }

      const existingKeys = new Set(
        state.clientTimesheetSubmissions
          .filter((s) => s.clientId === client.clientId && s.month === month)
          .map((s) => s.employeeRecordId),
      );

      const primarySheet = activeTemplate.sheets[0];
      const allDates = getMonthWorkingDates(month);
      const nowIso = new Date().toISOString();

      const buildInitialRows = (
        empRecordId: string,
        empName: string,
        empId: string,
      ): Record<string, string | number>[] => {
        // Connect approved employee leave from existing timesheets/leave records
        const empTimesheet = state.timesheets.find(
          (t) =>
            t.employeeRecordId === empRecordId &&
            t.month === month &&
            (t.status === 'Approved' ||
              t.status === 'Manager Approval' ||
              t.status === 'Client Approval'),
        );
        const approvedEntries = empTimesheet?.entries ?? {};
        const applyHolidays =
          Boolean(client.holidayCalendar) &&
          client.holidayCalendar !== 'Start a new client calendar';

        return allDates.map((dateKey) => {
          const [y, m, d] = dateKey.split('-').map(Number);
          const dt = new Date(y, m - 1, d);
          const dayName = dt.toLocaleDateString('en-IN', { weekday: 'long' });
          const approvedVal = approvedEntries[dateKey];
          const isApprovedLeave =
            approvedVal === 'SL' || approvedVal === 'AL' || approvedVal === 'ONL';
          const isHoliday = applyHolidays && m === 12 && d === 25;

          const row: Record<string, string | number> = {};
          for (const col of primarySheet.columns) {
            const lower = col.header.toLowerCase();
            if (lower === 'date') row[col.header] = formatDate(dateKey);
            else if (lower === 'day') row[col.header] = dayName;
            else if (lower.includes('employee id') || lower.includes('emp id')) row[col.header] = empId;
            else if (lower.includes('employee name')) row[col.header] = empName;
            else if (lower === 'client') row[col.header] = client.clientName;
            else if (
              (lower.includes('entry') || lower.includes('attendance') || lower.includes('code')) &&
              isApprovedLeave
            ) {
              row[col.header] = approvedVal;
            } else if ((lower.includes('note') || lower.includes('task')) && isHoliday) {
              row[col.header] = 'Client Holiday';
            } else if (col.mode === 'calculated') row[col.header] = 0;
            else row[col.header] = '';
          }
          return row;
        });
      };

      const toCreate: ClientTimesheetSubmission[] = [];
      const initialGridRows =
        primarySheet.rawRows && primarySheet.rawRows.length > 0
          ? primarySheet.rawRows.map((r) => [...r])
          : undefined;
      for (const emp of targetEmployees) {
        if (existingKeys.has(emp.id)) continue;
        const fullName = getFullName(emp);
        toCreate.push({
          id: `cts-${Date.now()}-${emp.id}-${Math.random().toString(36).slice(2, 6)}`,
          month,
          clientId: client.clientId,
          clientName: client.clientName,
          templateId: activeTemplate.id,
          templateName: activeTemplate.templateName,
          templateVersion: activeTemplate.version,
          employeeRecordId: emp.id,
          employeeId: emp.employeeId,
          employeeName: fullName,
          reportingManager: client.defaultReportingManager || emp.reportingManager,
          status: 'Draft',
          rows: buildInitialRows(emp.id, fullName, emp.employeeId),
          gridRows: initialGridRows ? initialGridRows.map((r) => [...r]) : undefined,
          submittedByEmployeeId: emp.employeeId,
          submittedByEmployeeName: fullName,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      const skippedCount = targetEmployees.length - toCreate.length;
      if (toCreate.length > 0) {
        setState((prev) => ({
          ...prev,
          clientTimesheetSubmissions: [...toCreate, ...prev.clientTimesheetSubmissions],
        }));
        pushToast(
          'success',
          `Released ${client.clientName} timesheet to ${toCreate.length} employee${toCreate.length === 1 ? '' : 's'}`,
          skippedCount > 0
            ? `${skippedCount} employee(s) already received ${formatMonthLabel(month)} timesheets.`
            : `${activeTemplate.templateName} (v${activeTemplate.version})`,
        );
      } else {
        pushToast(
          'info',
          `Timesheet already released for ${client.clientName}`,
          `${skippedCount} allocated employee(s) already have ${formatMonthLabel(month)} drafts.`,
        );
      }

      return { createdCount: toCreate.length, skippedCount };
    },
    [
      state.clients,
      state.clientTemplates,
      state.purchaseOrders,
      state.masterEmployees,
      state.clientTimesheetSubmissions,
      pushToast,
    ],
  );

  const saveClientTimesheetDraft = useCallback(
    (
      submissionId: string,
      rows: Record<string, string | number>[],
      gridRows?: (string | number)[][],
    ) => {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        clientTimesheetSubmissions: prev.clientTimesheetSubmissions.map((s) =>
          s.id === submissionId
            ? { ...s, rows, ...(gridRows ? { gridRows } : {}), updatedAt: nowIso }
            : s,
        ),
      }));
      pushToast('success', 'Client timesheet draft saved');
    },
    [pushToast],
  );

  const submitClientTimesheet = useCallback(
    (
      submissionId: string,
      rows: Record<string, string | number>[],
      gridRows?: (string | number)[][],
    ): { success: boolean; error?: string } => {
      const target = state.clientTimesheetSubmissions.find((s) => s.id === submissionId);
      if (!target) return { success: false, error: 'Submission not found.' };

      const tpl = state.clientTemplates.find((t) => t.id === target.templateId);
      const primarySheet = tpl?.sheets[0];

      if (gridRows && gridRows.length > 0) {
        const baseRows = primarySheet?.rawRows ?? [];
        let hasFilledEntry = false;
        for (let r = 0; r < gridRows.length; r++) {
          const row = gridRows[r] ?? [];
          const baseRow = baseRows[r] ?? [];
          for (let c = 0; c < row.length; c++) {
            const val = String(row[c] ?? '').trim();
            const baseVal = String(baseRow[c] ?? '').trim();
            if (val !== '' && val !== baseVal) {
              hasFilledEntry = true;
              break;
            }
          }
          if (hasFilledEntry) break;
        }
        if (!hasFilledEntry) {
          pushToast(
            'error',
            'Cannot submit empty timesheet',
            'Please fill in your timesheet entries before submitting to Finance Validation.',
          );
          return {
            success: false,
            error: 'Please fill in your timesheet entries before submitting.',
          };
        }
      } else if (primarySheet) {
        const editableCols = primarySheet.columns.filter((c) => c.mode === 'editable');
        const hasAnyFilled =
          editableCols.length === 0 ||
          rows.some((r) =>
            editableCols.some((c) => String(r[c.header] ?? '').trim() !== ''),
          );
        if (!hasAnyFilled) {
          pushToast(
            'error',
            'Cannot submit empty timesheet',
            'Please fill in your timesheet entries before submitting to Finance Validation.',
          );
          return {
            success: false,
            error: 'Please fill in your timesheet entries before submitting.',
          };
        }
      }

      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        clientTimesheetSubmissions: prev.clientTimesheetSubmissions.map((s) =>
          s.id === submissionId
            ? {
                ...s,
                rows,
                ...(gridRows ? { gridRows } : {}),
                status: 'Employee Submitted',
                submittedByEmployeeId: s.employeeId,
                submittedByEmployeeName: s.employeeName,
                submittedAt: nowIso,
                updatedAt: nowIso,
              }
            : s,
        ),
      }));
      pushToast(
        'success',
        'Client timesheet submitted to Finance Validation',
        `${target.employeeName} · ${target.clientName}`,
      );
      return { success: true };
    },
    [state.clientTimesheetSubmissions, state.clientTemplates, pushToast],
  );

  const reviewClientTimesheetFinance = useCallback(
    (
      submissionId: string,
      decision: 'Return' | 'Verify',
      remarks: string,
    ): { success: boolean; error?: string } => {
      const trimmed = remarks.trim();
      if (decision === 'Return' && !trimmed) {
        pushToast('error', 'Remarks are required when returning to employee');
        return { success: false, error: 'Remarks required.' };
      }
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        clientTimesheetSubmissions: prev.clientTimesheetSubmissions.map((s) =>
          s.id === submissionId
            ? {
                ...s,
                status: decision === 'Return' ? 'Returned to Employee' : 'Manager Approval',
                financeRemarks: trimmed || s.financeRemarks,
                financeReviewedBy: 'Finance Team',
                financeVerifiedAt: decision === 'Verify' ? nowIso : s.financeVerifiedAt,
                updatedAt: nowIso,
              }
            : s,
        ),
      }));
      pushToast(
        decision === 'Verify' ? 'success' : 'info',
        decision === 'Verify'
          ? 'Verified & forwarded to Manager Approval'
          : 'Returned to employee',
      );
      return { success: true };
    },
    [pushToast],
  );

  const reviewClientTimesheetManager = useCallback(
    (
      submissionId: string,
      decision: 'Approved' | 'Rejected',
      remarks: string,
    ): { success: boolean; error?: string } => {
      const trimmed = remarks.trim();
      if (decision === 'Rejected' && !trimmed) {
        pushToast('error', 'Remarks are required when rejecting');
        return { success: false, error: 'Remarks required.' };
      }
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        clientTimesheetSubmissions: prev.clientTimesheetSubmissions.map((s) =>
          s.id === submissionId
            ? {
                ...s,
                status: decision,
                managerRemarks: trimmed || undefined,
                managerReviewedBy: s.reportingManager,
                managerReviewedAt: nowIso,
                updatedAt: nowIso,
              }
            : s,
        ),
      }));
      pushToast(
        decision === 'Approved' ? 'success' : 'info',
        `Manager ${decision.toLowerCase()} client timesheet`,
      );
      return { success: true };
    },
    [pushToast],
  );

  const uploadTimesheetBatch = useCallback(
    (input: {
      clientId: string;
      month: string;
      format: 'Normal' | 'Client Format';
      fileName: string;
      originalFileBase64: string;
      remarks?: string;
      employeeEntries: {
        employeeRecordId: string;
        employeeId: string;
        employeeName: string;
        entries?: Record<string, TimesheetEntryCode | ''>;
        rows?: Record<string, string | number>[];
        gridRows?: (string | number)[][];
      }[];
    }): { success: boolean; error?: string } => {
      const client = state.clients.find(
        (c) => c.clientId === input.clientId || c.id === input.clientId,
      );
      if (!client) {
        pushToast('error', 'Please select a valid client');
        return { success: false, error: 'Client not found.' };
      }
      const existingUploads = state.timesheetUploads ?? [];
      const duplicate = existingUploads.find(
        (u) =>
          u.clientId === client.clientId &&
          u.month === input.month &&
          u.format === input.format,
      );
      if (duplicate) {
        pushToast(
          'error',
          `Duplicate upload blocked`,
          `A ${input.format} timesheet for ${client.clientName} (${formatMonthLabel(input.month)}) was already uploaded (${duplicate.fileName}).`,
        );
        return {
          success: false,
          error: `A ${input.format} timesheet for ${client.clientName} (${formatMonthLabel(input.month)}) has already been uploaded.`,
        };
      }
      if (input.employeeEntries.length === 0) {
        pushToast('error', 'No valid employees found in uploaded file');
        return { success: false, error: 'No valid employees matched Employee Master.' };
      }

      const nowIso = new Date().toISOString();
      const uploader = 'Priya Nair (HR)';

      const uploadRec = {
        id: `tsup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        clientId: client.clientId,
        clientName: client.clientName,
        month: input.month,
        format: input.format,
        fileName: input.fileName,
        originalFileBase64: input.originalFileBase64,
        remarks: input.remarks?.trim() || undefined,
        uploadedBy: uploader,
        uploadedAt: nowIso,
        matchedEmployeeCount: input.employeeEntries.length,
      };

      setState((prev) => {
        let nextTimesheets = [...prev.timesheets];
        let nextClientSubs = [...prev.clientTimesheetSubmissions];

        if (input.format === 'Normal') {
          for (const item of input.employeeEntries) {
            const emp = prev.masterEmployees.find((m) => m.id === item.employeeRecordId);
            if (!emp) continue;
            const entries = item.entries ?? createEmptyEntriesForMonth(input.month);
            const existingIdx = nextTimesheets.findIndex(
              (t) => t.employeeRecordId === emp.id && t.month === input.month,
            );
            const auditEntry = {
              id: `aud-${Date.now()}-${emp.id}-${Math.random().toString(36).slice(2, 6)}`,
              action: 'Submitted' as const,
              modifiedBy: uploader,
              modifiedAt: nowIso,
              reason: `Uploaded via ${input.fileName}${input.remarks ? ` — ${input.remarks.trim()}` : ''}`,
            };
            if (existingIdx >= 0) {
              const ex = nextTimesheets[existingIdx];
              nextTimesheets[existingIdx] = {
                ...ex,
                entries,
                status: 'Finance Review',
                billingStatus: 'Pending',
                submittedByEmployeeId: emp.employeeId,
                submittedByEmployeeName: getFullName(emp),
                submittedAt: nowIso,
                updatedAt: nowIso,
                auditHistory: [...ex.auditHistory, auditEntry],
              };
            } else {
              nextTimesheets.unshift({
                id: `ts-${Date.now()}-${emp.id}-${Math.random().toString(36).slice(2, 6)}`,
                month: input.month,
                employeeRecordId: emp.id,
                employeeId: emp.employeeId,
                employeeName: getFullName(emp),
                designation: emp.designation,
                department: emp.department,
                reportingManager: client.defaultReportingManager || emp.reportingManager,
                status: 'Finance Review',
                billingStatus: 'Pending',
                entries,
                submittedByEmployeeId: emp.employeeId,
                submittedByEmployeeName: getFullName(emp),
                submittedAt: nowIso,
                auditHistory: [auditEntry],
                createdAt: nowIso,
                updatedAt: nowIso,
              });
            }
          }
        } else {
          const tpl =
            prev.clientTemplates.find(
              (t) => t.clientId === client.clientId && t.isActive,
            ) ?? prev.clientTemplates.find((t) => t.clientId === client.clientId);
          for (const item of input.employeeEntries) {
            const emp = prev.masterEmployees.find((m) => m.id === item.employeeRecordId);
            if (!emp) continue;
            const existingIdx = nextClientSubs.findIndex(
              (s) =>
                s.employeeRecordId === emp.id &&
                s.clientId === client.clientId &&
                s.month === input.month,
            );
            if (existingIdx >= 0) {
              const ex = nextClientSubs[existingIdx];
              nextClientSubs[existingIdx] = {
                ...ex,
                rows: item.rows ?? ex.rows,
                gridRows: item.gridRows ?? ex.gridRows,
                status: 'Finance Review',
                billingStatus: 'Pending',
                submittedAt: nowIso,
                updatedAt: nowIso,
              };
            } else {
              nextClientSubs.unshift({
                id: `cts-${Date.now()}-${emp.id}-${Math.random().toString(36).slice(2, 6)}`,
                month: input.month,
                clientId: client.clientId,
                clientName: client.clientName,
                templateId: tpl?.id ?? `tpl-upload-${client.clientId}`,
                templateName: tpl?.templateName ?? input.fileName,
                templateVersion: tpl?.version ?? 1,
                employeeRecordId: emp.id,
                employeeId: emp.employeeId,
                employeeName: getFullName(emp),
                reportingManager: client.defaultReportingManager || emp.reportingManager,
                status: 'Finance Review',
                billingStatus: 'Pending',
                rows: item.rows ?? [],
                gridRows: item.gridRows,
                submittedByEmployeeId: emp.employeeId,
                submittedByEmployeeName: getFullName(emp),
                submittedAt: nowIso,
                createdAt: nowIso,
                updatedAt: nowIso,
              });
            }
          }
        }

        return {
          ...prev,
          timesheets: nextTimesheets,
          clientTimesheetSubmissions: nextClientSubs,
          timesheetUploads: [uploadRec, ...(prev.timesheetUploads ?? [])],
        };
      });

      pushToast(
        'success',
        `Uploaded ${input.format} timesheet for ${client.clientName}`,
        `${input.employeeEntries.length} employee record(s) queued for Finance Review.`,
      );
      return { success: true };
    },
    [state.clients, state.timesheetUploads, pushToast],
  );

  return (
    <HRMSContext.Provider
      value={{
        state,
        toasts,
        dismissToast,
        pushToast,
        nextCandidateIdPreview,
        addOfferedCandidate,
        updateOfferedCandidate,
        saveOfferDraft,
        deleteOfferedCandidate,
        generateOfferForCandidate,
        sendOfferForCandidate,
        sendOfferReminder,
        submitCandidateOfferResponse,
        updateJoiningDoj,
        updateJoiningCandidate,
        uploadJoiningDocument,
        addHrJoiningAttachment,
        replaceHrJoiningAttachment,
        removeHrJoiningAttachment,
        submitCandidateDocuments,
        verifyJoiningDocument,
        requestDocumentCorrection,
        sendJoiningReminder,
        sendDocumentsRequestEmail,
        confirmDocumentsReceived,
        mapCandidateClientPo,
        generateEmploymentLetter,
        sendEmploymentLetter,
        markCandidateJoined,
        addMasterEmployee,
        updateMasterEmployee,
        uploadMasterEmployeeDocument,
        sendEmployeeReminder,
        reviewChangeRequest,
        getPendingChangeRequestForEmployee,
        nextClientIdPreview,
        addClient,
        updateClient,
        toggleClientStatus,
        uploadClientDocument,
        nextPOIdPreview,
        nextPONumberPreview,
        addPurchaseOrder,
        updatePurchaseOrder,
        uploadPODocument,
        markPORenewalInProgress,
        recordPOReminderTriggered,
        dismissPOReminder,
        generateDraftTimesheetsForMonth,
        saveTimesheetDraft,
        submitTimesheet,
        correctTimesheetEntry,
        returnTimesheetToEmployee,
        verifyAndForwardTimesheet,
        sendTimesheetToManager,
        reviewTimesheetByManager,
        reviewTimesheetByClient,
        saveClientTemplate,
        deleteClientTemplate,
        setActiveClientTemplate,
        updateClientTemplateColumns,
        updateClientTemplateGrid,
        generateClientTimesheetDrafts,
        saveClientTimesheetDraft,
        submitClientTimesheet,
        reviewClientTimesheetFinance,
        reviewClientTimesheetManager,
        uploadTimesheetBatch,
      }}
    >
      {children}
    </HRMSContext.Provider>
  );
}

export function useHRMS(): HRMSContextValue {
  const ctx = useContext(HRMSContext);
  if (!ctx) throw new Error('useHRMS must be used inside HRMSProvider');
  return ctx;
}
