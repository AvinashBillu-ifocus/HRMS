import { REAL_MASTER_EMPLOYEES } from './realSeedData';

export type UserRole =
  | 'Super Admin'
  | 'Admin'
  | 'HR Admin'
  | 'Finance Admin'
  | 'IT Admin'
  | 'Recruiter Admin'
  | 'Employee';

export interface AuthSession {
  email: string;
  name: string;
  role: UserRole;
  initials: string;
  redirectTo: string;
  employeeId?: string;
}

export interface DemoAccount {
  role: UserRole;
  name: string;
  email: string;
  password: string;
  redirectTo: string;
}

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    role: 'Super Admin',
    name: 'Arvind Menon',
    email: 'superadmin@ifocussystec.in',
    password: 'password123',
    redirectTo: '/offered-candidates',
  },
  {
    role: 'Admin',
    name: 'Admin User',
    email: 'admin@ifocussystec.in',
    password: 'password123',
    redirectTo: '/offered-candidates',
  },
  {
    role: 'HR Admin',
    name: 'Priya Nair',
    email: 'priya.nair@ifocussystec.in',
    password: 'password123',
    redirectTo: '/offered-candidates',
  },
  {
    role: 'Finance Admin',
    name: 'Kavitha Rao',
    email: 'finance@ifocussystec.in',
    password: 'password123',
    redirectTo: '/billing',
  },
  {
    role: 'IT Admin',
    name: 'Vikram Hegde',
    email: 'it@ifocussystec.in',
    password: 'password123',
    redirectTo: '/master-employee',
  },
  {
    role: 'Recruiter Admin',
    name: 'Sneha Iyer',
    email: 'recruiter@ifocussystec.in',
    password: 'password123',
    redirectTo: '/offered-candidates',
  },
  {
    role: 'Employee',
    name: 'Jayanth Kumar M',
    email: 'jayanth.k@ifocussystec.in',
    password: 'password123',
    redirectTo: '/employee-portal/index.html',
  },
];

const AUTH_STORAGE_KEY = 'ifocus_hrms_auth_v1';

function computeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'IF';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function getAuthSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthSession) : null;
  } catch {
    return null;
  }
}

export function saveAuthSession(session: AuthSession): void {
  try {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

export function clearAuthSession(): void {
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function authenticateUser(
  emailInput: string,
  passwordInput: string,
): { success: true; session: AuthSession } | { success: false; error: string } {
  const email = emailInput.trim().toLowerCase();
  const password = passwordInput.trim();

  if (!email || !password) {
    return { success: false, error: 'Please enter both work email and password.' };
  }

  const demoMatch = DEMO_ACCOUNTS.find((a) => a.email.toLowerCase() === email);
  if (demoMatch) {
    if (password !== demoMatch.password) {
      return { success: false, error: 'Invalid password for this account.' };
    }
    const session: AuthSession = {
      email: demoMatch.email,
      name: demoMatch.name,
      role: demoMatch.role,
      initials: computeInitials(demoMatch.name),
      redirectTo: demoMatch.redirectTo,
    };
    saveAuthSession(session);
    return { success: true, session };
  }

  const empMatch = REAL_MASTER_EMPLOYEES.find(
    (e) => e.email.trim().toLowerCase() === email,
  );
  if (empMatch) {
    const empName = `${empMatch.firstName} ${empMatch.lastName}`.trim();
    const session: AuthSession = {
      email: empMatch.email,
      name: empName,
      role: 'Employee',
      initials: computeInitials(empName),
      redirectTo: '/employee-portal/index.html',
      employeeId: empMatch.employeeId,
    };
    saveAuthSession(session);
    return { success: true, session };
  }

  return {
    success: false,
    error: 'Invalid work email or password. Try a demo login below.',
  };
}
