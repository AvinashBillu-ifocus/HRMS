function colLettersToIndex(letters: string): number {
  let idx = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    idx = idx * 26 + (upper.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

function parseCellRef(ref: string): { r: number; c: number } | null {
  const m = ref.trim().toUpperCase().match(/^([A-Z]+)(\d+)$/);
  if (!m) return null;
  return { r: Number(m[2]) - 1, c: colLettersToIndex(m[1]) };
}

function toColLetters(idx: number): string {
  let n = idx + 1;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/**
 * Evaluates simple Excel SUM(...) formulas against a 2D grid.
 * Returns null if the formula is not a supported SUM expression.
 */
export function evaluateExcelSumFormula(
  formula: string,
  grid: (string | number)[][],
  formulas: Record<string, string>,
  visited = new Set<string>(),
): number | null {
  const match = formula.trim().match(/^SUM\(([^)]+)\)$/i);
  if (!match) return null;

  const args = match[1].split(',').map((s) => s.trim());
  let total = 0;

  const addCell = (r: number, c: number) => {
    const ref = `${toColLetters(c)}${r + 1}`;
    const nested = formulas[ref];
    if (nested && !visited.has(ref)) {
      const nextVisited = new Set(visited);
      nextVisited.add(ref);
      const val = evaluateExcelSumFormula(nested, grid, formulas, nextVisited);
      if (val !== null) {
        total += val;
        return;
      }
    }
    const raw = grid[r]?.[c];
    const num = Number(raw);
    if (raw !== '' && raw !== undefined && !Number.isNaN(num)) {
      total += num;
    }
  };

  for (const arg of args) {
    if (arg.includes(':')) {
      const [startStr, endStr] = arg.split(':');
      const s = parseCellRef(startStr);
      const e = parseCellRef(endStr);
      if (!s || !e) continue;
      for (let r = Math.min(s.r, e.r); r <= Math.max(s.r, e.r); r++) {
        for (let c = Math.min(s.c, e.c); c <= Math.max(s.c, e.c); c++) {
          addCell(r, c);
        }
      }
    } else {
      const pt = parseCellRef(arg);
      if (pt) addCell(pt.r, pt.c);
    }
  }

  return total;
}
