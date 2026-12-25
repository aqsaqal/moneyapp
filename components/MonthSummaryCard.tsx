// MonthSummaryCard — this month on Home: the same arc and figures as
// Activity (both read useMonthSummary, so they cannot disagree). A tap
// opens Activity on this month; the chart button opens its breakdown.

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, spacing, font, sizes, radii, activeThemeIsLight } from '@/constants/theme';
import type { CurrencyCode } from '@/constants/currency';
import { MonthArc, MonthCompareLine } from '@/components/MonthArc';
import { useMonthSummary } from '@/hooks/useMonthSummary';
import { useT } from '@/hooks/useT';
import { getLocale } from '@/utils/i18n';
import { tracking } from '@/utils/direction';
import { dateText } from '@/utils/intlLocale';

export function MonthSummaryCard({
  currency,
  onOpenMonth,
  onOpenBreakdown,
}: {
  currency: CurrencyCode;
  onOpenMonth: () => void;
  onOpenBreakdown: () => void;
}) {
  const t = useT();
  const now = new Date();
  const m = useMonthSummary(now);
  return (
    <Pressable onPress={onOpenMonth} style={styles.card} accessible={false}>
      <View style={styles.head}>
        <Text style={styles.title} numberOfLines={1}>{dateText(now, getLocale(), { month: 'long' })}</Text>
        <Pressable
          onPress={onOpenBreakdown}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={t('activity.seeBreakdown')}
        >
          <MaterialCommunityIcons name="chart-bar" size={22} color={theme.accent} />
        </Pressable>
      </View>
      <MonthArc
        expense={m.flow.expense}
        income={m.flow.income}
        expectedIncome={m.expectedIncome}
        perDay={m.perDay}
        currency={currency}
      />
      <MonthCompareLine vsPrev={m.vsPrev} projected={m.flow.expense > 0 ? m.projected : null} currency={currency} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.lg,
    borderRadius: radii.xl,
    backgroundColor: activeThemeIsLight() ? theme.bg1 : theme.bg2,
    borderWidth: 1,
    borderColor: theme.border,
    gap: spacing.sm,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: theme.text2, fontSize: sizes.xs, fontFamily: font.bodySemi, textTransform: 'uppercase', letterSpacing: tracking(0.6) },
});
