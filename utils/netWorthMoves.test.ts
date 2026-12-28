import { monthsApart, netWorthMoves } from './netWorthMoves';

let failed = 0;
function eq(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { failed++; console.error(`✗ ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
}
const a = (id: string, before: number, after: number) => ({ id, before, after });

eq('largest first, unchanged left out, nothing unexplained',
  netWorthMoves([a('cash', 189, 180), a('loan', -8240, -8240), a('bank', 3457, 4820), a('card', 26, -642)], 686),
  { accounts: [{ id: 'bank', diff: 1363 }, { id: 'card', diff: -668 }, { id: 'cash', diff: -9 }], other: 0 });
eq('an account opened with a balance is unexplained', netWorthMoves([a('bank', 100, 150), a('new', 5000, 5000)], 5050),
  { accounts: [{ id: 'bank', diff: 50 }], other: 5000 });
eq('float noise is not a change', netWorthMoves([a('bank', 0.1 + 0.2, 0.3)], 0), { accounts: [], other: 0 });
eq('no accounts left', netWorthMoves([], -40), { accounts: [], other: -40 });

eq('over a new year', monthsApart('2026-11', '2027-02'), 3);
eq('same month', monthsApart('2026-11', '2026-11'), 0);

if (failed) process.exit(1);
console.log('netWorthMoves: all passed');
