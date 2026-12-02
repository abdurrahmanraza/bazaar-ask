export interface DerivedFacts {
  rowCount: number;
  rowsPreview: Record<string, unknown>[];
  columnTotals: Record<string, number>;
  allowedNumbers: number[];
}

/**
 * Format INR in Indian lakh / crore notation for readable prompts & UI.
 */
export function formatInrIndian(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1e7) {
    return `${sign}₹${(abs / 1e7).toFixed(2)} crore`;
  }
  if (abs >= 1e5) {
    return `${sign}₹${(abs / 1e5).toFixed(2)} lakh`;
  }
  return `${sign}₹${abs.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

/**
 * Extract numeric tokens from plain text (including lakh, crore, k, %, commas).
 * Returns normalized numbers AND raw numbers so both forms can be checked.
 */
export function extractNumbersFromText(text: string): { raw: string; value: number }[] {
  const results: { raw: string; value: number }[] = [];
  // Match numbers like 12,50,000.50 or -23.3% or 52.62 lakh or 1.5 crore or 10k
  const regex =
    /(?<![A-Za-z0-9_])(-?\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|-?\d+(?:\.\d+)?)\s*(lakh|lakhs|lac|lacs|crore|crores|cr|thousand|million|k|%)?/gi;

  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const numStr = match[1].replace(/,/g, '');
    const base = Number(numStr);
    if (!Number.isFinite(base)) continue;

    const unit = (match[2] || '').toLowerCase();
    let scaled = base;
    if (unit === 'lakh' || unit === 'lakhs' || unit === 'lac' || unit === 'lacs') {
      scaled = base * 1e5;
    } else if (unit === 'crore' || unit === 'crores' || unit === 'cr') {
      scaled = base * 1e7;
    } else if (unit === 'million') {
      scaled = base * 1e6;
    } else if (unit === 'k' || unit === 'thousand') {
      scaled = base * 1e3;
    }

    results.push({ raw: match[0].trim(), value: scaled });
  }
  return results;
}

/**
 * Build deterministic facts and allowedNumbers from SQL result rows + user question.
 */
export function buildResultFacts(
  rows: Record<string, unknown>[],
  question: string,
  extraFactsNumbers: number[] = []
): DerivedFacts {
  const allowed = new Set<number>();
  const columnTotals: Record<string, number> = {};

  // Allow numbers explicitly mentioned in the user's question (e.g. "Top 5", "6 months", "2026")
  for (const item of extractNumbersFromText(question)) {
    allowed.add(item.value);
  }
  // Allow row count
  allowed.add(rows.length);

  for (const n of extraFactsNumbers) {
    if (Number.isFinite(n)) allowed.add(n);
  }

  for (const row of rows) {
    for (const [col, val] of Object.entries(row)) {
      if (val === null || val === undefined) continue;

      if (typeof val === 'number' && Number.isFinite(val)) {
        allowed.add(val);
        columnTotals[col] = (columnTotals[col] || 0) + val;
      } else if (typeof val === 'string' && val.trim() !== '') {
        const num = Number(val);
        if (Number.isFinite(num)) {
          allowed.add(num);
          columnTotals[col] = (columnTotals[col] || 0) + num;
        } else {
          // If it's a date string like 2026-11-30, allow year/day numbers inside it
          for (const item of extractNumbersFromText(val)) {
            allowed.add(item.value);
          }
        }
      } else if (val instanceof Date) {
        allowed.add(val.getUTCFullYear());
        allowed.add(val.getUTCMonth() + 1);
        allowed.add(val.getUTCDate());
        allowed.add(val.getUTCHours());
        allowed.add(val.getUTCMinutes());
        allowed.add(val.getUTCSeconds());
        allowed.add(val.getUTCMilliseconds());
        allowed.add(val.getFullYear());
        allowed.add(val.getMonth() + 1);
        allowed.add(val.getDate());
      }
    }
  }

  // Add column totals & pairwise % changes for first/last or top/second rows
  for (const total of Object.values(columnTotals)) {
    allowed.add(Number(total.toFixed(2)));
  }

  if (rows.length >= 2) {
    for (const col of Object.keys(columnTotals)) {
      const first = Number(rows[0]?.[col]);
      const second = Number(rows[1]?.[col]);
      const last = Number(rows[rows.length - 1]?.[col]);
      if (Number.isFinite(first) && Number.isFinite(second) && second !== 0) {
        allowed.add(Number((((first - second) / Math.abs(second)) * 100).toFixed(2)));
      }
      if (Number.isFinite(first) && Number.isFinite(last) && first !== 0) {
        allowed.add(Number((((last - first) / Math.abs(first)) * 100).toFixed(2)));
      }
    }
  }

  return {
    rowCount: rows.length,
    rowsPreview: rows.slice(0, 20),
    columnTotals: Object.fromEntries(
      Object.entries(columnTotals).map(([k, v]) => [k, Number(v.toFixed(2))])
    ),
    allowedNumbers: Array.from(allowed),
  };
}

export interface NumberCheckResult {
  ok: boolean;
  ungrounded: { raw: string; value: number }[];
}

/**
 * Verify every number in the AI's narrative exists in allowedNumbers
 * within a ~2% relative tolerance (or +-0.05 absolute for small decimals).
 */
export function verifyNarrativeNumbers(
  narrative: string,
  allowedNumbers: number[]
): NumberCheckResult {
  const found = extractNumbersFromText(narrative);
  const ungrounded: { raw: string; value: number }[] = [];

  for (const item of found) {
    const matched = allowedNumbers.some((allowed) => {
      const diff = Math.abs(item.value - allowed);
      if (diff <= 0.05) return true;
      const denom = Math.max(Math.abs(allowed), 1);
      return diff / denom <= 0.02;
    });
    if (!matched) {
      ungrounded.push(item);
    }
  }

  return {
    ok: ungrounded.length === 0,
    ungrounded,
  };
}
