// SafeToSpendCard — the one Home hero.
//
//   SAFE TO SPEND
//   ₸ 104k a day                        ← the number you use at a shop
//   You average ₸ 48k, excluding bills
//   6 days left, including today
//   Counts ₸ 2.3M not received yet      ← only while income is awaited
//   ● On track to save ~₸ 334k      ⌄   ← ONE verdict, one color
//     Last month: ₸ 340k
//
// A late bill is not mentioned here: it has its own tile on Home.
// A tap opens the sum behind the verdict (its rows add up to it) and the
// month's daily bars, with a way on to Cash flow. The figures come from hooks/useSafeToSpend.ts.

import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, font, sizes, radii, spacing, activeThemeIsLight } from '@/constants/theme';
import { formatMoney, formatMoneyCompact, type CurrencyCode } from '@/constants/currency';
import { DailyBars } from '@/components/DailyBars';
import { useT } from '@/hooks/useT';
import { useOwnMoney } from '@/hooks/useOwnMoney';
import type { SafeResult, SafeTone } from '@/utils/safeToSpend';
import { dirIcon, sgn, tracking } from '@/utils/direction';

type T = ReturnType<typeof useT>;

export function toneColor(tone: SafeTone): string {
  return tone === 'good' ? theme.accent : tone === 'close' ? theme.warning : theme.expense;
}

/** The verdict in words. `savings` formats the amounts, which are hidden
 *  along with income; also used by the widget. */
export function verdictText(r: SafeResult, t: T, savings: (amount: number) => string): string {
  switch (r.tone) {
    case 'over': return t('hero.verdict.negative', { amount: savings(r.overBy) });
    case 'heading-over': return t('hero.save.over', { amount: savings(-r.projected) });
    case 'close': return t('hero.save.close', { amount: savings(r.projected) });
    default: return t('hero.save.onTrack', { amount: savings(r.projected) });
  }
}

export function SafeToSpendCard({ result: r, currency }: { result: SafeResult; currency: CurrencyCode }) {
  const t = useT();
  const own = useOwnMoney();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const color = toneColor(r.tone);
  const openCashFlow = () => router.push('/insights' as never);

  // Whole amounts: "$45", never "$45.00", as in the rows below. What can
  // still be spent is rounded down.
  const whole = (n: number) => (Math.abs(n) < 100 ? own.money(n, currency, 0) : own.compact(n, currency));
  const verdict = verdictText(r, t, whole);
  const lastSaved = r.lastSaved == null
    ? null
    : t('hero.save.last', { amount: `${own.minus(r.lastSaved)}${whole(r.lastSaved)}` });
  const average = r.average > 0
    ? t(r.averageOf === 'last' ? 'hero.average.last' : 'hero.average.bills', { amount: formatMoneyCompact(r.average, currency) })
    : null;
  const days = r.daysLeft === 1 ? t('hero.daysLeft.last') : t('hero.daysLeft.today', { n: r.daysLeft });
  const waiting = r.waitingFor > 0 ? t('hero.waiting', { amount: whole(r.waitingFor) }) : null;
  const minus = (n: number) => `${n > 0 ? sgn('−') : ''}${formatMoney(n, currency, undefined, 0)}`;
  const signed = (n: number) => `${own.minus(n)}${own.money(n, currency, 0)}`;

  return (
    <Pressable
      onPress={() => setOpen((v) => !v)}
      style={styles.card}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      // A screen reader takes the card as one button and cannot reach the link in it.
      accessibilityActions={open ? [{ name: 'cashflow', label: t('cashflow.see') }] : undefined}
      onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'cashflow') openCashFlow(); }}
      accessibilityLabel={[
        `${t('hero.safeToSpend')} ${formatMoneyCompact(r.perDay, currency, true)} ${t('hero.aDay')}`,
        average, days, waiting, verdict, lastSaved,
      ].filter(Boolean).join('. ')}
    >
      <Text style={styles.label}>{t('hero.safeToSpend')}</Text>
      <View style={styles.amountRow}>
        <Text style={styles.amount} adjustsFontSizeToFit numberOfLines={1}>
          {formatMoneyCompact(r.perDay, currency, true)}
        </Text>
        <Text style={styles.aDay}>{t('hero.aDay')}</Text>
      </View>
      <View style={styles.lines}>
        {average != null && <Text style={styles.average}>{average}</Text>}
        <Text style={styles.days}>{days}</Text>
        {waiting != null && <Text style={styles.days}>{waiting}</Text>}
      </View>

      <View style={styles.verdictBlock}>
        <View style={styles.verdictRow}>
          <View style={[styles.dot, { backgroundColor: color }]} />
          <Text style={[styles.verdict, { color }]} numberOfLines={2}>{verdict}</Text>
          <MaterialCommunityIcons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={theme.text3} />
        </View>
        {lastSaved != null && <Text style={styles.last}>{lastSaved}</Text>}
      </View>

      {open && (
        <View style={styles.breakdown}>
          <Row label={t(r.waiting ? 'hero.row.availableExpected' : 'hero.row.available')} value={signed(r.available)} />
          <Row label={t('hero.row.bills')} value={minus(r.bills)} />
          <Row label={t('hero.row.expected')} value={minus(r.expected)} />
          <View style={styles.total}>
            <Row label={t('hero.row.projected')} value={signed(r.projected)} color={color} strong />
          </View>
          <Text style={styles.chartTitle}>{t('hero.dailySpending')}</Text>
          <DailyBars />
          <Pressable
            style={styles.link}
            onPress={openCashFlow}
            accessibilityRole="button"
          >
            <Text style={styles.linkText}>{t('cashflow.see')}</Text>
            <MaterialCommunityIcons name={dirIcon('chevron-right')} size={18} color={theme.accent} />
          </Pressable>
        </View>
      )}
    </Pressable>
  );
}

function Row({ label, value, color = theme.text1, strong }: { label: string; value: string; color?: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, strong && { color, fontFamily: font.bodySemi }]}>{label}</Text>
      <Text style={[styles.rowValue, { color }]} numberOfLines={1}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: activeThemeIsLight() ? theme.bg1 : theme.bg2,
    borderRadius: radii.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: theme.border,
  },
  label: {
    color: theme.text2,
    fontSize: sizes.xs,
    fontFamily: font.bodySemi,
    textTransform: 'uppercase',
    letterSpacing: tracking(0.6),
  },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, marginTop: 2 },
  amount: {
    color: theme.text1,
    fontSize: sizes.display,
    fontFamily: font.displayBold,
    letterSpacing: tracking(-1),
    flexShrink: 1,
  },
  aDay: { color: theme.text2, fontSize: sizes.md, fontFamily: font.body },
  lines: { gap: 2, marginTop: 2 },
  average: { color: theme.text2, fontSize: sizes.sm, fontFamily: font.body },
  days: { color: theme.text3, fontSize: sizes.sm, fontFamily: font.body },
  verdictBlock: { marginTop: spacing.md, gap: 2 },
  verdictRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  verdict: { flex: 1, fontSize: sizes.md, fontFamily: font.bodySemi },
  last: { color: theme.text3, fontSize: sizes.xs, marginStart: 16 },
  breakdown: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: theme.border,
    gap: 10,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
  rowLabel: { color: theme.text2, fontSize: sizes.sm, flexShrink: 1 },
  rowValue: { fontSize: sizes.sm, fontFamily: font.bodySemi },
  total: { borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 10 },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    // Reaches the card's edges, so a near miss does not close the card.
    marginHorizontal: -spacing.lg,
    marginBottom: -spacing.lg,
    paddingVertical: spacing.md,
  },
  linkText: { color: theme.accent, fontSize: sizes.md, fontFamily: font.bodySemi },
  chartTitle: { color: theme.text2, fontSize: sizes.xs, fontFamily: font.bodySemi, marginTop: spacing.sm },
});
