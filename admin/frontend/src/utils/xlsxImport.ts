import type {
  ClientTemplateCellStyle,
  ClientTemplateColumnConfig,
  ClientTemplateMergeRange,
  ClientTemplateSheet,
} from '../types/hrms';

export async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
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

async function unzipXlsx(buffer: ArrayBuffer): Promise<Map<string, string>> {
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
    throw new Error('Invalid .xlsx file: ZIP directory not found.');
  }

  const centralOffset = view.getUint32(eocdOffset + 16, true);
  const entryCount = view.getUint16(eocdOffset + 10, true);

  interface ZipEntryTask {
    name: string;
    compression: number;
    rawSlice: Uint8Array;
  }
  const tasks: ZipEntryTask[] = [];

  let ptr = centralOffset;
  for (let i = 0; i < entryCount; i++) {
    if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== 0x02014b50) break;
    const compression = view.getUint16(ptr + 10, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);

    const name = decoder.decode(bytes.slice(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    if (!name.endsWith('.xml') && !name.endsWith('.rels')) continue;
    if (compression !== 0 && compression !== 8) continue;

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = bytes.slice(dataStart, dataStart + compressedSize);
    tasks.push({ name: name.replace(/^\/+/, ''), compression, rawSlice });
  }

  const files = new Map<string, string>();
  await Promise.all(
    tasks.map(async (t) => {
      const fileBytes =
        t.compression === 0 ? t.rawSlice : await inflateRawBytes(t.rawSlice);
      files.set(t.name, decoder.decode(fileBytes));
    }),
  );

  return files;
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[0-9]/g, '').toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

function rowRefToIndex(ref: string): number {
  const digits = ref.replace(/[^0-9]/g, '');
  const n = Number(digits);
  return Number.isFinite(n) && n > 0 ? n - 1 : 0;
}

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

function parseSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const items = Array.from(doc.getElementsByTagName('si'));
  return items.map((si) => {
    const tNodes = Array.from(si.getElementsByTagName('t'));
    return tNodes.map((n) => n.textContent ?? '').join('');
  });
}

interface ParsedXfStyle extends ClientTemplateCellStyle {
  numFmtCode?: string;
}

const BUILTIN_NUM_FMTS: Record<number, string> = {
  14: 'm/d/yyyy',
  15: 'd-mmm-yy',
  16: 'd-mmm',
  17: 'mmm-yy',
  22: 'm/d/yyyy h:mm',
};

function argbToHex(rgb: string | null | undefined): string | undefined {
  if (!rgb) return undefined;
  const clean = rgb.trim().replace(/^#/, '');
  if (clean.length === 8) return `#${clean.slice(2)}`;
  if (clean.length === 6) return `#${clean}`;
  return undefined;
}

function isDarkHex(hex: string | undefined): boolean {
  if (!hex || !hex.startsWith('#') || hex.length !== 7) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance < 140;
}

function parseBorderSide(el: Element | undefined): string | undefined {
  if (!el) return undefined;
  const style = el.getAttribute('style');
  if (!style || style === 'none') return undefined;
  const colorNode = el.getElementsByTagName('color')[0];
  const color = argbToHex(colorNode?.getAttribute('rgb')) || '#94a3b8';
  const width = style === 'thick' || style === 'medium' ? '2px' : '1px';
  const cssStyle = style === 'dashed' ? 'dashed' : style === 'dotted' ? 'dotted' : 'solid';
  return `${width} ${cssStyle} ${color}`;
}

function parseStyles(xml: string | undefined): ParsedXfStyle[] {
  if (!xml) return [];
  const doc = new DOMParser().parseFromString(xml, 'application/xml');

  const numFmtMap = new Map<number, string>(
    Object.entries(BUILTIN_NUM_FMTS).map(([k, v]) => [Number(k), v]),
  );
  for (const nf of Array.from(doc.getElementsByTagName('numFmt'))) {
    const id = Number(nf.getAttribute('numFmtId'));
    const code = nf.getAttribute('formatCode');
    if (!Number.isNaN(id) && code) numFmtMap.set(id, code);
  }

  const fonts: { bold?: boolean; italic?: boolean; fontSize?: number; color?: string }[] = [];
  const fontsNode = doc.getElementsByTagName('fonts')[0];
  if (fontsNode) {
    for (const f of Array.from(fontsNode.getElementsByTagName('font'))) {
      const bold = f.getElementsByTagName('b').length > 0;
      const italic = f.getElementsByTagName('i').length > 0;
      const szNode = f.getElementsByTagName('sz')[0];
      const szVal = szNode ? Number(szNode.getAttribute('val')) : NaN;
      const fontSize = !Number.isNaN(szVal) && szVal > 0 ? Math.round(szVal * 1.15) : undefined;
      const colorNode = f.getElementsByTagName('color')[0];
      const color = argbToHex(colorNode?.getAttribute('rgb'));
      fonts.push({ bold, italic, fontSize, color });
    }
  }

  const fills: (string | undefined)[] = [];
  const fillsNode = doc.getElementsByTagName('fills')[0];
  if (fillsNode) {
    for (const fill of Array.from(fillsNode.getElementsByTagName('fill'))) {
      const pat = fill.getElementsByTagName('patternFill')[0];
      const patType = pat?.getAttribute('patternType') || '';
      if (!pat || patType === 'none' || patType === 'gray125') {
        fills.push(undefined);
        continue;
      }
      const fg = pat.getElementsByTagName('fgColor')[0];
      fills.push(argbToHex(fg?.getAttribute('rgb')));
    }
  }

  const bordersList: (ClientTemplateCellStyle['borders'] | undefined)[] = [];
  const bordersNode = doc.getElementsByTagName('borders')[0];
  if (bordersNode) {
    for (const b of Array.from(bordersNode.getElementsByTagName('border'))) {
      const top = parseBorderSide(b.getElementsByTagName('top')[0]);
      const right = parseBorderSide(b.getElementsByTagName('right')[0]);
      const bottom = parseBorderSide(b.getElementsByTagName('bottom')[0]);
      const left = parseBorderSide(b.getElementsByTagName('left')[0]);
      if (top || right || bottom || left) {
        bordersList.push({ top, right, bottom, left });
      } else {
        bordersList.push(undefined);
      }
    }
  }

  const xfs: ParsedXfStyle[] = [];
  const cellXfsNode = doc.getElementsByTagName('cellXfs')[0];
  if (cellXfsNode) {
    for (const xf of Array.from(cellXfsNode.getElementsByTagName('xf'))) {
      const numFmtId = Number(xf.getAttribute('numFmtId'));
      const fontId = Number(xf.getAttribute('fontId'));
      const fillId = Number(xf.getAttribute('fillId'));
      const borderId = Number(xf.getAttribute('borderId'));
      const alignNode = xf.getElementsByTagName('alignment')[0];
      const align = alignNode?.getAttribute('horizontal') || undefined;
      const vAlign = alignNode?.getAttribute('vertical') || undefined;
      const wrapText = alignNode?.getAttribute('wrapText') === '1';
      const font = !Number.isNaN(fontId) ? fonts[fontId] : undefined;
      const bg = !Number.isNaN(fillId) ? fills[fillId] : undefined;
      const borders = !Number.isNaN(borderId) ? bordersList[borderId] : undefined;
      const resolvedColor =
        font?.color && (!isDarkHex(bg) || font.color.toUpperCase() !== '#000000')
          ? font.color
          : isDarkHex(bg)
            ? '#FFFFFF'
            : undefined;
      xfs.push({
        numFmtCode: !Number.isNaN(numFmtId) ? numFmtMap.get(numFmtId) : undefined,
        bg,
        color: resolvedColor,
        bold: font?.bold,
        italic: font?.italic,
        fontSize: font?.fontSize,
        align,
        vAlign,
        wrapText,
        borders,
      });
    }
  }
  return xfs;
}

function isDateFormatCode(code: string | undefined): boolean {
  if (!code) return false;
  const cleaned = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').toLowerCase();
  return /[dmy]/.test(cleaned) && !/#|0\.0/.test(cleaned);
}

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatExcelSerialDate(serial: number, formatCode: string): string {
  const utcMs = Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000;
  const d = new Date(utcMs);
  if (Number.isNaN(d.getTime())) return String(serial);

  const day = d.getUTCDate();
  const monthIdx = d.getUTCMonth();
  const year = d.getUTCFullYear();
  const dow = d.getUTCDay();

  const cleaned = formatCode
    .replace(/\[[^\]]*\]/g, '')
    .replace(/;@$/g, '')
    .trim();
  const lower = cleaned.toLowerCase();

  if (lower === 'dd') return String(day).padStart(2, '0');
  if (lower === 'd') return String(day);
  if (lower === 'ddd') return DAYS_SHORT[dow];
  if (lower === 'mmmm yyyy') return `${MONTHS_LONG[monthIdx]} ${year}`;
  if (lower === 'mmm-yy') return `${MONTHS_SHORT[monthIdx]}-${String(year).slice(-2)}`;
  if (lower === 'd-mmm-yy') return `${day}-${MONTHS_SHORT[monthIdx]}-${String(year).slice(-2)}`;
  if (lower === 'dd-mmm-yy') {
    return `${String(day).padStart(2, '0')}-${MONTHS_SHORT[monthIdx]}-${String(year).slice(-2)}`;
  }
  if (lower === 'm/d') return `${monthIdx + 1}/${day}`;
  if (lower === 'm/d/yyyy') return `${monthIdx + 1}/${day}/${year}`;

  return `${String(day).padStart(2, '0')}-${MONTHS_SHORT[monthIdx]}-${year}`;
}

function parseWorksheetDetails(
  xml: string,
  sharedStrings: string[],
  styles: ParsedXfStyle[],
): {
  nonEmptyRows: (string | number)[][];
  rawRows: (string | number)[][];
  merges: ClientTemplateMergeRange[];
  formulas: Record<string, string>;
  cellStyles: Record<string, ClientTemplateCellStyle>;
  colWidths: number[];
  rowHeights: number[];
  dataValidations: Record<string, string[]>;
} {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const rowNodes = Array.from(doc.getElementsByTagName('row'));
  const nonEmptyRows: (string | number)[][] = [];
  const rawGrid: (string | number)[][] = [];
  const formulas: Record<string, string> = {};
  const cellStyles: Record<string, ClientTemplateCellStyle> = {};
  const rowHeights: number[] = [];

  for (let idx = 0; idx < rowNodes.length; idx++) {
    const rowNode = rowNodes[idx];
    const rAttr = rowNode.getAttribute('r');
    const targetRowIdx = rAttr ? Math.max(0, Number(rAttr) - 1) : idx;
    const htAttr = rowNode.getAttribute('ht');
    const rowHtPx =
      htAttr && !Number.isNaN(Number(htAttr))
        ? Math.max(24, Math.round(Number(htAttr) * 1.333))
        : 28;
    if (targetRowIdx < 200) {
      while (rowHeights.length <= targetRowIdx) rowHeights.push(28);
      rowHeights[targetRowIdx] = rowHtPx;
    }

    const cells = Array.from(rowNode.getElementsByTagName('c'));
    const rowArr: (string | number)[] = [];

    for (const c of cells) {
      const ref = c.getAttribute('r') || '';
      const colIdx = ref ? colRefToIndex(ref) : rowArr.length;
      const type = c.getAttribute('t') || '';
      const styleIdxAttr = c.getAttribute('s');
      const xf = styleIdxAttr !== null ? styles[Number(styleIdxAttr)] : undefined;

      if (
        ref &&
        xf &&
        (xf.bg || xf.color || xf.bold || xf.italic || xf.fontSize || xf.align || xf.borders)
      ) {
        cellStyles[ref] = {
          ...(xf.bg ? { bg: xf.bg } : {}),
          ...(xf.color ? { color: xf.color } : {}),
          ...(xf.bold ? { bold: xf.bold } : {}),
          ...(xf.italic ? { italic: xf.italic } : {}),
          ...(xf.fontSize ? { fontSize: xf.fontSize } : {}),
          ...(xf.align ? { align: xf.align } : {}),
          ...(xf.vAlign ? { vAlign: xf.vAlign } : {}),
          ...(xf.wrapText ? { wrapText: xf.wrapText } : {}),
          ...(xf.borders ? { borders: xf.borders } : {}),
        };
      }

      const fNode = c.getElementsByTagName('f')[0];
      if (fNode?.textContent && ref) {
        formulas[ref] = fNode.textContent;
      }

      let val: string | number = '';
      if (type === 'inlineStr') {
        const tNodes = Array.from(c.getElementsByTagName('t'));
        val = tNodes.map((n) => n.textContent ?? '').join('');
      } else {
        const vNode = c.getElementsByTagName('v')[0];
        const rawText = vNode?.textContent ?? '';
        if (type === 's') {
          const sIdx = Number(rawText);
          val = sharedStrings[sIdx] ?? '';
        } else if (type === 'str' || type === 'e' || type === 'b') {
          val = rawText;
        } else if (rawText !== '' && !Number.isNaN(Number(rawText))) {
          const num = Number(rawText);
          if (xf?.numFmtCode && isDateFormatCode(xf.numFmtCode) && num >= 1) {
            val = formatExcelSerialDate(num, xf.numFmtCode);
          } else {
            val = num;
          }
        } else {
          val = rawText;
        }
      }

      while (rowArr.length <= colIdx) rowArr.push('');
      rowArr[colIdx] = val;
    }

    if (targetRowIdx < 200) {
      while (rawGrid.length <= targetRowIdx) rawGrid.push([]);
      rawGrid[targetRowIdx] = rowArr;
    }

    if (rowArr.some((cell) => String(cell).trim() !== '')) {
      nonEmptyRows.push(rowArr);
    }
  }

  // Parse original Excel column widths (<cols><col min="..." max="..." width="..."/></cols>)
  const colWidths: number[] = [];
  for (const colNode of Array.from(doc.getElementsByTagName('col'))) {
    const min = Math.max(1, Number(colNode.getAttribute('min') || 1));
    const max = Math.min(200, Math.max(min, Number(colNode.getAttribute('max') || min)));
    const w = Number(colNode.getAttribute('width'));
    if (!Number.isNaN(w) && w > 0) {
      const px = Math.max(48, Math.round(w * 7.5 + 10));
      for (let c = min - 1; c < max; c++) {
        while (colWidths.length <= c) colWidths.push(84);
        colWidths[c] = px;
      }
    }
  }

  const merges: ClientTemplateMergeRange[] = [];
  for (const mNode of Array.from(doc.getElementsByTagName('mergeCell'))) {
    const ref = mNode.getAttribute('ref');
    if (!ref || !ref.includes(':')) continue;
    const [startRef, endRef] = ref.split(':');
    merges.push({
      s: { r: rowRefToIndex(startRef), c: colRefToIndex(startRef) },
      e: { r: rowRefToIndex(endRef), c: colRefToIndex(endRef) },
    });
  }

  // Parse inline list data validations (dropdowns)
  const dataValidations: Record<string, string[]> = {};
  for (const dvNode of Array.from(doc.getElementsByTagName('dataValidation'))) {
    if (dvNode.getAttribute('type') !== 'list') continue;
    const sqref = dvNode.getAttribute('sqref') || '';
    const f1 = dvNode.getElementsByTagName('formula1')[0]?.textContent?.trim() || '';
    if (!f1.startsWith('"') || !f1.endsWith('"')) continue;
    const options = f1
      .slice(1, -1)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (options.length === 0) continue;
    for (const part of sqref.split(/\s+/)) {
      if (part.includes(':')) {
        const [a, b] = part.split(':');
        const sr = rowRefToIndex(a);
        const sc = colRefToIndex(a);
        const er = rowRefToIndex(b);
        const ec = colRefToIndex(b);
        for (let r = sr; r <= er && r < 200; r++) {
          for (let c = sc; c <= ec && c < 100; c++) {
            dataValidations[`${toExcelColLetter(c)}${r + 1}`] = options;
          }
        }
      } else if (part) {
        dataValidations[part.toUpperCase()] = options;
      }
    }
  }

  return {
    nonEmptyRows,
    rawRows: rawGrid,
    merges,
    formulas,
    cellStyles,
    colWidths,
    rowHeights,
    dataValidations,
  };
}

function inferColumnConfig(header: string, index: number): ClientTemplateColumnConfig {
  const lower = header.toLowerCase();
  if (
    lower.includes('total') ||
    lower.includes('payable') ||
    lower.includes('calculated') ||
    lower.includes('amount')
  ) {
    return {
      id: `col-${index + 1}`,
      header,
      mode: 'calculated',
      formula: lower.includes('hour') ? 'HOURS_BY_CODE' : 'SUM_WORKING_DAYS',
    };
  }
  if (
    lower === 'date' ||
    lower === 'day' ||
    lower.includes('employee id') ||
    lower.includes('emp id') ||
    lower.includes('employee name') ||
    lower === 'client'
  ) {
    return {
      id: `col-${index + 1}`,
      header,
      mode: 'readonly',
    };
  }
  const isEntryCol =
    lower.includes('entry') ||
    lower.includes('status') ||
    lower.includes('attendance') ||
    lower.includes('code');
  return {
    id: `col-${index + 1}`,
    header,
    mode: 'editable',
    options: isEntryCol ? ['8hrs', 'SL', 'AL', 'ONL'] : undefined,
  };
}

export async function parseXlsxTemplateFile(file: File): Promise<ClientTemplateSheet[]> {
  const buffer = await file.arrayBuffer();
  const files = await unzipXlsx(buffer);

  const workbookXml = files.get('xl/workbook.xml');
  if (!workbookXml) {
    throw new Error('Could not find xl/workbook.xml inside the uploaded .xlsx file.');
  }

  const sharedStrings = parseSharedStrings(files.get('xl/sharedStrings.xml'));
  const styles = parseStyles(files.get('xl/styles.xml'));
  const relsXml = files.get('xl/_rels/workbook.xml.rels');
  const relTargets = new Map<string, string>();
  if (relsXml) {
    const relDoc = new DOMParser().parseFromString(relsXml, 'application/xml');
    for (const rel of Array.from(relDoc.getElementsByTagName('Relationship'))) {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      if (id && target) {
        relTargets.set(
          id,
          target.startsWith('xl/') ? target : `xl/${target.replace(/^\/+/, '')}`,
        );
      }
    }
  }

  const wbDoc = new DOMParser().parseFromString(workbookXml, 'application/xml');
  const sheetNodes = Array.from(wbDoc.getElementsByTagName('sheet'));
  const sheets: ClientTemplateSheet[] = [];

  for (let i = 0; i < sheetNodes.length; i++) {
    const sNode = sheetNodes[i];
    const name = sNode.getAttribute('name') || `Sheet${i + 1}`;
    const rId =
      sNode.getAttribute('r:id') ||
      sNode.getAttributeNS(
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
        'id',
      ) ||
      '';
    const targetPath = relTargets.get(rId) || `xl/worksheets/sheet${i + 1}.xml`;
    const sheetXml = files.get(targetPath);
    if (!sheetXml) continue;

    const {
      nonEmptyRows,
      rawRows,
      merges,
      formulas,
      cellStyles,
      colWidths,
      rowHeights,
      dataValidations,
    } = parseWorksheetDetails(sheetXml, sharedStrings, styles);

    const rawHeaders = nonEmptyRows[0] ?? [];
    const maxCols = Math.max(
      rawHeaders.length,
      ...nonEmptyRows.slice(1, 20).map((r) => r.length),
      1,
    );
    const headers: string[] = [];
    for (let c = 0; c < maxCols; c++) {
      const h = String(rawHeaders[c] ?? '').trim();
      headers.push(h || `Column ${c + 1}`);
    }

    const sampleRows = nonEmptyRows.slice(1, 30).map((r) => {
      const normalized: (string | number)[] = [];
      for (let c = 0; c < maxCols; c++) {
        normalized.push(r[c] ?? '');
      }
      return normalized;
    });

    sheets.push({
      name,
      headers,
      sampleRows,
      columns: headers.map((h, idx) => inferColumnConfig(h, idx)),
      rawRows,
      merges,
      formulas,
      cellStyles,
      colWidths,
      rowHeights,
      dataValidations,
    });
  }

  if (sheets.length === 0) {
    throw new Error('No readable worksheets were found in the uploaded .xlsx file.');
  }
  return sheets;
}
