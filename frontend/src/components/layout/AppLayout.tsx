import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { ToastContainer } from '../ui/ToastContainer';
import { useHRMS } from '../../context/HRMSContext';

interface AppLayoutProps {
  children: React.ReactNode;
}

export const AppLayout: React.FC<AppLayoutProps> = ({ children }) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const { toasts, dismissToast } = useHRMS();
  const isOfferEditor = /\/generate-letter(?:\/)?$/.test(location.pathname);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-white text-neutral-950">
      {!isOfferEditor && (
        <Sidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
      )}

      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        {/* Mobile header bar */}
        {!isOfferEditor && (
        <header className="flex h-12 items-center justify-between border-b border-neutral-200 bg-white px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
            className="rounded p-1.5 text-neutral-700 hover:bg-neutral-100"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="text-sm font-bold text-neutral-950">
            iFocus <span className="text-blue-600">Systec</span>
          </div>
          <div className="w-8" />
        </header>
        )}

        <main className={isOfferEditor ? 'flex-1 overflow-hidden bg-neutral-100' : 'flex-1 overflow-y-auto bg-neutral-50/60 p-4 sm:p-6'}>
          {children}
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};
