import type { HRMSState } from '../types/hrms';
import { createSeedState } from './seedData';

const STORAGE_KEY = 'ifocus_hrms_state_v4';

export function loadHRMSState(): HRMSState {
  try {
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
          return {
            ...po,
            poId: po.poId || seedMatch?.poId || generatePOId(idx + 1),
            project: resolvedProject,
            amount: po.amount ?? seedMatch?.amount ?? 0,
            allocations: po.allocations.map((alloc) => {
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
      joiningCandidates: parsed.joiningCandidates,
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
