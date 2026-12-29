import type {
  ClientTemplateColumnConfig,
  ClientTemplateMergeRange,
  ClientTemplateSheet,
} from '../types/hrms';

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();

  // Read concurrently with writing so >64KB entries never deadlock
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

  // Locate End of Central Directory (0x06054b50)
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

function parseSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const items = Array.from(doc.getElementsByTagName('si'));
  return items.map((si) => {
    const tNodes = Array.from(si.getElementsByTagName('t'));
    return tNodes.map((n) => n.textContent ?? '').join('');
  });
}

function parseWorksheetDetails(
  xml: string,
  sharedStrings: string[],
): {
  nonEmptyRows: (string | number)[][];
  rawRows: (string | number)[][];
  merges: ClientTemplateMergeRange[];
  formulas: Record<string, string>;
} {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const rowNodes = Array.from(doc.getElementsByTagName('row'));
  const nonEmptyRows: (string | number)[][] = [];
  const rawGrid: (string | number)[][] = [];
  const formulas: Record<string, string> = {};

  for (let idx = 0; idx < rowNodes.length; idx++) {
    const rowNode = rowNodes[idx];
    const rAttr = rowNode.getAttribute('r');
    const targetRowIdx = rAttr ? Math.max(0, Number(rAttr) - 1) : idx;
    const cells = Array.from(rowNode.getElementsByTagName('c'));
    const rowArr: (string | number)[] = [];

    for (const c of cells) {
      const ref = c.getAttribute('r') || '';
      const colIdx = ref ? colRefToIndex(ref) : rowArr.length;
      const type = c.getAttribute('t') || '';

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
          val = Number(rawText);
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

  return { nonEmptyRows, rawRows: rawGrid, merges, formulas };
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

    const { nonEmptyRows, rawRows, merges, formulas } = parseWorksheetDetails(
      sheetXml,
      sharedStrings,
    );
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
    });
  }

  if (sheets.length === 0) {
    throw new Error('No readable worksheets were found in the uploaded .xlsx file.');
  }
  return sheets;
}
