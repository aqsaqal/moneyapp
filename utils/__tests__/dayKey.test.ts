import { dayFromKey, dayKey, storedDayKey } from '../dayKey';

function eq(got: unknown, want: unknown, label: string) {
  if (got !== want) throw new Error(`${label}: got ${String(got)}, want ${String(want)}`);
}
for (const tz of ['America/Los_Angeles', 'UTC', 'Asia/Almaty', 'Pacific/Auckland']) {
  process.env.TZ = tz;
  eq(dayKey(new Date(2026, 11, 24, 0, 5)), '2026-12-24', `${tz}: just after midnight`);
  eq(dayKey(new Date(2026, 11, 24, 23, 55)), '2026-12-24', `${tz}: just before midnight`);
  eq(dayKey(dayFromKey('2026-12-24')!), '2026-12-24', `${tz}: round trip`);
  eq(storedDayKey(dayFromKey('2026-12-24')!.getTime()), '2026-12-24', `${tz}: stored now`);
  eq(storedDayKey(Date.UTC(2026, 11, 24)), '2026-12-24', `${tz}: stored before 1.5`);
}
eq(dayFromKey('2026-02-30'), null, 'no such day');
eq(dayFromKey('soon'), null, 'not a day');
console.log('All dayKey cases passed.');
