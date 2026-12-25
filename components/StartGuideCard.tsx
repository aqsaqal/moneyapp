// StartGuideCard — the first minute on Home, for installs that finished
// onboarding on 1.4 or later (kv.startGuide === 'on').
//
//   own profile:  a short checklist (account, income, a bill, a first
//                 purchase). Each row opens the right place; rows tick off
//                 as the data appears and the card retires itself when all
//                 are done or the person closes it.
//   Demo profile: a strip saying the numbers are sample data, with the way
//                 back to the person's own profile.

import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, spacing, font, sizes, radii } from '@/constants/theme';
import { kv } from '@/utils/kv';
import { useT } from '@/hooks/useT';
import { useActiveProfile } from '@/hooks/useProfile';
import { useAccounts, useRecurring, useTransactions } from '@/hooks/useAppData';
import { enterDemoProfile, findDemoProfile, leaveDemoProfile } from '@/utils/db/demoSeed';
import { dirIcon } from '@/utils/direction';

export function startGuideOn(): boolean {
  return kv.get('startGuide') === 'on';
}

export function StartGuideCard() {
  const t = useT();
  const router = useRouter();
  const profile = useActiveProfile();
  const accounts = useAccounts();
  const recurring = useRecurring();
  const firstExpense = useTransactions({ type: 'expense', limit: 1 });
  const firstIncome = useTransactions({ type: 'income', limit: 1 });
  const [, bump] = React.useReducer((n: number) => n + 1, 0);

  const on = startGuideOn();
  const inDemo = findDemoProfile()?.id === profile.id;

  const steps = [
    {
      key: 'account',
      done: accounts.length > 0,
      go: () => router.push('/(tabs)/accounts' as never),
    },
    {
      key: 'income',
      done: firstIncome.length > 0 || recurring.some((r) => r.type === 'income'),
      go: () => router.push('/(tabs)/plan?segment=bills&new=income' as never),
    },
    {
      key: 'bill',
      done: recurring.some((r) => r.type === 'expense'),
      go: () => router.push('/(tabs)/plan?segment=bills&new=expense' as never),
    },
    {
      key: 'purchase',
      done: firstExpense.length > 0,
      go: () => router.push('/add' as never),
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const allDone = doneCount === steps.length;

  // Retire the card once everything is ticked (own profile only: the Demo
  // profile has all of it from the start).
  useEffect(() => {
    if (on && !inDemo && allDone) kv.set('startGuide', 'done');
  }, [on, inDemo, allDone]);

  if (!on) return null;

  if (inDemo) {
    return (
      <View style={[styles.card, styles.demoCard]} accessibilityRole="summary">
        <View style={styles.demoIcon}>
          <MaterialCommunityIcons name="flask-outline" size={18} color={theme.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t('guide.demo.title')}</Text>
          <Text style={styles.body}>{t('guide.demo.body')}</Text>
          <Pressable onPress={leaveDemoProfile} hitSlop={6} style={styles.cta} accessibilityRole="button">
            <Text style={styles.ctaText}>{t('guide.demo.cta')}</Text>
            <MaterialCommunityIcons name={dirIcon('chevron-right')} size={16} color={theme.accent} />
          </Pressable>
        </View>
      </View>
    );
  }

  if (allDone) return null;

  // Rows need an account first (a bill or income is paid from / into one).
  const locked = accounts.length === 0;

  return (
    <View style={styles.card} accessibilityRole="summary">
      <View style={styles.head}>
        <Text style={[styles.title, { flex: 1 }]}>{t('guide.title')}</Text>
        <Text style={styles.count}>{t('guide.count', { done: doneCount, total: steps.length })}</Text>
        <Pressable
          onPress={() => { kv.set('startGuide', 'done'); bump(); }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
        >
          <MaterialCommunityIcons name="close" size={18} color={theme.text3} />
        </Pressable>
      </View>
      {steps.map((s) => {
        const disabled = !s.done && locked && s.key !== 'account';
        return (
          <Pressable
            key={s.key}
            onPress={s.done || disabled ? undefined : s.go}
            disabled={s.done || disabled}
            style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }, disabled && { opacity: 0.45 }]}
            accessibilityRole="button"
            accessibilityState={{ checked: s.done, disabled: s.done || disabled }}
          >
            <MaterialCommunityIcons
              name={s.done ? 'check-circle' : 'circle-outline'}
              size={20}
              color={s.done ? theme.accent : theme.text3}
            />
            <Text style={[styles.rowText, s.done && styles.rowDone]} numberOfLines={2}>
              {t(`guide.step.${s.key}`)}
            </Text>
            {!s.done && !disabled && <MaterialCommunityIcons name={dirIcon('chevron-right')} size={18} color={theme.text3} />}
          </Pressable>
        );
      })}
      <Pressable
        onPress={() => { try { enterDemoProfile(); } catch { /* stay put */ } }}
        hitSlop={6}
        style={styles.cta}
        accessibilityRole="button"
      >
        <MaterialCommunityIcons name="flask-outline" size={15} color={theme.accent} />
        <Text style={styles.ctaText}>{t('guide.tryDemo')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.bg2,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: theme.border,
    padding: spacing.md,
  },
  demoCard: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  demoIcon: { width: 36, height: 36, borderRadius: radii.sm, backgroundColor: theme.accentDim, alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
  title: { color: theme.text1, fontSize: sizes.sm, fontFamily: font.bodySemi },
  count: { color: theme.text3, fontSize: sizes.xs, fontFamily: font.body },
  body: { color: theme.text2, fontSize: sizes.xs, fontFamily: font.body, marginTop: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  rowText: { flex: 1, color: theme.text1, fontSize: sizes.sm, fontFamily: font.body },
  rowDone: { color: theme.text3, textDecorationLine: 'line-through' },
  cta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: spacing.sm, alignSelf: 'flex-start' },
  ctaText: { color: theme.accent, fontSize: sizes.sm, fontFamily: font.bodySemi },
});
