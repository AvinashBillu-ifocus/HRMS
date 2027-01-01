import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationProps {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  numbered?: boolean;
}

export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange,
  numbered = false,
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const start = totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const end = Math.min(totalItems, currentPage * pageSize);

  if (numbered) {
    const pages = Array.from({ length: totalPages }, (_, i) => i + 1)
      .filter((n) => n === 1 || n === totalPages || Math.abs(n - currentPage) <= 1);
    const button = 'grid size-8 place-items-center rounded-md hover:bg-blue-50 disabled:opacity-40';
    return (
      <nav aria-label="Table pages" className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-2 text-xs text-slate-600">
        <div className="flex items-center gap-3">
          Showing {start}–{end} of {totalItems}
          <select aria-label="Rows per page" className="h-9 rounded-lg border border-slate-300 bg-white px-2"
            value={pageSize} onChange={(e) => onPageSizeChange?.(Number(e.target.value))}>
            {[10, 15, 25, 50, 100].map((n) => <option key={n} value={n}>{n} / page</option>)}
          </select>
        </div>
        <div className="flex items-center gap-1">
          <button className={button} aria-label="Previous page" disabled={currentPage === 1} onClick={() => onPageChange(currentPage - 1)}><ChevronLeft size={15} /></button>
          {pages.map((n, i) => (
            <React.Fragment key={n}>
              {n - pages[i - 1] > 1 && <span className="px-1">…</span>}
              <button aria-current={n === currentPage ? 'page' : undefined}
                className={n === currentPage ? 'size-8 rounded-md bg-blue-600 font-semibold text-white' : button}
                onClick={() => onPageChange(n)}>{n}</button>
            </React.Fragment>
          ))}
          <button className={button} aria-label="Next page" disabled={currentPage === totalPages} onClick={() => onPageChange(currentPage + 1)}><ChevronRight size={15} /></button>
        </div>
      </nav>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 bg-white px-4 py-2.5 text-xs text-slate-500">
      <div className="flex items-center gap-3">
        <span>
          Showing <span className="font-medium text-slate-800">{start}</span>–
          <span className="font-medium text-slate-800">{end}</span> of{' '}
          <span className="font-medium text-slate-800">{totalItems}</span>
        </span>
        {onPageSizeChange && (
          <label className="flex items-center gap-1.5">
            <span>Rows:</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              {[5, 10, 20, 50].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage <= 1}
          className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Prev
        </button>
        <span className="inline-flex h-7 min-w-[28px] items-center justify-center rounded-lg bg-blue-600 px-2 text-xs font-semibold text-white">
          {currentPage}
        </span>
        <span className="text-slate-400">/ {totalPages}</span>
        <button
          type="button"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage >= totalPages}
          className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Next
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
