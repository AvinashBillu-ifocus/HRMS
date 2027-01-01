import React, { useEffect, useState } from 'react';
import { matchPath, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Building2, CalendarClock, CalendarDays, ChevronDown, ChevronRight, ClipboardList, Clock3, CreditCard, FileText, LogOut, Receipt, Send, Users, type LucideIcon, User, UserCheck, X } from 'lucide-react';
import { clearAuthSession, getAuthSession } from '../../services/authService';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const EMPLOYEE_SUBITEMS = [
  { to: '/offered-candidates', label: 'Offered Employee', icon: UserCheck },
  { to: '/candidate-join', label: 'Employee Join', icon: User },
  { to: '/master-employee', label: 'Master Employee', icon: User },
];

const OTHER_ITEMS = [
  { to: '/clients', label: 'Clients', icon: Building2 },
  { to: '/po', label: 'PO', icon: ClipboardList },
  { to: '/leave-management', label: 'Leave Management', icon: CalendarDays },
];

const TIMESHEET_SUBMENU = [
  { to: '/timesheets', label: 'Timesheets', icon: CalendarClock },
  { to: '/timesheet-approvals', label: 'Timesheet Approvals', icon: UserCheck },
];

const BILLING_SUBMENU = [
  { to: '/billing', label: 'Billing', icon: Receipt },
  { to: '/invoice', label: 'Invoice', icon: FileText },
  { to: '/payments', label: 'Payments', icon: CreditCard },
];

const ATTENDANCE_ITEMS = [
  { to: '/attendance/register', label: 'Daily Attendance', icon: CalendarDays },
  { to: '/attendance/send', label: 'Send Attendance', icon: Send },
  { to: '/attendance/groups', label: 'Groups', icon: Users },
];

function SidebarGroup({ label, icon: ParentIcon, items, onSelect }: {
  label: string;
  icon: LucideIcon;
  items: typeof EMPLOYEE_SUBITEMS;
  onSelect: () => void;
}) {
  const { pathname } = useLocation();
  const active = items.some(({ to }) => matchPath({ path: to, end: false }, pathname));
  const [open, setOpen] = useState(active);
  useEffect(() => {
    if (active) setOpen(true);
  }, [active, pathname]);

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex h-10 w-full items-center gap-3 rounded px-3 hover:bg-neutral-100"
      >
        <ParentIcon className="size-5 shrink-0" />
        <span className="flex-1 text-left">{label}</span>
        {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
      </button>

      {open && (
        <div className="relative ml-[18px] mt-1 pl-4 text-[13px] before:absolute before:top-0 before:bottom-[17px] before:left-0 before:w-px before:bg-blue-600">
          {items.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={onSelect}
              end={items === EMPLOYEE_SUBITEMS}
              className="relative flex h-[34px] items-center gap-3 rounded px-1.5 before:absolute before:-left-4 before:top-1/2 before:h-px before:w-2.5 before:bg-blue-600 hover:bg-neutral-100 aria-[current=page]:bg-blue-50 aria-[current=page]:text-blue-700"
            >
              <Icon className="size-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
}
export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen, onCloseMobile }) => {
  const navigate = useNavigate();
  const session = getAuthSession();
  const userName = session?.name || 'Priya Nair';
  const userRole = session?.role || 'HR Manager';
  const userInitials = session?.initials || 'PN';

  const handleLogout = () => {
    clearAuthSession();
    onCloseMobile();
    navigate('/login', { replace: true });
  };

  const sidebarContent = (
    <div className="flex h-full w-60 shrink-0 flex-col border-r border-neutral-200 bg-white">
      {/* Brand Logo */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-neutral-200 px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded bg-blue-600 text-white font-bold text-sm tracking-tight">
            iF
          </div>
          <div className="leading-tight">
            <div className="text-sm font-bold text-neutral-950 tracking-tight">
              iFocus <span className="text-blue-600">Systec</span>
            </div>
            <div className="text-[10px] font-medium uppercase tracking-wider text-neutral-500">
              HRMS Portal
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="rounded p-1 text-neutral-500 hover:bg-neutral-100 lg:hidden"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-2 py-2 text-sm font-medium text-slate-700" aria-label="Primary Navigation">
        <SidebarGroup label="Employees" icon={UserCheck} items={EMPLOYEE_SUBITEMS} onSelect={onCloseMobile} />

        {OTHER_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={onCloseMobile}
            className="flex h-10 items-center gap-3 rounded px-3 hover:bg-neutral-100 aria-[current=page]:bg-blue-50 aria-[current=page]:text-blue-700"
          >
            <Icon className="size-5 shrink-0" />
            <span>{label}</span>
          </NavLink>
        ))}
        <SidebarGroup label="Timesheets" icon={CalendarClock} items={TIMESHEET_SUBMENU} onSelect={onCloseMobile} />
        <SidebarGroup label="Billing & Invoice" icon={Receipt} items={BILLING_SUBMENU} onSelect={onCloseMobile} />
        <SidebarGroup label="Attendance" icon={Clock3} items={ATTENDANCE_ITEMS} onSelect={onCloseMobile} />
      </nav>

      {/* Logged-in User Profile */}
      <div className="border-t border-neutral-200 px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-xs font-semibold text-white">
              {userInitials}
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-xs font-semibold text-neutral-900">{userName}</p>
              <p className="truncate text-[11px] text-neutral-500">{userRole}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className="rounded p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden w-60 min-w-60 shrink-0 lg:flex">{sidebarContent}</aside>

      {/* Mobile overlay drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
