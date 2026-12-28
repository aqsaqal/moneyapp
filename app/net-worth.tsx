// Net worth — opened from the Net worth face of the Accounts overview card.
//
//   Top     net worth now, and how it changed over the period
//   Chart   one column per month: assets up, debts down, the change below
//   Month   the tapped month (the latest at first) and which accounts moved
//           it; a tap opens the account
//
// Months come from the daily snapshots. Hidden amounts: every figure turns
// into stars and all bars are grey and equally high.

import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, sizes } from '@/constants/theme';
import { formatShortNumber, type CurrencyCode } from '@/constants/currency';
import { Fact, Legend, MonthColumns, MonthPage, firstOf, pageStyles, periodFrom, type Period } from '@/components/MonthPage';
import { useMonthlyNetWorth, type NetWorthMonth } from '@/hooks/useMonthlyNetWorth';
import { useNetWorthMoves } from '@/hooks/useNetWorthMoves';
import { useOwnMoney } from '@/hooks/useOwnMoney';
import { useT } from '@/hooks/useT';
import { dirIcon, sgn } from '@/utils/direction';
import { formatMonthYear, monthKey } from '@/utils/format';
import { kv } from '@/utils/kv';
import { monthsApart } from '@/utils/netWorthMoves';

export default function NetWorthScreen() {
  const t = useT();
  const own = useOwnMoney();
  const { months: asked } = useLocalSearchParams<{ months?: string }>();
  const currency = (kv.get('currency') ?? 'USD') as CurrencyCode;
  const [period, setPeriod] = useState<Period>(() => periodFrom(asked));
  const [picked, setPicked] = useState<string | null>(null);

  // One month more than "All", so a period's first month has one before it.
  const history = useMonthlyNetWorth(97);
  const today = monthKey(new Date());
  const months = history.filter((m) => monthsApart(m.monthKey, today) < period);

  const title = t('netWorth.title');
  if (months.length < 2) {
    return <MonthPage title={title} period={period} onPeriod={setPeriod} empty={t('netWorth.empty')} />;
  }

  const first = months[0];
  const last = months[months.length - 1];
  const month = months.find((m) => m.monthKey === picked) ?? last;
  const change = last.net - first.net;
  const perMonth = change / Math.max(1, monthsApart(first.monthKey, last.monthKey));
  // Colours give a sign away as well, so hidden amounts have none.
  const tone = (n: number) => (own.hidden ? theme.text1 : n < 0 ? theme.expense : theme.accent);
  const signed = (n: number, digits?: number) => `${own.plusMinus(n)}${own.money(Math.abs(n), currency, digits)}`;

  return (
    <MonthPage title={title} period={period} onPeriod={setPeriod}>
      <View style={pageStyles.hero}>
        <View style={{ flex: 1 }} accessible>
          <Text style={pageStyles.label} numberOfLines={1}>{title}</Text>
          <Text style={pageStyles.big} numberOfLines={1} adjustsFontSizeToFit>{own.minus(last.net)}{own.money(last.net, currency, 0)}</Text>
        </View>
        <View style={{ flex: 1 }} accessible>
          <Text style={[pageStyles.label, pageStyles.end]} numberOfLines={1}>{t('netWorth.windowMonths', { n: months.length })}</Text>
          <Text style={[pageStyles.big, pageStyles.end, { color: tone(change) }]} numberOfLines={1} adjustsFontSizeToFit>{signed(change, 0)}</Text>
        </View>
      </View>
      <View style={pageStyles.facts}>
        <Fact label={t('netWorth.assets')} value={own.money(last.assets, currency, 0)} color={theme.text1} />
        <Debts amount={last.debt} currency={currency} />
        <Fact label={t('cashflow.perMonth')} value={signed(perMonth, 0)} color={tone(perMonth)} />
      </View>

      <View style={pageStyles.card}>
        <Legend items={[
          { color: theme.indigo, label: t('netWorth.assets') },
          { color: theme.expense, label: t('netWorth.debts') },
        ]} />
        <MonthColumns
          months={months.map((m, i) => {
            // The first column stays blank: the period's change starts from it.
            const diff = i > 0 ? m.net - months[i - 1].net : 0;
            return {
              monthKey: m.monthKey,
              up: own.hidden ? null : m.assets,
              down: own.hidden ? null : m.debt,
              note: own.hidden || i === 0 ? '' : `${sgn(diff < 0 ? '−' : '+')}${formatShortNumber(diff, currency)}`,
              noteColor: tone(diff),
              spoken: own.hidden ? undefined : `${title} ${own.minus(m.net)}${own.money(m.net, currency)}`,
            };
          })}
          selected={month.monthKey}
          onPick={setPicked}
          upColor={theme.indigo}
        />
      </View>

      <MonthPanel
        month={month}
        before={history[history.indexOf(month) - 1]}
        currency={currency}
        signed={signed}
        tone={tone}
      />
    </MonthPage>
  );
}

function Debts({ amount, currency }: { amount: number; currency: CurrencyCode }) {
  const t = useT();
  const own = useOwnMoney();
  return (
    <Fact
      label={t('netWorth.debts')}
      value={`${own.minus(-amount)}${own.money(amount, currency, 0)}`}
      color={amount > 0 && !own.hidden ? theme.expense : theme.text1}
    />
  );
}

function MonthPanel({ month, before, currency, signed, tone }: {
  month: NetWorthMonth;
  before: NetWorthMonth | undefined;
  currency: CurrencyCode;
  signed: (n: number) => string;
  tone: (n: number) => string;
}) {
  const t = useT();
  const router = useRouter();
  const own = useOwnMoney();
  const { accounts, other } = useNetWorthMoves(month, before);

  return (
    <View style={pageStyles.card}>
      <View style={pageStyles.between}>
        <Text style={pageStyles.monthName} numberOfLines={1}>{formatMonthYear(firstOf(month.monthKey))}</Text>
        {before && <Text style={[pageStyles.monthTotal, { color: tone(month.net - before.net) }]}>{signed(month.net - before.net)}</Text>}
      </View>
      <View style={pageStyles.facts}>
        <Fact label={t('netWorth.title')} value={`${own.minus(month.net)}${own.money(month.net, currency, 0)}`} color={theme.text1} />
        <Fact label={t('netWorth.assets')} value={own.money(month.assets, currency, 0)} color={theme.text1} />
        <Debts amount={month.debt} currency={currency} />
      </View>

      {before && (accounts.length > 0 || other !== 0) && (
        <View>
          <Text style={pageStyles.label}>{t('netWorth.moved')}</Text>
          {/* Months without a snapshot are skipped, so name the one compared with. */}
          <Text style={pageStyles.against}>{t('cashflow.comparedWith', { period: formatMonthYear(firstOf(before.monthKey)) })}</Text>
          {accounts.map(({ account, balance, diff }) => (
            <Pressable
              key={account.id}
              style={pageStyles.change}
              onPress={() => router.push(`/account/${account.id}` as never)}
              accessibilityRole="button"
            >
              <Text style={pageStyles.changeName} numberOfLines={1}>{account.name}</Text>
              <Text style={pageStyles.changeNow}>{own.minus(balance)}{own.money(balance, (account.currency ?? currency) as CurrencyCode)}</Text>
              <Text style={[pageStyles.changeDiff, { color: tone(diff) }]} numberOfLines={1} adjustsFontSizeToFit>{signed(diff)}</Text>
              <MaterialCommunityIcons name={dirIcon('chevron-right')} size={16} color={theme.text3} style={styles.chevron} />
            </Pressable>
          ))}
          {other !== 0 && (
            <View style={pageStyles.change} accessible>
              <View style={{ flex: 1 }}>
                <Text style={styles.other}>{t('netWorth.other')}</Text>
                <Text style={styles.hint}>{t('netWorth.otherHint')}</Text>
              </View>
              <Text style={[pageStyles.changeDiff, { color: tone(other) }]} numberOfLines={1} adjustsFontSizeToFit>{signed(other)}</Text>
              <View style={[styles.chevron, { width: 16 }]} />
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  chevron: { marginStart: -8 },
  other: { color: theme.text1, fontSize: sizes.md },
  hint: { color: theme.text2, fontSize: sizes.xs, marginTop: 2 },
});
