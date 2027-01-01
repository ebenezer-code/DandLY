/**
 * CSV parsing and numeric-column extraction for encrypted analytics.
 * Numbers are converted to exact fixed-point integers (value × 10^decimals) because
 * Paillier works on integers; using strings avoids floating-point rounding errors.
 */

/** Caps how many numeric cells get Paillier-encrypted per CSV (each takes about 30 ms; see docs/benchmark-results.md). */
export const MAX_ENCRYPTED_CELLS = 500;
const MAX_DECIMALS = 6;

/** Parses CSV text into rows of cells. Handles quoted fields, "" escapes and CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const NUMBER_PATTERN = /^[+-]?\d+(\.\d+)?$/;

/** Returns the number as a normalized string ("1,234.50" → "1234.50"), or null. */
function normalizeNumber(raw: string): string | null {
  const cleaned = raw.trim().replace(/,/g, "");
  return NUMBER_PATTERN.test(cleaned) ? cleaned : null;
}

function decimalsOf(value: string): number {
  const dot = value.indexOf(".");
  return dot === -1 ? 0 : value.length - dot - 1;
}

/** "12.5" with 2 decimals → 1250n. Truncates beyond `decimals`. */
export function toFixedPoint(value: string, decimals: number): bigint {
  const negative = value.startsWith("-");
  const unsigned = value.replace(/^[+-]/, "");
  const [whole, fraction = ""] = unsigned.split(".");
  const digits = whole + fraction.padEnd(decimals, "0").slice(0, decimals);
  const result = BigInt(digits);
  return negative ? -result : result;
}

/** 1250n with 2 decimals → "12.50". */
export function fromFixedPoint(value: bigint, decimals: number): string {
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = decimals > 0 ? "." + digits.slice(digits.length - decimals) : "";
  return (negative ? "-" : "") + whole + fraction;
}

export type NumericColumn = {
  index: number;
  name: string;
  decimals: number;
  values: bigint[]; // fixed-point integers
};

/**
 * Finds columns where every non-empty cell is a number, and converts them to
 * fixed-point integers. Stops adding rows once MAX_ENCRYPTED_CELLS would be exceeded.
 */
export function extractNumericColumns(text: string): { columns: NumericColumn[]; rowsUsed: number; totalRows: number } {
  const [header, ...rows] = parseCsv(text);
  if (!header || rows.length === 0) return { columns: [], rowsUsed: 0, totalRows: 0 };

  const numericIndexes = header
    .map((_, index) => index)
    .filter((index) => {
      const cells = rows.map((row) => (row[index] ?? "").trim()).filter((cell) => cell !== "");
      return cells.length > 0 && cells.every((cell) => normalizeNumber(cell) !== null);
    });
  if (numericIndexes.length === 0) return { columns: [], rowsUsed: 0, totalRows: rows.length };

  // Take whole rows until the cell budget runs out.
  let cellCount = 0;
  let rowsUsed = 0;
  for (const row of rows) {
    const cellsInRow = numericIndexes.filter((index) => (row[index] ?? "").trim() !== "").length;
    if (cellCount + cellsInRow > MAX_ENCRYPTED_CELLS) break;
    cellCount += cellsInRow;
    rowsUsed++;
  }
  const usedRows = rows.slice(0, rowsUsed);

  const columns = numericIndexes.map((index) => {
    const raw = usedRows
      .map((row) => normalizeNumber(row[index] ?? ""))
      .filter((value): value is string => value !== null);
    const decimals = Math.min(MAX_DECIMALS, Math.max(0, ...raw.map(decimalsOf)));
    return {
      index,
      name: header[index].trim() || `Column ${index + 1}`,
      decimals,
      values: raw.map((value) => toFixedPoint(value, decimals)),
    };
  });

  return { columns: columns.filter((c) => c.values.length > 0), rowsUsed, totalRows: rows.length };
}
