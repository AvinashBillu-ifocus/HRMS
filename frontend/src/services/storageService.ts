import type { HRMSState } from '../types/hrms';
import { createSeedState } from './seedData';
import { REQUIRED_ONBOARDING_FORMS } from '../templates/onboardingForms';

const legacyForms = [
  'Non-Disclosure Agreement (NDA) Form',
  'Employee Information & Onboarding Form',
  'Background Verification Consent Form',
  'PF & ESI Nomination Form',
  'Bank Mandate & Tax Declaration Form',
];

const STORAGE_KEY = 'ifocus_hrms_state_v13';
export const SEED_VERSION_KEY = 'ifocus_hrms_seed_version';
export const CURRENT_SEED_VERSION = '13';

function clearLegacyStorageKeys(): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith('ifocus_hrms_state_') && k !== STORAGE_KEY) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadHRMSState(): HRMSState {
  try {
    if (localStorage.getItem(SEED_VERSION_KEY) !== CURRENT_SEED_VERSION) {
      clearLegacyStorageKeys();
      localStorage.setItem(SEED_VERSION_KEY, CURRENT_SEED_VERSION);
      const seed = createSeedState();
      saveHRMSState(seed);
      return seed;
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedState();
      saveHRMSState(seed);
      return seed;
    }
    const parsed = JSON.parse(raw) as Partial<HRMSState>;
    if (
      !Array.isArray(parsed.offeredCandidates) ||
      !Array.isArray(parsed.joiningCandidates) ||
      !Array.isArray(parsed.masterEmployees) ||
      !parsed.counters
    ) {
      const seed = createSeedState();
      saveHRMSState(seed);
      return seed;
    }
    const OLD_PLACEHOLDER_NAMES = new Set([
      'Infosys Technologies Ltd',
      'Tech Mahindra Solutions',
      'Wipro Digital Services',
    ]);
    const hasClients = Array.isArray(parsed.clients) && parsed.clients.length > 0;
    const isOnlyOldPlaceholder =
      hasClients &&
      parsed.clients!.length <= 3 &&
      parsed.clients!.every((c) => OLD_PLACEHOLDER_NAMES.has(c.clientName));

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
      }
      parsed.rejectedSamplesAdded = true;
    }
    const seedClientsById = new Map(seedState.clients.map((c) => [c.clientId, c]));
    const resolvedClients =
      !hasClients || isOnlyOldPlaceholder
        ? seedState.clients
        : parsed.clients!.map((c) => ({
            ...c,
            monthlyBilling: c.monthlyBilling ?? seedClientsById.get(c.clientId)?.monthlyBilling,
          }));

    const hasPurchaseOrders =
      Array.isArray(parsed.purchaseOrders) && parsed.purchaseOrders.length > 0;
    const seedPOs = seedState.purchaseOrders;
    const seedPOByNumber = new Map(seedPOs.map((s) => [s.poNumber, s]));
    let resolvedPurchaseOrders = hasPurchaseOrders
      ? parsed.purchaseOrders!.map((po, idx) => {
          const seedMatch = seedPOByNumber.get(po.poNumber);
          const resolvedProject = po.project ?? seedMatch?.project ?? `${po.clientName} Staffing`;
          const shouldBackfillAllocations =
            po.allocations.length === 0 && Boolean(seedMatch?.allocations.length);
          return {
            ...po,
            poId: po.poId || seedMatch?.poId || generatePOId(idx + 1),
            poType: shouldBackfillAllocations && seedMatch ? seedMatch.poType : po.poType,
            project: resolvedProject,
            amount: po.amount ?? seedMatch?.amount ?? 0,
            allocations: (shouldBackfillAllocations ? seedMatch!.allocations : po.allocations).map((alloc) => {
              let nextRemarks = alloc.remarks;
              if (
                alloc.id === 'poa-1' &&
                nextRemarks === 'GDC/SARD/2026-2027/4100019642 — 7-day renewal window'
              ) {
                nextRemarks = 'SARD Engineering — 7-day renewal window';
              } else if (!nextRemarks || !nextRemarks.trim()) {
                nextRemarks = `${resolvedProject} Allocation`;
              }
              return { ...alloc, remarks: nextRemarks };
            }),
          };
        })
      : seedPOs;

    if (hasPurchaseOrders) {
      const existingClientIdsWithPO = new Set(resolvedPurchaseOrders.map((p) => p.clientId));
      const missingSeedPOs = seedPOs.filter((sp) => !existingClientIdsWithPO.has(sp.clientId));
      if (missingSeedPOs.length > 0) {
        resolvedPurchaseOrders = [...resolvedPurchaseOrders, ...missingSeedPOs];
      }
    }

    return {
      offeredCandidates: parsed.offeredCandidates,
      rejectedSamplesAdded: parsed.rejectedSamplesAdded,
      joiningCandidates: parsed.joiningCandidates.map((candidate) => {
        // Only replace unsent placeholders. Keep uploads, replacements and sent checklists.
        if (candidate.documentsEmailSentAt || candidate.joiningStatus !== 'Email for Documents' ||
            !Array.isArray(candidate.documentChecks)) return candidate;
        const documentChecks = candidate.documentChecks.flatMap((doc) => {
          const index = legacyForms.indexOf(doc.label);
          if (index < 0 || doc.originalFile || doc.submittedFile || doc.verified || doc.isAdditional) return [doc];
          const label = REQUIRED_ONBOARDING_FORMS[index];
          return label ? [{ ...doc, label }] : [];
        });
        return { ...candidate, documentChecks };
      }),
      masterEmployees: parsed.masterEmployees,
      clients: resolvedClients,
      purchaseOrders: resolvedPurchaseOrders,
      poReminderHistory: Array.isArray(parsed.poReminderHistory) ? parsed.poReminderHistory : [],
      timesheets: Array.isArray(parsed.timesheets) ? parsed.timesheets : seedState.timesheets,
      clientTemplates: Array.isArray(parsed.clientTemplates)
        ? parsed.clientTemplates
        : seedState.clientTemplates,
      clientTimesheetSubmissions: Array.isArray(parsed.clientTimesheetSubmissions)
        ? parsed.clientTimesheetSubmissions
        : seedState.clientTimesheetSubmissions,
      changeRequests: Array.isArray(parsed.changeRequests) ? parsed.changeRequests : [],
      emailLogs: Array.isArray(parsed.emailLogs) ? parsed.emailLogs : [],
      counters: {
        ...parsed.counters,
        clientSeq:
          !hasClients || isOnlyOldPlaceholder
            ? resolvedClients.length + 1
            : (parsed.counters.clientSeq ?? resolvedClients.length + 1),
        poSeq: hasPurchaseOrders
          ? (parsed.counters.poSeq ?? resolvedPurchaseOrders.length + 1)
          : resolvedPurchaseOrders.length + 1,
      },
    };
  } catch {
    const seed = createSeedState();
    saveHRMSState(seed);
    return seed;
  }
}

export function saveHRMSState(state: HRMSState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully in frontend simulation mode
  }
}

export function resetHRMSState(): HRMSState {
  const seed = createSeedState();
  saveHRMSState(seed);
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
