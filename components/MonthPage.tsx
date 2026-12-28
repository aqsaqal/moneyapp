// The parts Cash flow and Net worth share: header with periods, one column
// per month, and small labelled figures. Same look, so the pages stay a pair.

import React, { useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, spacing, font, sizes, radii } from '@/constants/theme';
import type { Face } from '@/hooks/useOverviewFace';
import { useT } from '@/hooks/useT';
import { RTL, tracking } from '@/utils/direction';
import { formatMonthYear } from '@/utils/format';
import { getLocale } from '@/utils/i18n';
import { dateText } from '@/utils/intlLocale';

export type Period = 1 | 3 | 6 | 12 | 96; // 96 = 8 years, our "All"

// The same choices as the Accounts card, so a page opens on the one picked there.
export const PERIODS: { value: Period; labelKey: string }[] = [
  { value: 3, labelKey: 'netWorth.period.3m' },
  { value: 6, labelKey: 'netWorth.period.6m' },
  { value: 12, labelKey: 'netWorth.period.1y' },
  { value: 96, labelKey: 'netWorth.period.all' },
];

/** One account's balance is worth a look over a single month, too. */
export const ACCOUNT_PERIODS: typeof PERIODS = [{ value: 1, labelKey: 'netWorth.period.1m' }, ...PERIODS];

/** The period handed over in the route, else six months. */
export const periodFrom = (param?: string, periods = PERIODS): Period => periods.find((p) => String(p.value) === param)?.value ?? 6;

const BAR_ZONE = 76;
const MIN_COL = 32;

/** First day of a YYYY-MM month. */
export const firstOf = (key: string) => { const [y, m] = key.split('-').map(Number); return new Date(y, m - 1, 1); };

export function MonthPage({ title, face, onFace, period, onPeriod, periods = PERIODS, empty, children }: {
  title: string;
  /** Net worth and Cash flow: a switch between the two in place of the title. */
  face?: Face;
  onFace?: (f: Face) => void;
  period: Period;
  onPeriod: (p: Period) => void;
  periods?: typeof PERIODS;
  /** Shown instead of the content while there is nothing to draw. */
  empty?: string;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const t = useT();
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.close')}>
          <MaterialCommunityIcons name="close" size={22} color={theme.text2} />
        </Pressable>
        {face && onFace
          ? <FaceSwitch face={face} onFace={onFace} large />
          : <Text style={styles.title} numberOfLines={1}>{title}</Text>}
        <View style={{ width: 22 }} />
      </View>
      <View style={styles.periodRow}>
        {periods.map((p) => {
          const active = p.value === period;
          return (
            <Pressable
              key={p.value}
              onPress={() => onPeriod(p.value)}
              style={[styles.periodBtn, active && styles.periodBtnActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.periodText, active && styles.periodTextActive]}>{t(p.labelKey)}</Text>
            </Pressable>
          );
        })}
      </View>
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + spacing.lg }]}>
        {empty != null ? (
          <View style={styles.empty}>
            <MaterialCommunityIcons name="chart-bar" size={36} color={theme.text3} />
            <Text style={styles.emptyText}>{empty}</Text>
          </View>
        ) : children}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Cash flow | Net worth, on the overview card and on top of both pages. */
export function FaceSwitch({ face, onFace, large }: { face: Face; onFace: (f: Face) => void; large?: boolean }) {
  const t = useT();
  return (
    <View style={[styles.faces, large && { flexShrink: 1 }]}>
      {(['flow', 'net'] as Face[]).map((f) => {
        const on = f === face;
        return (
          <Pressable
            key={f}
            onPress={() => onFace(f)}
            style={[styles.face, large && styles.faceLarge, on && styles.faceOn]}
            hitSlop={4}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
          >
            <Text style={[styles.faceText, large && styles.faceTextLarge, on && { color: theme.text1 }]} numberOfLines={1} adjustsFontSizeToFit={large}>
              {t(f === 'net' ? 'netWorth.face.netWorth' : 'netWorth.face.cashFlow')}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export interface MonthColumn {
  monthKey: string;
  /** null = hidden: a grey bar of full height, which says nothing. */
  up: number | null;
  down: number | null;
  /** The change under the bars; empty leaves the line blank. */
  note: string;
  noteColor: string;
  /** Read out after the month's name. */
  spoken?: string;
}

export function MonthColumns({ months, selected, onPick, upColor }: {
  months: MonthColumn[];
  selected: string;
  onPick: (key: string) => void;
  upColor: string;
}) {
  const { width } = useWindowDimensions();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const inner = width - 2 * spacing.lg - 2 * spacing.md - 2;
  const col = Math.max(MIN_COL, inner / months.length);
  const top = Math.max(1, ...months.map((m) => Math.max(m.up ?? 0, m.down ?? 0)));
  const bar = (n: number | null, color: string) => ({
    width: Math.min(24, col * 0.5),
    height: n == null ? BAR_ZONE : n > 0 ? Math.max(2, (n / top) * BAR_ZONE) : 0,
    backgroundColor: n == null ? theme.bg3 : color,
  });

  return (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      scrollEnabled={col * months.length > inner + 1}
      // The newest month is at the far end, which right to left is x = 0.
      onContentSizeChange={() => (RTL ? scroll.current?.scrollTo({ x: 0, animated: false }) : scroll.current?.scrollToEnd({ animated: false }))}
    >
      {months.map((m) => {
        const on = m.monthKey === selected;
        const first = firstOf(m.monthKey);
        return (
          <Pressable
            key={m.monthKey}
            onPress={() => onPick(m.monthKey)}
            style={[styles.col, { width: col }, on && styles.colOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={[formatMonthYear(first), m.spoken].filter(Boolean).join(', ')}
          >
            <View style={styles.up}><View style={[styles.barUp, bar(m.up, upColor)]} /></View>
            <View style={styles.axis} />
            <View style={styles.down}><View style={[styles.barDown, bar(m.down, theme.expense)]} /></View>
            <Text style={[styles.colNote, { color: m.noteColor }]} numberOfLines={1} adjustsFontSizeToFit>{m.note || ' '}</Text>
            <Text style={[styles.colName, on && { color: theme.text1 }]} numberOfLines={1} adjustsFontSizeToFit>
              {dateText(first, getLocale(), { month: 'short' })}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Fact({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={styles.fact} accessible>
      <Text style={styles.factLabel} numberOfLines={1}>{label}</Text>
      <Text style={[styles.factValue, { color }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}

export function Legend({ items }: { items: { color: string; label: string }[] }) {
  return (
    <View style={styles.legend}>
      {items.map((i) => (
        <View key={i.label} style={styles.dotRow}>
          <View style={[styles.dot, { backgroundColor: i.color }]} />
          <Text style={styles.factLabel}>{i.label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  title: { flexShrink: 1, color: theme.text1, fontSize: sizes.xl, fontFamily: font.displayBold },
  faces: { flexDirection: 'row', backgroundColor: theme.bg3, borderRadius: radii.pill, padding: 2, gap: 2 },
  face: { flexShrink: 1, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radii.pill },
  faceLarge: { paddingHorizontal: 14, paddingVertical: 7 },
  faceOn: { backgroundColor: theme.bg1 },
  faceText: { color: theme.text2, fontSize: 11, fontFamily: font.bodySemi },
  faceTextLarge: { fontSize: sizes.md },
  periodRow: {
    flexDirection: 'row',
    marginHorizontal: spacing.lg,
    backgroundColor: theme.bg2,
    borderRadius: radii.pill,
    padding: 3,
  },
  periodBtn: { flex: 1, paddingVertical: 7, alignItems: 'center', borderRadius: radii.pill },
  periodBtnActive: { backgroundColor: theme.accent },
  periodText: { color: theme.text2, fontSize: sizes.sm, fontFamily: font.bodySemi },
  periodTextActive: { color: theme.bg },
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.md },
  fact: { flex: 1, gap: 2 },
  factLabel: { color: theme.text2, fontSize: sizes.xs },
  factValue: { fontSize: sizes.md, fontFamily: font.bodySemi },
  legend: { flexDirection: 'row', gap: spacing.md },
  dotRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  col: { alignItems: 'center', paddingVertical: 6, borderRadius: radii.md },
  colOn: { backgroundColor: `${theme.accent}22` },
  up: { height: BAR_ZONE, justifyContent: 'flex-end' },
  down: { height: BAR_ZONE },
  axis: { alignSelf: 'stretch', height: 1, backgroundColor: theme.border },
  barUp: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barDown: { borderBottomLeftRadius: 4, borderBottomRightRadius: 4 },
  colNote: { fontSize: 11, fontFamily: font.bodySemi, marginTop: 4, paddingHorizontal: 1 },
  colName: { color: theme.text2, fontSize: 11, paddingHorizontal: 1 },
  empty: {
    padding: spacing.xl,
    borderRadius: radii.lg,
    backgroundColor: theme.bg2,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyText: { color: theme.text3, fontSize: sizes.sm, textAlign: 'center' },
});

/** Styles both pages use for what they put inside. */
export const pageStyles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md },
  end: { textAlign: 'right' },
  label: { color: theme.text2, fontSize: sizes.xs, textTransform: 'uppercase', letterSpacing: tracking(0.5) },
  big: { color: theme.text1, fontSize: 32, fontFamily: font.displayBold },
  facts: { flexDirection: 'row', gap: spacing.md },
  card: {
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: theme.bg2,
    borderWidth: 1,
    borderColor: theme.border,
    gap: spacing.md,
  },
  between: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.md },
  monthName: { flexShrink: 1, color: theme.text1, fontSize: sizes.lg, fontFamily: font.displayBold },
  monthTotal: { fontSize: sizes.lg, fontFamily: font.displayBold },
  against: { color: theme.text2, fontSize: sizes.xs, marginTop: 2, marginBottom: 4 },
  change: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 9, borderTopWidth: 1, borderTopColor: theme.border },
  changeName: { flex: 1, color: theme.text1, fontSize: sizes.md },
  changeNow: { color: theme.text2, fontSize: sizes.sm },
  changeDiff: { minWidth: 84, maxWidth: 120, textAlign: 'right', fontSize: sizes.md, fontFamily: font.bodySemi },
});
