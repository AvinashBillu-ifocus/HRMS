import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  widthClass?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  centered?: boolean;
}

export const Drawer: React.FC<DrawerProps> = ({
  open,
  onClose,
  title,
  subtitle,
  widthClass = 'max-w-xl',
  children,
  footer,
  centered = false,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={
        centered
          ? 'fixed inset-0 z-[100] flex items-center justify-center p-4'
          : 'fixed inset-0 z-50 flex justify-end'
      }
    >
      <div
        className="fixed inset-0 bg-black/35"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={centered
          ? `relative z-10 flex max-h-[90vh] w-full ${widthClass} flex-col rounded-md border border-neutral-200 bg-white shadow-2xl`
          : `relative z-10 flex h-full w-full ${widthClass} flex-col bg-white border-l border-neutral-200 shadow-2xl`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-neutral-950 truncate">{title}</h2>
            {subtitle && (
              <p className="text-xs text-neutral-500 mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-neutral-200 bg-neutral-50 px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
