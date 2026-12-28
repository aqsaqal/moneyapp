// Which accounts moved net worth between two snapshots. The accounts are the
// ones the snapshot counts (not archived, not left out of totals), at the
// rates of the two days.

import { useMemo } from 'react';
import { useAccounts, useTransactions } from '@/hooks/useAppData';
import type { NetWorthMonth } from '@/hooks/useMonthlyNetWorth';
import { getRawDB } from '@/utils/db/client';
import type { Account } from '@/utils/db/schema';
import { convertAt } from '@/utils/fx';
import { kv } from '@/utils/kv';
import { netWorthMoves } from '@/utils/netWorthMoves';

export interface AccountMove {
  account: Account;
  /** At the end of the month, in the account's own currency. */
  balance: number;
  /** In the display currency. */
  diff: number;
}

/** What each account took in (or paid out) after a moment. */
function movedSince(ts: number): Map<string, number> {
  const rows = getRawDB().getAllSync<{ id: string; total: number }>(
    `SELECT id, SUM(v) AS total FROM (
       SELECT account_id AS id, CASE WHEN type = 'income' THEN amount ELSE -amount END AS v
         FROM transactions WHERE date > ? AND (applied IS NULL OR applied = 1)
       UNION ALL
       SELECT to_account_id AS id, COALESCE(to_amount, amount) AS v
         FROM transactions WHERE date > ? AND (applied IS NULL OR applied = 1)
          AND type = 'transfer' AND to_account_id IS NOT NULL
     ) GROUP BY id`,
    [ts, ts],
  );
  return new Map(rows.map((r) => [r.id, r.total]));
}

const endOf = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
};

export function useNetWorthMoves(month: NetWorthMonth, before: NetWorthMonth | undefined): { accounts: AccountMove[]; other: number } {
  const bumpProbe = useTransactions({ limit: 1 });
  const accounts = useAccounts();
  const display = kv.get('currency') ?? 'USD';

  return useMemo(() => {
    if (!before) return { accounts: [], other: 0 };
    const from = endOf(before.date);
    const to = endOf(month.date);
    const sinceFrom = movedSince(from);
    const sinceTo = movedSince(to);
    const counted = accounts.filter((a) => a.includeInTotal !== 0);
    const at = (a: Account, since: Map<string, number>) => a.balance - (since.get(a.id) ?? 0);
    const moves = netWorthMoves(
      counted.map((a) => {
        const ccy = a.currency ?? display;
        return { id: a.id, before: convertAt(at(a, sinceFrom), ccy, display, from), after: convertAt(at(a, sinceTo), ccy, display, to) };
      }),
      month.net - before.net,
    );
    const byId = new Map(counted.map((a) => [a.id, a]));
    return {
      accounts: moves.accounts.map(({ id, diff }) => ({ account: byId.get(id)!, balance: at(byId.get(id)!, sinceTo), diff })),
      other: moves.other,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, before, accounts, display, bumpProbe]);
}
