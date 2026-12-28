// Sums behind the Cash flow page: what was kept, and what changed from one
// month to the next. No database here, so it can be tested on its own.

export interface FlowMonth { monthKey: string; income: number; spending: number }

export interface FlowTotals {
  income: number;
  spending: number;
  saved: number;
  /** Saved as a part of income; null without income. */
  share: number | null;
  /** Per month with any entry, the same average the Accounts card shows. */
  perMonth: number;
}

export function flowTotals(months: FlowMonth[]): FlowTotals {
  const income = months.reduce((s, m) => s + m.income, 0);
  const spending = months.reduce((s, m) => s + m.spending, 0);
  const active = months.filter((m) => m.income > 0 || m.spending > 0).length;
  const saved = income - spending;
  return { income, spending, saved, share: income > 0 ? saved / income : null, perMonth: active ? saved / active : 0 };
}

/** "All" reaches back further than the entries do: start at the first one. */
export function fromFirstEntry<T extends FlowMonth>(months: T[]): T[] {
  const i = months.findIndex((m) => m.income > 0 || m.spending > 0);
  return i < 0 ? [] : months.slice(i);
}

export interface Compared {
  /** Start inclusive, end exclusive, epoch ms. */
  now: [number, number];
  before: [number, number];
  /** Last day compared in both months; null when both are whole. */
  days: number | null;
}

/** A month against the one before it. The month still running is compared
 *  with the same days only, or it would look cheap until its last day. */
export function comparedRanges(monthKey: string, today: Date): Compared {
  const [y, m] = monthKey.split('-').map(Number);
  const at = (mo: number, d: number) => new Date(y, mo, d).getTime();
  const start = at(m - 1, 1);
  const end = at(m, 1);
  const beforeStart = at(m - 2, 1);
  const running = today.getTime() >= start && today.getTime() < end;
  const day = today.getDate();
  if (!running || day === new Date(y, m, 0).getDate()) {
    return { now: [start, end], before: [beforeStart, start], days: null };
  }
  return { now: [start, at(m - 1, day + 1)], before: [beforeStart, Math.min(at(m - 2, day + 1), start)], days: day };
}

export interface CategoryChange { id: string; now: number; diff: number }

/** The categories that moved most, whichever way. */
export function categoryChanges(now: Map<string, number>, before: Map<string, number>, limit = 4): CategoryChange[] {
  return [...new Set([...now.keys(), ...before.keys()])]
    .map((id) => ({ id, now: now.get(id) ?? 0, diff: (now.get(id) ?? 0) - (before.get(id) ?? 0) }))
    .filter((c) => Math.abs(c.diff) >= 0.005)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    .slice(0, limit);
}
