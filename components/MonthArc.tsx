// MonthArc — the month at a glance on Activity: how much of the income
// is spent, as a half circle with total expenses inside; income, the
// share left and spend per day below.
//
// The arc is measured against income because Flow has no overall monthly
// budget. Early in the month that is the expected income (see
// useRecurringIncome), and the label says so.

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { theme, font, sizes, spacing } from '@/constants/theme';
import { HIDDEN_PERCENT, useOwnMoney } from '@/hooks/useOwnMoney';
import { useT } from '@/hooks/useT';
import { formatMoney, formatMoneyCompact, type CurrencyCode } from '@/constants/currency';
import { mirrored, sgn, tracking } from '@/utils/direction';

const R = 104;
const STROKE = 14;
const W = R * 2 + STROKE;
const H = R + STROKE;
const LENGTH = Math.PI * R;
const HALF_CIRCLE = `M ${STROKE / 2} ${R + STROKE / 2} A ${R} ${R} 0 0 1 ${W - STROKE / 2} ${R + STROKE / 2}`;

export function MonthArc({
  expense,
  income,
  expectedIncome,
  perDay,
  currency,
}: {
  expense: number;
  /** What has come in. */
  income: number;
  /** What recurring income adds up to; 0 for a month that is over. */
  expectedIncome: number;
  perDay: number;
  currency: CurrencyCode;
}) {
  const t = useT();
  const own = useOwnMoney();
  const waiting = expectedIncome > income;
  const base = waiting ? expectedIncome : income;
  const spent = base > 0 ? expense / base : null;
  const left = spent == null ? null : Math.round((1 - spent) * 100);
  const color =
    spent == null ? theme.text3 : own.hidden ? theme.accent : spent > 1 ? theme.expense : spent > 0.8 ? theme.warning : theme.accent;
  const incomeLabel = t(waiting ? 'activity.stat.expectedIncome' : 'analytics.income');
  // The share left and the arc would give the income away.
  const leftText = left == null ? '–' : own.hidden ? HIDDEN_PERCENT : `${left < 0 ? sgn('−') : ''}${Math.abs(left)}%`;
  const summary = [
    `${t('analytics.expense')} ${formatMoney(expense, currency)}`,
    `${incomeLabel} ${own.money(base, currency)}`,
    ...(left == null ? [] : [`${t('activity.stat.left')} ${leftText}`]),
    `${t('activity.stat.avgDay')} ${formatMoney(perDay, currency)}`,
  ].join(', ');
  const filled = own.hidden ? 0 : Math.min(spent ?? 0, 1) * LENGTH;

  return (
    <View style={styles.wrap} accessible accessibilityLabel={summary}>
      <View style={styles.arc}>
        <Svg width={W} height={H} style={mirrored} accessibilityElementsHidden importantForAccessibility="no">
          <Path d={HALF_CIRCLE} stroke={theme.bg3} strokeWidth={STROKE} strokeLinecap="round" fill="none" />
          {filled > 0 && (
            <Path
              d={HALF_CIRCLE}
              stroke={color}
              strokeWidth={STROKE}
              strokeLinecap="round"
              strokeDasharray={[filled, LENGTH * 2]}
              fill="none"
            />
          )}
        </Svg>
        <View style={styles.center}>
          <Text style={styles.label} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            {t('analytics.expense').toUpperCase()}
          </Text>
          <Text style={styles.total} adjustsFontSizeToFit numberOfLines={1} maxFontSizeMultiplier={1.2}>
            {formatMoneyCompact(expense, currency)}
          </Text>
        </View>
      </View>
      <View style={styles.stats}>
        <Stat
          label={incomeLabel}
          value={own.compact(base, currency)}
          color={theme.income}
        />
        <View style={styles.divider} />
        <Stat
          label={t('activity.stat.left')}
          value={leftText}
          color={color}
        />
        <View style={styles.divider} />
        <Stat label={t('activity.stat.avgDay')} value={formatMoneyCompact(perDay, currency)} color={theme.text1} />
      </View>
    </View>
  );
}

/** "+12% vs last month · $1.2k projected", under the arc. */
export function MonthCompareLine({ vsPrev, projected, currency }: { vsPrev: number | null; projected: number | null; currency: CurrencyCode }) {
  const t = useT();
  const parts = [
    vsPrev != null ? `${vsPrev >= 0 ? sgn('+') : sgn('−')}${Math.abs(Math.round(vsPrev))}% ${t('activity.vsLastMonth')}` : null,
    projected != null ? t('activity.projectedShort', { amount: formatMoneyCompact(projected, currency) }) : null,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return <Text style={styles.compareLine} numberOfLines={2}>{parts.join(' · ')}</Text>;
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color }]} adjustsFontSizeToFit numberOfLines={1}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={2}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: spacing.md },
  arc: { width: W, height: H },
  center: { position: 'absolute', left: STROKE * 2, right: STROKE * 2, bottom: 0, alignItems: 'center' },
  label: { color: theme.text2, fontSize: sizes.xs, letterSpacing: tracking(0.6) },
  total: { color: theme.expense, fontSize: sizes.xxxl, fontFamily: font.displayBold, marginTop: 2 },
  stats: { flexDirection: 'row', alignSelf: 'stretch', gap: spacing.sm },
  divider: { width: 1, alignSelf: 'stretch', marginVertical: 2, backgroundColor: theme.border },
  compareLine: { color: theme.text3, fontSize: sizes.xs, textAlign: 'center' },
  stat: { flex: 1, alignItems: 'center', gap: 2, minWidth: 0 },
  statValue: { fontSize: sizes.md, fontFamily: font.display },
  statLabel: { color: theme.text3, fontSize: sizes.xs, textAlign: 'center' },
});
