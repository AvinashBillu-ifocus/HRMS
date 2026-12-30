import type {
  ClientTimesheetSubmission,
  ClientTimesheetTemplate,
  TimesheetRecord,
} from '../types/hrms';
import {
  buildStyledClientTimesheetXlsxBytes,
  buildWorkbookXlsxBytes,
  createZipBlob,
  createZipBytes,
  downloadBlob,
} from './xlsxExport';
import { base64ToBlob } from './xlsxImport';
import { formatMonthLabel, getMonthWorkingDates } from './timesheetUtils';

export interface ClientTimesheetExportItem {
  employeeId: string;
  employeeName: string;
  clientName: string;
  month: string;
  presentDays: number;
  leaveDays: number;
  absentDays: number;
  reportingManager: string;
  template: ClientTimesheetTemplate | null;
  normalTs: TimesheetRecord | null;
  clientSub: ClientTimesheetSubmission | null;
}

interface RawZipEntry {
  path: string;
  bytes: Uint8Array;
}

function colLettersToIndex0(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function index0ToColLetters(colIndex0: number): string {
  let n = colIndex0 + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function parseCellRef(ref: string): { row0: number; col0: number } | null {
  const m = ref.match(/^([A-Z]+)(\d+)$/);
  if (!m) return null;
  return {
    col0: colLettersToIndex0(m[1]),
    row0: Number(m[2]) - 1,
  };
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();

  const readPromise = (async () => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.length;
      }
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.length;
    }
    return out;
  })();

  const writePromise = (async () => {
    const copy = new Uint8Array(compressed.length);
    copy.set(compressed);
    await writer.write(copy);
    await writer.close();
  })();

  const [, out] = await Promise.all([writePromise, readPromise]);
  return out;
}

async function unzipAllBinaryEntries(buffer: ArrayBuffer): Promise<RawZipEntry[]> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder('utf-8');

  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid .xlsx archive.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const entries: RawZipEntry[] = [];
  let ptr = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);
    const entryName = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    const lNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const compData = bytes.subarray(dataStart, dataStart + compSize);

    let data: Uint8Array;
    if (method === 0) {
      data = new Uint8Array(compData);
    } else if (method === 8) {
      data = await inflateRawBytes(compData);
    } else {
      data = new Uint8Array(compData);
    }

    entries.push({ path: entryName, bytes: data });
  }

  return entries;
}

function setXmlCellValue(
  doc: Document,
  cEl: Element,
  val: string | number,
): void {
  // Never overwrite formula cells
  if (cEl.getElementsByTagName('f').length > 0) return;

  while (cEl.firstChild) {
    cEl.removeChild(cEl.firstChild);
  }

  if (typeof val === 'number' && Number.isFinite(val)) {
    cEl.removeAttribute('t');
    const vEl = doc.createElementNS(cEl.namespaceURI, 'v');
    vEl.textContent = String(val);
    cEl.appendChild(vEl);
  } else {
    cEl.setAttribute('t', 'inlineStr');
    const isEl = doc.createElementNS(cEl.namespaceURI, 'is');
    const tEl = doc.createElementNS(cEl.namespaceURI, 't');
    tEl.textContent = String(val ?? '');
    isEl.appendChild(tEl);
    cEl.appendChild(isEl);
  }
}

function getOrCreateCell(
  doc: Document,
  sheetDataEl: Element,
  row0: number,
  col0: number,
): Element {
  const rNum = row0 + 1;
  const ref = `${index0ToColLetters(col0)}${rNum}`;
  const rows = Array.from(sheetDataEl.getElementsByTagName('row'));
  let rowEl = rows.find((r) => Number(r.getAttribute('r')) === rNum) ?? null;

  if (!rowEl) {
    rowEl = doc.createElementNS(sheetDataEl.namespaceURI, 'row');
    rowEl.setAttribute('r', String(rNum));
    const afterRow = rows.find((r) => Number(r.getAttribute('r')) > rNum) ?? null;
    sheetDataEl.insertBefore(rowEl, afterRow);
  }

  const cells = Array.from(rowEl.getElementsByTagName('c'));
  let cEl = cells.find((c) => c.getAttribute('r') === ref) ?? null;
  if (!cEl) {
    cEl = doc.createElementNS(sheetDataEl.namespaceURI, 'c');
    cEl.setAttribute('r', ref);
    const afterCell =
      cells.find((c) => {
        const parsed = parseCellRef(c.getAttribute('r') || '');
        return parsed ? parsed.col0 > col0 : false;
      }) ?? null;
    rowEl.insertBefore(cEl, afterCell);
  }
  return cEl;
}

function computeTemplatePatches(item: ClientTimesheetExportItem): Map<string, string | number> {
  const patches = new Map<string, string | number>();
  const sheet = item.template?.sheets[0];
  if (!sheet) return patches;

  const rawGrid = sheet.rawRows && sheet.rawRows.length > 0 ? sheet.rawRows : [sheet.headers, ...sheet.sampleRows];

  // If employee already has a ClientTimesheetSubmission gridRows, apply non-formula cells from it
  if (item.clientSub?.gridRows && item.clientSub.gridRows.length > 0) {
    item.clientSub.gridRows.forEach((row, r0) => {
      row.forEach((val, c0) => {
        const orig = rawGrid[r0]?.[c0];
        if (val !== '' && val !== orig) {
          patches.set(`${index0ToColLetters(c0)}${r0 + 1}`, val);
        }
      });
    });
    return patches;
  }

  // Otherwise, locate employee/header cells in rawGrid and populate with this employee's actual data
  const workingDates = getMonthWorkingDates(item.month);
  let headerRowIdx = -1;
  const colDateMap = new Map<number, string>();
  let nameCol = -1;
  let empIdCol = -1;
  let presentCol = -1;
  let leaveCol = -1;
  let absentCol = -1;
  let payableCol = -1;

  for (let r = 0; r < Math.min(rawGrid.length, 25); r++) {
    const row = rawGrid[r] || [];
    let rowDateHits = 0;
    const tempDateMap = new Map<number, string>();

    row.forEach((cellVal, c) => {
      const label = String(cellVal ?? '').trim();
      const lower = label.toLowerCase();
      if (!label) return;

      // Key-value label on the left of a blank/value cell (e.g. "Employee Name:", "Employee ID:")
      if (lower === 'employee name' || lower === 'employee name:' || lower === 'resource name') {
        if (c + 1 < row.length) patches.set(`${index0ToColLetters(c + 1)}${r + 1}`, item.employeeName);
      } else if (lower === 'employee id' || lower === 'employee id:' || lower === 'emp id' || lower === 'emp id:') {
        if (c + 1 < row.length) patches.set(`${index0ToColLetters(c + 1)}${r + 1}`, item.employeeId);
      } else if (lower === 'client name' || lower === 'client name:' || lower === 'client:') {
        if (c + 1 < row.length) patches.set(`${index0ToColLetters(c + 1)}${r + 1}`, item.clientName);
      } else if (lower === 'month' || lower === 'month:' || lower === 'period:') {
        if (c + 1 < row.length) patches.set(`${index0ToColLetters(c + 1)}${r + 1}`, formatMonthLabel(item.month));
      } else if (lower === 'reporting manager' || lower === 'reporting manager:') {
        if (c + 1 < row.length) patches.set(`${index0ToColLetters(c + 1)}${r + 1}`, item.reportingManager);
      }

      if (/^\d{1,2}$/.test(label)) {
        const dayNum = Number(label);
        if (dayNum >= 1 && dayNum <= 31) {
          const dStr = `${item.month}-${String(dayNum).padStart(2, '0')}`;
          if (workingDates.includes(dStr)) {
            tempDateMap.set(c, dStr);
            rowDateHits++;
          }
        }
      }
    });

    if (rowDateHits >= 5 && headerRowIdx === -1) {
      headerRowIdx = r;
      tempDateMap.forEach((d, c) => colDateMap.set(c, d));
      row.forEach((cellVal, c) => {
        const lower = String(cellVal ?? '').trim().toLowerCase();
        if (lower === 'name' || lower.includes('employee name')) nameCol = c;
        else if (lower === 'emp id' || lower.includes('employee id')) empIdCol = c;
        else if (lower.includes('present')) presentCol = c;
        else if (lower.includes('leave')) leaveCol = c;
        else if (lower.includes('absent')) absentCol = c;
        else if (lower.includes('payable')) payableCol = c;
      });
    }
  }

  if (headerRowIdx >= 0) {
    // Find first employee data row after headerRowIdx (skip day-of-week row like Sun/Mon/Tue)
    let dataRowIdx = headerRowIdx + 1;
    const nextRowText = (rawGrid[dataRowIdx] || []).map((x) => String(x ?? '').toLowerCase()).join(' ');
    if (/\b(mon|tue|wed|thu|fri|sat|sun)\b/.test(nextRowText)) {
      dataRowIdx++;
    }
    if (dataRowIdx < rawGrid.length + 2) {
      if (nameCol >= 0) patches.set(`${index0ToColLetters(nameCol)}${dataRowIdx + 1}`, item.employeeName);
      if (empIdCol >= 0) patches.set(`${index0ToColLetters(empIdCol)}${dataRowIdx + 1}`, item.employeeId);
      if (presentCol >= 0) patches.set(`${index0ToColLetters(presentCol)}${dataRowIdx + 1}`, item.presentDays);
      if (leaveCol >= 0) patches.set(`${index0ToColLetters(leaveCol)}${dataRowIdx + 1}`, item.leaveDays);
      if (absentCol >= 0) patches.set(`${index0ToColLetters(absentCol)}${dataRowIdx + 1}`, item.absentDays);
      if (payableCol >= 0) patches.set(`${index0ToColLetters(payableCol)}${dataRowIdx + 1}`, item.presentDays + item.leaveDays);

      if (item.normalTs) {
        colDateMap.forEach((dateKey, c0) => {
          const val = item.normalTs?.entries[dateKey];
          if (val) {
            patches.set(`${index0ToColLetters(c0)}${dataRowIdx + 1}`, val);
          }
        });
      }
    }
  }

  return patches;
}

export async function buildEmployeeClientTimesheetXlsx(
  item: ClientTimesheetExportItem,
): Promise<{ filename: string; bytes: Uint8Array }> {
  const safeClient = item.clientName.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeEmp = item.employeeName.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeId = item.employeeId.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const filename = `${safeClient}_${safeId}_${safeEmp}_${item.month}.xlsx`;

  const tpl = item.template!;

  if (tpl.originalFileBase64) {
    const blob = base64ToBlob(
      tpl.originalFileBase64,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    const buffer = await blob.arrayBuffer();
    const entries = await unzipAllBinaryEntries(buffer);
    const patches = computeTemplatePatches(item);

    if (patches.size > 0) {
      const sheetEntry =
        entries.find((e) => e.path === 'xl/worksheets/sheet1.xml') ??
        entries.find((e) => e.path.startsWith('xl/worksheets/sheet') && e.path.endsWith('.xml'));

      if (sheetEntry) {
        const decoder = new TextDecoder('utf-8');
        const encoder = new TextEncoder();
        const xmlText = decoder.decode(sheetEntry.bytes);
        const parser = new DOMParser();
        const doc = parser.parseFromString(xmlText, 'application/xml');
        const sheetDataEl = doc.getElementsByTagName('sheetData')[0];

        if (sheetDataEl) {
          patches.forEach((val, ref) => {
            const parsed = parseCellRef(ref);
            if (!parsed) return;
            const cEl = getOrCreateCell(doc, sheetDataEl, parsed.row0, parsed.col0);
            setXmlCellValue(doc, cEl, val);
          });
          const serialized = new XMLSerializer().serializeToString(doc);
          sheetEntry.bytes = encoder.encode(serialized);
        }
      }
    }

    const zipBytes = createZipBytes(entries.map((e) => ({ path: e.path, data: e.bytes })));
    return { filename, bytes: zipBytes };
  }

  // Fallback for templates without originalFileBase64: use styled client timesheet workbook
  if (tpl.sheets.length <= 1 && !(item.clientSub?.gridRows && item.clientSub.gridRows.length > 0)) {
    const workingDates = getMonthWorkingDates(item.month);
    const firstDate = workingDates[0] ?? `${item.month}-01`;
    const lastDate = workingDates[workingDates.length - 1] ?? `${item.month}-30`;
    const toDisplayCode = (code: string | undefined): string => {
      if (!code) return '';
      if (code === '8hrs' || code === 'P') return 'P';
      if (code === 'SL' || code === 'AL' || code === 'A') return 'A';
      if (code === 'ONL' || code === 'H') return 'H';
      return code;
    };

    const bytes = buildStyledClientTimesheetXlsxBytes({
      sheetName: tpl.sheets[0]?.name || 'Sheet',
      title: 'Time Sheet',
      monthLabel: formatMonthLabel(item.month),
      employeeId: item.employeeId,
      employeeName: item.employeeName,
      clientName: item.clientName,
      timePeriod: `${firstDate} to ${lastDate}`,
      reportingManager: item.reportingManager,
      dates: workingDates.map((d) => {
        const dt = new Date(`${d}T00:00:00`);
        const dayOfWeek = dt.getDay();
        const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
        return {
          dayNum: d.slice(-2),
          weekday: dt.toLocaleDateString('en-US', { weekday: 'short' }),
          value: toDisplayCode(item.normalTs?.entries[d]),
          isWeekend,
        };
      }),
      presentDays: item.presentDays,
      leaveDays: item.leaveDays,
      absentDays: item.absentDays,
      payableDays: item.presentDays + item.leaveDays,
    });
    return { filename, bytes };
  }

  const sheets = tpl.sheets.map((s, idx) => {
    if (idx > 0) {
      return {
        name: s.name,
        rows: s.rawRows && s.rawRows.length > 0 ? s.rawRows : [s.headers, ...s.sampleRows],
      };
    }

    if (item.clientSub?.gridRows && item.clientSub.gridRows.length > 0) {
      return { name: s.name, rows: item.clientSub.gridRows };
    }

    const workingDates = getMonthWorkingDates(item.month);
    const firstDate = workingDates[0] ?? `${item.month}-01`;
    const lastDate = workingDates[workingDates.length - 1] ?? `${item.month}-30`;
    const toDisplayCode = (code: string | undefined): string => {
      if (!code) return '';
      if (code === '8hrs' || code === 'P') return 'P';
      if (code === 'SL' || code === 'AL' || code === 'A') return 'A';
      if (code === 'ONL' || code === 'H') return 'H';
      return code;
    };

    const dayNumbersRow: (string | number)[] = [
      'Employee ID',
      'Employee Name',
      'Client Name',
      ...workingDates.map((d) => d.slice(-2)),
      'Present Days',
      'Leave Days',
      'Absent Days',
      'Payable Days',
    ];
    const weekdayRow: (string | number)[] = [
      '',
      '',
      '',
      ...workingDates.map((d) =>
        new Date(`${d}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short' }),
      ),
      '',
      '',
      '',
      '',
    ];
    const employeeEntryRow: (string | number)[] = [
      item.employeeId,
      item.employeeName,
      item.clientName,
      ...workingDates.map((d) => toDisplayCode(item.normalTs?.entries[d])),
      item.presentDays,
      item.leaveDays,
      item.absentDays,
      item.presentDays + item.leaveDays,
    ];

    const structuredRows: (string | number)[][] = [
      [`${tpl.templateName || `${item.clientName} Timesheet`} — ${formatMonthLabel(item.month)}`],
      ['Employee Name', item.employeeName, 'Employee ID', item.employeeId],
      ['Client Name', item.clientName, 'Time Period', `${firstDate} to ${lastDate}`],
      [
        'Reporting Manager',
        item.reportingManager,
        'Summary (P / L / A)',
        `${item.presentDays} / ${item.leaveDays} / ${item.absentDays}`,
      ],
      [],
      dayNumbersRow,
      weekdayRow,
      employeeEntryRow,
    ];

    return {
      name: s.name,
      rows: structuredRows,
    };
  });

  return { filename, bytes: buildWorkbookXlsxBytes(sheets) };
}

export async function exportClientTimesheetsSelectionOrBulk(params: {
  selectedItems: ClientTimesheetExportItem[];
  filteredItems: ClientTimesheetExportItem[];
  appliedClient: string;
  monthLabel: string;
}): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const { selectedItems, filteredItems, appliedClient, monthLabel } = params;

  let targets: ClientTimesheetExportItem[] = [];
  if (selectedItems.length > 0) {
    targets = selectedItems;
  } else if (appliedClient !== 'All') {
    targets = filteredItems;
  } else {
    return {
      ok: false,
      error:
        'Please select at least one employee or choose a Client in Filters to download Client Timesheet (Excel).',
    };
  }

  if (targets.length === 0) {
    return {
      ok: false,
      error: 'No employees found for the selected client and filters.',
    };
  }

  // Validate every target employee's client has a configured template
  const missingClients = Array.from(
    new Set(targets.filter((t) => !t.template).map((t) => t.clientName || 'In-house')),
  );
  if (missingClients.length > 0) {
    return {
      ok: false,
      error: `No Excel template configured for client: ${missingClients.join(', ')}.`,
    };
  }

  // Single employee -> direct .xlsx download
  if (targets.length === 1) {
    const { filename, bytes } = await buildEmployeeClientTimesheetXlsx(targets[0]);
    const blob = new Blob([bytes.buffer as ArrayBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    downloadBlob(blob, filename);
    return { ok: true, message: `Downloaded ${filename}` };
  }

  // Multiple employees (same client or multiple clients, or client-wise bulk) -> individual .xlsx files inside one .zip
  const usedNames = new Set<string>();
  const zipEntries: { path: string; data: Uint8Array }[] = [];

  for (const item of targets) {
    const { filename, bytes } = await buildEmployeeClientTimesheetXlsx(item);
    let uniqueName = filename;
    let suffix = 2;
    while (usedNames.has(uniqueName)) {
      uniqueName = filename.replace(/\.xlsx$/, `_${suffix++}.xlsx`);
    }
    usedNames.add(uniqueName);
    zipEntries.push({ path: uniqueName, data: bytes });
  }

  const clientTag =
    appliedClient !== 'All'
      ? appliedClient.replace(/[^a-zA-Z0-9_-]+/g, '_')
      : 'Selected_Clients';
  const zipName = `Client_Timesheets_${clientTag}_${monthLabel.replace(/\s+/g, '_')}.zip`;
  const zipBlob = createZipBlob(zipEntries, 'application/zip');
  downloadBlob(zipBlob, zipName);
  return {
    ok: true,
    message: `Downloaded ${zipName} (${zipEntries.length} employee Excel files)`,
  };
}
