export interface XlsxSheet {
  name: string;
  rows: (string | number)[][];
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(colIndex0: number): string {
  let n = colIndex0 + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function sanitizeSheetName(name: string, index: number): string {
  const cleaned = name.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31);
  return cleaned || `Sheet${index + 1}`;
}

function buildWorksheetXml(rows: (string | number)[][]): string {
  const maxCols = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const colWidths = new Array<number>(maxCols).fill(12);

  for (const row of rows) {
    for (let c = 0; c < row.length; c++) {
      const len = String(row[c] ?? '').length + 3;
      if (len > colWidths[c]) colWidths[c] = Math.min(len, 42);
    }
  }

  const colsXml =
    maxCols > 0
      ? `<cols>${colWidths
          .map(
            (w, idx) =>
              `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`,
          )
          .join('')}</cols>`
      : '';

  const rowsXml = rows
    .map((row, rIdx) => {
      const rNum = rIdx + 1;
      const cellsXml = row
        .map((val, cIdx) => {
          const ref = `${colLetter(cIdx)}${rNum}`;
          const styleAttr = rIdx === 0 ? ' s="1"' : '';
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}"${styleAttr}><v>${val}</v></c>`;
          }
          const text = escapeXml(String(val ?? ''));
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${text}</t></is></c>`;
        })
        .join('');
      return `<row r="${rNum}">${cellsXml}</row>`;
    })
    .join('');

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    colsXml +
    `<sheetData>${rowsXml}</sheetData>` +
    '</worksheet>'
  );
}

export function createZipBytes(files: { path: string; data: Uint8Array }[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.path);
    const crc = crc32(file.data);
    const size = file.data.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, file.data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + size;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of localParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(eocd, cursor);

  return out;
}

export function createZipBlob(
  files: { path: string; data: Uint8Array }[],
  mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
): Blob {
  const out = createZipBytes(files);
  return new Blob([out.buffer as ArrayBuffer], {
    type: mimeType,
  });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildWorkbookXlsxBytes(rawSheets: XlsxSheet[]): Uint8Array {
  const sheets = rawSheets.length > 0 ? rawSheets : [{ name: 'Sheet1', rows: [['No Data']] }];
  const encoder = new TextEncoder();

  const sheetFiles = sheets.map((sheet, idx) => ({
    name: sanitizeSheetName(sheet.name, idx),
    path: `xl/worksheets/sheet${idx + 1}.xml`,
    relTarget: `worksheets/sheet${idx + 1}.xml`,
    data: encoder.encode(buildWorksheetXml(sheet.rows)),
  }));

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    sheetFiles
      .map(
        (sf) =>
          `<Override PartName="/${sf.path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join('') +
    '</Types>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets>${sheetFiles
      .map(
        (sf, idx) =>
          `<sheet name="${escapeXml(sf.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`,
      )
      .join('')}</sheets></workbook>`;

  const workbookRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    sheetFiles
      .map(
        (sf, idx) =>
          `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="${sf.relTarget}"/>`,
      )
      .join('') +
    `<Relationship Id="rId${sheetFiles.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    '</Relationships>';

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="2">' +
    '<font><sz val="11"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="2">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '</cellXfs>' +
    '</styleSheet>';

  const zipFiles = [
    { path: '[Content_Types].xml', data: encoder.encode(contentTypesXml) },
    { path: '_rels/.rels', data: encoder.encode(rootRelsXml) },
    { path: 'xl/workbook.xml', data: encoder.encode(workbookXml) },
    { path: 'xl/_rels/workbook.xml.rels', data: encoder.encode(workbookRelsXml) },
    { path: 'xl/styles.xml', data: encoder.encode(stylesXml) },
    ...sheetFiles.map((sf) => ({ path: sf.path, data: sf.data })),
  ];

  return createZipBytes(zipFiles);
}

export function exportWorkbookToXlsx(filename: string, rawSheets: XlsxSheet[]): void {
  const bytes = buildWorkbookXlsxBytes(rawSheets);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlob(blob, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export interface StyledTimesheetExportData {
  sheetName: string;
  title: string;
  monthLabel: string;
  employeeId: string;
  employeeName: string;
  clientName: string;
  timePeriod: string;
  reportingManager: string;
  dates: { dayNum: string; weekday: string; value: string; isWeekend: boolean }[];
  presentDays: number;
  leaveDays: number;
  absentDays: number;
  payableDays: number;
}

export function buildStyledClientTimesheetXlsxBytes(
  data: StyledTimesheetExportData,
): Uint8Array {
  const encoder = new TextEncoder();
  const sheetName = sanitizeSheetName(data.sheetName || 'Timesheet', 0);
  // Columns: A=Emp ID, B=Emp Name, C=Client Name, D..=dates, then Present, Leave, Absent, Payable
  const totalCols = 3 + data.dates.length + 4;
  const lastCol = colLetter(totalCols - 1);

  const colWidths = [
    16, // Emp ID
    24, // Emp Name
    18, // Client Name
    ...data.dates.map(() => 5.5),
    12, // Present
    11, // Leave
    11, // Absent
    12, // Payable
  ];

  const colsXml = `<cols>${colWidths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('')}</cols>`;

  const cell = (r: number, c0: number, val: string | number, style: number): string => {
    const ref = `${colLetter(c0)}${r}`;
    if (typeof val === 'number' && Number.isFinite(val)) {
      return `<c r="${ref}" s="${style}"><v>${val}</v></c>`;
    }
    return `<c r="${ref}" t="inlineStr" s="${style}"><is><t>${escapeXml(String(val ?? ''))}</t></is></c>`;
  };

  const rowXml = (r: number, cells: string[], ht?: number): string =>
    `<row r="${r}"${ht ? ` ht="${ht}" customHeight="1"` : ''}>${cells.join('')}</row>`;

  const rows: string[] = [];

  // Row 1: Navy Title Banner merged A1..lastCol1
  const r1Cells = Array.from({ length: totalCols }, (_, c) =>
    cell(1, c, c === 0 ? data.title : '', 2),
  );
  rows.push(rowXml(1, r1Cells, 28));

  // Row 2: Time Period & Notations
  const r2Cells: string[] = [
    cell(2, 0, 'Employee Name:', 8),
    cell(2, 1, data.employeeName, 7),
    cell(2, 2, 'Employee ID:', 8),
    cell(2, 3, data.employeeId, 7),
    cell(2, 7, 'Notations:', 8),
    cell(2, 9, 'P - Present (8hrs)', 0),
    cell(2, 14, 'A - Leave / Absent', 0),
  ];
  rows.push(rowXml(2, r2Cells, 20));

  // Row 3: Client Name & Time Period
  const r3Cells: string[] = [
    cell(3, 0, 'Client Name:', 8),
    cell(3, 1, data.clientName, 7),
    cell(3, 2, 'Time Period:', 8),
    cell(3, 3, data.timePeriod, 7),
    cell(3, 9, 'H - Holiday', 0),
    cell(3, 14, 'W - Weekend', 0),
  ];
  rows.push(rowXml(3, r3Cells, 20));

  // Row 4: Reporting Manager & Summary
  const r4Cells: string[] = [
    cell(4, 0, 'Reporting Manager:', 8),
    cell(4, 1, data.reportingManager, 7),
    cell(4, 2, 'Payable Days:', 8),
    cell(4, 3, data.payableDays, 6),
  ];
  rows.push(rowXml(4, r4Cells, 20));

  // Row 5: Green Month Banner merged A5..lastCol5
  const r5Cells = Array.from({ length: totalCols }, (_, c) =>
    cell(5, c, c === 0 ? data.monthLabel : '', 3),
  );
  rows.push(rowXml(5, r5Cells, 22));

  // Row 6: Navy Table Header
  const r6Headers = [
    'Employee ID',
    'Employee Name',
    'Client Name',
    ...data.dates.map((d) => d.dayNum),
    'Present',
    'Leave',
    'Absent',
    'Payable',
  ];
  rows.push(rowXml(6, r6Headers.map((h, c) => cell(6, c, h, 4)), 22));

  // Row 7: Grey Weekday Subheader
  const r7Values = [
    '',
    '',
    '',
    ...data.dates.map((d) => d.weekday),
    'Days',
    'Days',
    'Days',
    'Days',
  ];
  rows.push(rowXml(7, r7Values.map((v, c) => cell(7, c, v, 5)), 18));

  // Row 8: Employee Monthly Data Row
  const r8Cells: string[] = [
    cell(8, 0, data.employeeId, 6),
    cell(8, 1, data.employeeName, 7),
    cell(8, 2, data.clientName, 6),
    ...data.dates.map((d, idx) =>
      cell(8, 3 + idx, d.value || (d.isWeekend ? 'W' : ''), d.isWeekend && !d.value ? 5 : 6),
    ),
    cell(8, 3 + data.dates.length, data.presentDays, 6),
    cell(8, 3 + data.dates.length + 1, data.leaveDays, 6),
    cell(8, 3 + data.dates.length + 2, data.absentDays, 6),
    cell(8, 3 + data.dates.length + 3, data.payableDays, 6),
  ];
  rows.push(rowXml(8, r8Cells, 22));

  // Row 9: Navy/Grey Totals Footer Row
  const r9Cells: string[] = [
    cell(9, 0, 'Total Summary', 4),
    cell(9, 1, '', 4),
    cell(9, 2, '', 4),
    ...data.dates.map((_, idx) => cell(9, 3 + idx, '', 5)),
    cell(9, 3 + data.dates.length, data.presentDays, 5),
    cell(9, 3 + data.dates.length + 1, data.leaveDays, 5),
    cell(9, 3 + data.dates.length + 2, data.absentDays, 5),
    cell(9, 3 + data.dates.length + 3, data.payableDays, 5),
  ];
  rows.push(rowXml(9, r9Cells, 20));

  const merges = [
    `A1:${lastCol}1`,
    `D2:F2`,
    `D3:F3`,
    `A5:${lastCol}5`,
    `A9:C9`,
  ];

  const worksheetXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    colsXml +
    `<sheetData>${rows.join('')}</sheetData>` +
    `<mergeCells count="${merges.length}">${merges
      .map((m) => `<mergeCell ref="${m}"/>`)
      .join('')}</mergeCells>` +
    '</worksheet>';

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="5">' +
    '<font><sz val="10"/><name val="Calibri"/></font>' + // 0: normal
    '<font><b/><sz val="10"/><name val="Calibri"/></font>' + // 1: bold
    '<font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' + // 2: white title
    '<font><b/><i/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' + // 3: white italic
    '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' + // 4: white header
    '</fonts>' +
    '<fills count="5">' +
    '<fill><patternFill patternType="none"/></fill>' + // 0
    '<fill><patternFill patternType="gray125"/></fill>' + // 1
    '<fill><patternFill patternType="solid"><fgColor rgb="FF0B2575"/></patternFill></fill>' + // 2: navy
    '<fill><patternFill patternType="solid"><fgColor rgb="FF009944"/></patternFill></fill>' + // 3: green
    '<fill><patternFill patternType="solid"><fgColor rgb="FFD9D9D9"/></patternFill></fill>' + // 4: grey
    '</fills>' +
    '<borders count="2">' +
    '<border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border>' +
    '</borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="9">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' + // 0: plain
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' + // 1: bold plain
    '<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' + // 2: navy title
    '<xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' + // 3: green month
    '<xf numFmtId="0" fontId="4" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' + // 4: navy header
    '<xf numFmtId="0" fontId="1" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' + // 5: grey subheader
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' + // 6: centered bordered
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' + // 7: left bordered
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' + // 8: bold left
    '</cellXfs>' +
    '</styleSheet>';

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '</Types>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`;

  const workbookRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '</Relationships>';

  return createZipBytes([
    { path: '[Content_Types].xml', data: encoder.encode(contentTypesXml) },
    { path: '_rels/.rels', data: encoder.encode(rootRelsXml) },
    { path: 'xl/workbook.xml', data: encoder.encode(workbookXml) },
    { path: 'xl/_rels/workbook.xml.rels', data: encoder.encode(workbookRelsXml) },
    { path: 'xl/styles.xml', data: encoder.encode(stylesXml) },
    { path: 'xl/worksheets/sheet1.xml', data: encoder.encode(worksheetXml) },
  ]);
}
