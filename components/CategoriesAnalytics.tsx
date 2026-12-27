// CategoriesAnalytics — Activity tab's Categories view.
//
// Aggregates spend / income for a selected period × account by category,
// renders a horizontal-bar list sorted by amount. A single tappable
// header above the list switches between Expense and Income; arrows
// step the period; a date label opens the existing period sheet.
//
// Why bars over a pie: the spec says pick one. Bars are easier to scan
// in a long list and don't waste vertical space on legend chases.
//
// FX: each transaction is converted into the user's display currency
// using the present FX rate cache. The spec asks for "transaction-time
// FX" but we don't store historical rates per transaction — the cache
// is shared. Same-currency rows are exact; cross-currency rows are
// approximate (matches the rest of the app's behaviour). Transfers
// and the 'adjustment' system category are excluded; archived
// categories with activity in the period are included.

import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useOwnMoney } from '@/hooks/useOwnMoney';
import { theme, spacing, font, sizes, radii } from '@/constants/theme';
import { useT } from '@/hooks/useT';
import { useTransactions, useCategoriesWithMeta, useAccounts, useSubcategoryNames } from '@/hooks/useAppData';
import { catInfo } from '@/constants/categories';
import { formatMoney, type CurrencyCode } from '@/constants/currency';
import { convert, convertAt } from '@/utils/fx';
import { transferRoutes } from '@/utils/transfers';
import type { Transaction } from '@/utils/db/schema';
import { ARROW, bidi, dirIcon, tracking } from '@/utils/direction';

export type AnalyticsType = 'expense' | 'income';

export interface CategoriesAnalyticsProps {
  /** Inclusive start (epoch ms). */
  rangeStart: number;
  /** Exclusive end (epoch ms). */
  rangeEnd: number;
  /** Human label for the period bar — usually the month name. */
  periodLabel: string;
  onPrevPeriod: () => void;
  onNextPeriod: () => void;
  /** Back to the current month; left out while it is the one shown. */
  onToday?: () => void;
  onPickPeriod: () => void;
  /** null = all accounts; otherwise filter to one account. */
  accountId: string | null;
  /** Display currency — the user's primary, from kv.currency. */
  currency: CurrencyCode;
  /** When the user taps a category row, the parent should switch back
   *  to List view with this category prefilled. */
  onSelectCategory: (categoryId: string, subcategoryId?: string) => void;
  /** The same for transfers: all of them, or one from → to pair. */
  onSelectTransfers: (routeKey?: string) => void;
}

interface Row {
  categoryId: string;
  name: string;
  icon: string;
  color: string;
  total: number;
  /** Subcategories used in the period, largest first. */
  subs: { id: string; name: string; total: number }[];
}

export function CategoriesAnalytics({
  rangeStart,
  rangeEnd,
  periodLabel,
  onPrevPeriod,
  onNextPeriod,
  onToday,
  onPickPeriod,
  accountId,
  currency,
  onSelectCategory,
  onSelectTransfers,
}: CategoriesAnalyticsProps) {
  const t = useT();
  const [type, setType] = useState<AnalyticsType>('expense');
  const own = useOwnMoney();
  const money = type === 'income' ? own.money : formatMoney;

  // Pull every tx in the window in one shot — bounded by useTransactions'
  // safety limit of 200, so we pass an explicit larger cap for analytics.
  const txns = useTransactions({
    dateGt: rangeStart - 1,        // dateGt is exclusive; -1 makes start inclusive
    dateLte: rangeEnd - 1,         // exclude rangeEnd itself
    accountId: accountId ?? undefined,
    limit: 10_000,
  });
  const categories = useCategoriesWithMeta();
  const subNames = useSubcategoryNames();
  // `amount` is stored in the ACCOUNT's currency, so each row converts
  // from its account currency (archived included — historical rows
  // still need their wallet's currency). A row with no account match
  // is treated as already in the display currency.
  const allAccounts = useAccounts({ includeArchived: true });
  const accountCcy = useMemo(() => {
    const m = new Map<string, CurrencyCode>();
    allAccounts.forEach((a) => m.set(a.id, ((a.currency ?? currency) as CurrencyCode)));
    return m;
  }, [allAccounts, currency]);

  // Aggregate: for each category, sum the txns of the active type
  // (expense or income), converted into the display currency. Transfers
  // and the system 'adjustment' category are skipped per the spec.
  // Uses the account-side amount (what actually hit the account, incl.
  // any manual FX correction) rather than the entry-currency original,
  // matching Home / budgets / insights.
  const { rowsForType, otherTotal } = useMemo(() => {
    const sums = new Map<string, number>();
    const subSums = new Map<string, Map<string, number>>();
    let other = 0;
    for (const x of txns) {
      if (x.type === 'transfer') continue;
      if (x.category === 'adjustment') continue;
      const txCcy = accountCcy.get(x.accountId ?? '') ?? currency;
      const inDisplay = x.amountMain ?? convert(x.amount, txCcy, currency);
      if (x.type === type) {
        const key = x.category ?? (type === 'expense' ? 'other' : 'other_in');
        sums.set(key, (sums.get(key) ?? 0) + inDisplay);
        if (x.subcategoryId) {
          const m = subSums.get(key) ?? new Map<string, number>();
          m.set(x.subcategoryId, (m.get(x.subcategoryId) ?? 0) + inDisplay);
          subSums.set(key, m);
        }
      } else if (x.type === (type === 'expense' ? 'income' : 'expense')) {
        other += inDisplay;
      }
    }
    const rows: Row[] = [];
    for (const [catId, total] of sums.entries()) {
      const meta = categories.find((c) => c.id === catId);
      // Fall back through catInfo() so archived/seeded categories still
      // render with icon + color rather than a stub.
      const info = catInfo(catId, type);
      rows.push({
        categoryId: catId,
        name: meta?.name ?? info.name,
        icon: meta?.icon ?? info.icon,
        color: meta?.color ?? info.color,
        total,
        subs: [...(subSums.get(catId) ?? [])]
          .flatMap(([id, sum]) => (subNames.has(id) ? [{ id, name: subNames.get(id)!, total: sum }] : []))
          .sort((a, b) => b.total - a.total),
      });
    }
    rows.sort((a, b) => b.total - a.total);
    return { rowsForType: rows, otherTotal: other };
  }, [txns, type, categories, currency, accountCcy, subNames]);

  // Transfers stand apart from the categories: money that only changes
  // accounts is not spent. Scheduled ones count in a future month only,
  // like the list behind them.
  const routes = useMemo(() => {
    const now = Date.now();
    const shown = rangeStart > now ? txns : txns.filter((x) => x.applied !== 0);
    return transferRoutes(shown, (x) => convertAt(x.amount, accountCcy.get(x.accountId ?? '') ?? currency, currency, x.date));
  }, [txns, rangeStart, accountCcy, currency]);
  const transferTotal = routes.reduce((s, r) => s + r.total, 0);
  const accountName = useMemo(() => new Map(allAccounts.map((a) => [a.id, a.name])), [allAccounts]);

  const total = rowsForType.reduce((s, r) => s + r.total, 0);
  const headlineColor = type === 'expense' ? theme.expense : theme.accent;
  // The "other side" sub line gets the opposite type's color so a
  // glance at the headline card communicates both flows. Income
  // always reads green, expense always reads red.
  const otherColor = type === 'expense' ? theme.accent : theme.expense;
  const empty = rowsForType.length === 0;

  return (
    <View style={styles.wrap}>
      {/* Period selector — arrows + tappable date label */}
      <View style={styles.periodRow}>
        <Pressable onPress={onPrevPeriod} hitSlop={8} style={styles.periodArrow}>
          <MaterialCommunityIcons name={dirIcon('chevron-left')} size={22} color={theme.text2} />
        </Pressable>
        <View style={styles.periodMid}>
          <Pressable onPress={onPickPeriod} style={styles.periodLabel} accessibilityRole="button">
            <Text style={styles.periodLabelText}>{periodLabel}</Text>
            <MaterialCommunityIcons name="chevron-down" size={16} color={theme.text2} />
          </Pressable>
          {onToday && (
            <Pressable onPress={onToday} hitSlop={6} style={styles.todayPill} accessibilityRole="button" accessibilityLabel={t('date.today')}>
              <Text style={styles.todayPillText}>{t('date.today')}</Text>
            </Pressable>
          )}
        </View>
        <Pressable onPress={onNextPeriod} hitSlop={8} style={styles.periodArrow}>
          <MaterialCommunityIcons name={dirIcon('chevron-right')} size={22} color={theme.text2} />
        </Pressable>
      </View>

      {/* Type toggle — tap the headline block to flip between Expense
          and Income. The 'other' side shows muted below so the user
          knows the toggle is bidirectional. */}
      <Pressable
        onPress={() => setType((p) => (p === 'expense' ? 'income' : 'expense'))}
        style={styles.headlineCard}
        accessibilityRole="button"
        accessibilityLabel={t(type === 'expense' ? 'analytics.expense' : 'analytics.income')}
      >
        <Text style={styles.headlineLabel}>
          {t(type === 'expense' ? 'analytics.expense' : 'analytics.income').toUpperCase()}
        </Text>
        <Text style={[styles.headlineAmount, { color: headlineColor }]}>
          {money(total, currency)}
        </Text>
        <Text style={[styles.headlineSub, { color: otherColor }]}>
          {t(type === 'expense' ? 'analytics.income' : 'analytics.expense')}
          {' · '}
          {(type === 'income' ? formatMoney : own.money)(otherTotal, currency)}
        </Text>
      </Pressable>

      <Text style={styles.sectionLabel}>{t('analytics.breakdown')}</Text>

      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl }}>
          {empty && (
            <View style={styles.empty}>
              <MaterialCommunityIcons name="chart-bar" size={32} color={theme.text3} />
              <Text style={styles.emptyText}>{t('analytics.empty')}</Text>
            </View>
          )}
          {rowsForType.map((r) => {
            const pct = total > 0 ? (r.total / total) * 100 : 0;
            return (
              <View key={r.categoryId}>
              <Pressable
                onPress={() => onSelectCategory(r.categoryId)}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel={`${r.name}, ${money(r.total, currency)}, ${pct.toFixed(0)}%`}
              >
                <View style={styles.rowHead}>
                  <View style={[styles.iconBox, { backgroundColor: `${r.color}22` }]}>
                    <MaterialCommunityIcons name={r.icon as never} size={16} color={r.color} />
                  </View>
                  <Text style={styles.rowName} numberOfLines={1}>{r.name}</Text>
                  <Text style={styles.rowAmount}>{money(r.total, currency)}</Text>
                  <Text style={styles.rowPct}>{pct.toFixed(0)}%</Text>
                </View>
                {/* Horizontal bar — width proportional to share of total */}
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      { width: `${Math.max(2, pct)}%`, backgroundColor: r.color },
                    ]}
                  />
                </View>
              </Pressable>
              {r.subs.map((s) => (
                <Pressable
                  key={s.id}
                  onPress={() => onSelectCategory(r.categoryId, s.id)}
                  style={({ pressed }) => [styles.subRow, pressed && { opacity: 0.7 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`${r.name}, ${s.name}, ${money(s.total, currency)}`}
                >
                  <Text style={styles.subName} numberOfLines={1}>{s.name}</Text>
                  <Text style={styles.subAmount}>{money(s.total, currency)}</Text>
                  <Text style={styles.rowPct}>{r.total > 0 ? ((s.total / r.total) * 100).toFixed(0) : 0}%</Text>
                </Pressable>
              ))}
              </View>
            );
          })}
          {routes.length > 0 && (
            <View style={styles.transfers}>
              <Pressable
                onPress={() => onSelectTransfers()}
                style={({ pressed }) => [pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel={`${t('activity.transfers')}, ${formatMoney(transferTotal, currency)}`}
              >
                <View style={styles.rowHead}>
                  <MaterialCommunityIcons name="swap-horizontal" size={18} color={theme.transfer} />
                  <Text style={styles.transfersTitle} numberOfLines={1}>{t('activity.transfers')}</Text>
                  <Text style={styles.transfersTotal}>{formatMoney(transferTotal, currency)}</Text>
                </View>
                <Text style={styles.transfersNote}>{t('analytics.transfers.note')}</Text>
              </Pressable>
              {routes.map((r) => {
                const name = `${bidi(accountName.get(r.from) ?? '?')} ${ARROW} ${bidi(accountName.get(r.to) ?? '?')}`;
                return (
                  <Pressable
                    key={r.key}
                    onPress={() => onSelectTransfers(r.key)}
                    style={({ pressed }) => [styles.route, pressed && { opacity: 0.7 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`${name}, ${formatMoney(r.total, currency)}`}
                  >
                    <Text style={styles.routeName} numberOfLines={2}>{name}</Text>
                    <Text style={styles.rowAmount}>{formatMoney(r.total, currency)}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  periodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  periodMid: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minWidth: 0 },
  todayPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: `${theme.accent}66`,
    backgroundColor: `${theme.accent}14`,
  },
  todayPillText: { color: theme.accent, fontSize: sizes.xs, fontFamily: font.bodySemi },
  periodArrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.bg2,
  },
  periodLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radii.md,
    backgroundColor: theme.bg2,
  },
  periodLabelText: { color: theme.text1, fontSize: sizes.md, fontFamily: font.bodySemi },
  headlineCard: {
    alignItems: 'center',
    padding: spacing.lg,
    marginHorizontal: spacing.md,
    marginVertical: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: theme.bg2,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 4,
  },
  headlineLabel: {
    color: theme.text3,
    fontSize: sizes.xs,
    letterSpacing: tracking(0.8),
    fontFamily: font.bodySemi,
  },
  headlineAmount: { fontSize: 36, fontFamily: font.displayBold },
  headlineSub: { color: theme.text3, fontSize: sizes.sm, marginTop: 4 },
  sectionLabel: {
    color: theme.text3,
    fontSize: sizes.xs,
    letterSpacing: tracking(0.8),
    fontFamily: font.bodySemi,
    paddingHorizontal: spacing.md,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: spacing.xl,
  },
  emptyText: { color: theme.text3, fontSize: sizes.sm },
  row: {
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  rowHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Indented to the category's name (icon 32 + gap 10).
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 34, paddingRight: spacing.md, paddingLeft: spacing.md + 42 },
  subName: { flex: 1, color: theme.text2, fontSize: sizes.sm, fontFamily: font.body },
  subAmount: { color: theme.text2, fontSize: sizes.sm, fontFamily: font.body },
  rowName: { flex: 1, color: theme.text1, fontSize: sizes.md },
  rowAmount: { color: theme.text1, fontSize: sizes.sm, fontFamily: font.bodySemi },
  rowPct: { color: theme.text3, fontSize: sizes.xs, width: 40, textAlign: 'right' },
  barTrack: {
    marginTop: 6,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.bg2,
    overflow: 'hidden',
  },
  barFill: { height: '100%', borderRadius: 2 },
  transfers: {
    marginHorizontal: spacing.md,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: theme.bg2,
    borderWidth: 1,
    borderColor: theme.border,
  },
  transfersTitle: { flex: 1, color: theme.transfer, fontSize: sizes.md, fontFamily: font.bodySemi },
  transfersTotal: { color: theme.transfer, fontSize: sizes.md, fontFamily: font.bodySemi },
  transfersNote: { color: theme.text3, fontSize: sizes.xs, marginTop: 2, marginBottom: spacing.sm },
  route: {
    flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border,
  },
  routeName: { flex: 1, color: theme.text1, fontSize: sizes.sm, fontFamily: font.body },
});
