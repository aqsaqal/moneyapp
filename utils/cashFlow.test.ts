import { categoryChanges, comparedRanges, flowTotals, fromFirstEntry } from './cashFlow';

let failed = 0;
function eq(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { failed++; console.error(`✗ ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
}
const m = (monthKey: string, income: number, spending: number) => ({ monthKey, income, spending });
const d = (ms: number) => { const x = new Date(ms); return `${x.getFullYear()}-${x.getMonth() + 1}-${x.getDate()}`; };
const r = (key: string, today: Date) => { const c = comparedRanges(key, today); return [...c.now.map(d), ...c.before.map(d), c.days]; };

eq('empty months do not lower the average', flowTotals([m('2026-10', 0, 0), m('2026-11', 1000, 600), m('2026-12', 1000, 800)]),
  { income: 2000, spending: 1400, saved: 600, share: 0.3, perMonth: 300 });
eq('spending more than earned', flowTotals([m('2026-12', 100, 150)]), { income: 100, spending: 150, saved: -50, share: -0.5, perMonth: -50 });
eq('no income, no share', flowTotals([m('2026-12', 0, 50)]).share, null);
eq('nothing at all', flowTotals([]), { income: 0, spending: 0, saved: 0, share: null, perMonth: 0 });

eq('starts at the first entry, keeps a gap later', fromFirstEntry([m('a', 0, 0), m('b', 1, 0), m('c', 0, 0)]).map((x) => x.monthKey), ['b', 'c']);
eq('no entries', fromFirstEntry([m('a', 0, 0)]), []);

const dec28 = new Date(2026, 11, 28, 15);
eq('the running month: same days', r('2026-12', dec28), ['2026-12-1', '2026-12-29', '2026-11-1', '2026-11-29', 28]);
eq('a past month: whole', r('2026-08', dec28), ['2026-8-1', '2026-9-1', '2026-7-1', '2026-8-1', null]);
eq('its last day: whole', r('2026-12', new Date(2026, 11, 31, 9)), ['2026-12-1', '2027-1-1', '2026-11-1', '2026-12-1', null]);
eq('30 March: February ends earlier', r('2026-03', new Date(2026, 2, 30)), ['2026-3-1', '2026-3-31', '2026-2-1', '2026-3-1', 30]);
eq('January looks at December', r('2027-01', new Date(2027, 0, 5)), ['2027-1-1', '2027-1-6', '2026-12-1', '2026-12-6', 5]);

eq('largest change first, new and gone included',
  categoryChanges(new Map([['food', 516], ['travel', 675], ['rent', 1650]]), new Map([['food', 593], ['subs', 83], ['rent', 1650]])),
  [{ id: 'travel', now: 675, diff: 675 }, { id: 'subs', now: 0, diff: -83 }, { id: 'food', now: 516, diff: -77 }]);

if (failed) process.exit(1);
console.log('cashFlow: all passed');
