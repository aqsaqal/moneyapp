// An account's balance day by day, walked back from today's balance.
// No database here, so it can be tested on its own.

import { accountFlow, transferSide, type AccountFlow, type AccountTx } from './transfers';

export interface BalancePoint {
  /** End of the day, epoch ms. */
  date: number;
  balance: number;
}

/** What an entry did to the account's balance. */
export function balanceEffect(tx: AccountTx, accountId: string): number {
  const side = transferSide(tx, accountId);
  if (side) return side === 'out' ? -tx.amount : tx.toAmount ?? tx.amount;
  if (tx.accountId !== accountId || tx.type === 'transfer') return 0;
  return tx.type === 'income' ? tx.amount : -tx.amount;
}

const endOfDay = (y: number, m: number, d: number) => new Date(y, m, d, 23, 59, 59, 999);

/** First day of the window: whole months, except 1 = the last 30 days and
 *  96 = since the first entry. */
export function windowStart(period: number, today: Date, firstEntry: number | null): Date {
  const y = today.getFullYear();
  const m = today.getMonth();
  if (period === 1) return new Date(y, m, today.getDate() - 30);
  if (period < 96) return new Date(y, m - period + 1, 1);
  const first = firstEntry == null ? today : new Date(Math.min(firstEntry, today.getTime()));
  return new Date(first.getFullYear(), first.getMonth(), 1);
}

/** One point per day up to today, oldest first. It begins with the day before
 *  `start`, so the first and last differ by what happened in the window.
 *  `txns` newest first; the last point is always `balance`. */
export function dailyBalances(balance: number, txns: AccountTx[], accountId: string, start: Date, today: Date): BalancePoint[] {
  const out: BalancePoint[] = [];
  let bal = balance;
  let i = 0;
  let day = endOfDay(today.getFullYear(), today.getMonth(), today.getDate());
  out.push({ date: day.getTime(), balance });
  while (day.getTime() >= start.getTime()) {
    day = endOfDay(day.getFullYear(), day.getMonth(), day.getDate() - 1);
    while (i < txns.length && txns[i].date > day.getTime()) bal -= balanceEffect(txns[i++], accountId);
    out.push({ date: day.getTime(), balance: bal });
  }
  return out.reverse();
}

/** Fewer points for drawing. Keeps the lowest and highest of every stretch,
 *  so no peak goes missing. */
export function thinned(points: BalancePoint[], max: number): BalancePoint[] {
  if (points.length <= max) return points;
  const size = Math.ceil((2 * points.length) / max);
  const keep = new Set<BalancePoint>([points[0], points[points.length - 1]]);
  for (let i = 0; i < points.length; i += size) {
    const part = points.slice(i, i + size);
    keep.add(part.reduce((a, b) => (b.balance < a.balance ? b : a)));
    keep.add(part.reduce((a, b) => (b.balance > a.balance ? b : a)));
  }
  return points.filter((p) => keep.has(p));
}

export interface AccountMonth {
  monthKey: string;
  /** At the end of the month, or now. */
  balance: number;
  change: number;
  flow: AccountFlow;
  /** Balance corrections: in the change, but neither income nor expense. */
  corrected: number;
}

/** The calendar months that lie whole in the window, newest first. */
export function accountMonths(balance: number, txns: AccountTx[], accountId: string, start: Date, today: Date): AccountMonth[] {
  const byMonth = new Map<string, AccountTx[]>();
  const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const now = keyOf(today);
  for (const tx of txns) {
    // An entry dated ahead that already counts belongs to the running month.
    const k = keyOf(new Date(tx.date));
    const key = k > now ? now : k;
    byMonth.set(key, [...(byMonth.get(key) ?? []), tx]);
  }
  const out: AccountMonth[] = [];
  let bal = balance;
  for (let m = new Date(today.getFullYear(), today.getMonth(), 1); m >= start; m = new Date(m.getFullYear(), m.getMonth() - 1, 1)) {
    const rows = byMonth.get(keyOf(m)) ?? [];
    const change = rows.reduce((s, tx) => s + balanceEffect(tx, accountId), 0);
    const flow = accountFlow(rows, accountId);
    const corrected = Math.round((change - (flow.income - flow.expense + flow.in - flow.out)) * 100) / 100 || 0;
    out.push({ monthKey: keyOf(m), balance: bal, change, flow, corrected });
    bal -= change;
  }
  return out;
}
