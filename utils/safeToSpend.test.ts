import { averageWithBills, nextBill, safeAhead, safeToSpend, type SafeInput } from './safeToSpend';

let failed = 0;
function eq(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { failed++; console.error(`✗ ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
}

const base: SafeInput = {
  day: 26, daysInMonth: 31, income: 2_330_000, expectedIncome: 0, expense: 1_654_874, bills: 51_496,
  variableBefore: 25 * 48_000, variableToday: 0,
  lastMonth: { income: 900_000, expense: 560_000, variable: 1_380_000, days: 30 }, closeBelow: 10_000,
};

let r = safeToSpend(base);
eq('days include today', r.daysLeft, 6);
eq('a day', Math.round(r.perDay), Math.round((675_126 - 51_496) / 6));
eq('average of finished days', r.average, 48_000);
eq('expected', r.expected, 288_000);
eq('adds up', r.available - r.bills - r.expected, r.projected);
eq('good', r.tone, 'good');
eq('last month saved', r.lastSaved, 340_000);

// Today's spending is in `expense`; the rest of a usual day is still expected.
r = safeToSpend({ ...base, variableToday: 30_000, expense: base.expense + 30_000 });
eq('part of today', r.expected, 5 * 48_000 + 18_000);
eq('same month end', r.projected, safeToSpend(base).projected);
r = safeToSpend({ ...base, variableToday: 90_000 });
eq('more than a usual day', r.expected, 5 * 48_000);

r = safeToSpend({ ...base, day: 31 });
eq('last day', r.daysLeft, 1);
eq('last day average', r.average, (25 * 48_000) / 30);

// First days.
r = safeToSpend({ ...base, day: 2, variableBefore: 200_000 });
eq('early uses last month', [r.averageOf, r.average], ['last', 46_000]);
r = safeToSpend({ ...base, day: 4, variableBefore: 90_000 });
eq('from day 4 its own', [r.averageOf, r.average], ['this', 30_000]);
r = safeToSpend({ ...base, day: 1, variableBefore: 0, variableToday: 500, lastMonth: null });
eq('day 1, new user', [r.averageOf, r.average, r.lastSaved], ['this', 500, null]);

// Salary still to come.
r = safeToSpend({ ...base, income: 100, expectedIncome: 3000, expense: 50, bills: 0 });
eq('waiting for income', [r.waiting, r.available, r.waitingFor], [true, 2950, 2900]);
eq('nothing awaited', safeToSpend(base).waitingFor, 0);

// The month's spending: spent + unpaid bills + the usual days that are left.
r = safeToSpend({ ...base, expense: 967, bills: 2400, variableBefore: 25 * 38.7 });
eq('projected spending', [r.expected, r.projectedSpend], [232, 3599]);
eq('average with bills', averageWithBills(1000, 77, 26), 40);
eq('average with bills, day 1', averageWithBills(0, 77, 1), 77);

// Tones.
eq('close', safeToSpend({ ...base, expense: base.income - 51_496 - 292_000 }).tone, 'close');
eq('heading over', safeToSpend({ ...base, expense: base.income - 51_496 - 200_000 }).tone, 'heading-over');
r = safeToSpend({ ...base, expense: base.income });
eq('over', [r.tone, r.overBy, r.perDay], ['over', 51_496, 0]);

// Cents: rounded rows still add up.
r = safeToSpend({ ...base, income: 1000.6, expense: 0.2, bills: 10.5, variableBefore: 25 * 3.33 });
eq('cents add up', r.available - r.bills - r.expected, r.projected);

// Days ahead.
const next = { daysInMonth: 31, expectedIncome: 2_000_000, bills: 400_000 };
let a = safeToSpend(safeAhead({ ...base, variableToday: 25_000 }, 2, next));
eq('two days on', [a.daysLeft, a.average], [4, (25 * 48_000 + 25_000) / 27]);
a = safeToSpend(safeAhead(base, 6, next));
eq('new month', [a.daysLeft, a.available, a.averageOf, a.waiting], [31, 2_000_000, 'last', true]);
eq('today is untouched', safeAhead(base, 0, next), base);

// Next bill.
const bills = [{ id: 'rent', dayOfMonth: 1 }, { id: 'phone', dayOfMonth: 28 }, { id: 'gym', dayOfMonth: 31 }];
const paid = (...keys: string[]) => (id: string, m: Date) => keys.includes(`${id}:${m.getMonth() + 1}`);
const at = (y: number, m: number, d: number, p: ReturnType<typeof paid>) => {
  const n = nextBill(bills, new Date(y, m - 1, d), p);
  return n && [n.bill.id, n.inDays];
};
eq('soonest', at(2026, 12, 26, paid('rent:12')), ['phone', 2]);
eq('overdue first', at(2026, 12, 26, paid()), ['rent', -25]);
eq('over the month end', at(2026, 12, 29, paid('rent:12', 'phone:12', 'gym:12')), ['rent', 3]);
eq('seven days away is too far', at(2026, 12, 21, paid('rent:12')), null);
eq('today', at(2026, 12, 28, paid('rent:12')), ['phone', 0]);
eq('day 31 in February', at(2027, 2, 27, paid('rent:2', 'phone:2')), ['gym', 1]);
eq('all paid', at(2026, 12, 29, paid('rent:12', 'phone:12', 'gym:12', 'rent:1')), null);

if (failed) process.exit(1);
console.log('safeToSpend: all passed');
