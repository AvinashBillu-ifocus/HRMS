import React, { useEffect, useRef, useState } from 'react';
import { Columns3 } from 'lucide-react';

export interface ColumnOption {
  key: string;
  label: string;
  required?: boolean;
}

interface ColumnSelectorProps {
  columns: ColumnOption[];
  visibleKeys: string[];
  onToggle: (key: string) => void;
}

export const ColumnSelector: React.FC<ColumnSelectorProps> = ({
  columns,
  visibleKeys,
  onToggle,
}) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
      >
        <Columns3 className="w-3.5 h-3.5 text-slate-500" />
        Columns
      </button>

      {open && (
        <div className="absolute right-0 mt-1 z-30 w-[360px] rounded-md border border-neutral-200 bg-white py-1.5 shadow-lg">
          <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
            Toggle Columns
          </div>
          <div className="grid grid-cols-2 gap-x-1 px-1.5 max-h-80 overflow-y-auto">
            {columns.map((col) => {
              const checked = visibleKeys.includes(col.key);
              return (
                <label
                  key={col.key}
                  className={`flex items-center gap-2 rounded px-2 py-1.5 text-xs ${
                    col.required
                      ? 'cursor-not-allowed text-neutral-400'
                      : 'cursor-pointer text-neutral-800 hover:bg-neutral-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={col.required}
                    onChange={() => !col.required && onToggle(col.key)}
                    className="shrink-0 rounded border-neutral-300 accent-blue-600"
                  />
                  <span className="truncate">{col.label}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
