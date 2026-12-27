// Hide amounts: the eye button on Home and Accounts. What someone has and
// earns turns into stars, what they spend stays. One switch for the whole
// app and every profile.
//
// A place that shows a balance, income, savings or debt formats it with
// useOwnMoney() instead of formatMoney.

import { useMemo, useSyncExternalStore } from 'react';
import { formatMoney, formatMoneyCompact, formatMoneyShort, maskedMoney, type CurrencyCode } from '@/constants/currency';
import { sgn } from '@/utils/direction';
import { kv } from '@/utils/kv';

/** Kept left to right, or Arabic shows it as %**. */
export const HIDDEN_PERCENT = '\u2066**%\u2069';

const KEY = 'hideAmounts';
const listeners = new Set<() => void>();
const read = () => kv.get(KEY) === '1';

export function setHideAmounts(on: boolean) {
  kv.set(KEY, on ? '1' : '0');
  listeners.forEach((l) => l());
}

export function useHideAmounts(): boolean {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, read, read);
}

export function useOwnMoney() {
  const hidden = useHideAmounts();
  return useMemo(() => ({
    hidden,
    /** The sign in front: a minus beside the stars would give a debt away. */
    minus: (amount: number) => (!hidden && amount < 0 ? sgn('−') : ''),
    plusMinus: (amount: number) => (hidden ? '' : amount >= 0 ? sgn('+') : sgn('−')),
    money: (amount: number, code: CurrencyCode, digits?: number) =>
      hidden ? maskedMoney(code) : formatMoney(amount, code, undefined, digits),
    short: (amount: number, code: CurrencyCode) => (hidden ? maskedMoney(code) : formatMoneyShort(amount, code)),
    compact: (amount: number, code: CurrencyCode, down = false) =>
      hidden ? maskedMoney(code) : formatMoneyCompact(amount, code, down),
  }), [hidden]);
}
