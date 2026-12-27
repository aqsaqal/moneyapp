// Safe to spend for the current month, from the database. Home and the
// widget both read this, so they cannot disagree. The sums themselves are in
// utils/safeToSpend.ts.

import { useMemo } from 'react';
import type { CurrencyCode } from '@/constants/currency';
import { convert } from '@/utils/fx';
import { kv } from '@/utils/kv';
import { monthKey } from '@/utils/format';
import { nextBill, safeToSpend, type SafeInput } from '@/utils/safeToSpend';
import { useMonthFlow, usePaidItemsForMonth, useRecurring, useRecurringIncome, useVariableSpend } from '@/hooks/useAppData';

export function useSafeToSpend() {
  const now = new Date();
  const key = monthKey(now);
  const nextKey = monthKey(new Date(now.getFullYear(), now.getMonth() + 1, 1));
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevKey = monthKey(prev);
  const day = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const nextDaysInMonth = new Date(now.getFullYear(), now.getMonth() + 2, 0).getDate();
  const prevDays = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  const prevEnd = new Date(now.getFullYear(), now.getMonth(), 1).getTime() - 1;

  const currency = (kv.get('currency') ?? 'USD') as CurrencyCode;
  const flow = useMonthFlow(key);
  const prevFlow = useMonthFlow(prevKey, prevEnd);
  const variable = useVariableSpend(key);
  const prevVariable = useVariableSpend(prevKey, prevEnd);
  const recurring = useRecurring();
  const paid = usePaidItemsForMonth(key);
  const paidNext = usePaidItemsForMonth(nextKey);
  const expectedIncome = useRecurringIncome(key);
  const nextIncome = useRecurringIncome(nextKey);

  return useMemo(() => {
    const paidIds = new Set(paid.map((p) => p.recurringId));
    const paidNextIds = new Set(paidNext.map((p) => p.recurringId));
    const bills = recurring.filter((r) => r.type === 'expense');
    // A bill carries its own currency (null = the main one).
    const unpaid = (done: Set<string>) =>
      bills
        .filter((r) => !done.has(r.id))
        .reduce((s, r) => s + (r.currency && r.currency !== currency ? convert(r.amount, r.currency, currency) : r.amount), 0);
    const input: SafeInput = {
      day,
      daysInMonth,
      income: flow.income,
      expectedIncome,
      expense: flow.expense,
      bills: unpaid(paidIds),
      variableBefore: variable.before,
      variableToday: variable.today,
      lastMonth: prevVariable.entries > 0
        ? { income: prevFlow.income, expense: prevFlow.expense, variable: prevVariable.before, days: prevDays }
        : null,
      closeBelow: convert(20, 'USD', currency),
    };
    const today = new Date();
    const due = nextBill(bills, today, (id, m) => (m.getMonth() === today.getMonth() ? paidIds : paidNextIds).has(id));
    return {
      currency,
      /** The oldest bill whose day has passed unpaid. */
      overdue: due && due.inDays < 0 ? due.bill : null,
      input,
      result: safeToSpend(input),
      plannedIncome: Math.max(flow.income, expectedIncome),
      bills,
      paidIds,
      paidNextIds,
      next: { daysInMonth: nextDaysInMonth, expectedIncome: nextIncome, bills: unpaid(paidNextIds) },
    };
  }, [
    paid, paidNext, recurring, currency, day, daysInMonth, flow, prevFlow, variable, prevVariable, expectedIncome,
    nextIncome, prevDays, nextDaysInMonth,
  ]);
}
