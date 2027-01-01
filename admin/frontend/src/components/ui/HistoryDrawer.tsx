import React, { useMemo } from 'react';
import { Clock } from 'lucide-react';
import { Drawer } from './Drawer';
import type { ActivityHistoryEntry } from '../../types/hrms';
import { formatDateTime } from '../../utils/formatters';

interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  entries: ActivityHistoryEntry[];
}

export const HistoryDrawer: React.FC<HistoryDrawerProps> = ({
  open,
  onClose,
  title,
  subtitle,
  entries,
}) => {
  const sorted = useMemo(
    () =>
      [...entries].sort(
        (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
      ),
    [entries],
  );

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      widthClass="max-w-lg"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="rounded border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
        >
          Close
        </button>
      }
    >
      {sorted.length === 0 ? (
        <p className="text-xs text-neutral-500">No activity recorded yet.</p>
      ) : (
        <ol className="relative border-l border-neutral-200 ml-2.5 space-y-4">
          {sorted.map((entry) => (
            <li key={entry.id} className="pl-4">
              <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-blue-600" />
              <div className="text-xs font-semibold text-neutral-950">{entry.action}</div>
              {entry.description && (
                <p className="text-xs text-neutral-600 mt-0.5">{entry.description}</p>
              )}
              <div className="mt-1 flex items-center gap-1 text-[11px] text-neutral-500">
                <Clock className="w-3 h-3" />
                <span>{formatDateTime(entry.timestamp)}</span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Drawer>
  );
};
