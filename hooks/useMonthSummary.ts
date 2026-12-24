// The figures around the month arc, for Home and Activity alike.

import { useMonthFlow, useRecurringIncome } from '@/hooks/useAppData';
import { monthKey } from '@/utils/format';

export function useMonthSummary(month: Date) {
  const now = new Date();
  const key = monthKey(month);
  const nowKey = monthKey(now);
  const isCurrent = key === nowKey;
  const isFuture = key > nowKey;
  const dim = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const elapsedDays = isCurrent ? now.getDate() : dim;

  // This month up to "now" (or the whole month when browsing another one)
  // and the previous month cut at the same day, so the comparison is
  // like-for-like.
  const cutoff = isCurrent ? Date.now() : new Date(month.getFullYear(), month.getMonth() + 1, 0, 23, 59, 59).getTime();
  // A future month has no applied rows yet, so its totals count the
  // scheduled ones — that is what the month is planned to look like.
  const flow = useMonthFlow(key, cutoff, isFuture);
  // A month that is over has only what came in; nothing is expected.
  const recurringIncome = useRecurringIncome(key);
  const expectedIncome = isCurrent || isFuture ? recurringIncome : 0;
  const prev = new Date(month.getFullYear(), month.getMonth() - 1, 1);
  const prevDim = new Date(prev.getFullYear(), prev.getMonth() + 1, 0).getDate();
  const prevCutoff = new Date(prev.getFullYear(), prev.getMonth(), Math.min(elapsedDays, prevDim), 23, 59, 59).getTime();
  const prevFlow = useMonthFlow(monthKey(prev), prevCutoff);
  // An empty month ahead is not "−100%", it just has not happened.
  const vsPrev =
    prevFlow.expense > 0 && !(isFuture && flow.expense === 0)
      ? ((flow.expense - prevFlow.expense) / prevFlow.expense) * 100
      : null;
  const perDay = flow.expense / elapsedDays;
  return { flow, expectedIncome, vsPrev, perDay, projected: isCurrent ? perDay * dim : null };
}
