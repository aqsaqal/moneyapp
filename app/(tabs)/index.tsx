// Home — one number, the month, and what is coming.
//
//   1. Brand row (APP_NAME), HomeHeroExtras (islamic only)
//   2. SafeToSpendCard (THE one number), or the set-up card without data
//   3. StartGuideCard, HomeExtras (islamic only)
//   4. MonthSummaryCard: the month's arc, the same as on Activity
//   5. HomeActionStrip: tiles for bills due and other warnings, if any
//   6. RecentCard: the last three entries

import React, { useEffect, useState } from 'react';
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
import { useAccounts, useTransactions } from '@/hooks/useAppData';
import { useSafeToSpend } from '@/hooks/useSafeToSpend';
import { useT } from '@/hooks/useT';
import { getLocale } from '@/utils/i18n';
import { useActiveProfile, useProfiles } from '@/hooks/useProfile';
import { ProfileSheet } from '@/components/ProfileSheet';
import { HeaderSettingsButton } from '@/components/HeaderSettingsButton';
import { HideAmountsButton } from '@/components/HideAmountsButton';
import { monthKey } from '@/utils/format';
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

  const accounts = useAccounts();
  // Income still to come counts as planned: without it a new user who had
  // just added a salary saw "Set your income", and everyone saw it again at
  // the start of each month until payday.
  const { currency, result, plannedIncome, input, overdue } = useSafeToSpend();
  // Entries up to now; the rating prompt waits for a few.
  const entries = useTransactions({ monthKey: thisMonth, dateLte: Date.now() }).length;

  // Rating prompt: once, a couple of seconds after Home shows "On track".
  const onTrack = accounts.length > 0 && plannedIncome > 0 && (result.tone === 'good' || result.tone === 'close');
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
          <Text style={styles.dateLine} numberOfLines={1}>
            {dateText(now, getLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}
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
        <HideAmountsButton />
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
            disposable={plannedIncome - input.bills - input.expense}
            income={plannedIncome}
            expense={input.expense}
            daysLeft={result.daysLeft}
            monthLabel={now.toLocaleString('en', { month: 'long' })}
            currency={currency}
            emptyKind={accounts.length === 0 ? 'no-accounts' : 'no-income'}
            onSetUp={() => {
              if (accounts.length === 0) router.push('/(tabs)/accounts' as never);
              else router.push('/(tabs)/plan' as never);
            }}
          />
        ) : (
          <SafeToSpendCard result={result} currency={currency} overdue={overdue} />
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

