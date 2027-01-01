import JSZip from 'jszip';

// Read the bundled onboarding workbook's saved values without executing formulas.
function address(ref: string) {
  const [, letters, row] = /^([A-Z]+)(\d+)$/.exec(ref)!;
  const column = [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
  return [Number(row) - 1, column - 1];
}

interface Cell {
  text: string;
  bold: boolean;
  rows: number;
  cols: number;
}

function readSheet(name: string, xml: Document, strings: string[], bold: boolean[]) {
  const values = new Map<string, { text: string; bold: boolean }>();
  const merges = Array.from(xml.querySelectorAll('mergeCell'), (node) =>
    node.getAttribute('ref')!.split(':').map(address));
  let lastRow = 0;
  let lastCol = 0;
  for (const value of Array.from(xml.querySelectorAll('c > v'))) {
    const cell = value.parentElement!;
    const [r, c] = address(cell.getAttribute('r')!);
    const raw = value.textContent || '';
    const text = cell.getAttribute('t') === 's' ? strings[Number(raw)] : raw;
    values.set(`${r},${c}`, { text, bold: bold[Number(cell.getAttribute('s'))] });
    lastRow = Math.max(lastRow, r);
    lastCol = Math.max(lastCol, c);
  }
  for (const [, [r, c]] of merges) {
    lastRow = Math.max(lastRow, r);
    lastCol = Math.max(lastCol, c);
  }
  const widths = Array<number>(lastCol + 1).fill(82);
  for (const col of Array.from(xml.querySelectorAll('cols > col'))) {
    const width = Math.max(16, Math.round(Number(col.getAttribute('width')) * 8));
    widths.fill(width, Number(col.getAttribute('min')) - 1, Number(col.getAttribute('max')));
  }
  const heights = Array<number>(lastRow + 1).fill(24);
  for (const row of Array.from(xml.querySelectorAll('row[ht]'))) {
    const i = Number(row.getAttribute('r')) - 1;
    if (i <= lastRow) heights[i] = Number(row.getAttribute('ht')) * 4 / 3;
  }
  const rows = heights.map((height, r) => ({
    height,
    cells: widths.map((_, c): Cell | null => ({
      text: '', bold: false, rows: 1, cols: 1, ...values.get(`${r},${c}`),
    })),
  }));
  for (const [[top, left], [bottom, right]] of merges) {
    const first = rows[top].cells[left]!;
    first.rows = bottom - top + 1;
    first.cols = right - left + 1;
    for (let r = top; r <= bottom; r++) {
      for (let c = left; c <= right; c++) {
        if (r !== top || c !== left) rows[r].cells[c] = null;
      }
    }
  }
  return { name, rows, widths, width: widths.reduce((sum, w) => sum + w, 0) };
}

export async function readWorkbook(data: ArrayBuffer) {
  const zip = await JSZip.loadAsync(data);
  const read = async (path: string) => {
    const source = await zip.file('xl/' + path)!.async('string');
    return new DOMParser().parseFromString(source, 'application/xml');
  };
  const [book, links, shared, styles] = await Promise.all([
    read('workbook.xml'), read('_rels/workbook.xml.rels'), read('sharedStrings.xml'), read('styles.xml'),
  ]);
  const strings = Array.from(shared.querySelectorAll('si'), (s) => s.textContent || '');
  const fonts = styles.querySelectorAll('fonts > font');
  const bold = Array.from(styles.querySelectorAll('cellXfs > xf'), (xf) =>
    Boolean(fonts[Number(xf.getAttribute('fontId'))]?.querySelector('b')));
  return Promise.all(Array.from(book.querySelectorAll('sheet'), async (sheet) => {
    const link = links.querySelector(`Relationship[Id="${sheet.getAttribute('r:id')}"]`)!;
    return readSheet(sheet.getAttribute('name')!, await read(link.getAttribute('Target')!), strings, bold);
  }));
}

export type Workbook = Awaited<ReturnType<typeof readWorkbook>>;
