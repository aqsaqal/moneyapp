// RecentCard — the last three entries on Home, under the tiles, so that a
// new entry is seen to be saved and can be corrected at once. A tap edits,
// a swipe deletes; the full list is Activity. No heading: each row names
// its day. Renders nothing before the first entry.

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { theme, radii, activeThemeIsLight } from '@/constants/theme';
import type { CurrencyCode } from '@/constants/currency';
import { TransactionRow } from '@/components/TransactionRow';
import { useAccounts, useSubcategoryNames, useTransactions } from '@/hooks/useAppData';
import { useT } from '@/hooks/useT';
import { getLocale } from '@/utils/i18n';
import { buildEditPrefill } from '@/utils/prefill';
import { dateText } from '@/utils/intlLocale';
import { bidi, ARROW } from '@/utils/direction';

const CARD = activeThemeIsLight() ? theme.bg1 : theme.bg2;

export function RecentCard({ currency }: { currency: CurrencyCode }) {
  const t = useT();
  const router = useRouter();
  const recent = useTransactions({ limit: 3, dateLte: Date.now() });
  // Archived ones too: their entries still show.
  const accounts = useAccounts({ includeArchived: true });
  const subNames = useSubcategoryNames();
  if (recent.length === 0) return null;

  const account = (id: string | null) => accounts.find((a) => a.id === id);
  const day = (ts: number) => {
    const d = new Date(ts);
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    if (d.toDateString() === new Date().toDateString()) return t('home.today');
    if (d.toDateString() === yesterday.toDateString()) return t('home.yesterday');
    return dateText(d, getLocale(), { day: 'numeric', month: 'short' });
  };

  return (
    <View style={styles.card}>
      {recent.map((tx, i) => {
        const from = account(tx.accountId);
        const to = account(tx.toAccountId);
        const about =
          tx.note?.trim() || (tx.type === 'transfer' && from && to ? `${bidi(from.name)} ${ARROW} ${bidi(to.name)}` : from?.name);
        return (
          <View key={tx.id} style={i > 0 && styles.line}>
            <TransactionRow
              t={tx}
              currency={currency}
              fromCurrency={from ? ((from.currency ?? currency) as CurrencyCode) : undefined}
              toCurrency={to ? ((to.currency ?? currency) as CurrencyCode) : undefined}
              subcategory={subNames.get(tx.subcategoryId ?? '')}
              compact={{ detail: [day(tx.date), about].filter(Boolean).join(' · '), background: CARD }}
              onPressMore={() => router.push({ pathname: '/add', params: { prefill: buildEditPrefill(tx) } } as never)}
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // Clipped, so a swiped row stays inside the rounded corners.
  card: {
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: CARD,
    overflow: 'hidden',
  },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
});
