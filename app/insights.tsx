// Cash flow — opened from the Cash flow face of the Accounts overview card.
//
//   Top     what was saved in the period, as money and as a part of income
//   Chart   one column per month: income up, spending down, saved below
//   Month   the tapped month (the latest at first) and which categories
//           moved most against the month before
//
// Hidden amounts: income and savings turn into stars and the income bars
// lose their height, or they could be read off beside the spending.

import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, spacing, font, sizes } from '@/constants/theme';
import { catInfo } from '@/constants/categories';
import { formatMoney, formatShortNumber, type CurrencyCode } from '@/constants/currency';
import { Fact, Legend, MonthColumns, MonthPage, firstOf, pageStyles, periodFrom, type Period } from '@/components/MonthPage';
import { toneColor, verdictText } from '@/components/SafeToSpendCard';
import { useCategoriesWithMeta } from '@/hooks/useAppData';
import { useCategorySpending, useMonthlyIncomeSpending } from '@/hooks/useMonthlyIncomeSpending';
import { HIDDEN_PERCENT, useOwnMoney } from '@/hooks/useOwnMoney';
import { useSafeToSpend } from '@/hooks/useSafeToSpend';
import { useT } from '@/hooks/useT';
import { categoryChanges, comparedRanges, flowTotals, fromFirstEntry, type FlowMonth } from '@/utils/cashFlow';
import { dirIcon, sgn } from '@/utils/direction';
import { formatMonthYear, monthKey } from '@/utils/format';
import { getLocale } from '@/utils/i18n';
import { dateText } from '@/utils/intlLocale';
import { kv } from '@/utils/kv';

export default function CashFlowScreen() {
  const t = useT();
  const own = useOwnMoney();
  const { months: asked } = useLocalSearchParams<{ months?: string }>();
  const currency = (kv.get('currency') ?? 'USD') as CurrencyCode;
  const [period, setPeriod] = useState<Period>(() => periodFrom(asked));
  const [picked, setPicked] = useState<string | null>(null);

  const all = useMonthlyIncomeSpending(period);
  const months = useMemo(() => (period === 96 ? fromFirstEntry(all) : all), [all, period]);
  const sum = flowTotals(months);
  // A month outside a shorter period falls back to the latest.
  const month = months.find((m) => m.monthKey === picked) ?? months[months.length - 1];

  const signed = (n: number) => `${own.plusMinus(n)}${own.money(Math.abs(n), currency)}`;
  const share = (n: number | null) =>
    n == null ? '–' : own.hidden ? HIDDEN_PERCENT : `${n < 0 ? sgn('−') : ''}${Math.round(Math.abs(n) * 100)}%`;
  // Red stars would give an overspent month away.
  const tone = (n: number) => (n < 0 && !own.hidden ? theme.expense : theme.accent);

  const title = t('netWorth.face.cashFlow');
  if (!month || months.every((m) => m.income === 0 && m.spending === 0)) {
    return <MonthPage title={title} period={period} onPeriod={setPeriod} empty={t('insights.spending.empty')} />;
  }

  return (
    <MonthPage title={title} period={period} onPeriod={setPeriod}>
      <View style={pageStyles.hero}>
        <View style={{ flex: 1 }} accessible>
          <Text style={pageStyles.label}>{t('cashflow.saved')} · {t('netWorth.windowMonths', { n: months.length })}</Text>
          <Text style={[pageStyles.big, { color: tone(sum.saved) }]} numberOfLines={1} adjustsFontSizeToFit>{signed(sum.saved)}</Text>
        </View>
        <View style={styles.heroShare} accessible>
          <Text style={[pageStyles.label, pageStyles.end]}>{t('cashflow.ofIncome')}</Text>
          <Text style={[pageStyles.big, pageStyles.end, sum.saved < 0 && { color: own.hidden ? theme.text1 : theme.expense }]} numberOfLines={1}>{share(sum.share)}</Text>
        </View>
      </View>
      <View style={pageStyles.facts}>
        <Fact label={t('insights.spending.income')} value={own.money(sum.income, currency)} color={theme.accent} />
        <Fact label={t('insights.spending.spending')} value={formatMoney(sum.spending, currency)} color={theme.expense} />
        <Fact label={t('cashflow.perMonth')} value={signed(sum.perMonth)} color={tone(sum.perMonth)} />
      </View>

      <View style={pageStyles.card}>
        <Legend items={[
          { color: theme.accent, label: t('insights.spending.income') },
          { color: theme.expense, label: t('insights.spending.spending') },
        ]} />
        <MonthColumns
          months={months.map((m) => {
            const saved = m.income - m.spending;
            return {
              monthKey: m.monthKey,
              up: own.hidden ? null : m.income,
              down: m.spending,
              note: own.hidden || (m.income === 0 && m.spending === 0) ? '' : `${sgn(saved < 0 ? '−' : '+')}${formatShortNumber(saved, currency)}`,
              noteColor: tone(saved),
              spoken: `${t('insights.spending.spending')} ${formatMoney(m.spending, currency)}`,
            };
          })}
          selected={month.monthKey}
          onPick={setPicked}
          upColor={theme.accent}
        />
      </View>

      <MonthPanel key={month.monthKey} month={month} currency={currency} signed={signed} share={share} tone={tone} />
    </MonthPage>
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
    <View style={pageStyles.card}>
      <View style={pageStyles.between}>
        <Text style={pageStyles.monthName} numberOfLines={1}>{formatMonthYear(firstOf(month.monthKey))}</Text>
        <Text style={[pageStyles.monthTotal, { color: tone(sum.saved) }]}>{signed(sum.saved)}</Text>
      </View>
      <View style={pageStyles.facts}>
        <Fact label={t('insights.spending.income')} value={own.money(sum.income, currency)} color={theme.accent} />
        <Fact label={t('insights.spending.spending')} value={formatMoney(sum.spending, currency)} color={theme.expense} />
        <Fact label={t('cashflow.saved')} value={share(sum.share)} color={sum.saved < 0 && !own.hidden ? theme.expense : theme.text1} />
      </View>

      {month.monthKey === monthKey(new Date()) && <Forecast />}

      {changes.length > 0 && (
        <View>
          <Text style={pageStyles.label}>{t('cashflow.changed')}</Text>
          <Text style={pageStyles.against}>{t('cashflow.comparedWith', { period: against })}</Text>
          {changes.map((c) => {
            const info = catInfo(c.id, 'expense');
            return (
              <View key={c.id} style={pageStyles.change} accessible>
                <Text style={pageStyles.changeName} numberOfLines={1}>{categories.find((x) => x.id === c.id)?.name ?? info.name}</Text>
                <Text style={pageStyles.changeNow}>{formatMoney(c.now, currency)}</Text>
                <Text style={[pageStyles.changeDiff, { color: c.diff > 0 ? theme.expense : theme.accent }]} numberOfLines={1} adjustsFontSizeToFit>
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

const styles = StyleSheet.create({
  heroShare: { maxWidth: '40%' },
  dotRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  forecast: { flexShrink: 1, fontSize: sizes.sm, fontFamily: font.bodySemi },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: theme.border },
  linkText: { color: theme.accent, fontSize: sizes.md, fontFamily: font.bodySemi },
});
