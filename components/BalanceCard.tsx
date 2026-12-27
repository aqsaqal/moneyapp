// BalanceCard — home screen balance summary.
//
// v1: <BalanceCard net + income + expense + disposable /> with Net leading.
// v2: <DisposableHeroCard /> leads with Disposable as THE one number; income
//     and expense are demoted to a single line of small subtext. Net moved
//     to Me/Accounts where it's the right context (rare-glance).
//
// Both exported from this file so callers can pick the right variant.

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useOwnMoney } from '@/hooks/useOwnMoney';
import { theme, radii, font, sizes, spacing } from '@/constants/theme';
import { formatMoney, type CurrencyCode } from '@/constants/currency';
import { t } from '@/utils/i18n';
import { dirIcon, sgn, tracking } from '@/utils/direction';

// =============================================================================
// v2 — DisposableHeroCard (Home)
// =============================================================================

export interface DisposableHeroCardProps {
  disposable: number;
  /** Used for empty-state detection. When 0 we render an empty-state
   *  panel with a context-appropriate CTA instead of meaningless zeros. */
  income: number;
  expense: number;
  daysLeft?: number;
  monthLabel?: string;
  currency?: CurrencyCode;
  /** Phase 10u — projected end-of-month disposable based on the current
   *  trajectory. Drives the trajectory state color (green/yellow/red)
   *  on the hero amount. Not rendered in the hero itself; the optional
   *  ForecastCard below the hero owns that display. */
  forecast?: number;
  /** Which empty state, if any, to render. Caller decides the order:
   *  'no-accounts' is the prerequisite, 'no-income' is the next step. */
  emptyKind?: 'no-accounts' | 'no-income' | null;
  /** Empty-state CTA — meaning depends on emptyKind. */
  onSetUp?: () => void;
  /** Sum of recurring bills still UNPAID this month. Used to render a
   *  hint line clarifying that the big number already accounts for
   *  upcoming bills — without it users reasonably ask "before or after
   *  rent?". Omit when zero. */
  unpaidBills?: number;
}

/**
 * Two-line hero:
 *   Line 1 (huge):   "{currency} {disposable} left this month"
 *   Line 2 (medium): "{currency} {perDay}/day for {N} days"
 *
 * Color carries trajectory state, not the sign of the number:
 *   green   = forecast keeps you ≥10% buffer
 *   yellow  = forecast within 0–10% of zero
 *   red     = forecast < 0 (you'll overshoot at current pace)
 * Painting a positive Disposable red because the forecast says you'll
 * overshoot is the signal users actually need; painting it red just for
 * a temporary negative balance is noise.
 */
export function DisposableHeroCard({
  disposable,
  income,
  expense,
  daysLeft,
  monthLabel,
  currency = 'USD',
  forecast,
  emptyKind,
  onSetUp,
  unpaidBills,
}: DisposableHeroCardProps) {
  const own = useOwnMoney();
  void expense; void monthLabel; void income; // retained on the prop API for callers

  // Empty state: depends on what's missing. 'no-accounts' is the
  // prerequisite for everything else, so it takes precedence.
  if (emptyKind) {
    const title =
      emptyKind === 'no-accounts'
        ? t('hero.empty.noAcct.title')
        : t('hero.empty.noIncome.title');
    const body =
      emptyKind === 'no-accounts'
        ? t('hero.empty.noAcct.body')
        : t('hero.empty.noIncome.body');
    const cta =
      emptyKind === 'no-accounts'
        ? t('hero.empty.noAcct.cta')
        : t('hero.empty.noIncome.cta');
    return (
      <View style={styles.heroCard} accessible accessibilityLabel={title}>
        <Text style={styles.heroEmptyTitle}>{title}</Text>
        <Text style={styles.heroEmptyBody}>{body}</Text>
        {onSetUp && (
          <Pressable
            onPress={onSetUp}
            style={({ pressed }) => [
              styles.heroCta,
              pressed && { transform: [{ scale: 0.97 }] },
            ]}
            accessibilityRole="button"
            accessibilityLabel={cta}
          >
            <Text style={styles.heroCtaText}>{cta}</Text>
          </Pressable>
        )}
      </View>
    );
  }

  const days = typeof daysLeft === 'number' && daysLeft > 0 ? daysLeft : 1;
  const perDay = disposable / days;

  // Trajectory state via forecast (computed by caller). When forecast is
  // undefined we treat it as healthy (no judgement yet).
  let trajColor = theme.accent; // green
  if (typeof forecast === 'number') {
    if (forecast < 0) trajColor = theme.expense;
    else if (forecast < disposable * 0.1) trajColor = '#EAB308';
  }

  return (
    <View
      style={styles.heroCard}
      accessible
      accessibilityLabel={`${own.money(disposable, currency)} ${t('hero.left')}, ${t('hero.perDay', { amount: own.money(perDay, currency), days })}`}
    >
      <Text
        style={[styles.heroAmount, { color: trajColor }]}
        adjustsFontSizeToFit
        numberOfLines={1}
      >
        {own.money(disposable, currency)} {t('hero.left')}
      </Text>
      <Text style={styles.heroSubline}>
        {t('hero.perDay', { amount: own.money(perDay, currency), days })}
      </Text>
      {unpaidBills != null && unpaidBills > 0 && (
        <Text style={styles.heroHint}>
          {t('hero.afterBills', { amount: own.money(unpaidBills, currency) })}
        </Text>
      )}
    </View>
  );
}

// =============================================================================
// ForecastCard — Phase 10x: dedicated, tappable card below the hero
// =============================================================================

export interface ForecastCardProps {
  forecast: number;
  disposable: number;
  daysLeft: number;
  /** Days of variable spend data behind the projection. Used to gate
   *  the card off until there's enough signal — < 3 days = noise. */
  daysOfData: number;
  /** Average daily variable spend so far this month (for transparency
   *  in the expanded body). */
  avgDailyVariable: number;
  /** Recurring expenses dated later this month that aren't yet paid. */
  remainingBills: number;
  currency?: CurrencyCode;
  /** Tap-through for the user to act on the forecast — e.g. open the
   *  budgets section. Optional; the body still expands without it. */
  onSeeBreakdown?: () => void;
}

/** Tappable forecast card. Collapsed: shows the headline + chevron.
 *  Expanded: projected end-of-month, the two contributing numbers, and
 *  an optional "See breakdown" CTA. */
export function ForecastCard({
  forecast,
  disposable,
  daysLeft,
  daysOfData,
  avgDailyVariable,
  remainingBills,
  currency = 'USD',
  onSeeBreakdown,
}: ForecastCardProps) {
  const own = useOwnMoney();
  // Combined absolute + relative threshold for the yellow tier — fixes
  // the case where disposable is tiny and a $4 cushion still reads as
  // 8% buffer (warning), or where disposable is huge and a $50 cushion
  // reads as 0.5% buffer (also warning). Yellow if EITHER signal trips.
  const ABS_WARN = 20; // currency-units of forecast cushion
  const REL_WARN = 0.1;
  let toneColor = theme.accent;
  let tone: 'good' | 'warn' | 'bad' = 'good';
  if (forecast < 0) {
    toneColor = theme.expense;
    tone = 'bad';
  } else if (forecast < ABS_WARN && forecast < disposable * REL_WARN) {
    toneColor = '#EAB308';
    tone = 'warn';
  }

  const headline =
    tone === 'bad'
      ? t('forecast.overshoot')
      : tone === 'warn'
        ? t('forecast.close')
        : t('forecast.onTrack');

  // Whole card is the tap target — opens Plan when provided. Replaces
  // the explicit "See breakdown" footer button (redundant when the card
  // itself navigates).
  const Container: React.ComponentType<{ children: React.ReactNode; style: unknown; accessibilityLabel: string }> =
    onSeeBreakdown
      ? ({ children, style, accessibilityLabel }) => (
          <Pressable
            style={style as never}
            onPress={onSeeBreakdown}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
          >
            {children}
          </Pressable>
        )
      : ({ children, style, accessibilityLabel }) => (
          <View style={style as never} accessibilityLabel={accessibilityLabel}>{children}</View>
        );

  return (
    <Container style={styles.forecastCard} accessibilityLabel={headline}>
      <View style={styles.forecastRow}>
        <View style={[styles.forecastDot, { backgroundColor: toneColor }]} />
        {/* Edge #2: only the dot carries the tone color now. The
            headline stays neutral so the dot + headline aren't two
            duplicate signals of the same thing. */}
        <Text style={styles.forecastHead}>{headline}</Text>
        {onSeeBreakdown && (
          <MaterialCommunityIcons
            name={dirIcon('chevron-right')}
            size={18}
            color={theme.text3}
            style={{ marginLeft: 'auto' }}
          />
        )}
      </View>
      <View style={styles.forecastBody}>
          {/* Edge #9: split prefix and amount into two siblings so RTL
              composition keeps the symbol on the correct side of the
              colon. The label hugs the number visually but doesn't
              concatenate at the bidi level. */}
          <View style={styles.forecastProjectedRow}>
            <Text style={styles.forecastLine}>{t('forecast.projected')}</Text>
            <Text style={[styles.forecastProjected, { color: toneColor }]}>
              {forecast < 0 ? sgn('−') : ''}{own.money(forecast, currency)}
            </Text>
          </View>

          {/* Edge #4: surface the two contributing numbers so users
              don't have to take the headline on faith. */}
          <View style={styles.forecastNumbers}>
            <View style={styles.forecastNumberCell}>
              <Text style={styles.forecastNumberLabel}>
                {t('forecast.avgPerDay')}
              </Text>
              <Text style={styles.forecastNumberValue}>
                {own.money(avgDailyVariable, currency)}
              </Text>
            </View>
            <View style={styles.forecastNumberCell}>
              <Text style={styles.forecastNumberLabel}>
                {t('forecast.remainingBills')}
              </Text>
              <Text style={styles.forecastNumberValue}>
                {own.money(remainingBills, currency)}
              </Text>
            </View>
          </View>

          <Text style={styles.forecastHint}>
            {t('forecast.basedOn', { days: daysLeft })}
          </Text>
      </View>
    </Container>
  );
}

// Surface `daysOfData` outside the component so the gate at the call
// site has one place to ask "is the card worth showing?".
//
// Was `>= 3` to give the avg-daily-spend projection a few samples to
// stabilise. Dropped to 1 so the card stays visible from day 1 of
// the month — the user prefers an always-on signal over a hidden
// "data is still warming up" state. The numbers on day 1 read as
// "with what you have right now" (projection = 0 if no spend yet).
ForecastCard.shouldRender = function (daysOfData: number): boolean {
  return daysOfData >= 1;
};

// =============================================================================
// v1 — BalanceCard (kept for any caller still using it; e.g. future Me screen)
// =============================================================================

export interface BalanceCardProps {
  net: number;
  income: number;
  expense: number;
  disposable?: number;
  monthLabel?: string;
  currency?: CurrencyCode;
}

export function BalanceCard({
  net,
  income,
  expense,
  disposable,
  monthLabel,
  currency = 'USD',
}: BalanceCardProps) {
  const own = useOwnMoney();
  return (
    <View style={styles.card}>
      <Text style={styles.label}>{t('me.netBalance')}{monthLabel ? ` · ${monthLabel}` : ''}</Text>
      <Text style={styles.net}>{own.money(net, currency)}</Text>
      <View style={styles.row}>
        <Pill label={t('analytics.income')} value={income} color={theme.accent} icon="arrow-top-right" currency={currency} />
        <Pill label={t('balance.spent')} value={expense} color={theme.expense} icon="arrow-bottom-left" currency={currency} />
      </View>
      {disposable !== undefined && (
        <View style={styles.disposable}>
          <Text style={styles.disposableLabel}>{t('balance.disposable')}</Text>
          <Text
            style={[
              styles.disposableValue,
              { color: disposable >= 0 ? theme.accent : theme.expense },
            ]}
          >
            {own.money(disposable, currency)}
          </Text>
        </View>
      )}
    </View>
  );
}

function Pill({
  label,
  value,
  color,
  icon,
  currency,
}: {
  label: string;
  value: number;
  color: string;
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  currency: CurrencyCode;
}) {
  const own = useOwnMoney();
  return (
    <View style={[styles.pill, { borderColor: theme.border }]}>
      <MaterialCommunityIcons name={icon} size={14} color={color} />
      <View>
        <Text style={styles.pillLabel}>{label}</Text>
        <Text style={[styles.pillValue, { color }]}>{own.money(value, currency)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // v2 hero
  heroCard: {
    backgroundColor: theme.bg2,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: 6,
    borderWidth: 1,
    borderColor: theme.border,
  },
  heroLabel: {
    color: theme.text2,
    fontSize: sizes.sm,
    fontFamily: font.body,
  },
  heroAmount: {
    color: theme.text1,
    fontSize: sizes.display,
    fontFamily: font.displayBold,
    letterSpacing: tracking(-1),
  },
  heroSubline: {
    color: theme.text3,
    fontSize: sizes.sm,
    fontFamily: font.body,
    marginTop: 2,
  },
  heroHint: {
    color: theme.text3,
    fontSize: sizes.xs,
    fontFamily: font.body,
    fontStyle: 'italic',
    marginTop: 4,
  },
  heroForecast: {
    fontSize: sizes.sm,
    fontFamily: font.bodySemi,
    marginTop: 6,
  },
  heroEmptyTitle: {
    color: theme.text1,
    fontSize: sizes.lg,
    fontFamily: font.displayBold,
    marginTop: 4,
  },
  heroEmptyBody: {
    color: theme.text3,
    fontSize: sizes.sm,
    fontFamily: font.body,
    marginTop: 6,
    lineHeight: 20,
  },
  heroCta: {
    alignSelf: 'flex-start',
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: theme.accent,
  },
  heroCtaText: {
    color: theme.bg,
    fontSize: sizes.sm,
    fontFamily: font.bodySemi,
  },
  forecastCard: {
    backgroundColor: theme.bg2,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: theme.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginTop: spacing.sm,
  },
  forecastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  forecastDot: { width: 8, height: 8, borderRadius: 4 },
  // Edge #2 + #7: headline stays neutral text1 (high contrast) so the
  // tone dot is the only color carrier. Chevron handles the affordance.
  forecastHead: { color: theme.text1, fontSize: sizes.sm, fontFamily: font.bodySemi, flex: 1 },
  forecastBody: { marginTop: spacing.md, gap: spacing.sm },
  forecastProjectedRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 6,
  },
  forecastLine: { color: theme.text2, fontSize: sizes.sm },
  forecastProjected: { fontSize: sizes.md, fontFamily: font.bodySemi },
  forecastNumbers: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: theme.border,
  },
  forecastNumberCell: { flex: 1, gap: 2 },
  forecastNumberLabel: {
    color: theme.text3,
    fontSize: sizes.xs,
    textTransform: 'uppercase',
    letterSpacing: tracking(0.5),
  },
  forecastNumberValue: { color: theme.text1, fontSize: sizes.sm, fontFamily: font.bodySemi },
  forecastHint: { color: theme.text3, fontSize: sizes.xs, lineHeight: 16 },
  forecastCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    alignSelf: 'flex-start',
    paddingVertical: 6,
  },
  forecastCtaText: { color: theme.accent, fontSize: sizes.sm, fontFamily: font.bodySemi },

  // v1 (kept)
  card: {
    backgroundColor: theme.bg2,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 1,
    borderColor: theme.border,
  },
  label: { color: theme.text2, fontSize: sizes.sm, fontFamily: font.body },
  net: { color: theme.text1, fontSize: sizes.display, fontFamily: font.displayBold },
  row: { flexDirection: 'row', gap: spacing.md },
  pill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  pillLabel: { color: theme.text2, fontSize: sizes.xs },
  pillValue: { fontSize: sizes.md, fontFamily: font.display, fontWeight: '700' },
  disposable: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.border,
  },
  disposableLabel: { color: theme.text2, fontSize: sizes.sm },
  disposableValue: { fontSize: sizes.lg, fontFamily: font.display, fontWeight: '700' },
});
