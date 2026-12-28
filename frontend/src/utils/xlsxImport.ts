import type { ClientTemplateColumnConfig, ClientTemplateSheet } from '../types/hrms';

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.length);
  copy.set(compressed);
  await writer.write(copy);
  await writer.close();

  const reader = ds.readable.getReader();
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
}

async function unzipXlsx(buffer: ArrayBuffer): Promise<Map<string, string>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder('utf-8');
  const files = new Map<string, string>();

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

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = bytes.slice(dataStart, dataStart + compressedSize);

    let fileBytes: Uint8Array;
    if (compression === 0) {
      fileBytes = rawSlice;
    } else if (compression === 8) {
      fileBytes = await inflateRawBytes(rawSlice);
    } else {
      continue;
    }
    files.set(name.replace(/^\/+/, ''), decoder.decode(fileBytes));
  }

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

function parseSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const items = Array.from(doc.getElementsByTagName('si'));
  return items.map((si) => {
    const tNodes = Array.from(si.getElementsByTagName('t'));
    return tNodes.map((n) => n.textContent ?? '').join('');
  });
}

function parseWorksheetRows(
  xml: string,
  sharedStrings: string[],
): (string | number)[][] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const rowNodes = Array.from(doc.getElementsByTagName('row'));
  const parsedRows: (string | number)[][] = [];

  for (const rowNode of rowNodes) {
    const cells = Array.from(rowNode.getElementsByTagName('c'));
    const rowArr: (string | number)[] = [];
    for (const c of cells) {
      const ref = c.getAttribute('r') || '';
      const colIdx = ref ? colRefToIndex(ref) : rowArr.length;
      const type = c.getAttribute('t') || '';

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
    if (rowArr.some((cell) => String(cell).trim() !== '')) {
      parsedRows.push(rowArr);
    }
  }

  return parsedRows;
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
        relTargets.set(id, target.startsWith('xl/') ? target : `xl/${target.replace(/^\/+/, '')}`);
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

    const rows = parseWorksheetRows(sheetXml, sharedStrings);
    const rawHeaders = rows[0] ?? [];
    const maxCols = Math.max(
      rawHeaders.length,
      ...rows.slice(1, 15).map((r) => r.length),
      1,
    );
    const headers: string[] = [];
    for (let c = 0; c < maxCols; c++) {
      const h = String(rawHeaders[c] ?? '').trim();
      headers.push(h || `Column ${c + 1}`);
    }

    const sampleRows = rows.slice(1, 16).map((r) => {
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
    });
  }

  if (sheets.length === 0) {
    throw new Error('No readable worksheets were found in the uploaded .xlsx file.');
  }
  return sheets;
}
