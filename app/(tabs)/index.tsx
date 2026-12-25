// Home — one number, the month, and what is coming.
//
//   1. Brand row (APP_NAME), HomeHeroExtras (islamic only)
//   2. SafeToSpendCard (THE one number), or the set-up card without data
//   3. StartGuideCard, HomeExtras (islamic only)
//   4. MonthSummaryCard: the month's arc, the same as on Activity
//   5. HomeActionStrip: tiles for bills due and other warnings, if any
//   6. RecentCard: the last three entries

import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useOncePress } from '@/hooks/useOncePress';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, spacing, font, sizes, radii } from '@/constants/theme';
import { APP_NAME } from '@/constants/flavor';
import { FeatureSlots } from '@/features';
import { DisposableHeroCard } from '@/components/BalanceCard';
import { SafeToSpendCard } from '@/components/SafeToSpendCard';
import { HomeActionStrip } from '@/components/HomeActionCard';
import { RecentCard } from '@/components/RecentCard';
import { MonthSummaryCard } from '@/components/MonthSummaryCard';
import { WidgetNudgeCard } from '@/components/WidgetNudgeCard';
import { StartGuideCard, startGuideOn } from '@/components/StartGuideCard';
import { askForRating, ratingDue, stampFirstRun } from '@/utils/rating';
import { findDemoProfile } from '@/utils/db/demoSeed';
import {
  useTransactions,
  useRecurring as useRecurringList,
  useAccounts,
  usePaidItemsForMonth,
  useRecurringIncome,
  useMonthFlow,
} from '@/hooks/useAppData';
import { useT } from '@/hooks/useT';
import { getLocale } from '@/utils/i18n';
import { useActiveProfile, useProfiles } from '@/hooks/useProfile';
import { ProfileSheet } from '@/components/ProfileSheet';
import { HeaderSettingsButton } from '@/components/HeaderSettingsButton';
import { monthKey } from '@/utils/format';
import { convert as fxConvert } from '@/utils/fx';
import { type CurrencyCode } from '@/constants/currency';
import { kv } from '@/utils/kv';
import { tracking } from '@/utils/direction';
import { dateText } from '@/utils/intlLocale';

export default function Home() {
  const router = useRouter();
  // Into Activity on the current month, its list or its breakdown.
  const openActivity = useOncePress((view: 'list' | 'categories') => {
    kv.set('activityJumpToMonth', monthKey(new Date()));
    kv.set('activityJumpToView', view);
    router.push('/activity');
  });
  const t = useT();
  const activeProfile = useActiveProfile();
  const profiles = useProfiles();
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const now = new Date();
  const thisMonth = monthKey(now);
  const currency = (kv.get('currency') ?? 'USD') as CurrencyCode;

  // Future-dated transactions are real-but-pending (the user scheduled
  // a future bill). They shouldn't shrink today's Disposable until
  // they actually fire — clamp the rollup to right-now.
  const thisMoTxns = useTransactions({ monthKey: thisMonth, dateLte: Date.now() });
  const recurring = useRecurringList();
  const accounts = useAccounts();
  // Archived accounts included: their entries still count this month.
  const allAccounts = useAccounts({ includeArchived: true });
  const accountCcyMap = useMemo(
    () => new Map(allAccounts.map((a) => [a.id, (a.currency ?? currency) as CurrencyCode])),
    [allAccounts, currency],
  );
  // Income / expense for this month — SQL-aggregated so a busy month
  // (≥ DEFAULT_TX_LIMIT entries) doesn't silently drop older rows
  // like a day-1 salary. 'adjustment' category + scheduled-but-not-
  // applied txns are excluded inside the hook itself.
  const { income, expense } = useMonthFlow(thisMonth);
  // `fixedExp` is the projection of recurring bills still on the books
  // this month. When a recurring item is marked paid, the resulting
  // transaction already shows up in `expense` — so including the
  // recurring amount in `fixedExp` too would double-count it. Filter
  // by paid_items so only UNPAID recurring contributes.
  const paidThisMonth = usePaidItemsForMonth(thisMonth);
  const paidRecurringIds = useMemo(
    () => new Set(paidThisMonth.map((p) => p.recurringId)),
    [paidThisMonth],
  );
  // Every number on the hero is in the display currency. Recurring items
  // carry their own currency (null = default); transactions are stored
  // in their account's currency. Fold both before adding anything up.
  const recurringToDisplay = (r: { amount: number; currency: string | null }) =>
    r.currency && r.currency !== currency ? fxConvert(r.amount, r.currency, currency) : r.amount;
  const fixedExp = useMemo(
    () =>
      recurring
        .filter((r) => r.type === 'expense' && !paidRecurringIds.has(r.id))
        .reduce((s, r) => s + recurringToDisplay(r), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recurring, paidRecurringIds, currency],
  );
  // The month's plan includes recurring income that has not arrived yet,
  // the way it includes unpaid bills. Without it a new user who had just
  // added a salary still saw "Set your income", and everyone saw it again
  // at the start of each month until payday.
  const recurringIncome = useRecurringIncome(thisMonth);
  const plannedIncome = Math.max(income, recurringIncome);
  const disposable = plannedIncome - fixedExp - expense;

  const monthLabel = now.toLocaleString('en', { month: 'long' });
  const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysElapsed = now.getDate();
  const daysLeft = Math.max(0, dim - daysElapsed);

  // Variable expense = this-month expenses that AREN'T linked to a
  // recurring item. Used as the basis for avg-daily-variable so a
  // rent / subscription that posted on day 1 doesn't inflate the
  // per-day rate. Recurring-linked expenses are accounted for via
  // `fixedExp` and `remainingBills` separately.
  const variableExpense = useMemo(
    () => thisMoTxns
      .filter((t) => t.type === 'expense' && !t.recurringId)
      .reduce(
        (s, t) => s + (t.amountMain ?? fxConvert(t.amount, accountCcyMap.get(t.accountId ?? '') ?? currency, currency)),
        0,
      ),
    [thisMoTxns, accountCcyMap, currency],
  );

  // Phase 10u — cashflow forecast. Project end-of-month disposable based
  // on:
  //   - what's already been spent + earned this month (committed)
  //   - average daily *variable* (non-recurring) spend × days left
  //   - remaining recurring expenses not yet paid (forecast bills)
  // Returns null when there's not enough data (first day of the month).
  // On the last day `daysLeft === 0` is allowed through — the card reads
  // as a final-state confirmation (projectedVar drops to 0, so
  // forecast = disposable − remainingBills).
  const forecastBundle = useMemo(() => {
    if (daysElapsed < 1) return null;
    const avgDailyVar = variableExpense / daysElapsed;
    const projectedVar = avgDailyVar * daysLeft;
    // Upcoming UNPAID bills — surfaced in the breakdown UI for the
    // user, but NOT subtracted from the forecast number here: the
    // disposable above already includes every unpaid recurring (the
    // post-fix definition of fixedExp), so subtracting them again
    // would double-count. Only future variable spend remains.
    // Any unpaid recurring expense — future-dated OR past-due. The
    // previous filter only counted bills whose dayOfMonth was strictly
    // after today, which silently dropped any bill the user hadn't
    // ticked off from earlier in the month. Hero-card's disposable
    // includes them, so this subtotal needs to match.
    const remainingBills = recurring
      .filter(
        (r) =>
          r.type === 'expense' &&
          !paidRecurringIds.has(r.id),
      )
      .reduce((s, r) => s + recurringToDisplay(r), 0);
    return {
      forecast: disposable - projectedVar,
      avgDailyVariable: avgDailyVar,
      remainingBills,
      daysOfData: daysElapsed,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variableExpense, daysElapsed, daysLeft, disposable, recurring, paidRecurringIds, currency]);
  const forecast = forecastBundle?.forecast ?? null;

  // Rating prompt: once, a couple of seconds after Home shows "On track".
  const onTrack = accounts.length > 0 && plannedIncome > 0 && disposable > 0 && (forecast == null || forecast >= 0);
  const entries = thisMoTxns.length;
  useEffect(() => {
    stampFirstRun();
    const inDemo = findDemoProfile()?.id === activeProfile.id;
    if (!ratingDue({ onTrack, entries, inDemo })) return;
    const id = setTimeout(() => { void askForRating(); }, 2500);
    return () => clearTimeout(id);
  }, [onTrack, entries, activeProfile.id]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Fixed header — sits outside the ScrollView so brand + profile
          chip + settings button stay anchored when the user scrolls
          (matches the Plan / Activity / Me pattern). */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.brand}>{APP_NAME}</Text>
          {/* Context for every per-day number on the screen. */}
          <Text style={styles.dateLine} numberOfLines={1}>
            {dateText(now, getLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}
            {' · '}
            {t('home.dayOf', { d: daysElapsed, n: dim })}
          </Text>
          {/* Hijri-first hero (islamic only). Generic: nothing. */}
          <FeatureSlots.HomeHeroExtras />
        </View>
        {/* shotClean: store captures hide the "Demo" badge (dev builds only). */}
        {profiles.length > 1 && !(__DEV__ && kv.get('shotClean' as never)) && (
          <Pressable
            onPress={() => setProfileSheetOpen(true)}
            style={[styles.profileChip, { borderColor: activeProfile.color }]}
            accessibilityRole="button"
            accessibilityLabel={`Profile: ${activeProfile.name}, tap to switch`}
          >
            <MaterialCommunityIcons name={activeProfile.icon as never} size={14} color={activeProfile.color} />
            <Text style={[styles.profileChipText, { color: activeProfile.color }]} numberOfLines={1}>
              {activeProfile.name}
            </Text>
          </Pressable>
        )}
        <HeaderSettingsButton />
      </View>
      <ProfileSheet
        visible={profileSheetOpen}
        mode={profileSheetOpen ? { kind: 'switch', profiles, activeId: activeProfile.id } : null}
        onClose={() => setProfileSheetOpen(false)}
      />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* THE one number — two-line hero with trajectory color. The
            empty-state CTA depends on what the user is missing: no
            accounts first (prerequisite for everything else), then no
            income. Sample data is no longer seeded on first install,
            so this path is the actual new-user landing experience. */}
        {(accounts.length === 0 || plannedIncome <= 0) ? (
          <DisposableHeroCard
            disposable={disposable}
            income={plannedIncome}
            expense={expense}
            daysLeft={daysLeft}
            monthLabel={monthLabel}
            currency={currency}
            emptyKind={accounts.length === 0 ? 'no-accounts' : 'no-income'}
            onSetUp={() => {
              if (accounts.length === 0) router.push('/(tabs)/accounts' as never);
              else router.push('/(tabs)/plan' as never);
            }}
          />
        ) : (
          <SafeToSpendCard
            disposable={disposable}
            daysLeft={daysLeft}
            daysElapsed={daysElapsed}
            daysInMonth={dim}
            forecast={forecastBundle?.forecast ?? null}
            avgDailyVariable={forecastBundle?.avgDailyVariable ?? 0}
            remainingBills={forecastBundle?.remainingBills ?? fixedExp}
            currency={currency}
            onOpenPlan={() => router.push('/(tabs)/plan' as never)}
          />
        )}

        {/* Second-step card: only shown while accounts are still missing.
            Greyed/disabled so the user sees the progression without
            being able to skip the prerequisite. Disappears once an
            account exists — at that point the hero ITSELF rolls forward
            to the income empty state. */}
        <StartGuideCard />
        {accounts.length === 0 && !startGuideOn() && (
          <View style={styles.disabledNextCard} accessible accessibilityLabel={`${t('common.next')}: ${t('hero.thenSetIncome')}`}>
            <View style={styles.disabledNextHead}>
              <MaterialCommunityIcons name="lock-outline" size={14} color={theme.text3} />
              <Text style={styles.disabledNextLabel}>{t('common.next')}</Text>
            </View>
            <Text style={styles.disabledNextTitle}>{t('hero.thenSetIncome')}</Text>
            <Text style={styles.disabledNextHint}>
              {t('hero.thenSetIncome.hint')}
            </Text>
          </View>
        )}

        {/* Islamic flavor: ZakatHomeCard + RamadanHomeCard. Generic: nothing. */}
        <FeatureSlots.HomeExtras />

        {accounts.length > 0 && (
          <MonthSummaryCard
            currency={currency}
            onOpenMonth={() => openActivity('list')}
            onOpenBreakdown={() => openActivity('categories')}
          />
        )}

        {/* Tiles for whatever needs attention; nothing when all is fine. */}
        <HomeActionStrip />

        <RecentCard currency={currency} />

        {/* One-time nudge to put the Safe to spend widget on the home screen. */}
        {plannedIncome > 0 && <WidgetNudgeCard />}

        <View style={{ height: 100 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.bg },
  scroll: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.lg },
  dateLine: { color: theme.text3, fontSize: sizes.xs, marginTop: 2 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  brand: { color: theme.text1, fontSize: sizes.xxxl, fontFamily: font.displayBold },
  disabledNextCard: {
    backgroundColor: theme.bg2,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: theme.border,
    padding: spacing.md,
    opacity: 0.55,
  },
  disabledNextHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  disabledNextLabel: {
    color: theme.text3,
    fontSize: 10,
    fontFamily: font.bodySemi,
    textTransform: 'uppercase',
    letterSpacing: tracking(0.5),
  },
  disabledNextTitle: { color: theme.text2, fontSize: sizes.md, marginTop: 2, fontFamily: font.bodySemi },
  disabledNextHint: { color: theme.text3, fontSize: sizes.xs, marginTop: 2 },
  profileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: 140,
  },
  profileChipText: {
    fontSize: sizes.xs,
    fontFamily: font.bodySemi,
  },
});

