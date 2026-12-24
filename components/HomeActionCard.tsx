// HomeActionStrip — "Upcoming reminders" on Home: a row of small cards.
//
//   1. The running event or trip
//   2. Overdue bills (oldest first)
//   3. The category most over its budget
//   4. Bills due within two weeks (soonest first)
//   5. A category far above its usual month
//   6. (islamic) hawl due / approaching
//
// A card opens Plan, Activity or the event; × hides it for the rest of
// today (kv, per profile). Nothing is rendered when there is nothing to say.
//
// Tone: factual + brief. No "great job!" or "keep going!" — those rub
// against the cultural review checklist (Westernism / gamification).

import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, font, sizes, radii, spacing, activeThemeIsLight } from '@/constants/theme';
import { formatMoney, type CurrencyCode } from '@/constants/currency';
import {
  useBudgets,
  useMonthTotalsByCategory,
  useRecurring,
  usePaidItemsForMonth,
  useEvents,
  useEventSpentMap,
  eventCoversDate,
  eventDayCount,
} from '@/hooks/useAppData';
import { useInsights } from '@/hooks/useInsights';
import { useT } from '@/hooks/useT';
import { catInfo } from '@/constants/categories';
import { monthKey } from '@/utils/format';
import { kv } from '@/utils/kv';

const DISMISS_KEY = 'homeDismissedActions';
const MAX_CARDS = 8;
const DAYS_AHEAD = 14;
const BILLS = '/plan?segment=bills';

interface Insight {
  kind: 'event' | 'overbudget' | 'bill-soon' | 'bill-overdue' | 'hawl-approaching' | 'hawl-due' | 'category-spike';
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  iconColor: string;
  title: string;
  detail: string;
  /** Where tapping the card sends the user. Defaults to /plan. */
  route?: string;
}

/** Stable id for dismissals: kind + title (title carries the name). */
function insightId(i: Insight): string {
  return `${i.kind}|${i.title}`;
}

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function HomeActionStrip() {
  const router = useRouter();
  const t = useT();
  const { width } = useWindowDimensions();
  const currency = (kv.get('currency') ?? 'USD') as CurrencyCode;
  const key = monthKey();
  const budgets = useBudgets();
  const totals = useMonthTotalsByCategory(key, 'expense');
  const recurring = useRecurring();
  const paid = usePaidItemsForMonth(key);
  const now = new Date();
  const paidNext = usePaidItemsForMonth(monthKey(new Date(now.getFullYear(), now.getMonth() + 1, 1)));
  const events = useEvents();
  const eventSpent = useEventSpentMap();
  const { spike } = useInsights();

  const insights = useMemo<Insight[]>(() => {
    const out: Insight[] = [];
    const today = new Date();
    const dom = today.getDate();
    const totalsMap = new Map(totals.map((tot) => [tot.category, tot.total]));

    // 1. A running event or trip: what it has cost so far.
    const nowMs = today.getTime();
    const ev = events.find((e) => eventCoversDate(e, nowMs));
    if (ev) {
      const days = eventDayCount(ev);
      const day = Math.min(days, Math.max(1, Math.floor((nowMs - ev.startDate) / 86_400_000) + 1));
      out.push({
        kind: 'event',
        icon: ev.icon as Insight['icon'],
        iconColor: ev.color,
        title: ev.name,
        detail: `${formatMoney(eventSpent.get(ev.id) ?? 0, currency)} · ${t('events.status.dayOf', { d: day, n: days })}`,
        route: `/event/${ev.id}`,
      });
    }

    // 2. Overdue: past their day this month and unpaid, oldest first.
    const dim = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
    const paidIds = new Set(paid.map((p) => p.recurringId));
    const paidNextIds = new Set(paidNext.map((p) => p.recurringId));
    const bills = recurring.filter((r) => r.type === 'expense');
    // "Day 31" falls on the last day of a shorter month.
    const dueDay = (r: { dayOfMonth: number }) => Math.min(r.dayOfMonth, dim);
    const amountOf = (r: { amount: number; currency: string | null }) =>
      formatMoney(r.amount, (r.currency ?? currency) as CurrencyCode);
    bills
      .filter((r) => !paidIds.has(r.id) && dueDay(r) < dom)
      .sort((a, b) => dueDay(a) - dueDay(b))
      .forEach((r) => out.push({
        kind: 'bill-overdue',
        icon: 'alert',
        iconColor: theme.expense,
        title: t('homeAction.overdue.title', { name: r.name }),
        detail: t('homeAction.overdue.detail', { amount: amountOf(r), dom: r.dayOfMonth }),
        route: BILLS,
      }));

    // Over-budget — pick the category that's overshot the most (in $).
    type OverBudget = { name: string; overBy: number; limit: number; spent: number };
    let topOver: OverBudget | null = null;
    for (const b of budgets) {
      const spent = totalsMap.get(b.category) ?? 0;
      if (spent > b.limit) {
        const overBy = spent - b.limit;
        if (!topOver || overBy > topOver.overBy) {
          topOver = { name: catInfo(b.category).name, overBy, limit: b.limit, spent };
        }
      }
    }
    if (topOver) {
      out.push({
        kind: 'overbudget',
        icon: 'alert-circle-outline',
        iconColor: theme.expense,
        title: t('homeAction.overbudget.title', { name: topOver.name }),
        detail: t('homeAction.overbudget.detail', {
          spent: formatMoney(topOver.spent, currency),
          over: formatMoney(topOver.overBy, currency),
        }),
        route: '/plan?segment=budgets',
      });
    }

    // 3. Bills due within two weeks, soonest first; one already paid this
    //    month counts for the next.
    bills
      .map((r) => {
        const thisMonth = !paidIds.has(r.id);
        if (!thisMonth && paidNextIds.has(r.id)) return { r, in: Infinity };
        return { r, in: thisMonth ? dueDay(r) - dom : dim - dom + r.dayOfMonth };
      })
      .filter((x) => x.in >= 0 && x.in <= DAYS_AHEAD)
      .sort((a, b) => a.in - b.in)
      .forEach(({ r, in: n }) => out.push({
        kind: 'bill-soon',
        icon: n <= 3 ? 'calendar-clock' : 'calendar-blank-outline',
        iconColor: n <= 3 ? theme.warning : theme.accent,
        title: t('homeAction.billSoon.title', {
          name: r.name,
          when: n === 0 ? t('homeAction.due.today') : n === 1 ? t('homeAction.due.tomorrow') : t('homeAction.due.inDays', { n }),
        }),
        detail: t('homeAction.billSoon.detail', { amount: amountOf(r), dom: r.dayOfMonth }),
        route: BILLS,
      }));

    // 4. Category spike — current month >2σ above the rolling 12-month
    //    mean for any category. Surfaces only if no budget/bill issue
    //    already won the slot above (a single-card screen).
    if (spike) {
      const ratio = spike.thisMonth / spike.rolling12Mean;
      out.push({
        kind: 'category-spike',
        icon: 'chart-line-variant',
        iconColor: spike.color,
        title: t('homeAction.spike.title', { name: spike.name, pct: Math.round((ratio - 1) * 100) }),
        detail: t('homeAction.spike.detail', {
          thisMonth: formatMoney(spike.thisMonth, currency),
          typical: formatMoney(spike.rolling12Mean, currency),
        }),
        route: '/activity',
      });
    }

    // 5. Islamic only — hawl approaching (≤30 days) or due. Babel inlines
    // process.env.APP_FLAVOR; in generic builds this whole branch DCEs, and
    // the require() never executes / pulls in @umalqura/core.
    if (process.env.APP_FLAVOR === 'islamic') {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { computeHawlForActiveState } = require('@/features/islamic/zakat/useZakatCalculation');
        const z = computeHawlForActiveState?.();
        if (z?.isComplete) {
          out.push({
            kind: 'hawl-due',
            icon: 'hand-heart',
            iconColor: theme.gold,
            title: z.zakatDue > 0
              ? t('homeAction.zakatDue.title')
              : t('homeAction.hawlComplete.title'),
            detail: z.zakatDue > 0
              ? t('homeAction.zakatDue.detail', {
                  due: formatMoney(z.zakatDue, currency),
                  eligible: formatMoney(z.netEligible, currency),
                })
              : t('homeAction.belowNisab.detail'),
            // Falls back to /plan (the default route below) — zakat
            // budgeting + sadaqa categories live under the Plan tab in
            // v1. A dedicated Zakat Calculator screen ships in v1.1.
          });
        }
        if (z && z.daysRemaining > 0 && z.daysRemaining <= 30) {
          out.push({
            kind: 'hawl-approaching',
            icon: 'calendar-clock',
            iconColor: theme.gold,
            title: t('homeAction.hawlApproaching.title', { n: z.daysRemaining }),
            detail: t('homeAction.hawlApproaching.detail', {
              amount: formatMoney(z.zakatDueProjected ?? 0, currency),
            }),
          });
        }
      } catch {
        /* swallow — hawl card is best-effort, never block Home rendering. */
      }
    }

    return out.slice(0, MAX_CARDS);
  }, [budgets, totals, recurring, paid, paidNext, events, eventSpent, currency, spike, t]);

  // Dismissals live for the current day only — tomorrow the card is
  // allowed back (the bill is still due, the budget still exceeded).
  const [dismissed, setDismissed] = useState<string[]>(() => {
    const saved = kv.getJSON<{ date: string; ids: string[] }>(DISMISS_KEY);
    return saved && saved.date === todayKey() ? saved.ids : [];
  });
  const dismiss = (id: string) => {
    const next = [...dismissed, id];
    kv.setJSON(DISMISS_KEY, { date: todayKey(), ids: next });
    setDismissed(next);
  };

  const visible = insights.filter((i) => !dismissed.includes(insightId(i)));
  if (visible.length === 0) return null;

  // Two and a bit cards per screen: the cut-off one says the row scrolls.
  const cardW = Math.max(140, Math.round((width - spacing.lg * 2) * 0.4));

  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <Text style={styles.heading} numberOfLines={1}>{t('home.reminders')}</Text>
        <Pressable onPress={() => router.push(BILLS as never)} hitSlop={10} style={styles.link} accessibilityRole="link">
          <Text style={styles.linkText}>{t('home.viewAll')}</Text>
          <MaterialCommunityIcons name="chevron-right" size={16} color={theme.accent} />
        </Pressable>
        <Pressable onPress={() => router.push(`${BILLS}&new=expense` as never)} hitSlop={10} style={styles.link} accessibilityRole="button">
          <MaterialCommunityIcons name="plus" size={16} color={theme.accent} />
          <Text style={styles.linkText}>{t('common.add')}</Text>
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={cardW + spacing.sm}
        decelerationRate="fast"
        contentContainerStyle={styles.strip}
        style={styles.stripOuter}
      >
        {visible.map((insight) => (
          <Pressable
            key={insightId(insight)}
            onPress={() => router.push((insight.route ?? '/plan') as never)}
            style={[styles.card, { width: cardW }]}
            accessibilityRole="button"
            accessibilityLabel={`${insight.title}. ${insight.detail}.`}
          >
            <View style={styles.cardHead}>
              <View style={[styles.icon, { backgroundColor: `${insight.iconColor}22` }]}>
                <MaterialCommunityIcons name={insight.icon} size={20} color={insight.iconColor} />
              </View>
              {/* The running event is not an alert to wave away. */}
              {insight.kind !== 'event' && (
                <Pressable
                  onPress={() => dismiss(insightId(insight))}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={t('home.actions.dismiss')}
                >
                  <MaterialCommunityIcons name="close" size={18} color={theme.text3} />
                </Pressable>
              )}
            </View>
            <Text style={styles.title} numberOfLines={2}>{insight.title}</Text>
            <Text style={styles.detail} numberOfLines={2}>{insight.detail}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heading: {
    flex: 1, color: theme.text2, fontSize: sizes.xs, fontFamily: font.bodySemi,
    textTransform: 'uppercase', letterSpacing: 0.6,
  },
  link: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  linkText: { color: theme.accent, fontSize: sizes.sm, fontFamily: font.bodySemi },
  // Bleed the strip to the screen edge so the peeking card isn't clipped
  // by the ScrollView's padded content box.
  stripOuter: { marginHorizontal: -spacing.lg },
  strip: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  card: {
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: activeThemeIsLight() ? theme.bg1 : theme.bg2,
    borderWidth: 1,
    borderColor: theme.border,
  },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: spacing.sm },
  icon: { width: 36, height: 36, borderRadius: radii.sm, alignItems: 'center', justifyContent: 'center' },
  title: { color: theme.text1, fontSize: sizes.sm, fontFamily: font.bodySemi },
  detail: { color: theme.text3, fontSize: sizes.xs, marginTop: 4 },
});
