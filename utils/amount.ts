/** Round to a number of decimals, clearing the noise that adding and
 *  subtracting leaves behind (0.1 + 0.2 = 0.30000000000000004). */
export function roundTo(n: number, digits: number): number {
  if (!Number.isFinite(n)) return n;
  // The nudge makes 1.005 round up, though it is stored just below.
  const r = Number((n + Math.sign(n) * 1e-9).toFixed(digits));
  return r === 0 ? 0 : r; // never -0
}

/** Left-to-right calculator behind the numpad sheet. The first number may
 *  be negative (an overdrawn account); a trailing operator is ignored;
 *  "50%" is 0.5. NaN for empty or malformed input. */
export function evalExpr(raw: string): number {
  let s = raw;
  const negative = s.startsWith('-');
  if (negative) s = s.slice(1);
  if (/[+\-*/]$/.test(s)) s = s.slice(0, -1);
  if (!s) return NaN;
  const tokens = s.match(/(\d+\.?\d*%?|[+\-*/])/g);
  if (!tokens) return NaN;
  let acc = parseNumber(tokens[0]);
  if (negative) acc = -acc;
  for (let i = 1; i + 1 < tokens.length; i += 2) {
    const op = tokens[i];
    const next = parseNumber(tokens[i + 1]);
    if (!Number.isFinite(next)) return NaN;
    if (op === '+') acc += next;
    else if (op === '-') acc -= next;
    else if (op === '*') acc *= next;
    else if (op === '/') {
      if (next === 0) return NaN;
      acc /= next;
    }
  }
  return acc;
}

function parseNumber(tok: string): number {
  if (tok.endsWith('%')) {
    const n = parseFloat(tok.slice(0, -1));
    return Number.isFinite(n) ? n / 100 : NaN;
  }
  return parseFloat(tok);
}
