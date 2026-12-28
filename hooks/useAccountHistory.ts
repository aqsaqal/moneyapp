// One account's balance over a period, from every applied entry it has.

import { useMemo } from 'react';
import { useTransactions } from '@/hooks/useAppData';
import { accountMonths, dailyBalances, windowStart, type AccountMonth, type BalancePoint } from '@/utils/accountHistory';
import { getRawDB } from '@/utils/db/client';
import type { Account } from '@/utils/db/schema';
import type { AccountTx } from '@/utils/transfers';

export interface AccountHistory {
  /** One per day, from the day before the period until today. */
  days: BalancePoint[];
  /** Newest first. */
  months: AccountMonth[];
  /** The account's first entry, epoch ms. */
  since: number | null;
}

export function useAccountHistory(account: Account | undefined, period: number): AccountHistory {
  const bumpProbe = useTransactions({ limit: 1 });
  const today = new Date().toDateString();
  const id = account?.id ?? '';
  const balance = account?.balance ?? 0;

  const txns = useMemo(
    () => getRawDB().getAllSync<AccountTx>(
      `SELECT type, amount, to_amount AS toAmount, account_id AS accountId, to_account_id AS toAccountId,
              category, applied, date
         FROM transactions
        WHERE (account_id = ? OR to_account_id = ?) AND (applied IS NULL OR applied = 1)
        ORDER BY date DESC`,
      [id, id],
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, balance, bumpProbe],
  );

  return useMemo(() => {
    const now = new Date(today);
    const since = txns.length ? txns[txns.length - 1].date : null;
    const start = windowStart(period, now, since);
    return {
      days: dailyBalances(balance, txns, id, start, now),
      months: accountMonths(balance, txns, id, start, now),
      since,
    };
  }, [txns, balance, id, period, today]);
}
