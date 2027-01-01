import React from 'react';
import { X } from 'lucide-react';
import type { TimesheetEntryCode, TimesheetRecord } from '../../types/hrms';
import { getCalendarGridDays, TIMESHEET_ENTRY_OPTIONS } from '../../utils/timesheetUtils';

interface TimesheetCalendarGridProps {
  month: string;
  entries: Record<string, TimesheetEntryCode | ''>;
  portalDays?: TimesheetRecord['portalDays'];
  editable?: boolean;
  showDisabledDropdown?: boolean;
  highlightMissing?: boolean;
  displayMode?: 'employee' | 'finance' | 'approval';
  onChangeEntry?: (dateKey: string, value: TimesheetEntryCode | '') => void;
}

const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const APPROVAL_OPTIONS: ('P' | 'A' | 'H')[] = ['P', 'A', 'H'];
const FINANCE_OPTIONS: TimesheetEntryCode[] = ['8hrs', 'SL', 'AL', 'ONL', 'P', 'A', 'H'];

function toApprovalCode(code: TimesheetEntryCode | ''): 'P' | 'A' | 'H' | '' {
  if (code === '8hrs' || code === 'P') return 'P';
  if (code === 'SL' || code === 'AL' || code === 'A') return 'A';
  if (code === 'ONL' || code === 'H') return 'H';
  return '';
}

function fromApprovalCode(code: string): TimesheetEntryCode | '' {
  if (code === 'P') return '8hrs';
  if (code === 'A') return 'SL';
  if (code === 'H') return 'ONL';
  return '';
}

function getEntryBadgeStyle(code: TimesheetEntryCode | ''): string {
  switch (code) {
    case '8hrs':
    case 'P':
      return 'border-blue-200 bg-blue-50 text-blue-700';
    case 'SL':
    case 'A':
      return 'border-amber-200 bg-amber-50 text-amber-700';
    case 'AL':
      return 'border-purple-200 bg-purple-50 text-purple-700';
    case 'ONL':
    case 'H':
      return 'border-neutral-300 bg-neutral-100 text-neutral-700';
    default:
      return 'border-dashed border-neutral-300 bg-white text-neutral-400';
  }
}

export const TimesheetCalendarGrid: React.FC<TimesheetCalendarGridProps> = ({
  month,
  entries,
  portalDays,
  editable = false,
  showDisabledDropdown = false,
  highlightMissing = false,
  displayMode = 'employee',
  onChangeEntry,
}) => {
  const cells = getCalendarGridDays(month);

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[680px]">
        <div className="grid grid-cols-7 border-t border-l border-neutral-200 bg-neutral-50">
          {WEEKDAY_HEADERS.map((day) => (
            <div
              key={day}
              className="border-r border-b border-neutral-200 px-2 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-neutral-600"
            >
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 border-l border-neutral-200">
          {cells.map((cell) => {
            if (!cell.isCurrentMonth) {
              return (
                <div
                  key={cell.dateKey}
                  className="min-h-[76px] border-r border-b border-neutral-200 bg-neutral-50/60"
                />
              );
            }

            const value = entries[cell.dateKey] ?? '';
            const day = portalDays?.[cell.dateKey];
            const label = day && day.code === value ? day.label + (day.status === "Pending" ? " (pending)" : "") : undefined;
            const isMissing = highlightMissing && !value;

            return (
              <div
                key={cell.dateKey}
                title={day && day.code === value ? day.label + (day.status ? " - " + day.status : "") : undefined}
                className={`min-h-[76px] border-r border-b p-2 flex flex-col justify-between ${
                  isMissing
                    ? 'border-red-300 bg-red-50/40'
                    : cell.isWeekend
                      ? 'border-neutral-200 bg-neutral-50/50'
                      : 'border-neutral-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <span className="text-xs font-semibold text-neutral-800">{cell.day}</span>
                    {cell.isWeekend && (
                      <span className="text-[9px] font-medium uppercase tracking-wide text-neutral-400">
                        Wknd
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {isMissing && (
                      <span className="text-[10px] font-medium text-red-600">Required</span>
                    )}
                    {editable && onChangeEntry && value && (
                      <button
                        type="button"
                        onClick={() => onChangeEntry(cell.dateKey, '')}
                        title={`Clear entry for ${cell.dateKey}`}
                        aria-label={`Clear entry for ${cell.dateKey}`}
                        className="rounded p-0.5 text-neutral-400 hover:bg-neutral-200/70 hover:text-neutral-700"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {(editable && onChangeEntry) || showDisabledDropdown ? (
                  <select
                    value={displayMode === 'approval' ? toApprovalCode(value) : value}
                    disabled={!editable || !onChangeEntry}
                    onChange={(e) => {
                      const nextVal =
                        displayMode === 'approval'
                          ? fromApprovalCode(e.target.value)
                          : (e.target.value as TimesheetEntryCode | '');
                      onChangeEntry?.(cell.dateKey, nextVal);
                    }}
                    aria-label={`Entry for ${cell.dateKey}`}
                    className={`mt-1.5 w-full rounded border px-1.5 py-1 text-[11px] font-medium focus:border-blue-600 focus:outline-none ${
                      !editable || !onChangeEntry
                        ? 'border-neutral-200 bg-neutral-50 text-neutral-500 cursor-not-allowed'
                        : isMissing
                          ? 'border-red-400 bg-white text-neutral-800'
                          : 'border-neutral-300 bg-white text-neutral-900'
                    }`}
                  >
                    <option value="">-- Select --</option>
                    {displayMode === 'approval'
                      ? APPROVAL_OPTIONS.map((code) => (
                          <option key={code} value={code}>
                            {code}
                          </option>
                        ))
                      : displayMode === 'finance'
                        ? FINANCE_OPTIONS.map((code) => (
                            <option key={code} value={code}>
                              {code === value && label ? label : code}
                            </option>
                          ))
                        : TIMESHEET_ENTRY_OPTIONS.map((opt) => (
                            <option key={opt.code} value={opt.code}>
                              {opt.code === value && label ? label : opt.code}
                            </option>
                          ))}
                  </select>
                ) : (
                  <div className="mt-1.5">
                    <span
                      className={`inline-flex w-full items-center justify-center rounded border px-1.5 py-1 text-[11px] font-semibold ${getEntryBadgeStyle(
                        value,
                      )}`}
                    >
                      {label || (displayMode === 'approval' ? toApprovalCode(value) : value) || '—'}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
