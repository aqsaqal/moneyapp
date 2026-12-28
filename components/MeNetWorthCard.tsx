// Overview card for the Accounts tab — two faces, one card.
//   Net worth   a line of month-end net worth (tap → /net-worth)
//   Cash flow   saved per month, income up and spending down (tap → /insights)
//
// Both faces have the same rows and heights, so the accounts below do not
// jump when switching. Shared period; the chosen face persists per profile.
// Assets and debts are in the tiles under the card.

import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CartesianChart, Line, Area } from 'victory-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { theme, font, sizes, radii, spacing } from '@/constants/theme';
import type { CurrencyCode } from '@/constants/currency';
import { PERIODS, firstOf, type Period } from '@/components/MonthPage';
import { useMonthlyIncomeSpending } from '@/hooks/useMonthlyIncomeSpending';
import { useMonthlyNetWorth, type NetWorthMonth } from '@/hooks/useMonthlyNetWorth';
import { HIDDEN_PERCENT, useOwnMoney } from '@/hooks/useOwnMoney';
import { useT } from '@/hooks/useT';
import { flowTotals, fromFirstEntry, type FlowMonth } from '@/utils/cashFlow';
import { dirIcon, mirrored, sgn, tracking } from '@/utils/direction';
import { getLocale } from '@/utils/i18n';
import { dateText } from '@/utils/intlLocale';
import { kv } from '@/utils/kv';

type Face = 'net' | 'flow';

const CHART_H = 100;
const LABELS_H = 18;

export function MeNetWorthCard({ initialFace }: { initialFace?: Face } = {}) {
  const t = useT();
  const [period, setPeriod] = useState<Period>(6);
  const [face, setFace] = useState<Face>(() => (kv.get('accountsOverviewFace') === 'flow' ? 'flow' : 'net'));
  const pickFace = (f: Face) => { kv.set('accountsOverviewFace', f); setFace(f); };
  React.useEffect(() => {
    if (initialFace) pickFace(initialFace);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFace]);

  return (
    <View style={styles.card}>
      {/* Wraps to two rows where the words are long. */}
      <View style={styles.controls}>
        <View style={styles.pills}>
          {(['net', 'flow'] as Face[]).map((f) => (
            <Pressable
              key={f}
              onPress={() => pickFace(f)}
              style={[styles.faceBtn, face === f && styles.faceBtnActive]}
              hitSlop={4}
              accessibilityRole="tab"
              accessibilityState={{ selected: face === f }}
            >
              <Text style={[styles.pillText, face === f && styles.faceTextActive]}>
                {t(f === 'net' ? 'netWorth.face.netWorth' : 'netWorth.face.cashFlow')}
              </Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.pills}>
          {PERIODS.map((p) => {
            const active = p.value === period;
            return (
              <Pressable
                key={p.value}
                onPress={() => setPeriod(p.value)}
                style={[styles.periodBtn, active && styles.periodBtnActive]}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.pillText, active && styles.periodTextActive]}>{t(p.labelKey)}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      {face === 'net' ? <NetFace period={period} /> : <FlowFace period={period} />}
    </View>
  );
}

function NetFace({ period }: { period: Period }) {
  const t = useT();
  const own = useOwnMoney();
  const currency = (kv.get('currency') ?? 'USD') as CurrencyCode;
  const data = useMonthlyNetWorth(period);
  const title = t('netWorth.title');
  if (data.length < 2) return <Body route="/net-worth" period={period} label={title} empty={t('netWorth.empty')} />;

  const first = data[0].net;
  const last = data[data.length - 1].net;
  const delta = last - first;
  const up = delta >= 0;
  const color = up ? theme.accent : theme.expense;
  const pct = own.hidden || first === 0 ? '' : ` (${up ? '↑' : '↓'}${Math.abs((delta / first) * 100).toFixed(1)}%)`;

  return (
    <Body
      route="/net-worth"
      period={period}
      label={title}
      value={`${own.minus(last)}${own.money(last, currency)}`}
      valueColor={theme.text1}
      strong={`${own.plusMinus(delta)}${own.money(Math.abs(delta), currency)}${pct}`}
      strongColor={color}
      rest={lowerFirst(t('netWorth.windowMonths', { n: data.length }))}
    >
      <NetLine data={data} color={color} />
      <MonthLabels keys={data.map((d) => d.monthKey)} atEdges />
    </Body>
  );
}

function NetLine({ data, color }: { data: NetWorthMonth[]; color: string }) {
  return (
    <View style={[{ height: CHART_H }, mirrored]}>
      <CartesianChart
        data={data.map((d, i) => ({ i, net: d.net }))}
        xKey="i"
        yKeys={['net']}
        domainPadding={{ top: 12, bottom: 12 }}
        xAxis={{ lineWidth: 0 }}
        yAxis={[{ lineWidth: 0 }]}
        frame={{ lineWidth: 0 }}
      >
        {({ points, chartBounds }) => (
          <>
            <Area points={points.net} y0={chartBounds.bottom} color={`${color}33`} animate={{ type: 'timing', duration: 300 }} />
            <Line points={points.net} color={color} strokeWidth={2} animate={{ type: 'timing', duration: 300 }} />
          </>
        )}
      </CartesianChart>
    </View>
  );
}

function FlowFace({ period }: { period: Period }) {
  const t = useT();
  const own = useOwnMoney();
  const currency = (kv.get('currency') ?? 'USD') as CurrencyCode;
  const all = useMonthlyIncomeSpending(period);
  const months = period === 96 ? fromFirstEntry(all) : all;
  const label = `${t('cashflow.saved')} · ${t('cashflow.perMonth')}`;
  if (months.every((m) => m.income === 0 && m.spending === 0)) {
    return <Body route="/insights" period={period} label={label} empty={t('insights.spending.empty')} />;
  }

  const { perMonth, share } = flowTotals(months);
  const percent = own.hidden ? HIDDEN_PERCENT : `${(share ?? 0) < 0 ? sgn('−') : ''}${Math.round(Math.abs(share ?? 0) * 100)}%`;
  const rest = lowerFirst(t('netWorth.windowMonths', { n: months.length }));
  return (
    <Body
      route="/insights"
      period={period}
      label={label}
      value={`${own.plusMinus(perMonth)}${own.money(Math.abs(perMonth), currency)}`}
      // Red stars would give an overspent period away.
      valueColor={perMonth < 0 && !own.hidden ? theme.expense : theme.accent}
      strong={share == null ? undefined : percent}
      strongColor={theme.text1}
      rest={share == null ? rest : `${lowerFirst(t('cashflow.ofIncome'))} · ${rest}`}
      restJoined={share != null}
    >
      <FlowBars months={months} hidden={own.hidden} />
      <MonthLabels keys={months.map((m) => m.monthKey)} />
    </Body>
  );
}

/** The Cash flow page's columns in small: all months in one width. */
function FlowBars({ months, hidden }: { months: FlowMonth[]; hidden: boolean }) {
  const half = (CHART_H - 1) / 2;
  // Hidden amounts: income is a grey bar of full height, or it could be read
  // off beside the spending.
  const top = Math.max(1, ...months.map((m) => (hidden ? m.spending : Math.max(m.income, m.spending))));
  const h = (n: number) => (n > 0 ? Math.max(1, (n / top) * half) : 0);
  return (
    <View style={styles.bars}>
      <View style={styles.axis} />
      {months.map((m) => (
        <View key={m.monthKey} style={styles.barCol}>
          <View style={[styles.half, { height: half, justifyContent: 'flex-end' }]}>
            <View style={[styles.barUp, hidden ? { height: half, backgroundColor: theme.bg3 } : { height: h(m.income) }]} />
          </View>
          <View style={[styles.half, { height: half, marginTop: 1 }]}>
            <View style={[styles.barDown, { height: h(m.spending) }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Month names under a chart: each one while they fit, else four of them
 *  with the year. `atEdges`: the first and last point touch the sides. */
function MonthLabels({ keys, atEdges }: { keys: string[]; atEdges?: boolean }) {
  const name = (key: string, year: boolean) =>
    dateText(firstOf(key), getLocale(), year ? { month: 'short', year: 'numeric' } : { month: 'short' });
  const n = keys.length;
  const each = atEdges ? n <= 6 : n <= 12;
  const shown = each ? keys : [0, 1, 2, 3].map((i) => keys[Math.round((i * (n - 1)) / 3)]);
  const spread = atEdges || !each;
  return (
    <View style={[styles.labels, spread && { justifyContent: 'space-between' }]}>
      {shown.map((k) => (
        <Text key={k} style={[styles.month, !spread && { flex: 1 }]} numberOfLines={1} adjustsFontSizeToFit={!spread}>
          {name(k, n > 12)}
        </Text>
      ))}
    </View>
  );
}

/** Figure, one line under it and the chart; a tap opens the full page. */
function Body({ route, period, label, value, valueColor, strong, strongColor, rest, restJoined, empty, children }: {
  route: '/net-worth' | '/insights';
  period: Period;
  label: string;
  value?: string;
  valueColor?: string;
  strong?: string;
  strongColor?: string;
  rest?: string;
  /** `rest` goes on with the sentence, so no dot in between. */
  restJoined?: boolean;
  empty?: string;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.push({ pathname: route, params: { months: String(period) } } as never)}
      style={styles.body}
      accessibilityRole="button"
      accessibilityLabel={[label, value, [strong, rest].filter(Boolean).join(' '), empty].filter(Boolean).join(', ')}
    >
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label} numberOfLines={1}>{label}</Text>
          {value != null && <Text style={[styles.value, { color: valueColor }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>}
          {rest != null && (
            <Text style={styles.sub} numberOfLines={1} adjustsFontSizeToFit>
              {strong != null && <Text style={{ color: strongColor, fontFamily: font.bodySemi }}>{strong}</Text>}
              {strong != null && (restJoined ? ' ' : ' · ')}
              {rest}
            </Text>
          )}
        </View>
        <MaterialCommunityIcons name={dirIcon('chevron-right')} size={22} color={theme.text3} />
      </View>
      {empty != null ? <Text style={styles.empty}>{empty}</Text> : children}
    </Pressable>
  );
}

/** The labels start with a capital; here they go on after a figure. */
const lowerFirst = (s: string) => s.charAt(0).toLocaleLowerCase(getLocale()) + s.slice(1);

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: theme.bg2,
    borderWidth: 1,
    borderColor: theme.border,
    gap: spacing.md,
  },
  controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  pills: { flexDirection: 'row', backgroundColor: theme.bg3, borderRadius: radii.pill, padding: 2, gap: 2 },
  faceBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radii.pill },
  faceBtnActive: { backgroundColor: theme.bg1 },
  faceTextActive: { color: theme.text1 },
  periodBtn: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: radii.pill },
  periodBtnActive: { backgroundColor: theme.accent },
  periodTextActive: { color: theme.bg },
  pillText: { color: theme.text2, fontSize: 11, fontFamily: font.bodySemi },
  body: { gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { color: theme.text2, fontSize: sizes.xs, textTransform: 'uppercase', letterSpacing: tracking(0.5) },
  value: { fontSize: 26, fontFamily: font.displayBold },
  sub: { color: theme.text2, fontSize: sizes.sm },
  bars: { height: CHART_H, flexDirection: 'row' },
  axis: { position: 'absolute', left: 0, right: 0, top: (CHART_H - 1) / 2, height: 1, backgroundColor: theme.border },
  barCol: { flex: 1, alignItems: 'center' },
  half: { width: '56%', maxWidth: 22 },
  barUp: { backgroundColor: theme.accent, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  barDown: { backgroundColor: theme.expense, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
  labels: { flexDirection: 'row', height: LABELS_H, alignItems: 'center' },
  month: { color: theme.text2, fontSize: 11, textAlign: 'center' },
  empty: { minHeight: CHART_H, color: theme.text2, fontSize: sizes.sm },
});
