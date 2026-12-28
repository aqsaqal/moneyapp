// What moved net worth between two month-end snapshots, account by account.
// No database here, so it can be tested on its own.

/** One account at both ends, already in the display currency. */
export interface AccountEnds { id: string; before: number; after: number }

export interface NetWorthMoves {
  accounts: { id: string; diff: number }[];
  /** What the accounts do not explain: one added, removed or left out since,
   *  an entry put into a past month, a rate stored later. 0 when they do. */
  other: number;
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** Largest first. The accounts and `other` add up to `total`. */
export function netWorthMoves(ends: AccountEnds[], total: number): NetWorthMoves {
  const accounts = ends
    .map((a) => ({ id: a.id, diff: cents(a.after - a.before) }))
    .filter((a) => a.diff !== 0)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  // `|| 0` turns -0 into 0.
  return { accounts, other: cents(total - accounts.reduce((s, a) => s + a.diff, 0)) || 0 };
}

/** Whole months from one YYYY-MM key to another. */
export function monthsApart(from: string, to: string): number {
  const [y1, m1] = from.split('-').map(Number);
  const [y2, m2] = to.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}
