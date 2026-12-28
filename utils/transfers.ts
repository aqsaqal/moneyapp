// Transfers between the user's own accounts. They are neither spending nor
// income, so nothing here feeds a spending total.

import type { Transaction } from '@/utils/db/schema';

export type AccountTx = Pick<Transaction, 'type' | 'amount' | 'toAmount' | 'accountId' | 'toAccountId' | 'category' | 'applied' | 'date'>;

/** Which way a transfer runs, seen from one account. Undefined for
 *  anything that is not a transfer of that account. */
export function transferSide(tx: Pick<AccountTx, 'type' | 'accountId' | 'toAccountId'>, accountId: string | null | undefined): 'in' | 'out' | undefined {
  if (tx.type !== 'transfer' || !accountId) return undefined;
  if (tx.accountId === accountId) return 'out';
  return tx.toAccountId === accountId ? 'in' : undefined;
}

export interface AccountFlow { income: number; expense: number; in: number; out: number }

/** What one account took in and paid out, in its own currency. Scheduled
 *  entries have not happened yet; balance corrections are neither. */
export function accountFlow(txns: AccountTx[], accountId: string): AccountFlow {
  const f: AccountFlow = { income: 0, expense: 0, in: 0, out: 0 };
  for (const tx of txns) {
    if (tx.applied === 0 || tx.category === 'adjustment') continue;
    const side = transferSide(tx, accountId);
    if (side === 'out') f.out += tx.amount;
    else if (side === 'in') f.in += tx.toAmount ?? tx.amount;
    else if (tx.accountId !== accountId) continue;
    else if (tx.type === 'income') f.income += tx.amount;
    else if (tx.type === 'expense') f.expense += tx.amount;
  }
  return f;
}

export interface TransferRoute { key: string; from: string; to: string; total: number }

export const routeKey = (tx: Pick<AccountTx, 'accountId' | 'toAccountId'>): string => `${tx.accountId ?? ''}>${tx.toAccountId ?? ''}`;

/** Transfers added up per from → to pair, largest first. `value` turns one
 *  into the display currency. */
export function transferRoutes<T extends AccountTx>(txns: T[], value: (tx: T) => number): TransferRoute[] {
  const m = new Map<string, TransferRoute>();
  for (const tx of txns) {
    if (tx.type !== 'transfer') continue;
    const key = routeKey(tx);
    const r = m.get(key) ?? { key, from: tx.accountId ?? '', to: tx.toAccountId ?? '', total: 0 };
    r.total += value(tx);
    m.set(key, r);
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}
