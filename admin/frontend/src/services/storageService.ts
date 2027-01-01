import type { HRMSState, JoiningCandidate } from '../types/hrms';
import {
  createApprovedBillingSeedTimesheets,
  createManagerApprovalSeedTimesheet,
  createSeedState,
  resolveSeedTimesheets,
} from './seedData';
import { REQUIRED_ONBOARDING_FORMS } from '../templates/onboardingForms';

const LEGACY_KEY = 'ifocus_hrms_state_v8';
const legacyForms = [
  'Non-Disclosure Agreement (NDA) Form',
  'Employee Information & Onboarding Form',
  'Background Verification Consent Form',
  'PF & ESI Nomination Form',
  'Bank Mandate & Tax Declaration Form',
];

export const STORAGE_KEY = 'ifocus_hrms_state_v17';
export const SEED_VERSION_KEY = 'ifocus_hrms_seed_version';
export const CURRENT_SEED_VERSION = '17';

// A seed version is a completion marker, never permission to replace saved records.
let loadedSnapshot: string | undefined;

// One-time correction for the December portal submission. Never undo a later submission.
function reopenDecemberDraft(state: HRMSState): boolean {
  const cutoff = '2026-12-30T10:10:51.546Z';
  const sheet = state.timesheets.find(t =>
    t.employeeId === '20261778' && t.month === '2026-12' && t.portalDays &&
    t.status === 'Employee Submitted' && t.submittedAt && Date.parse(t.submittedAt) <= Date.parse(cutoff)
  );
  if (!sheet) return false;

  sheet.status = 'Draft';
  delete sheet.submittedAt;
  sheet.updatedAt = cutoff;
  sheet.auditHistory.push({
    id: 'withdraw-20261778-2026-12',
    action: 'Draft Saved',
    modifiedBy: sheet.employeeName,
    modifiedAt: cutoff,
    reason: 'Submission withdrawn for resubmission.',
  });
  return true;
}

export function loadHRMSState(): HRMSState {
  loadedSnapshot = undefined;
  const current = localStorage.getItem(STORAGE_KEY);
  const raw = current ?? localStorage.getItem('ifocus_hrms_state_v13') ?? localStorage.getItem(LEGACY_KEY);
  // Let the provider report errors before mounting its autosave effects.
  const state = raw === null ? createSeedState() : normalizeState(raw);
  const reopened = reopenDecemberDraft(state);
  const hasManagerSample = state.timesheets.some(
    (t) => t.id === 'ts-4' || (t.employeeRecordId === 'emp-3' && t.month === '2026-12'),
  );
  if (!hasManagerSample) {
    state.timesheets.push(createManagerApprovalSeedTimesheet());
  }
  const oldTestIds = new Set(['ts-5', 'ts-6', 'ts-7', 'ts-8', 'ts-9']);
  const beforeLen = state.timesheets.length;
  state.timesheets = state.timesheets.filter((t) => !oldTestIds.has(t.id));
  let billingSeedsUpdated = state.timesheets.length !== beforeLen;

  const billingSeeds = createApprovedBillingSeedTimesheets();
  for (const seed of billingSeeds) {
    const existingIdx = state.timesheets.findIndex((t) => t.id === seed.id);
    if (existingIdx === -1) {
      state.timesheets.push(seed);
      billingSeedsUpdated = true;
    } else if (state.timesheets[existingIdx].employeeRecordId !== seed.employeeRecordId) {
      state.timesheets[existingIdx] = seed;
      billingSeedsUpdated = true;
    }
  }
  const changed = current === null || reopened || !hasManagerSample || billingSeedsUpdated;
  const snapshot = changed ? JSON.stringify(state) : current;
  if (changed) {
    if (localStorage.getItem(STORAGE_KEY) !== current) throw new Error('HRMS data changed during initialization');
    localStorage.setItem(STORAGE_KEY, snapshot);
  }
  if (localStorage.getItem(SEED_VERSION_KEY) !== CURRENT_SEED_VERSION) {
    localStorage.setItem(SEED_VERSION_KEY, CURRENT_SEED_VERSION);
  }
  loadedSnapshot = snapshot;
  return state;
}

function migrateChecklist(candidate: JoiningCandidate): JoiningCandidate {
  if (candidate.documentsEmailSentAt || candidate.sentDocumentIds?.length || candidate.documentsReceivedAt ||
      candidate.joiningStatus !== 'Email for Documents' || !Array.isArray(candidate.documentChecks)) {
    return candidate;
  }
  const placeholderKeys = new Set(['id', 'label', 'mandatory', 'verified', 'status', 'isAdditional', 'previousVersions']);
  const labels = new Set(candidate.documentChecks.map(doc => doc.label));
  const documentChecks = candidate.documentChecks.flatMap(doc => {
    const index = legacyForms.indexOf(doc.label);
    // Unknown metadata may belong to a custom upload or a newer verification workflow.
    if (index < 0 || doc.previousVersions?.length || doc.verified || doc.isAdditional ||
        doc.mandatory === false || (doc.status && doc.status !== 'Pending') ||
        Object.keys(doc).some(key => !placeholderKeys.has(key))) return [doc];

    // Only the first three stock forms have replacements. Retire the two unused placeholders.
    const label = REQUIRED_ONBOARDING_FORMS[index];
    if (!label) return [];
    if (labels.has(label)) return [doc];
    labels.add(label);
    return [{ ...doc, label }];
  });
  return { ...candidate, documentChecks };
}

function normalizeState(raw: string): HRMSState {
  const parsed = JSON.parse(raw) as HRMSState;
  if (!parsed || !Array.isArray(parsed.offeredCandidates) || !Array.isArray(parsed.joiningCandidates) ||
      !Array.isArray(parsed.masterEmployees) || !parsed.counters ||
      typeof parsed.counters !== 'object' || Array.isArray(parsed.counters)) {
    throw new Error('Invalid HRMS records or counters');
  }
  for (const key of ['clients', 'purchaseOrders', 'poReminderHistory', 'timesheets', 'clientTemplates',
    'clientTimesheetSubmissions', 'changeRequests', 'emailLogs'] as const) {
    if (parsed[key] !== undefined && !Array.isArray(parsed[key])) throw new Error('Invalid HRMS collection: ' + key);
  }

  const OLD_PLACEHOLDER_NAMES = new Set([
    'Infosys Technologies Ltd',
    'Tech Mahindra Solutions',
    'Wipro Digital Services',
  ]);
  const hasClients = Array.isArray(parsed.clients) && parsed.clients.length > 0;
  const isOnlyOldPlaceholder =
    hasClients &&
    parsed.clients.length <= 3 &&
    parsed.clients.every((c) => OLD_PLACEHOLDER_NAMES.has(c.clientName));

  const seedState = createSeedState();
  // Backfill existing development stores once, without resetting edited or deleted records.
  if (import.meta.env.DEV && !parsed.rejectedSamplesAdded) {
    const existing = [...parsed.offeredCandidates, ...parsed.joiningCandidates, ...parsed.masterEmployees];
    for (const sample of seedState.offeredCandidates) {
      if (sample.status !== 'Rejected') continue;
      if (existing.some((person) =>
        person.id === sample.id || person.candidateId === sample.candidateId ||
        person.email?.trim().toLowerCase() === sample.email || person.phone === sample.phone
      )) continue;
      parsed.offeredCandidates.push(sample);
      existing.push(sample);
    }
    if (seedState.offeredCandidates.some(sample => sample.status === 'Rejected')) {
      parsed.rejectedSamplesAdded = true;
    }
  }
  const seedClientsById = new Map(seedState.clients.map((c) => [c.clientId, c]));
  const resolvedClients: HRMSState['clients'] = (parsed.clients ?? []).map((client) => ({
    ...client,
    monthlyBilling: client.monthlyBilling ?? seedClientsById.get(client.clientId)?.monthlyBilling,
  }));
  // Legacy names alone cannot distinguish placeholders from edited client records.
  if (!hasClients || isOnlyOldPlaceholder) {
    for (const seed of seedState.clients) {
      if (!resolvedClients.some(c => c.clientId === seed.clientId || c.id === seed.id || c.clientName === seed.clientName)) {
        resolvedClients.push(seed);
      }
    }
  }

  const orders = parsed.purchaseOrders ?? [];
  const seedPOs = seedState.purchaseOrders;
  const seedPOByNumber = new Map(seedPOs.map(po => [po.poNumber, po]));
  const clientsWithOrders = new Set(orders.map(po => po.clientId));
  const missing = seedPOs.filter(seed =>
    !clientsWithOrders.has(seed.clientId) &&
    !orders.some(po => po.id === seed.id || po.poNumber === seed.poNumber || (seed.poId && po.poId === seed.poId))
  );

  // Reserve both existing and incoming IDs before assigning IDs to older POs.
  const combined = [...orders, ...missing];
  const assigned = new Set(combined.map(po => po.poId));
  const reserved = new Set(seedPOs.map(po => po.poId));
  let nextSeq = 1;
  const resolvedPurchaseOrders = combined.map(po => {
    const seed = seedPOByNumber.get(po.poNumber);
    let poId = po.poId;
    if (!poId) {
      if (seed?.poId && !assigned.has(seed.poId)) {
        poId = seed.poId;
      } else {
        do {
          poId = generatePOId(nextSeq++);
        } while (reserved.has(poId) || assigned.has(poId));
      }
      assigned.add(poId);
    }

    const project = po.project ?? seed?.project ?? `${po.clientName} Staffing`;
    const allocations = po.allocations ?? [];
    if (!Array.isArray(allocations)) throw new Error('Invalid purchase order allocations');
    const backfill = !allocations.length && seed?.allocations?.length ? seed : undefined;
    return {
      ...po,
      poId,
      poType: backfill?.poType ?? po.poType ?? seed?.poType,
      project,
      amount: po.amount ?? seed?.amount ?? 0,
      allocations: (backfill?.allocations ?? allocations).map(alloc => {
        let remarks = alloc.remarks;
        if (alloc.id === 'poa-1' && remarks === 'GDC/SARD/2026-2027/4100019642 — 7-day renewal window') {
          remarks = 'SARD Engineering — 7-day renewal window';
        } else if (!remarks?.trim()) {
          remarks = `${project} Allocation`;
        }
        return { ...alloc, remarks };
      }),
    };
  });

  return {
    ...parsed,
    joiningCandidates: parsed.joiningCandidates.map(migrateChecklist),
    clients: resolvedClients,
    purchaseOrders: resolvedPurchaseOrders,
    poReminderHistory: parsed.poReminderHistory ?? [],
    timesheets: parsed.timesheets
      ? resolveSeedTimesheets(parsed.timesheets, parsed.masterEmployees)
      : seedState.timesheets,
    clientTemplates: parsed.clientTemplates ?? seedState.clientTemplates,
    clientTimesheetSubmissions: parsed.clientTimesheetSubmissions ?? seedState.clientTimesheetSubmissions,
    changeRequests: parsed.changeRequests ?? [],
    emailLogs: parsed.emailLogs ?? [],
    counters: {
      ...parsed.counters,
      clientSeq: parsed.counters.clientSeq ?? resolvedClients.length + 1,
      poSeq: parsed.counters.poSeq ?? resolvedPurchaseOrders.length + 1,
    },
  };
}

export function saveHRMSState(state: HRMSState): boolean {
  try {
    if (loadedSnapshot === undefined) return false;
    const current = localStorage.getItem(STORAGE_KEY);
    const snapshot = JSON.stringify(state);
    // An identical save from another tab is already durable. Never overwrite a divergent copy.
    if (current !== snapshot) {
      if (current !== loadedSnapshot) return false;
      localStorage.setItem(STORAGE_KEY, snapshot);
    }
    loadedSnapshot = snapshot;
    return true;
  } catch {
    return false;
  }
}

export function resetHRMSState(): HRMSState {
  const seed = createSeedState();
  if (!saveHRMSState(seed)) throw new Error('Unable to save reset HRMS state');
  return seed;
}

export function generateCandidateId(seq: number): string {
  const year = new Date().getFullYear();
  return `IFS-CAN-${year}-${String(seq).padStart(3, '0')}`;
}

export function generateOfferNumber(seq: number): string {
  const year = new Date().getFullYear();
  return `IFS/HR/${year}/OL-${String(seq).padStart(3, '0')}`;
}

export function generateEmployeeId(seq: number): string {
  return `IFS-EMP-${seq}`;
}

export function generateClientId(seq: number): string {
  const year = new Date().getFullYear();
  return `IFS-CLT-${year}-${String(seq).padStart(3, '0')}`;
}

export function generatePONumber(seq: number): string {
  const year = new Date().getFullYear();
  return `PO-${year}-${String(seq).padStart(3, '0')}`;
}

export function generatePOId(seq: number): string {
  const year = new Date().getFullYear();
  return `IFS-PO-${year}-${String(seq).padStart(3, '0')}`;
}
