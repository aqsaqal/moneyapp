// HomeActionStrip — one wide, low card on Home for whatever needs attention,
// the most urgent first; swipe for the next, dots say how many there are.
// Nothing at all when nothing needs attention.
//
//   1. Overdue bills (one card, with the count when there are several)
//   2. Bills due within three days (soonest first)
//   3. The category most over its budget
//   4. A category far above its usual month
//   5. The running event or trip
//   6. (islamic) hawl due / approaching
//
// Tinted by urgency; an event is no warning and stays neutral. A card opens Plan, Activity or the event; × hides it for the rest of
// today (kv, per profile). No heading or buttons (owner, 2026-12-25).
//
// Tone: factual + brief. No "great job!" or "keep going!" — those rub
// against the cultural review checklist (Westernism / gamification).

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, font, sizes, radii, spacing, activeThemeIsLight } from '@/constants/theme';
import { formatMoney, type CurrencyCode } from '@/constants/currency';
import {
  useBudgets,
  useMonthTotalsByCategory,
  useAccounts,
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
import { convert } from '@/utils/fx';
import { getLocale } from '@/utils/i18n';
import { dateText } from '@/utils/intlLocale';
import { pageX, pageAt } from '@/utils/direction';

const DISMISS_KEY = 'homeDismissedActions';
const MAX_CARDS = 8;
const DAYS_AHEAD = 3;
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
  const accounts = useAccounts({ includeArchived: true });
  const events = useEvents();
  const eventSpent = useEventSpentMap();
  const { spike } = useInsights();

  const insights = useMemo<Insight[]>(() => {
    const out: Insight[] = [];
    const today = new Date();
    const dom = today.getDate();
    const totalsMap = new Map(totals.map((tot) => [tot.category, tot.total]));

    // 1. Overdue: past their day this month and unpaid, oldest first.
    const dim = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
    const paidIds = new Set(paid.map((p) => p.recurringId));
    const paidNextIds = new Set(paidNext.map((p) => p.recurringId));
    const bills = recurring.filter((r) => r.type === 'expense');
    // "Day 31" falls on the last day of a shorter month.
    const dueDay = (r: { dayOfMonth: number }) => Math.min(r.dayOfMonth, dim);
    const amountOf = (r: { amount: number; currency: string | null }) =>
      formatMoney(r.amount, (r.currency ?? currency) as CurrencyCode);
    // "$125.00 · Dec 25 · Main Checking"; the account only when the bill has one.
    const withAccount = (text: string, r: { accountId: string | null }) =>
      [text, accounts.find((a) => a.id === r.accountId)?.name].filter(Boolean).join(' · ');
    const dateIn = (n: number) =>
      dateText(new Date(today.getFullYear(), today.getMonth(), dom + n), getLocale(), { day: 'numeric', month: 'short' });
    const overdue = bills
      .filter((r) => !paidIds.has(r.id) && dueDay(r) < dom)
      .sort((a, b) => dueDay(a) - dueDay(b));
    if (overdue.length === 1) {
      const r = overdue[0];
      out.push({
        kind: 'bill-overdue',
        icon: 'alert',
        iconColor: theme.expense,
        title: t('homeAction.overdue.title', { name: r.name }),
        detail: withAccount(t('homeAction.overdue.detail', { amount: amountOf(r), dom: r.dayOfMonth }), r),
        route: BILLS,
      });
    } else if (overdue.length > 1) {
      // One card for all: someone who never ticks bills off would otherwise
      // see nothing else in the row.
      const total = overdue.reduce((sum, r) => sum + convert(r.amount, (r.currency ?? currency) as CurrencyCode, currency), 0);
      out.push({
        kind: 'bill-overdue',
        icon: 'alert',
        iconColor: theme.expense,
        title: `${t('plan.bills.group.overdue')} · ${overdue.length}`,
        detail: formatMoney(total, currency),
        route: BILLS,
      });
    }

    // 2. Bills due within three days, soonest first; one already paid this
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
        icon: 'calendar-clock',
        iconColor: theme.warning,
        title: t('homeAction.billSoon.title', {
          name: r.name,
          when: n === 0 ? t('homeAction.due.today') : n === 1 ? t('homeAction.due.tomorrow') : t('homeAction.due.inDays', { n }),
        }),
        detail: withAccount(`${amountOf(r)} · ${dateIn(n)}`, r),
        route: BILLS,
      }));

    // 3. Over-budget — pick the category that's overshot the most (in $).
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

    // 5. A running event or trip: what it has cost so far.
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

    // 6. Islamic only — hawl approaching (≤30 days) or due. Babel inlines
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
  }, [budgets, totals, recurring, paid, paidNext, accounts, events, eventSpent, currency, spike, t]);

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
  const count = visible.length;
  const [page, setPage] = useState(0);
  const pager = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // After × on the last card the pager would rest on an empty page.
  useEffect(() => {
    if (count > 0 && page > count - 1) {
      setPage(count - 1);
      pager.current?.scrollTo({ x: pageX(count - 1, count, width), animated: false });
    }
  }, [count, page, width]);
  if (count === 0) return null;

  return (
    <View style={styles.outer}>
      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        scrollEnabled={count > 1}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => {
          const next = pageAt(e.nativeEvent.contentOffset.x, count, width);
          if (next !== page) setPage(next);
        }}
      >
        {visible.map((insight, i) => {
          const calm = insight.kind === 'event';
          return (
            <View key={insightId(insight)} style={[styles.page, { width }]}>
              <Pressable
                onPress={() => router.push((insight.route ?? '/plan') as never)}
                style={[
                  styles.card,
                  !calm && { backgroundColor: `${insight.iconColor}14`, borderColor: `${insight.iconColor}40` },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`${insight.title}. ${insight.detail}.${count > 1 ? ` ${i + 1}/${count}` : ''}`}
              >
                <View style={[styles.icon, { backgroundColor: `${insight.iconColor}22` }]}>
                  <MaterialCommunityIcons name={insight.icon} size={20} color={insight.iconColor} />
                </View>
                <View style={styles.text}>
                  <Text style={styles.title} numberOfLines={2}>{insight.title}</Text>
                  <Text style={styles.detail} numberOfLines={2}>{insight.detail}</Text>
                </View>
                {/* The running event is not an alert to wave away. */}
                {!calm && (
                  <Pressable
                    onPress={() => dismiss(insightId(insight))}
                    hitSlop={14}
                    accessibilityRole="button"
                    accessibilityLabel={t('home.actions.dismiss')}
                  >
                    <MaterialCommunityIcons name="close" size={18} color={theme.text3} />
                  </Pressable>
                )}
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
      {count > 1 && (
        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {visible.map((insight, i) => (
            <View key={insightId(insight)} style={[styles.dot, i === page && styles.dotOn]} />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Pages are as wide as the screen, so a swipe runs from edge to edge.
  outer: { marginHorizontal: -spacing.lg, gap: spacing.sm },
  page: { paddingHorizontal: spacing.lg },
  card: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.xl,
    backgroundColor: activeThemeIsLight() ? theme.bg1 : theme.bg2,
    borderWidth: 1,
    borderColor: theme.border,
  },
  icon: { width: 36, height: 36, borderRadius: radii.sm, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
  title: { color: theme.text1, fontSize: sizes.md, fontFamily: font.bodySemi },
  detail: { color: theme.text2, fontSize: sizes.xs, marginTop: 2 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: theme.bg4 },
  dotOn: { backgroundColor: theme.text2 },
});
