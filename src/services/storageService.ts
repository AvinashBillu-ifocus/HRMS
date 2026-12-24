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
    return {
      offeredCandidates: parsed.offeredCandidates,
      joiningCandidates: parsed.joiningCandidates,
      masterEmployees: parsed.masterEmployees,
      changeRequests: Array.isArray(parsed.changeRequests) ? parsed.changeRequests : [],
      emailLogs: Array.isArray(parsed.emailLogs) ? parsed.emailLogs : [],
      counters: parsed.counters,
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
