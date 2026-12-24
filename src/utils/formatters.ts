export function formatINR(amount: number): string {
  if (!Number.isFinite(amount)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDate(dateStr?: string): string {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

export function formatDateTime(isoStr?: string): string {
  if (!isoStr) return '—';
  // If date-only string (YYYY-MM-DD), format cleanly without fake UTC time offset
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) {
    return formatDate(isoStr);
  }
  const parsed = new Date(isoStr);
  if (Number.isNaN(parsed.getTime())) return isoStr;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

export function getFullName(person: { firstName: string; lastName: string }): string {
  return `${person.firstName} ${person.lastName}`.trim();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 12;
}

export function isValidPinCode(pin: string): boolean {
  return /^\d{6}$/.test(pin.trim());
}

export function isValidGstNo(gst: string): boolean {
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(
    gst.trim().toUpperCase(),
  );
}

/**
 * Returns true if the employee's birthday is exactly tomorrow (1 day before birthday).
 */
export function isBirthdayTomorrow(dateOfBirth: string): boolean {
  if (!dateOfBirth) return false;
  const dob = new Date(`${dateOfBirth}T00:00:00`);
  if (Number.isNaN(dob.getTime())) return false;

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return dob.getDate() === tomorrow.getDate() && dob.getMonth() === tomorrow.getMonth();
}

export function getRemainingOfferHours(sentAtIso?: string): number {
  if (!sentAtIso) return 0;
  const sentMs = new Date(sentAtIso).getTime();
  const elapsedHours = (Date.now() - sentMs) / (1000 * 60 * 60);
  return Math.max(0, 24 - elapsedHours);
}

export function isOfferReminderDue(sentAtIso?: string, reminderSentAtIso?: string): boolean {
  if (!sentAtIso || reminderSentAtIso) return false;
  const sentMs = new Date(sentAtIso).getTime();
  const twentyFourHoursMs = 24 * 60 * 60 * 1000;
  return Date.now() - sentMs >= twentyFourHoursMs;
}

/**
 * Returns true if today's local date is on or after the candidate's Date of Joining (YYYY-MM-DD).
 */
export function isJoiningDateReached(doj?: string): boolean {
  if (!doj?.trim()) return false;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  return doj <= today;
}

/**
 * Returns whole calendar days remaining from today until target YYYY-MM-DD date.
 */
export function getRemainingDays(targetDate?: string): number {
  if (!targetDate?.trim()) return NaN;
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const parts = targetDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return NaN;
  const targetMidnight = new Date(parts[0], parts[1] - 1, parts[2]).getTime();
  return Math.round((targetMidnight - todayMidnight) / (1000 * 60 * 60 * 24));
}
