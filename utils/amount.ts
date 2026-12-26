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

/** The add screen's calculator: × and ÷ before + and −. NaN when it is not
 *  a finite number. */
export function evalAmount(raw: string): number {
  // Allow only digits, dot, and the four operators. Anything else
  // returns NaN so submit() bails. Tiny shunting-yard parser to
  // honor precedence without using eval / Function.
  if (!/^[0-9.+\-*/]+$/.test(raw)) return NaN;
  const tokens: Array<number | string> = [];
  let buf = '';
  for (const ch of raw) {
    if ('+-*/'.includes(ch)) {
      if (buf) { tokens.push(parseFloat(buf)); buf = ''; }
      tokens.push(ch);
    } else buf += ch;
  }
  if (buf) tokens.push(parseFloat(buf));
  // Strip a trailing operator if the user submitted mid-expression.
  if (typeof tokens[tokens.length - 1] === 'string') tokens.pop();
  if (tokens.length === 0) return NaN;
  // Two passes: * /, then + -.
  const pass = (ops: string[]): boolean => {
    for (let i = 1; i < tokens.length - 1; i += 2) {
      const op = tokens[i] as string;
      if (!ops.includes(op)) continue;
      const a = tokens[i - 1] as number;
      const b = tokens[i + 1] as number;
      const r = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : a / b;
      tokens.splice(i - 1, 3, r);
      return true;
    }
    return false;
  };
  while (pass(['*', '/'])) { /* keep folding */ }
  while (pass(['+', '-'])) { /* keep folding */ }
  const result = tokens[0];
  // 5/0 on the way to typing 5/0.5 is not an amount.
  return typeof result === 'number' && Number.isFinite(result) ? result : NaN;
}

/** Cut to a number of decimals, never up. */
function floorTo(n: number, decimals: number): number {
  const f = 10 ** decimals;
  // Rounded first: 0.29 * 100 is 28.999999999999996.
  return Math.floor(roundTo(n * f, 6)) / f;
}

/** How a summary card shows an amount, so that large ones stay readable:
 *  below 100 with decimals, from 100 without, from 10 000 in thousands
 *  (63.6k), from 100 000 in whole thousands (634k, 1234k). `down` is for
 *  money one can still spend: it must not promise more than there is. */
export function compactAmount(
  amount: number,
  decimals: number,
  down = false,
): { value: number; digits: number; thousands: boolean } {
  const to = down ? floorTo : roundTo;
  const abs = Math.abs(amount);
  // Rounded before choosing: 99.996 is 100 and 9 999.7 is 10k.
  const exact = to(abs, decimals);
  if (exact < 100) return { value: exact, digits: decimals, thousands: false };
  const whole = to(abs, 0);
  if (whole < 10_000) return { value: whole, digits: 0, thousands: false };
  const tenths = to(abs / 1000, 1);
  if (tenths < 100) return { value: tenths, digits: Number.isInteger(tenths) ? 0 : 1, thousands: true };
  return { value: to(abs / 1000, 0), digits: 0, thousands: true };
}

/** The phone's formatter writes "KZT 240" where it has no sign for the
 *  currency in that language. Put Flow's own sign there: "₸240", "240 ₸". */
export function signForCode(formatted: string, code: string, symbol: string): string {
  if (symbol === code || !formatted.includes(code)) return formatted;
  if (!formatted.startsWith(code)) return formatted.replace(code, () => symbol);
  // In front, a sign sits against the digits and letters (SR) keep a gap.
  const gap = /[A-Za-z\u0400-\u04FF\u0600-\u06FF]$/.test(symbol) ? '\u00A0' : '';
  return symbol + gap + formatted.slice(code.length).trimStart();
}
