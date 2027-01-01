import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  MoreVertical,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import type { ClientTemplateSheet, ClientTimesheetTemplate } from '../types/hrms';
import { formatDate } from '../utils/formatters';
import { getMonthDaysCount } from '../utils/timesheetUtils';
import { base64ToBlob, fileToBase64, parseXlsxTemplateFile } from '../utils/xlsxImport';
import { exportWorkbookToXlsx } from '../utils/xlsxExport';
import { evaluateExcelSumFormula } from '../utils/excelFormulaEval';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';

function toExcelColLetter(idx: number): string {
  let n = idx + 1;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function getTemplateDateBounds(tpl: ClientTimesheetTemplate): {
  startDate: string;
  endDate: string;
} {
  if (tpl.startDate && tpl.endDate) {
    return {
      startDate: formatDate(tpl.startDate),
      endDate: formatDate(tpl.endDate),
    };
  }
  const fallbackMonth =
    tpl.month ||
    (tpl.createdAt && /^\d{4}-\d{2}/.test(tpl.createdAt)
      ? tpl.createdAt.slice(0, 7)
      : '2026-12');
  const [yStr, mStr] = fallbackMonth.split('-');
  const year = Number(yStr) || 2026;
  const monthIdx0 = (Number(mStr) || 1) - 1;
  const days = getMonthDaysCount(year, monthIdx0);
  return {
    startDate: formatDate(`${fallbackMonth}-01`),
    endDate: formatDate(`${fallbackMonth}-${String(days).padStart(2, '0')}`),
  };
}

export const ClientTimesheetPage: React.FC = () => {
  const {
    state,
    pushToast,
    saveClientTemplate,
    deleteClientTemplate,
    setActiveClientTemplate,
    updateClientTemplateGrid,
  } = useHRMS();

  const [search, setSearch] = useState('');
  const [clientFilter, setClientFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Inactive'>('All');
  const [selectedTemplateIds, setSelectedTemplateIds] = useState<string[]>([]);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number }>({
    top: 0,
    right: 24,
  });

  // Upload / Replace Template Modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [isReplaceMode, setIsReplaceMode] = useState(false);
  const [uploadClientId, setUploadClientId] = useState<string>(
    state.clients[0]?.clientId ?? '',
  );
  const [uploadStartDate, setUploadStartDate] = useState('2026-12-01');
  const [uploadEndDate, setUploadEndDate] = useState('2026-12-31');
  const [uploadTemplateName, setUploadTemplateName] = useState('');
  const [uploadFileName, setUploadFileName] = useState('');
  const [uploadOriginalBase64, setUploadOriginalBase64] = useState<string | undefined>(undefined);
  const [parsedSheets, setParsedSheets] = useState<ClientTemplateSheet[]>([]);
  const [uploadPreviewSheetIdx, setUploadPreviewSheetIdx] = useState(0);
  const [parsing, setParsing] = useState(false);

  // View / Edit Original Excel Template state
  const [previewTemplate, setPreviewTemplate] = useState<ClientTimesheetTemplate | null>(null);
  const [previewSheetIdx, setPreviewSheetIdx] = useState(0);
  const [previewGridRows, setPreviewGridRows] = useState<(string | number)[][]>([]);
  const [customColWidths, setCustomColWidths] = useState<Record<number, number>>({});
  const [customRowHeights, setCustomRowHeights] = useState<Record<number, number>>({});

  useEffect(() => {
    if (!previewTemplate) {
      setPreviewGridRows([]);
      setCustomColWidths({});
      setCustomRowHeights({});
      return;
    }
    const sheet = previewTemplate.sheets[previewSheetIdx] ?? previewTemplate.sheets[0];
    const base =
      sheet?.rawRows && sheet.rawRows.length > 0
        ? sheet.rawRows
        : sheet
          ? [sheet.headers, ...sheet.sampleRows]
          : [];
    setPreviewGridRows(base.map((r) => [...r]));
    setCustomColWidths({});
    setCustomRowHeights({});
  }, [previewTemplate, previewSheetIdx]);

  // Delete Confirmation Modal state
  const [deleteTarget, setDeleteTarget] = useState<ClientTimesheetTemplate | null>(null);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...state.clientTemplates]
      .filter((tpl) => {
        if (clientFilter !== 'All' && tpl.clientId !== clientFilter) return false;
        if (statusFilter === 'Active' && !tpl.isActive) return false;
        if (statusFilter === 'Inactive' && tpl.isActive) return false;
        if (!q) return true;
        return (
          tpl.clientId.toLowerCase().includes(q) ||
          tpl.clientName.toLowerCase().includes(q) ||
          tpl.templateName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [state.clientTemplates, clientFilter, statusFilter, search]);

  const allSelected =
    filteredTemplates.length > 0 &&
    filteredTemplates.every((t) => selectedTemplateIds.includes(t.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedTemplateIds([]);
    } else {
      setSelectedTemplateIds(filteredTemplates.map((t) => t.id));
    }
  };

  const toggleRow = (templateId: string) => {
    setSelectedTemplateIds((prev) =>
      prev.includes(templateId)
        ? prev.filter((id) => id !== templateId)
        : [...prev, templateId],
    );
  };

  const openUploadModal = (replaceTpl?: ClientTimesheetTemplate) => {
    if (replaceTpl) {
      setIsReplaceMode(true);
      setUploadClientId(replaceTpl.clientId);
      setUploadStartDate(
        replaceTpl.startDate || (replaceTpl.month ? `${replaceTpl.month}-01` : '2026-12-01'),
      );
      setUploadEndDate(replaceTpl.endDate || '2026-12-31');
      setUploadTemplateName(replaceTpl.templateName);
    } else {
      setIsReplaceMode(false);
      setUploadClientId(
        clientFilter !== 'All' ? clientFilter : state.clients[0]?.clientId || '',
      );
      setUploadStartDate('2026-12-01');
      setUploadEndDate('2026-12-31');
      setUploadTemplateName('');
    }
    setUploadFileName('');
    setUploadOriginalBase64(undefined);
    setParsedSheets([]);
    setUploadPreviewSheetIdx(0);
    setUploadOpen(true);
  };

  const handleUploadFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    try {
      const [sheets, base64] = await Promise.all([
        parseXlsxTemplateFile(file),
        fileToBase64(file),
      ]);
      setParsedSheets(sheets);
      setUploadFileName(file.name);
      setUploadOriginalBase64(base64);
      setUploadPreviewSheetIdx(0);
      if (!uploadTemplateName.trim()) {
        setUploadTemplateName(file.name.replace(/\.xlsx$/i, ''));
      }
      pushToast('success', 'Excel template parsed', `${sheets.length} sheet(s) detected`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to parse .xlsx file.';
      pushToast('error', 'Template upload failed', msg);
      setParsedSheets([]);
      setUploadFileName('');
      setUploadOriginalBase64(undefined);
    } finally {
      setParsing(false);
    }
  };

  const handleSaveUploadedTemplate = () => {
    if (!uploadStartDate || !uploadEndDate) {
      pushToast('error', 'Please enter Timesheet Start Date and End Date');
      return;
    }
    if (parsedSheets.length === 0) {
      pushToast('error', 'Please upload a valid .xlsx template file first');
      return;
    }
    const res = saveClientTemplate({
      clientId: uploadClientId,
      month: uploadStartDate.slice(0, 7),
      startDate: uploadStartDate,
      endDate: uploadEndDate,
      templateName: uploadTemplateName || uploadFileName.replace(/\.xlsx$/i, ''),
      fileName: uploadFileName,
      originalFileBase64: uploadOriginalBase64,
      sheets: parsedSheets,
      setActive: true,
      isReplace: isReplaceMode,
    });
    if (res.success) {
      setUploadOpen(false);
      setParsedSheets([]);
      setUploadFileName('');
      setUploadOriginalBase64(undefined);
      setUploadTemplateName('');
    }
  };

  const handleDownloadTemplate = (tpl: ClientTimesheetTemplate) => {
    const filename =
      tpl.fileName || `${tpl.clientName}_${tpl.templateName}_v${tpl.version}.xlsx`;
    if (tpl.originalFileBase64) {
      const blob = base64ToBlob(
        tpl.originalFileBase64,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      pushToast('success', 'Downloaded original Excel file', filename);
      return;
    }
    const sheets = tpl.sheets.map((s) => ({
      name: s.name,
      rows: s.rawRows && s.rawRows.length > 0 ? s.rawRows : [s.headers, ...s.sampleRows],
    }));
    exportWorkbookToXlsx(filename, sheets);
    pushToast('success', 'Downloaded original template', filename);
  };

  if (previewTemplate) {
    const sheet = previewTemplate.sheets[previewSheetIdx] ?? previewTemplate.sheets[0];
    const baseRows: (string | number)[][] =
      sheet?.rawRows && sheet.rawRows.length > 0
        ? sheet.rawRows
        : sheet
          ? [sheet.headers, ...sheet.sampleRows]
          : [];
    const gridRows = previewGridRows.length > 0 ? previewGridRows : baseRows;
    const maxCols = Math.max(
      sheet?.headers.length ?? 0,
      ...gridRows.map((r) => r.length),
      1,
    );
    const merges = sheet?.merges ?? [];
    const formulas = sheet?.formulas ?? {};
    const cellStyles = sheet?.cellStyles ?? {};
    const dataValidations = sheet?.dataValidations ?? {};
    const baseColWidths = sheet?.colWidths ?? [];
    const baseRowHeights = sheet?.rowHeights ?? [];

    const getColWidth = (cIdx: number) =>
      customColWidths[cIdx] ?? baseColWidths[cIdx] ?? (cIdx < 4 ? 110 : 68);
    const getRowHeight = (rIdx: number) =>
      customRowHeights[rIdx] ?? baseRowHeights[rIdx] ?? 28;
    const totalTableWidth =
      40 + Array.from({ length: maxCols }).reduce<number>((sum, _, i) => sum + getColWidth(i), 0);

    const startColResize = (cIdx: number, startX: number) => {
      const startW = getColWidth(cIdx);
      const onMove = (ev: MouseEvent) => {
        setCustomColWidths((prev) => ({
          ...prev,
          [cIdx]: Math.max(44, startW + (ev.clientX - startX)),
        }));
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    };

    const startRowResize = (rIdx: number, startY: number) => {
      const startH = getRowHeight(rIdx);
      const onMove = (ev: MouseEvent) => {
        setCustomRowHeights((prev) => ({
          ...prev,
          [rIdx]: Math.max(22, startH + (ev.clientY - startY)),
        }));
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    };

    const handleCellKeyDown = (
      e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
      rIdx: number,
      cIdx: number,
    ) => {
      let dr = 0;
      let dc = 0;
      if (e.key === 'ArrowUp') dr = -1;
      else if (e.key === 'ArrowDown' || e.key === 'Enter') dr = 1;
      else if (e.key === 'ArrowLeft') dc = -1;
      else if (e.key === 'ArrowRight') dc = 1;
      else return;

      e.preventDefault();
      let nr = rIdx + dr;
      let nc = cIdx + dc;
      while (nr >= 0 && nr < gridRows.length && nc >= 0 && nc < maxCols) {
        const el = document.querySelector<HTMLElement>(
          `[data-excel-cell="${nr}:${nc}"]`,
        );
        if (el) {
          el.focus();
          break;
        }
        nr += dr;
        nc += dc;
      }
    };

    const skipCell = new Set<string>();
    const spanMap = new Map<string, { colSpan: number; rowSpan: number }>();
    for (const m of merges) {
      const colSpan = Math.max(1, m.e.c - m.s.c + 1);
      const rowSpan = Math.max(1, m.e.r - m.s.r + 1);
      spanMap.set(`${m.s.r}:${m.s.c}`, { colSpan, rowSpan });
      for (let r = m.s.r; r <= m.e.r; r++) {
        for (let c = m.s.c; c <= m.e.c; c++) {
          if (r !== m.s.r || c !== m.s.c) {
            skipCell.add(`${r}:${c}`);
          }
        }
      }
    }

    const handleUpdatePreviewCell = (rIdx: number, cIdx: number, value: string) => {
      setPreviewGridRows((prev) => {
        const next = prev.map((r) => [...r]);
        while (next.length <= rIdx) next.push([]);
        while (next[rIdx].length <= cIdx) next[rIdx].push('');
        next[rIdx][cIdx] = value;
        return next;
      });
    };

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPreviewTemplate(null)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Client Timesheet
            </button>
            <div>
              <h1 className="text-sm font-bold text-slate-900">
                {previewTemplate.clientName} ({previewTemplate.clientId}) —{' '}
                {previewTemplate.templateName} (v{previewTemplate.version})
              </h1>
              <p className="text-[11px] text-slate-500">
                Original Excel File: {previewTemplate.fileName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                updateClientTemplateGrid(previewTemplate.id, previewSheetIdx, gridRows)
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Save className="w-3.5 h-3.5 text-slate-500" />
              Save Changes
            </button>
            <button
              type="button"
              onClick={() => handleDownloadTemplate(previewTemplate)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Download className="w-3.5 h-3.5" />
              Download Original (.xlsx)
            </button>
          </div>
        </div>

        {/* Excel-like Spreadsheet Canvas (original Excel dimensions + resize + keyboard nav) */}
        <div className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
          <div className="overflow-auto max-h-[72vh]">
            <table
              style={{ width: `${totalTableWidth}px`, tableLayout: 'fixed' }}
              className="border-collapse text-xs font-sans"
            >
              <colgroup>
                <col style={{ width: '40px' }} />
                {Array.from({ length: maxCols }).map((_, cIdx) => (
                  <col key={cIdx} style={{ width: `${getColWidth(cIdx)}px` }} />
                ))}
              </colgroup>
              <thead className="sticky top-0 z-10">
                <tr className="h-7 bg-slate-100 text-[11px] font-semibold text-slate-600">
                  <th className="sticky left-0 z-20 border-b border-r border-slate-300 bg-slate-200 px-1 py-1 text-center">
                    #
                  </th>
                  {Array.from({ length: maxCols }).map((_, cIdx) => (
                    <th
                      key={cIdx}
                      className="relative border-b border-r border-slate-300 bg-slate-100 px-1 py-1 text-center font-semibold text-slate-600 select-none"
                    >
                      {toExcelColLetter(cIdx)}
                      <span
                        onMouseDown={(e) => {
                          e.preventDefault();
                          startColResize(cIdx, e.clientX);
                        }}
                        className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-blue-400/50"
                        title="Drag to resize column"
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {gridRows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    style={{ height: `${getRowHeight(rIdx)}px` }}
                    className="hover:bg-blue-50/20"
                  >
                    <td className="relative sticky left-0 z-10 border-b border-r border-slate-300 bg-slate-100 px-1 py-1 text-center text-[11px] font-medium text-slate-500 select-none">
                      {rIdx + 1}
                      <span
                        onMouseDown={(e) => {
                          e.preventDefault();
                          startRowResize(rIdx, e.clientY);
                        }}
                        className="absolute left-0 right-0 bottom-0 h-1.5 cursor-row-resize hover:bg-blue-400/50"
                        title="Drag to resize row"
                      />
                    </td>
                    {Array.from({ length: maxCols }).map((_, cIdx) => {
                      const key = `${rIdx}:${cIdx}`;
                      if (skipCell.has(key)) return null;
                      const span = spanMap.get(key);
                      const cellRef = `${toExcelColLetter(cIdx)}${rIdx + 1}`;
                      const formula = formulas[cellRef];
                      const cs = cellStyles[cellRef];
                      const dropdownOpts = dataValidations[cellRef];
                      const evaluated = formula
                        ? evaluateExcelSumFormula(formula, gridRows, formulas)
                        : null;
                      const rawVal = evaluated !== null ? evaluated : row[cIdx] ?? '';
                      const isTitleOrMerged = rIdx === 0 || Boolean(span);
                      const isStatic = Boolean(formula) || isTitleOrMerged;

                      const inlineStyle: React.CSSProperties = {
                        ...(cs?.bg ? { backgroundColor: cs.bg } : {}),
                        ...(cs?.color ? { color: cs.color } : {}),
                        ...(cs?.bold ? { fontWeight: 600 } : {}),
                        ...(cs?.italic ? { fontStyle: 'italic' } : {}),
                        ...(cs?.fontSize ? { fontSize: `${cs.fontSize}px` } : {}),
                        ...(cs?.align
                          ? { textAlign: cs.align as React.CSSProperties['textAlign'] }
                          : {}),
                        ...(cs?.borders?.top ? { borderTop: cs.borders.top } : {}),
                        ...(cs?.borders?.right ? { borderRight: cs.borders.right } : {}),
                        ...(cs?.borders?.bottom ? { borderBottom: cs.borders.bottom } : {}),
                        ...(cs?.borders?.left ? { borderLeft: cs.borders.left } : {}),
                      };

                      if (isStatic) {
                        return (
                          <td
                            key={cIdx}
                            colSpan={span?.colSpan}
                            rowSpan={span?.rowSpan}
                            title={
                              formula ? `Formula: =${formula}` : String(rawVal || '')
                            }
                            style={inlineStyle}
                            className={`border-b border-r border-slate-200 px-1.5 py-1 ${
                              cs?.wrapText ? 'whitespace-normal' : 'whitespace-nowrap overflow-hidden text-ellipsis'
                            } ${
                              !cs?.bg && formula
                                ? 'bg-emerald-50/50 font-medium text-emerald-900'
                                : !cs?.bg && isTitleOrMerged
                                  ? 'bg-slate-50/80 font-semibold text-slate-900'
                                  : !cs?.color
                                    ? 'text-slate-800'
                                    : ''
                            }`}
                          >
                            {String(rawVal)}
                          </td>
                        );
                      }

                      return (
                        <td
                          key={cIdx}
                          style={inlineStyle}
                          title={String(rawVal || '')}
                          className="border-b border-r border-slate-200 p-0.5"
                        >
                          {dropdownOpts && dropdownOpts.length > 0 ? (
                            <select
                              data-excel-cell={`${rIdx}:${cIdx}`}
                              value={String(rawVal)}
                              onChange={(e) =>
                                handleUpdatePreviewCell(rIdx, cIdx, e.target.value)
                              }
                              onKeyDown={(e) => handleCellKeyDown(e, rIdx, cIdx)}
                              className="h-full w-full rounded border border-transparent bg-transparent px-1 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                            >
                              <option value="">--</option>
                              {dropdownOpts.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              data-excel-cell={`${rIdx}:${cIdx}`}
                              type="text"
                              value={String(rawVal)}
                              onChange={(e) =>
                                handleUpdatePreviewCell(rIdx, cIdx, e.target.value)
                              }
                              onKeyDown={(e) => handleCellKeyDown(e, rIdx, cIdx)}
                              style={{
                                ...(cs?.color ? { color: cs.color } : {}),
                                ...(cs?.bold ? { fontWeight: 600 } : {}),
                                ...(cs?.fontSize ? { fontSize: `${cs.fontSize}px` } : {}),
                                ...(cs?.align
                                  ? { textAlign: cs.align as React.CSSProperties['textAlign'] }
                                  : {}),
                              }}
                              className="h-full w-full rounded border border-transparent bg-transparent px-1 text-xs focus:border-blue-600 focus:bg-white focus:text-slate-900 focus:outline-none"
                            />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Excel-style bottom worksheet tabs */}
          <div className="flex flex-wrap items-center gap-1 border-t border-slate-300 bg-slate-100 px-3 py-1.5">
            {previewTemplate.sheets.map((s, idx) => (
              <button
                key={s.name}
                type="button"
                onClick={() => setPreviewSheetIdx(idx)}
                className={`rounded-t border px-3 py-1 text-xs font-medium transition-colors ${
                  previewSheetIdx === idx
                    ? 'border-slate-300 border-b-white bg-white text-emerald-700 font-semibold shadow-sm'
                    : 'border-transparent text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 tracking-tight">Client Timesheet</h1>
          <p className="text-xs text-slate-500">
            Manage client-specific Excel (.xlsx) timesheet templates.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openUploadModal()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-medium text-white hover:bg-blue-700 transition-colors"
        >
          <Upload className="w-3.5 h-3.5" />
          Upload Excel Template
        </button>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Client ID, name, or template..."
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <select
          value={clientFilter}
          onChange={(e) => setClientFilter(e.target.value)}
          aria-label="Filter by client"
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
        >
          <option value="All">Client: All clients</option>
          {state.clients.map((c) => (
            <option key={c.id} value={c.clientId}>
              {c.clientName} ({c.clientId})
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'All' | 'Active' | 'Inactive')}
          aria-label="Filter by template status"
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
        >
          <option value="All">Template Status: All</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      {/* Simple Client Excel Templates Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                <th className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    aria-label="Select all templates"
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                  />
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">Client ID</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Client Name</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Template Name</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Timesheet Start Date</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Timesheet End Date</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Template Status</th>
                <th className="px-3 py-2.5 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {filteredTemplates.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-10 text-center text-slate-500">
                    No client Excel templates found. Click &ldquo;Upload Excel Template&rdquo; to
                    add one.
                  </td>
                </tr>
              ) : (
                filteredTemplates.map((tpl) => {
                  const isChecked = selectedTemplateIds.includes(tpl.id);
                  const bounds = getTemplateDateBounds(tpl);

                  return (
                    <tr
                      key={tpl.id}
                      className={`transition-colors ${
                        isChecked ? 'bg-blue-50/40' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleRow(tpl.id)}
                          aria-label={`Select ${tpl.templateName}`}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                        />
                      </td>
                      <td className="px-3 py-2.5 font-medium text-blue-700 whitespace-nowrap">
                        {tpl.clientId}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                        {tpl.clientName}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{tpl.templateName}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            v{tpl.version}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                        {bounds.startDate}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                        {bounds.endDate}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${
                            tpl.isActive
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-slate-200 bg-slate-100 text-slate-600'
                          }`}
                        >
                          {tpl.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="relative inline-block">
                          <button
                            type="button"
                            onClick={(e) => {
                              if (openMenuId === tpl.id) {
                                setOpenMenuId(null);
                              } else {
                                const rect = e.currentTarget.getBoundingClientRect();
                                const menuHeight = tpl.isActive ? 148 : 182;
                                const openUp =
                                  rect.bottom + menuHeight > window.innerHeight - 12;
                                setMenuPos({
                                  top: openUp
                                    ? Math.max(12, rect.top - menuHeight - 4)
                                    : rect.bottom + 4,
                                  right: Math.max(12, window.innerWidth - rect.right),
                                });
                                setOpenMenuId(tpl.id);
                              }
                            }}
                            aria-label={`Actions for ${tpl.templateName}`}
                            className="inline-flex items-center justify-center rounded border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                          >
                            <MoreVertical className="w-3.5 h-3.5" />
                          </button>

                          {openMenuId === tpl.id &&
                            createPortal(
                              <>
                                <div
                                  className="fixed inset-0 z-40"
                                  onClick={() => setOpenMenuId(null)}
                                  aria-hidden="true"
                                />
                                <div
                                  style={{
                                    top: `${menuPos.top}px`,
                                    right: `${menuPos.right}px`,
                                  }}
                                  className="fixed z-50 w-36 rounded-md border border-slate-200 bg-white py-1 shadow-lg text-left"
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setPreviewTemplate(tpl);
                                      setPreviewSheetIdx(0);
                                    }}
                                    className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
                                  >
                                    <Eye className="w-3.5 h-3.5 text-slate-500" />
                                    View
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      handleDownloadTemplate(tpl);
                                    }}
                                    className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
                                  >
                                    <Download className="w-3.5 h-3.5 text-slate-500" />
                                    Download
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      openUploadModal(tpl);
                                    }}
                                    className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-blue-700 hover:bg-blue-50"
                                  >
                                    <RefreshCw className="w-3.5 h-3.5 text-blue-600" />
                                    Replace
                                  </button>
                                  {!tpl.isActive && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        setActiveClientTemplate(tpl.id);
                                      }}
                                      className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-emerald-700 hover:bg-emerald-50"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                      Make Active
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setDeleteTarget(tpl);
                                    }}
                                    className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-red-600 hover:bg-red-50"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Delete
                                  </button>
                                </div>
                              </>,
                              document.body,
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Upload / Replace Excel Template Modal */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setUploadOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-600" />
                <h2 className="text-sm font-bold text-slate-900">
                  {isReplaceMode
                    ? 'Replace Client Excel Template (New Version)'
                    : 'Upload Client Excel Template'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                aria-label="Close upload modal"
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Client (ID / Name)
                  </label>
                  <select
                    value={uploadClientId}
                    disabled={isReplaceMode}
                    onChange={(e) => setUploadClientId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-100"
                  >
                    {state.clients.map((c) => (
                      <option key={c.id} value={c.clientId}>
                        {c.clientId} — {c.clientName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Template Name
                  </label>
                  <input
                    type="text"
                    value={uploadTemplateName}
                    onChange={(e) => setUploadTemplateName(e.target.value)}
                    placeholder="e.g. Client Monthly Timesheet"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Timesheet Start Date
                  </label>
                  <input
                    type="date"
                    value={uploadStartDate}
                    onChange={(e) => setUploadStartDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Timesheet End Date
                  </label>
                  <input
                    type="date"
                    value={uploadEndDate}
                    onChange={(e) => setUploadEndDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Original Client Excel File (.xlsx)
                </label>
                <input
                  type="file"
                  accept=".xlsx"
                  onChange={handleUploadFileChange}
                  className="block w-full text-xs text-slate-700 file:mr-3 file:rounded-lg file:border file:border-slate-200 file:bg-slate-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-100"
                />
                {parsing && <p className="mt-1 text-xs text-blue-600">Parsing Excel sheets...</p>}
              </div>

              {parsedSheets.length > 0 && (
                <div className="space-y-3 border-t border-slate-200 pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-800">Sheet Preview:</span>
                    {parsedSheets.map((s, idx) => (
                      <button
                        key={s.name}
                        type="button"
                        onClick={() => setUploadPreviewSheetIdx(idx)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                          uploadPreviewSheetIdx === idx
                            ? 'bg-blue-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>

                  {(() => {
                    const sheet = parsedSheets[uploadPreviewSheetIdx] ?? parsedSheets[0];
                    if (!sheet) return null;
                    return (
                      <div className="overflow-x-auto rounded-lg border border-slate-200">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 font-medium text-slate-600">
                              {sheet.headers.map((h, i) => (
                                <th
                                  key={`${h}-${i}`}
                                  className="border-r border-slate-200 px-2.5 py-1.5 whitespace-nowrap"
                                >
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {sheet.sampleRows.slice(0, 6).map((r, rIdx) => (
                              <tr key={rIdx}>
                                {sheet.headers.map((_, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className="border-r border-slate-200 px-2.5 py-1 whitespace-nowrap text-slate-700"
                                  >
                                    {String(r[cIdx] ?? '')}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveUploadedTemplate}
                className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                {isReplaceMode ? 'Save New Version' : 'Save Template'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Template Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Client Template"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.templateName}" (v${deleteTarget.version}) for ${deleteTarget.clientName}? Templates already used in historical timesheets cannot be deleted.`
            : ''
        }
        confirmLabel="Delete"
        onConfirm={() => {
          if (deleteTarget) {
            deleteClientTemplate(deleteTarget.id);
          }
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
