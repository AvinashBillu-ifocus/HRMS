import React from 'react';
import { NavLink } from 'react-router-dom';
import { Building2, ClipboardList, FileText, UserCheck, Users, X } from 'lucide-react';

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

export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen, onCloseMobile }) => {
  const sidebarContent = (
    <div className="flex h-full w-60 flex-col border-r border-neutral-200 bg-white">
      {/* Brand Logo */}
      <div className="flex h-14 items-center justify-between border-b border-neutral-200 px-4">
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
              `flex items-center gap-2.5 rounded px-3 py-2 text-[13px] font-medium transition-colors ${
                isActive
                  ? 'bg-blue-50 text-blue-700 border-l-2 border-blue-600'
                  : 'text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950 border-l-2 border-transparent'
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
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
