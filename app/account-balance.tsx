// One account's balance — opened from the chart on the account page.
//
//   Top     the balance (or that of the day under the finger) and its change
//   Chart   day by day; slide a finger over it
//   Months  end balance and change; a tap shows what came in and went out

import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, spacing, sizes } from '@/constants/theme';
import { formatMoney, type CurrencyCode } from '@/constants/currency';
import { BalanceChart } from '@/components/BalanceChart';
import { ACCOUNT_PERIODS, Fact, MonthPage, firstOf, pageStyles, periodFrom, type Period } from '@/components/MonthPage';
import { useAccountHistory } from '@/hooks/useAccountHistory';
import { useAccounts } from '@/hooks/useAppData';
import { useOwnMoney } from '@/hooks/useOwnMoney';
import { useT } from '@/hooks/useT';
import type { AccountMonth, BalancePoint } from '@/utils/accountHistory';
import { sgn } from '@/utils/direction';
import { formatMonthYear } from '@/utils/format';
import { getLocale } from '@/utils/i18n';
import { dateText } from '@/utils/intlLocale';
import { kv } from '@/utils/kv';

export default function AccountBalanceScreen() {
  const t = useT();
  const own = useOwnMoney();
  const { id, months: asked } = useLocalSearchParams<{ id: string; months?: string }>();
  const account = useAccounts({ includeArchived: true }).find((a) => a.id === id);
  const [period, setPeriod] = useState<Period>(() => periodFrom(asked, ACCOUNT_PERIODS));
  const [picked, setPicked] = useState<BalancePoint | null>(null);
  const { days, months, since } = useAccountHistory(account, period);

  const page = { title: account?.name ?? '', period, onPeriod: setPeriod, periods: ACCOUNT_PERIODS };
  if (!account) return <MonthPage {...page} empty={t('account.notFound')} />;
  if (since == null) return <MonthPage {...page} empty={t('account.chart.empty')} />;

  const currency = (account.currency ?? kv.get('currency') ?? 'USD') as CurrencyCode;
  const shown = picked ?? days[days.length - 1];
  const change = days[days.length - 1].balance - days[0].balance;
  const low = days.reduce((m, p) => Math.min(m, p.balance), Infinity);
  const high = days.reduce((m, p) => Math.max(m, p.balance), -Infinity);
  // Colours give a sign away as well, so hidden amounts have none.
  const tone = (n: number) => (own.hidden ? theme.text1 : n < 0 ? theme.expense : theme.accent);
  const balance = (n: number, digits?: number) => `${own.minus(n)}${own.money(n, currency, digits)}`;
  const signed = (n: number, digits?: number) => `${own.plusMinus(n)}${own.money(Math.abs(n), currency, digits)}`;
  const perMonth = change / Math.max(1, months.length);

  return (
    <MonthPage {...page}>
      <View style={pageStyles.hero}>
        <View style={{ flex: 1 }} accessible>
          <Text style={pageStyles.label} numberOfLines={1}>
            {t('account.chart.title')}
            {picked && ` · ${dateText(new Date(picked.date), getLocale(), { month: 'short', day: 'numeric' })}`}
          </Text>
          <Text style={pageStyles.big} numberOfLines={1} adjustsFontSizeToFit>{balance(shown.balance, 0)}</Text>
        </View>
        <View style={{ flex: 1 }} accessible>
          <Text style={[pageStyles.label, pageStyles.end]} numberOfLines={1}>
            {period === 1 ? t('account.chart.subtitle.1m') : t('netWorth.windowMonths', { n: months.length })}
          </Text>
          <Text style={[pageStyles.big, pageStyles.end, { color: tone(change) }]} numberOfLines={1} adjustsFontSizeToFit>{signed(change, 0)}</Text>
        </View>
      </View>
      <View style={pageStyles.facts}>
        <Fact label={t('account.chart.min')} value={balance(low, 0)} color={theme.text1} />
        <Fact label={t('account.chart.max')} value={balance(high, 0)} color={theme.text1} />
        {period !== 1 && <Fact label={t('cashflow.perMonth')} value={signed(perMonth, 0)} color={tone(perMonth)} />}
      </View>

      <View style={pageStyles.card}>
        <BalanceChart days={days} color={account.color} currency={currency} height={190} picked={picked} onScrub={setPicked} />
      </View>

      <View style={pageStyles.card}>
        <View>
          <Text style={[pageStyles.label, { marginBottom: spacing.sm }]}>{t('account.chart.months')}</Text>
          {months.map((m, i) => (
            <MonthRow key={m.monthKey} month={m} currency={currency} balance={balance} signed={signed} tone={tone} openAtFirst={i === 0} />
          ))}
        </View>
      </View>
    </MonthPage>
  );
}

function MonthRow({ month: m, currency, balance, signed, tone, openAtFirst }: {
  month: AccountMonth;
  currency: CurrencyCode;
  balance: (n: number) => string;
  signed: (n: number) => string;
  tone: (n: number) => string;
  openAtFirst: boolean;
}) {
  const t = useT();
  const own = useOwnMoney();
  const [open, setOpen] = useState(openAtFirst);
  // As on the account page: only income is hidden, what goes out stays.
  const out = (n: number) => `${n > 0 ? sgn('−') : ''}${formatMoney(n, currency)}`;
  const { income, expense } = m.flow;
  return (
    <View>
      <Pressable
        style={pageStyles.change}
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Text style={pageStyles.changeName} numberOfLines={1}>{formatMonthYear(firstOf(m.monthKey))}</Text>
        <Text style={pageStyles.changeNow}>{balance(m.balance)}</Text>
        <Text style={[pageStyles.changeDiff, { color: m.change === 0 ? theme.text2 : tone(m.change) }]} numberOfLines={1} adjustsFontSizeToFit>
          {m.change === 0 ? own.money(0, currency) : signed(m.change)}
        </Text>
        <MaterialCommunityIcons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={theme.text3} style={{ marginStart: -8 }} />
      </Pressable>
      {open && (
        <View style={styles.detail}>
          <View style={pageStyles.facts}>
            <Fact
              label={t('analytics.income')}
              value={income > 0 ? signed(income) : own.money(0, currency)}
              color={income > 0 ? theme.accent : theme.text2}
            />
            <Fact label={t('analytics.expense')} value={out(expense)} color={expense > 0 ? theme.text1 : theme.text2} />
          </View>
          <View style={pageStyles.facts}>
            <Fact
              label={t('account.flow.in')}
              value={`${m.flow.in > 0 ? sgn('+') : ''}${formatMoney(m.flow.in, currency)}`}
              color={m.flow.in > 0 ? theme.transfer : theme.text2}
            />
            <Fact label={t('account.flow.out')} value={out(m.flow.out)} color={m.flow.out > 0 ? theme.transfer : theme.text2} />
          </View>
          {m.corrected !== 0 && <Fact label={t('account.flow.corrected')} value={signed(m.corrected)} color={tone(m.corrected)} />}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  detail: { gap: spacing.sm, paddingBottom: spacing.md, paddingTop: 2, minHeight: sizes.xl },
});
