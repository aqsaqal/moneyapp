// AccountMonthCard — one account's month: income, expenses, and what was
// transferred in and out. Calendar months, stepped with the arrows.

import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, spacing, font, sizes, radii } from '@/constants/theme';
import { formatMoney, type CurrencyCode } from '@/constants/currency';
import { useOwnMoney } from '@/hooks/useOwnMoney';
import { useT } from '@/hooks/useT';
import { useTransactions } from '@/hooks/useAppData';
import { accountFlow } from '@/utils/transfers';
import { formatMonthYear } from '@/utils/format';
import { dirIcon, sgn } from '@/utils/direction';

export function AccountMonthCard({ accountId, currency }: { accountId: string; currency: CurrencyCode }) {
  const t = useT();
  const own = useOwnMoney();
  const [back, setBack] = useState(0);
  const now = new Date();
  const month = new Date(now.getFullYear(), now.getMonth() - back, 1);
  const txns = useTransactions({
    monthKey: `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`,
    accountId,
    limit: 10_000,
  });
  const f = useMemo(() => accountFlow(txns, accountId), [txns, accountId]);

  const cell = (label: string, amount: number, sign: string, color: string, money: (n: number, c: CurrencyCode) => string = formatMoney) => (
    <View style={styles.cell} accessible>
      <Text style={styles.label} numberOfLines={2}>{label}</Text>
      <Text style={[styles.amount, { color: amount > 0 ? color : theme.text2 }]} numberOfLines={1} adjustsFontSizeToFit>
        {amount > 0 ? sgn(sign) : ''}{money(amount, currency)}
      </Text>
    </View>
  );

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Pressable onPress={() => setBack((n) => n + 1)} hitSlop={8} style={styles.arrow} accessibilityRole="button" accessibilityLabel={t('activity.month.prev')}>
          <MaterialCommunityIcons name={dirIcon('chevron-left')} size={20} color={theme.text2} />
        </Pressable>
        <Text style={styles.month} numberOfLines={1}>{formatMonthYear(month)}</Text>
        <Pressable
          onPress={() => setBack((n) => Math.max(0, n - 1))}
          disabled={back === 0}
          hitSlop={8}
          style={[styles.arrow, back === 0 && { opacity: 0.3 }]}
          accessibilityRole="button"
          accessibilityState={{ disabled: back === 0 }}
          accessibilityLabel={t('activity.month.next')}
        >
          <MaterialCommunityIcons name={dirIcon('chevron-right')} size={20} color={theme.text2} />
        </Pressable>
      </View>
      <View style={styles.row}>
        {cell(t('analytics.income'), f.income, own.hidden ? '' : '+', theme.accent, own.money)}
        {cell(t('analytics.expense'), f.expense, '−', theme.text1)}
      </View>
      <View style={styles.row}>
        {cell(t('account.flow.in'), f.in, '+', theme.transfer)}
        {cell(t('account.flow.out'), f.out, '−', theme.transfer)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: theme.bg2,
    borderWidth: 1,
    borderColor: theme.border,
    gap: spacing.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.bg3 },
  month: { flex: 1, textAlign: 'center', color: theme.text1, fontSize: sizes.md, fontFamily: font.bodySemi },
  row: { flexDirection: 'row', gap: spacing.md },
  cell: { flex: 1, gap: 2 },
  label: { color: theme.text2, fontSize: sizes.xs },
  amount: { fontSize: sizes.md, fontFamily: font.bodySemi },
});
