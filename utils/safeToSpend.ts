// The sums behind Safe to spend, for Home and the widget alike. No React,
// no database: see hooks/useSafeToSpend.ts for where the figures come from.
//
//   available          income this month − spent so far
//   − bills            recurring expenses not paid yet
//   − expected         the usual day's spending for the days that are left
//   = projected        what the month ends with
//
// Days left include today. A month's "usual day" leaves bills out and counts
// finished days only: a new day with nothing spent yet would pull it down
// every morning.

export interface MonthFigures {
  income: number;
  expense: number;
  /** Spending without bills. */
  variable: number;
  days: number;
}

export interface SafeInput {
  /** Day of the month, from 1. */
  day: number;
  daysInMonth: number;
  income: number;
  /** What recurring income adds up to this month. */
  expectedIncome: number;
  expense: number;
  /** Recurring expenses not paid yet. */
  bills: number;
  /** Spending without bills, before today and today. */
  variableBefore: number;
  variableToday: number;
  /** null when last month has no entries. */
  lastMonth: MonthFigures | null;
  /** Below this a small cushion counts as close ($20 in the main currency). */
  closeBelow: number;
}

export type SafeTone = 'good' | 'close' | 'heading-over' | 'over';

export interface SafeResult {
  perDay: number;
  /** Days left, including today: 1 on the last day. */
  daysLeft: number;
  average: number;
  averageOf: 'this' | 'last';
  tone: SafeTone;
  /** Whole amounts that add up: available − bills − expected = projected. */
  available: number;
  bills: number;
  expected: number;
  projected: number;
  /** How far over the month already is; 0 unless the tone is 'over'. */
  overBy: number;
  /** The available sum counts income that has not come in yet. */
  waiting: boolean;
  /** How much of it has not come in; 0 when nothing is awaited. */
  waitingFor: number;
  /** What the month's spending ends at, bills included. */
  projectedSpend: number;
  /** Last month's income − expenses. */
  lastSaved: number | null;
}

/** The first days say little about a month, so last month's average stands in. */
const EARLY_DAYS = 3;

export function safeToSpend(i: SafeInput): SafeResult {
  const waiting = i.expectedIncome > i.income;
  const availableExact = Math.max(i.income, i.expectedIncome) - i.expense;
  const free = availableExact - i.bills;
  const daysLeft = Math.max(1, i.daysInMonth - i.day + 1);

  const last = i.lastMonth && i.lastMonth.variable > 0 ? i.lastMonth.variable / i.lastMonth.days : 0;
  const useLast = i.day <= EARLY_DAYS && last > 0;
  const average = useLast
    ? last
    : i.day > 1
      ? i.variableBefore / (i.day - 1)
      : i.variableToday;
  // Today: only what is left of a usual day, what was bought is in `expense`.
  const expectedExact = average * (daysLeft - 1) + Math.max(0, average - i.variableToday);

  const available = Math.round(availableExact);
  const bills = Math.round(i.bills);
  const expected = Math.round(expectedExact);
  const projected = available - bills - expected;

  let tone: SafeTone = 'good';
  if (free < 0) tone = 'over';
  else if (projected < 0) tone = 'heading-over';
  else if (projected < i.closeBelow && projected < free * 0.1) tone = 'close';

  return {
    perDay: Math.max(0, free) / daysLeft,
    daysLeft,
    average,
    averageOf: useLast ? 'last' : 'this',
    tone,
    available,
    bills,
    expected,
    projected,
    overBy: free < 0 ? -free : 0,
    waiting,
    waitingFor: waiting ? i.expectedIncome - i.income : 0,
    projectedSpend: Math.round(i.expense) + bills + expected,
    lastSaved: i.lastMonth ? i.lastMonth.income - i.lastMonth.expense : null,
  };
}

/** Spending a day, bills included, over the same finished days as `average`.
 *  On day 1 there are none, so today stands in. */
export function averageWithBills(spentBeforeToday: number, spentToday: number, day: number): number {
  return day > 1 ? spentBeforeToday / (day - 1) : spentToday;
}

/** The same sums for a later day on which Flow has not been opened, so with
 *  nothing new entered. Past the month's end the next month starts afresh. */
export function safeAhead(
  now: SafeInput,
  daysAhead: number,
  next: { daysInMonth: number; expectedIncome: number; bills: number },
): SafeInput {
  if (daysAhead === 0) return now;
  const day = now.day + daysAhead;
  const variable = now.variableBefore + now.variableToday;
  if (day <= now.daysInMonth) return { ...now, day, variableBefore: variable, variableToday: 0 };
  return {
    day: day - now.daysInMonth,
    daysInMonth: next.daysInMonth,
    income: 0,
    expectedIncome: next.expectedIncome,
    expense: 0,
    bills: next.bills,
    variableBefore: 0,
    variableToday: 0,
    lastMonth: { income: now.income, expense: now.expense, variable, days: now.daysInMonth },
    closeBelow: now.closeBelow,
  };
}

export interface DueBill {
  id: string;
  dayOfMonth: number;
}

/** The bill to mention on a day: one that is overdue (the oldest first), or
 *  the first due today or in the six days after. `inDays` is below 0 when it
 *  is overdue. */
export function nextBill<B extends DueBill>(
  bills: B[],
  date: Date,
  isPaid: (id: string, month: Date) => boolean,
): { bill: B; inDays: number } | null {
  const y = date.getFullYear();
  const m = date.getMonth();
  const day = date.getDate();
  const dim = new Date(y, m + 1, 0).getDate();
  const nextDim = new Date(y, m + 2, 0).getDate();
  const thisMonth = new Date(y, m, 1);
  const nextMonth = new Date(y, m + 1, 1);
  let best: { bill: B; inDays: number } | null = null;
  for (const bill of bills) {
    // "Day 31" falls on the last day of a shorter month.
    const inDays = !isPaid(bill.id, thisMonth)
      ? Math.min(bill.dayOfMonth, dim) - day
      : !isPaid(bill.id, nextMonth)
        ? dim - day + Math.min(bill.dayOfMonth, nextDim)
        : Infinity;
    if (inDays <= 6 && (!best || inDays < best.inDays)) best = { bill, inDays };
  }
  return best;
}
