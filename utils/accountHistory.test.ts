import { accountMonths, dailyBalances, thinned, windowStart } from './accountHistory';

let failed = 0;
function eq(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { failed++; console.error(`✗ ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
}
const ymd = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const at = (m: number, d: number, h = 12) => new Date(2026, m - 1, d, h).getTime();
const tx = (date: number, o: object) => ({ type: 'expense' as const, amount: 0, toAmount: null, accountId: 'a', toAccountId: null, category: null, applied: 1, date, ...o });
const today = new Date(2026, 11, 3, 9);

eq('30 days', ymd(windowStart(1, today, null)), '2026-11-3');
eq('whole months', ymd(windowStart(6, today, null)), '2026-7-1');
eq('all: the month of the first entry', ymd(windowStart(96, today, at(3, 20))), '2026-3-1');
eq('all without entries', ymd(windowStart(96, today, null)), '2026-12-1');

// Newest first, as the database gives them.
const rows = [
  tx(at(12, 2), { type: 'income', amount: 10, category: 'adjustment' }),
  tx(at(12, 1, 23), { amount: 40 }),
  tx(at(11, 30, 23), { type: 'transfer', amount: 5, toAmount: 50, accountId: 'b', toAccountId: 'a' }),
  tx(at(11, 30, 1), { type: 'income', amount: 100 }),
];
// 0 → 150 on 30 Nov → 110 on 1 Dec → 120 on 2 Dec
eq('day by day, late entries on their own day',
  dailyBalances(120, rows, 'a', new Date(2026, 10, 30), today).map((p) => [ymd(new Date(p.date)), p.balance]),
  [['2026-11-29', 0], ['2026-11-30', 150], ['2026-12-1', 110], ['2026-12-2', 120], ['2026-12-3', 120]]);
eq('months: change, end balance, corrections apart',
  accountMonths(120, rows, 'a', new Date(2026, 10, 1), today).map((m) => [m.monthKey, m.balance, m.change, m.flow, m.corrected]),
  [['2026-12', 120, -30, { income: 0, expense: 40, in: 0, out: 0 }, 10],
   ['2026-11', 150, 150, { income: 100, expense: 0, in: 50, out: 0 }, 0]]);

const spike = Array.from({ length: 1000 }, (_, i) => ({ date: i, balance: i === 501 ? 99 : i === 733 ? -99 : 0 }));
const few = thinned(spike, 200);
eq('thinned keeps peaks and ends',
  [few.length <= 204, few[0].date, few[few.length - 1].date, few.some((p) => p.balance === 99), few.some((p) => p.balance === -99)],
  [true, 0, 999, true, true]);

if (failed) process.exit(1);
console.log('accountHistory: all passed');
