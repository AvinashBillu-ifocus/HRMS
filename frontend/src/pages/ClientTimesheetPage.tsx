import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Save,
  Search,
  Send,
  Upload,
  X,
} from 'lucide-react';
import { useHRMS } from '../context/HRMSContext';
import type {
  ClientTemplateColumnConfig,
  ClientTemplateSheet,
  ClientTimesheetSubmission,
  ClientTimesheetTemplate,
  TimesheetStatus,
} from '../types/hrms';
import { formatDateTime, getFullName } from '../utils/formatters';
import { formatMonthLabel, getTimesheetStatusBadgeClass } from '../utils/timesheetUtils';
import { parseXlsxTemplateFile } from '../utils/xlsxImport';
import { exportWorkbookToXlsx } from '../utils/xlsxExport';

function computeCalculatedValue(
  col: ClientTemplateColumnConfig,
  row: Record<string, string | number>,
  allColumns: ClientTemplateColumnConfig[],
): string | number {
  if (col.formula === 'HOURS_BY_CODE') {
    for (const c of allColumns) {
      const v = String(row[c.header] ?? '').trim();
      if (v === '8hrs') return 8;
      if (v === 'SL' || v === 'AL' || v === 'ONL') return 0;
    }
    return 0;
  }
  if (col.formula === 'SUM_WORKING_DAYS') {
    let sum = 0;
    for (const c of allColumns) {
      if (c.mode === 'editable') {
        const num = Number(row[c.header]);
        if (!Number.isNaN(num)) sum += num;
      }
    }
    return sum;
  }
  return row[col.header] ?? '';
}

interface AllocationRow {
  rowKey: string;
  employeeRecordId: string;
  employeeId: string;
  employeeName: string;
  clientId: string;
  clientName: string;
  activeTemplate: ClientTimesheetTemplate | null;
  submission: ClientTimesheetSubmission | null;
  status: TimesheetStatus | 'Not released';
}

export const ClientTimesheetPage: React.FC = () => {
  const {
    state,
    pushToast,
    saveClientTemplate,
    generateClientTimesheetDrafts,
    saveClientTimesheetDraft,
    submitClientTimesheet,
  } = useHRMS();

  const [search, setSearch] = useState('');
  const [selectedMonth, setSelectedMonth] = useState('2026-12');
  const [clientFilter, setClientFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);

  // Upload Template Modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadClientId, setUploadClientId] = useState<string>(
    state.clients[0]?.clientId ?? '',
  );
  const [uploadMonth, setUploadMonth] = useState('2026-12');
  const [uploadTemplateName, setUploadTemplateName] = useState('');
  const [uploadFileName, setUploadFileName] = useState('');
  const [parsedSheets, setParsedSheets] = useState<ClientTemplateSheet[]>([]);
  const [uploadPreviewSheetIdx, setUploadPreviewSheetIdx] = useState(0);
  const [parsing, setParsing] = useState(false);

  // Employee Excel-like Template View/Edit Modal state
  const [editingSubmissionId, setEditingSubmissionId] = useState<string | null>(null);
  const [editingRows, setEditingRows] = useState<Record<string, string | number>[]>([]);
  const [editingSheetIdx, setEditingSheetIdx] = useState(0);

  const templatesByClient = useMemo(() => {
    const map = new Map<string, ClientTimesheetTemplate[]>();
    for (const tpl of state.clientTemplates) {
      const arr = map.get(tpl.clientId) ?? [];
      arr.push(tpl);
      map.set(tpl.clientId, arr);
    }
    return map;
  }, [state.clientTemplates]);

  // Build rows from existing PO employee allocations + client templates + submissions
  const allocationRows = useMemo<AllocationRow[]>(() => {
    const rows: AllocationRow[] = [];
    const seen = new Set<string>();

    for (const po of state.purchaseOrders) {
      const tpls = templatesByClient.get(po.clientId) ?? [];
      const activeTemplate =
        tpls.find((t) => t.month === selectedMonth && t.isActive) ??
        tpls.find((t) => t.month === selectedMonth) ??
        tpls.find((t) => t.isActive) ??
        tpls[0] ??
        null;

      for (const alloc of po.allocations) {
        const key = `${alloc.employeeRecordId}::${po.clientId}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const master = state.masterEmployees.find((m) => m.id === alloc.employeeRecordId);
        const employeeName = master ? getFullName(master) : alloc.employeeName;
        const submission =
          state.clientTimesheetSubmissions.find(
            (s) =>
              s.employeeRecordId === alloc.employeeRecordId &&
              s.clientId === po.clientId &&
              s.month === selectedMonth,
          ) ?? null;

        rows.push({
          rowKey: key,
          employeeRecordId: alloc.employeeRecordId,
          employeeId: alloc.employeeId,
          employeeName,
          clientId: po.clientId,
          clientName: po.clientName,
          activeTemplate,
          submission,
          status: submission ? submission.status : 'Not released',
        });
      }
    }

    return rows.sort((a, b) => a.employeeName.localeCompare(b.employeeName));
  }, [
    state.purchaseOrders,
    state.masterEmployees,
    state.clientTimesheetSubmissions,
    templatesByClient,
    selectedMonth,
  ]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allocationRows.filter((row) => {
      if (clientFilter !== 'All' && row.clientId !== clientFilter) return false;
      if (statusFilter !== 'All' && row.status !== statusFilter) return false;
      if (!q) return true;
      return (
        row.employeeName.toLowerCase().includes(q) ||
        row.employeeId.toLowerCase().includes(q) ||
        row.clientName.toLowerCase().includes(q)
      );
    });
  }, [allocationRows, search, clientFilter, statusFilter]);

  const allFilteredSelected =
    filteredRows.length > 0 &&
    filteredRows.every((r) => selectedRowKeys.includes(r.rowKey));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedRowKeys([]);
    } else {
      setSelectedRowKeys(filteredRows.map((r) => r.rowKey));
    }
  };

  const toggleRow = (rowKey: string) => {
    setSelectedRowKeys((prev) =>
      prev.includes(rowKey) ? prev.filter((k) => k !== rowKey) : [...prev, rowKey],
    );
  };

  const handleReleaseTimesheet = () => {
    const targets = filteredRows.filter((r) => selectedRowKeys.includes(r.rowKey));
    if (targets.length > 0) {
      let released = 0;
      for (const row of targets) {
        const res = generateClientTimesheetDrafts(
          row.clientId,
          selectedMonth,
          row.employeeRecordId,
        );
        released += res.createdCount;
      }
      if (released > 0) {
        setSelectedRowKeys([]);
      }
      return;
    }

    if (clientFilter !== 'All') {
      generateClientTimesheetDrafts(clientFilter, selectedMonth);
      return;
    }

    pushToast(
      'info',
      'Select a client or employee rows',
      'Choose a specific client in the filter or check employee rows to release timesheets.',
    );
  };

  const handleUploadFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    try {
      const sheets = await parseXlsxTemplateFile(file);
      setParsedSheets(sheets);
      setUploadFileName(file.name);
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
    } finally {
      setParsing(false);
    }
  };

  const handleSaveUploadedTemplate = () => {
    if (parsedSheets.length === 0) {
      pushToast('error', 'Please upload a valid .xlsx template file first');
      return;
    }
    const res = saveClientTemplate({
      clientId: uploadClientId,
      month: uploadMonth,
      templateName: uploadTemplateName || uploadFileName.replace(/\.xlsx$/i, ''),
      fileName: uploadFileName,
      sheets: parsedSheets,
      setActive: true,
    });
    if (res.success) {
      setUploadOpen(false);
      setParsedSheets([]);
      setUploadFileName('');
      setUploadTemplateName('');
    }
  };

  const openSubmissionEditor = (sub: ClientTimesheetSubmission) => {
    setEditingSubmissionId(sub.id);
    setEditingSheetIdx(0);
    setEditingRows(sub.rows.map((r) => ({ ...r })));
  };

  const editingSubmission = useMemo(
    () => state.clientTimesheetSubmissions.find((s) => s.id === editingSubmissionId) ?? null,
    [state.clientTimesheetSubmissions, editingSubmissionId],
  );

  const editingTemplate = useMemo(
    () =>
      editingSubmission
        ? state.clientTemplates.find((t) => t.id === editingSubmission.templateId) ?? null
        : null,
    [state.clientTemplates, editingSubmission],
  );

  const handleDownloadInClientFormat = (sub: ClientTimesheetSubmission) => {
    const tpl = state.clientTemplates.find((t) => t.id === sub.templateId);
    const primarySheet = tpl?.sheets[0];
    const headers = primarySheet
      ? primarySheet.columns.map((c) => c.header)
      : Object.keys(sub.rows[0] ?? {});
    const cols = primarySheet?.columns ?? [];

    const rows: (string | number)[][] = [
      headers,
      ...sub.rows.map((r) =>
        headers.map((h) => {
          const colCfg = cols.find((c) => c.header === h);
          if (colCfg?.mode === 'calculated') {
            return computeCalculatedValue(colCfg, r, cols);
          }
          return r[h] ?? '';
        }),
      ),
    ];

    const filename = `${sub.clientName.replace(/\s+/g, '_')}_${sub.employeeId}_${sub.month}.xlsx`;
    exportWorkbookToXlsx(filename, [
      {
        name: primarySheet?.name || 'Timesheet',
        rows,
      },
    ]);
    pushToast('success', 'Downloaded in original client format', filename);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 tracking-tight">Client Timesheet</h1>
          <p className="text-xs text-slate-500">
            Client-specific Excel templates, allocated employees, and submissions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setUploadClientId(
              clientFilter !== 'All' ? clientFilter : state.clients[0]?.clientId || '',
            );
            setUploadMonth(selectedMonth);
            setUploadOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
        >
          <Upload className="w-3.5 h-3.5" />
          Upload Excel Template
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee or code..."
              className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            aria-label="Select month"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
          />

          <select
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            aria-label="Filter by client"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
          >
            <option value="All">Client: All clients</option>
            {state.clients.map((c) => (
              <option key={c.id} value={c.clientId}>
                {c.clientName}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
          >
            <option value="All">Status: All</option>
            <option value="Not released">Not released</option>
            <option value="Draft">Draft</option>
            <option value="Employee Submitted">Employee Submitted</option>
            <option value="Finance Review">Finance Review</option>
            <option value="Returned to Employee">Returned to Employee</option>
            <option value="Manager Approval">Manager Approval</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>

        <button
          type="button"
          onClick={handleReleaseTimesheet}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Send className="w-3.5 h-3.5 text-slate-500" />
          Release timesheet
        </button>
      </div>

      {/* Main Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={toggleSelectAll}
                    aria-label="Select all rows"
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                </th>
                <th className="px-3 py-2.5 whitespace-nowrap">Employee</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Client</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Submitted at</th>
                <th className="px-3 py-2.5 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-10 text-center text-slate-500">
                    No allocated employees match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const isChecked = selectedRowKeys.includes(row.rowKey);
                  return (
                    <tr
                      key={row.rowKey}
                      className={isChecked ? 'bg-blue-50/40' : 'hover:bg-slate-50'}
                    >
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleRow(row.rowKey)}
                          aria-label={`Select ${row.employeeName}`}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-medium text-slate-900">{row.employeeName}</div>
                        <div className="text-[11px] text-slate-500">{row.employeeId}</div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-medium text-slate-800">{row.clientName}</div>
                        {row.activeTemplate ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-blue-600">
                            <FileSpreadsheet className="w-3 h-3" />
                            {row.activeTemplate.templateName} (v{row.activeTemplate.version})
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">No template assigned</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {row.status === 'Not released' ? (
                          <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                            Not released
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${getTimesheetStatusBadgeClass(
                              row.status,
                            )}`}
                          >
                            {row.status}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                        {row.submission?.submittedAt
                          ? formatDateTime(row.submission.submittedAt)
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {!row.activeTemplate && (
                            <button
                              type="button"
                              onClick={() => {
                                setUploadClientId(row.clientId);
                                setUploadMonth(selectedMonth);
                                setUploadOpen(true);
                              }}
                              className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                            >
                              Upload Template
                            </button>
                          )}

                          {row.submission ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openSubmissionEditor(row.submission!)}
                                className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                              >
                                View
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadInClientFormat(row.submission!)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <Download className="w-3 h-3" />
                                Excel
                              </button>
                            </>
                          ) : (
                            row.activeTemplate && (
                              <button
                                type="button"
                                onClick={() =>
                                  generateClientTimesheetDrafts(
                                    row.clientId,
                                    selectedMonth,
                                    row.employeeRecordId,
                                  )
                                }
                                className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700"
                              >
                                Release
                              </button>
                            )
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

      {/* Upload Excel Template Modal */}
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
                <h2 className="text-sm font-bold text-slate-900">Upload Client Excel Template</h2>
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
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Client
                  </label>
                  <select
                    value={uploadClientId}
                    onChange={(e) => setUploadClientId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {state.clients.map((c) => (
                      <option key={c.id} value={c.clientId}>
                        {c.clientName} ({c.clientId})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Month
                  </label>
                  <input
                    type="month"
                    value={uploadMonth}
                    onChange={(e) => setUploadMonth(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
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
                        {s.name} ({s.headers.length} cols)
                      </button>
                    ))}
                  </div>

                  {parsedSheets[uploadPreviewSheetIdx] && (
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full border-collapse text-left">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                            {parsedSheets[uploadPreviewSheetIdx].headers.map((h, i) => (
                              <th key={i} className="px-3 py-2 whitespace-nowrap">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-xs">
                          {parsedSheets[uploadPreviewSheetIdx].sampleRows.length === 0 ? (
                            <tr>
                              <td
                                colSpan={parsedSheets[uploadPreviewSheetIdx].headers.length}
                                className="px-3 py-4 text-center text-slate-400"
                              >
                                Headers detected (no sample data rows).
                              </td>
                            </tr>
                          ) : (
                            parsedSheets[uploadPreviewSheetIdx].sampleRows.slice(0, 5).map((r, rIdx) => (
                              <tr key={rIdx}>
                                {r.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className="px-3 py-1.5 text-slate-700 whitespace-nowrap"
                                  >
                                    {String(cell)}
                                  </td>
                                ))}
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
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
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                Save Client Template
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Employee Portal Excel-Like Editable Template Modal */}
      {editingSubmission && editingTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setEditingSubmissionId(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {editingSubmission.clientName} — {editingSubmission.employeeName} (
                  {editingSubmission.employeeId})
                </h2>
                <p className="text-[11px] text-slate-500">
                  {formatMonthLabel(editingSubmission.month)} · Template:{' '}
                  {editingSubmission.templateName} (v{editingSubmission.templateVersion})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingSubmissionId(null)}
                aria-label="Close editor"
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {editingTemplate.sheets.length > 1 && (
                <div className="flex flex-wrap items-center gap-2">
                  {editingTemplate.sheets.map((s, idx) => (
                    <button
                      key={s.name}
                      type="button"
                      onClick={() => setEditingSheetIdx(idx)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                        editingSheetIdx === idx
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              )}

              {(() => {
                const sheet =
                  editingTemplate.sheets[editingSheetIdx] ?? editingTemplate.sheets[0];
                const isEditable =
                  editingSubmission.status === 'Draft' ||
                  editingSubmission.status === 'Returned to Employee';
                return (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                          {sheet.columns.map((col) => (
                            <th
                              key={col.id}
                              className="border-r border-slate-200 px-3 py-2 whitespace-nowrap"
                            >
                              {col.header}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-xs">
                        {editingRows.map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-slate-50">
                            {sheet.columns.map((col) => {
                              const val =
                                col.mode === 'calculated'
                                  ? computeCalculatedValue(col, row, sheet.columns)
                                  : (row[col.header] ?? '');
                              return (
                                <td
                                  key={col.id}
                                  className="border-r border-slate-200 px-2.5 py-1.5 whitespace-nowrap"
                                >
                                  {isEditable && col.mode === 'editable' ? (
                                    col.options && col.options.length > 0 ? (
                                      <select
                                        value={String(val)}
                                        onChange={(e) => {
                                          const nextVal = e.target.value;
                                          setEditingRows((prev) =>
                                            prev.map((r, i) =>
                                              i === rIdx ? { ...r, [col.header]: nextVal } : r,
                                            ),
                                          );
                                        }}
                                        className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                                      >
                                        <option value="">-- Select --</option>
                                        {col.options.map((opt) => (
                                          <option key={opt} value={opt}>
                                            {opt}
                                          </option>
                                        ))}
                                      </select>
                                    ) : (
                                      <input
                                        type="text"
                                        value={String(val)}
                                        onChange={(e) => {
                                          const nextVal = e.target.value;
                                          setEditingRows((prev) =>
                                            prev.map((r, i) =>
                                              i === rIdx ? { ...r, [col.header]: nextVal } : r,
                                            ),
                                          );
                                        }}
                                        className="w-full min-w-[120px] rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                                      />
                                    )
                                  ) : (
                                    <span
                                      className={
                                        col.mode === 'calculated'
                                          ? 'font-semibold text-blue-700'
                                          : 'text-slate-700'
                                      }
                                    >
                                      {String(val || '—')}
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
              <button
                type="button"
                onClick={() => setEditingSubmissionId(null)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              {(editingSubmission.status === 'Draft' ||
                editingSubmission.status === 'Returned to Employee') && (
                <>
                  <button
                    type="button"
                    onClick={() => saveClientTimesheetDraft(editingSubmission.id, editingRows)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const res = submitClientTimesheet(editingSubmission.id, editingRows);
                      if (res.success) setEditingSubmissionId(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Submit Timesheet
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
