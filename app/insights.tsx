// Cash flow — opened from the Cash flow face of the Accounts overview card.
//
//   Top     what was saved in the period, as money and as a part of income
//   Chart   one column per month: income up, spending down, saved below
//   Month   the tapped month (the latest at first) and which categories
//           moved most against the month before
//
// Hidden amounts: income and savings turn into stars and the income bars
// lose their height, or they could be read off beside the spending.

import React, { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, spacing, font, sizes, radii } from '@/constants/theme';
import { catInfo } from '@/constants/categories';
import { formatMoney, formatShortNumber, type CurrencyCode } from '@/constants/currency';
import { useCategoriesWithMeta } from '@/hooks/useAppData';
import { useCategorySpending, useMonthlyIncomeSpending } from '@/hooks/useMonthlyIncomeSpending';
import { HIDDEN_PERCENT, useOwnMoney } from '@/hooks/useOwnMoney';
import { useSafeToSpend } from '@/hooks/useSafeToSpend';
import { useT } from '@/hooks/useT';
import { toneColor, verdictText } from '@/components/SafeToSpendCard';
import { categoryChanges, comparedRanges, flowTotals, fromFirstEntry, type FlowMonth } from '@/utils/cashFlow';
import { RTL, dirIcon, sgn, tracking } from '@/utils/direction';
import { formatMonthYear, monthKey } from '@/utils/format';
import { getLocale } from '@/utils/i18n';
import { dateText } from '@/utils/intlLocale';
import { kv } from '@/utils/kv';

type Period = 3 | 6 | 12 | 96; // 96 = 8 years, our "All"

// The same choices as the card, so the page opens on the one picked there.
const PERIODS: { value: Period; labelKey: string }[] = [
  { value: 3, labelKey: 'netWorth.period.3m' },
  { value: 6, labelKey: 'netWorth.period.6m' },
  { value: 12, labelKey: 'netWorth.period.1y' },
  { value: 96, labelKey: 'netWorth.period.all' },
];

const BAR_ZONE = 76;
const MIN_COL = 32;

const firstOf = (key: string) => { const [y, m] = key.split('-').map(Number); return new Date(y, m - 1, 1); };

export default function CashFlowScreen() {
  const router = useRouter();
  const t = useT();
  const own = useOwnMoney();
  const insets = useSafeAreaInsets();
  const { months: asked } = useLocalSearchParams<{ months?: string }>();
  const currency = (kv.get('currency') ?? 'USD') as CurrencyCode;
  const [period, setPeriod] = useState<Period>(() => PERIODS.find((p) => String(p.value) === asked)?.value ?? 6);
  const [picked, setPicked] = useState<string | null>(null);

  const all = useMonthlyIncomeSpending(period);
  const months = useMemo(() => (period === 96 ? fromFirstEntry(all) : all), [all, period]);
  const empty = months.every((m) => m.income === 0 && m.spending === 0);
  const sum = flowTotals(months);
  // A month outside a shorter period falls back to the latest.
  const month = months.find((m) => m.monthKey === picked) ?? months[months.length - 1];

  const signed = (n: number) => `${own.plusMinus(n)}${own.money(Math.abs(n), currency)}`;
  const share = (n: number | null) =>
    n == null ? '–' : own.hidden ? HIDDEN_PERCENT : `${n < 0 ? sgn('−') : ''}${Math.round(Math.abs(n) * 100)}%`;
  // Red stars would give an overspent month away.
  const tone = (n: number) => (n < 0 && !own.hidden ? theme.expense : theme.accent);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.close')}>
          <MaterialCommunityIcons name="close" size={22} color={theme.text2} />
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>{t('netWorth.face.cashFlow')}</Text>
        <View style={{ width: 22 }} />
      </View>

      <View style={styles.periodRow}>
        {PERIODS.map((p) => {
          const active = p.value === period;
          return (
            <Pressable
              key={p.value}
              onPress={() => setPeriod(p.value)}
              style={[styles.periodBtn, active && styles.periodBtnActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.periodText, active && styles.periodTextActive]}>{t(p.labelKey)}</Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + spacing.lg }]}>
        {empty || !month ? (
          <View style={styles.empty}>
            <MaterialCommunityIcons name="chart-bar" size={36} color={theme.text3} />
            <Text style={styles.emptyText}>{t('insights.spending.empty')}</Text>
          </View>
        ) : (
          <>
            <View style={styles.hero}>
              <View style={{ flex: 1 }} accessible>
                <Text style={styles.label}>{t('cashflow.saved')} · {t('netWorth.windowMonths', { n: months.length })}</Text>
                <Text style={[styles.big, { color: tone(sum.saved) }]} numberOfLines={1} adjustsFontSizeToFit>{signed(sum.saved)}</Text>
              </View>
              <View style={styles.heroShare} accessible>
                <Text style={[styles.label, styles.end]}>{t('cashflow.ofIncome')}</Text>
                <Text style={[styles.big, styles.end, sum.saved < 0 && { color: own.hidden ? theme.text1 : theme.expense }]} numberOfLines={1}>{share(sum.share)}</Text>
              </View>
            </View>
            <View style={styles.facts}>
              <Fact label={t('insights.spending.income')} value={own.money(sum.income, currency)} color={theme.accent} />
              <Fact label={t('insights.spending.spending')} value={formatMoney(sum.spending, currency)} color={theme.expense} />
              <Fact label={t('cashflow.perMonth')} value={signed(sum.perMonth)} color={tone(sum.perMonth)} />
            </View>

            <View style={styles.card}>
              <View style={styles.legend}>
                <Dot color={theme.accent} label={t('insights.spending.income')} />
                <Dot color={theme.expense} label={t('insights.spending.spending')} />
              </View>
              <Columns months={months} selected={month.monthKey} onPick={setPicked} currency={currency} hidden={own.hidden} tone={tone} />
            </View>

            <MonthPanel key={month.monthKey} month={month} currency={currency} signed={signed} share={share} tone={tone} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Columns({ months, selected, onPick, currency, hidden, tone }: {
  months: FlowMonth[];
  selected: string;
  onPick: (key: string) => void;
  currency: CurrencyCode;
  hidden: boolean;
  tone: (n: number) => string;
}) {
  const t = useT();
  const { width } = useWindowDimensions();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const inner = width - 2 * spacing.lg - 2 * spacing.md - 2;
  const col = Math.max(MIN_COL, inner / months.length);
  const top = Math.max(1, ...months.map((m) => (hidden ? m.spending : Math.max(m.income, m.spending))));
  const h = (n: number) => (n > 0 ? Math.max(2, (n / top) * BAR_ZONE) : 0);

  return (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      scrollEnabled={col * months.length > inner + 1}
      // The newest month is at the far end, which right to left is x = 0.
      onContentSizeChange={() => (RTL ? scroll.current?.scrollTo({ x: 0, animated: false }) : scroll.current?.scrollToEnd({ animated: false }))}
    >
      {months.map((m) => {
        const on = m.monthKey === selected;
        const saved = m.income - m.spending;
        const name = dateText(firstOf(m.monthKey), getLocale(), { month: 'short' });
        const bar = { width: Math.min(24, col * 0.5) };
        return (
          <Pressable
            key={m.monthKey}
            onPress={() => onPick(m.monthKey)}
            style={[styles.col, { width: col }, on && styles.colOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${formatMonthYear(firstOf(m.monthKey))}, ${t('insights.spending.spending')} ${formatMoney(m.spending, currency)}`}
          >
            <View style={styles.up}>
              <View style={[styles.barUp, bar, { height: hidden ? BAR_ZONE : h(m.income), backgroundColor: hidden ? theme.bg3 : theme.accent }]} />
            </View>
            <View style={styles.axis} />
            <View style={styles.down}>
              <View style={[styles.barDown, bar, { height: h(m.spending) }]} />
            </View>
            <Text style={[styles.colSaved, { color: tone(saved) }]} numberOfLines={1} adjustsFontSizeToFit>
              {hidden || (m.income === 0 && m.spending === 0) ? ' ' : `${sgn(saved < 0 ? '−' : '+')}${formatShortNumber(saved, currency)}`}
            </Text>
            <Text style={[styles.colName, on && { color: theme.text1 }]} numberOfLines={1} adjustsFontSizeToFit>{name}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function MonthPanel({ month, currency, signed, share, tone }: {
  month: FlowMonth;
  currency: CurrencyCode;
  signed: (n: number) => string;
  share: (n: number | null) => string;
  tone: (n: number) => string;
}) {
  const t = useT();
  const router = useRouter();
  const own = useOwnMoney();
  const categories = useCategoriesWithMeta();
  const today = new Date().toDateString();
  const range = useMemo(() => comparedRanges(month.monthKey, new Date(today)), [month.monthKey, today]);
  const now = useCategorySpending(range.now[0], range.now[1]);
  const before = useCategorySpending(range.before[0], range.before[1]);
  // Nothing to compare with in the first month of all.
  const changes = before.size ? categoryChanges(now, before) : [];
  const sum = flowTotals([month]);

  const from = new Date(range.before[0]);
  const day = (d: Date) => dateText(d, getLocale(), { month: 'short', day: 'numeric' });
  const against = range.days == null ? formatMonthYear(from) : `${day(from)} – ${day(new Date(range.before[1] - 1))}`;

  return (
    <View style={styles.card}>
      <View style={styles.between}>
        <Text style={styles.monthName} numberOfLines={1}>{formatMonthYear(firstOf(month.monthKey))}</Text>
        <Text style={[styles.monthSaved, { color: tone(sum.saved) }]}>{signed(sum.saved)}</Text>
      </View>
      <View style={styles.facts}>
        <Fact label={t('insights.spending.income')} value={own.money(sum.income, currency)} color={theme.accent} />
        <Fact label={t('insights.spending.spending')} value={formatMoney(sum.spending, currency)} color={theme.expense} />
        <Fact label={t('cashflow.saved')} value={share(sum.share)} color={sum.saved < 0 && !own.hidden ? theme.expense : theme.text1} />
      </View>

      {month.monthKey === monthKey(new Date()) && <Forecast />}

      {changes.length > 0 && (
        <View>
          <Text style={styles.label}>{t('cashflow.changed')}</Text>
          <Text style={styles.against}>{t('cashflow.comparedWith', { period: against })}</Text>
          {changes.map((c) => {
            const info = catInfo(c.id, 'expense');
            return (
              <View key={c.id} style={styles.change} accessible>
                <Text style={styles.changeName} numberOfLines={1}>{categories.find((x) => x.id === c.id)?.name ?? info.name}</Text>
                <Text style={styles.changeNow}>{formatMoney(c.now, currency)}</Text>
                <Text style={[styles.changeDiff, { color: c.diff > 0 ? theme.expense : theme.accent }]} numberOfLines={1} adjustsFontSizeToFit>
                  {sgn(c.diff > 0 ? '+' : '−')}{formatMoney(Math.abs(c.diff), currency)}
                </Text>
              </View>
            );
          })}
        </View>
      )}

      <Pressable
        style={styles.link}
        onPress={() => {
          kv.set('activityJumpToMonth', month.monthKey);
          router.replace('/(tabs)/activity' as never);
        }}
        accessibilityRole="button"
      >
        <Text style={styles.linkText}>{t('cashflow.seeActivity')}</Text>
        <MaterialCommunityIcons name={dirIcon('chevron-right')} size={18} color={theme.accent} />
      </Pressable>
    </View>
  );
}

/** Home's verdict for the running month: bills still to pay make it differ
 *  from what is saved so far. */
function Forecast() {
  const t = useT();
  const own = useOwnMoney();
  const { currency, result, plannedIncome } = useSafeToSpend();
  // Home gives no verdict without income either.
  if (plannedIncome <= 0) return null;
  const color = toneColor(result.tone);
  const whole = (n: number) => (Math.abs(n) < 100 ? own.money(n, currency, 0) : own.compact(n, currency));
  return (
    <View style={styles.dotRow} accessible>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.forecast, { color }]}>{verdictText(result, t, whole)}</Text>
    </View>
  );
}

function Fact({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={styles.fact} accessible>
      <Text style={styles.factLabel} numberOfLines={1}>{label}</Text>
      <Text style={[styles.factValue, { color }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}

function Dot({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.dotRow}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={styles.factLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  title: { flexShrink: 1, color: theme.text1, fontSize: sizes.xl, fontFamily: font.displayBold },
  periodRow: {
    flexDirection: 'row',
    marginHorizontal: spacing.lg,
    backgroundColor: theme.bg2,
    borderRadius: radii.pill,
    padding: 3,
  },
  periodBtn: { flex: 1, paddingVertical: 7, alignItems: 'center', borderRadius: radii.pill },
  periodBtnActive: { backgroundColor: theme.accent },
  periodText: { color: theme.text2, fontSize: sizes.sm, fontFamily: font.bodySemi },
  periodTextActive: { color: theme.bg },
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.md },
  hero: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md },
  heroShare: { maxWidth: '40%' },
  end: { textAlign: 'right' },
  label: { color: theme.text2, fontSize: sizes.xs, textTransform: 'uppercase', letterSpacing: tracking(0.5) },
  big: { color: theme.text1, fontSize: 32, fontFamily: font.displayBold },
  facts: { flexDirection: 'row', gap: spacing.md },
  fact: { flex: 1, gap: 2 },
  factLabel: { color: theme.text2, fontSize: sizes.xs },
  factValue: { fontSize: sizes.md, fontFamily: font.bodySemi },
  card: {
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: theme.bg2,
    borderWidth: 1,
    borderColor: theme.border,
    gap: spacing.md,
  },
  legend: { flexDirection: 'row', gap: spacing.md },
  dotRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  col: { alignItems: 'center', paddingVertical: 6, borderRadius: radii.md },
  colOn: { backgroundColor: `${theme.accent}22` },
  up: { height: BAR_ZONE, justifyContent: 'flex-end' },
  down: { height: BAR_ZONE },
  axis: { alignSelf: 'stretch', height: 1, backgroundColor: theme.border },
  barUp: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barDown: { backgroundColor: theme.expense, borderBottomLeftRadius: 4, borderBottomRightRadius: 4 },
  colSaved: { fontSize: 11, fontFamily: font.bodySemi, marginTop: 4, paddingHorizontal: 1 },
  colName: { color: theme.text2, fontSize: 11, paddingHorizontal: 1 },
  between: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.md },
  monthName: { flexShrink: 1, color: theme.text1, fontSize: sizes.lg, fontFamily: font.displayBold },
  monthSaved: { fontSize: sizes.lg, fontFamily: font.displayBold },
  forecast: { flexShrink: 1, fontSize: sizes.sm, fontFamily: font.bodySemi },
  against: { color: theme.text2, fontSize: sizes.xs, marginTop: 2, marginBottom: 4 },
  change: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 9, borderTopWidth: 1, borderTopColor: theme.border },
  changeName: { flex: 1, color: theme.text1, fontSize: sizes.md },
  changeNow: { color: theme.text2, fontSize: sizes.sm },
  changeDiff: { minWidth: 84, maxWidth: 120, textAlign: 'right', fontSize: sizes.md, fontFamily: font.bodySemi },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: theme.border },
  linkText: { color: theme.accent, fontSize: sizes.md, fontFamily: font.bodySemi },
  empty: {
    padding: spacing.xl,
    borderRadius: radii.lg,
    backgroundColor: theme.bg2,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyText: { color: theme.text3, fontSize: sizes.sm, textAlign: 'center' },
});
