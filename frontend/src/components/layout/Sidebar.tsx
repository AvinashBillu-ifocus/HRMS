import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FileText,
  UserCheck,
  Users,
  X,
} from 'lucide-react';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS = [
  { to: '/offered-candidates', label: 'Offered Candidates', icon: FileText },
  { to: '/candidate-join', label: 'Candidate Join', icon: UserCheck },
  { to: '/master-employee', label: 'Master Employee', icon: Users },
  { to: '/clients', label: 'Clients', icon: Building2 },
  { to: '/po', label: 'PO', icon: ClipboardList },
];

const TIMESHEET_SUBMENU = [
  { to: '/timesheets', label: 'Timesheets' },
  { to: '/timesheet-approvals', label: 'Timesheet Approvals' },
  { to: '/client-timesheet', label: 'Client Timesheet' },
];

export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen, onCloseMobile }) => {
  const location = useLocation();
  const isTimesheetRoute =
    location.pathname.startsWith('/timesheets') ||
    location.pathname.startsWith('/timesheet-approvals') ||
    location.pathname.startsWith('/client-timesheet');
  const [timesheetsOpen, setTimesheetsOpen] = useState(true);

  const sidebarContent = (
    <div className="flex h-full w-60 flex-col border-r border-slate-200/80 bg-white">
      {/* Brand Logo */}
      <div className="flex h-14 items-center justify-between border-b border-slate-200/80 px-4">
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

      {/* Navigation — strictly three items in requested order */}
      <nav className="flex-1 px-2.5 py-4 space-y-1" aria-label="Primary Navigation">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={onCloseMobile}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors ${
                isActive
                  ? 'bg-blue-50 text-blue-600'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}

        {/* Timesheets Group with exact 2 submenu items */}
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setTimesheetsOpen((prev) => !prev)}
            className={`flex w-full items-center justify-between rounded px-3 py-2 text-[13px] font-medium transition-colors border-l-2 ${
              isTimesheetRoute
                ? 'text-blue-700 bg-blue-50/60 border-blue-600'
                : 'text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950 border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <CalendarClock className="w-4 h-4 shrink-0" />
              <span className="truncate">Timesheets</span>
            </span>
            {timesheetsOpen ? (
              <ChevronDown className="w-3.5 h-3.5 shrink-0 text-neutral-400" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 shrink-0 text-neutral-400" />
            )}
          </button>

          {timesheetsOpen && (
            <div className="mt-1 ml-6 space-y-1 border-l border-neutral-200 pl-2.5">
              {TIMESHEET_SUBMENU.map((sub) => (
                <NavLink
                  key={sub.to}
                  to={sub.to}
                  onClick={onCloseMobile}
                  className={({ isActive }) =>
                    `block rounded px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                      isActive
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'
                    }`
                  }
                >
                  {sub.label}
                </NavLink>
              ))}
            </div>
          )}
        </div>
      </nav>

      {/* Logged-in User Profile */}
      <div className="border-t border-neutral-200 px-3.5 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-xs font-semibold text-white">
            PN
          </div>
          <div className="min-w-0 leading-tight">
            <p className="text-xs font-semibold text-neutral-900 truncate">Priya Nair</p>
            <p className="text-[11px] text-neutral-500 truncate">HR Manager</p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:shrink-0">{sidebarContent}</aside>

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
