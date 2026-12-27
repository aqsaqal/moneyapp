// Activity — backward-looking money, one scroll.
//
//   Month header   ‹ October 2026 ›  (tap label → picker; swipe the
//                  totals card left/right → previous / next month)
//   Totals card    Expenses big · Income small · "−12% vs last month ·
//                  ₸103k/day · ₸3.1M projected" · share-month button
//   Chips          All · search · transfers · top categories with amounts · More… · account
//                  · (islamic) halal · search · clear
//   See breakdown  → modal with the full category table (CategoriesAnalytics)
//   List           SectionList, sticky day headers with the day's net,
//                  swipe left = delete, swipe right = Repeat (Smart Add
//                  prefilled with category / account / note, no amount)
//   Scheduled      future-dated rows as the LAST section (current month)
//
// Replaces the Categories | Transactions segmented control, the hidden
// tab-reselect flip, the chart button and the glance modal. Long-range
// charts (net worth, income vs spending) live on the Accounts tab.

import React, { useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useRouter, useLocalSearchParams } from 'expo-router';
import { Modal, Pressable, ScrollView, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { TAB_END_SPACE, theme, spacing, font, sizes, radii } from '@/constants/theme';
import { TransactionRow } from '@/components/TransactionRow';
import { SearchBar } from '@/components/SearchBar';
import { MonthArc, MonthCompareLine } from '@/components/MonthArc';
import { useMonthSummary } from '@/hooks/useMonthSummary';
import { HeaderSettingsButton } from '@/components/HeaderSettingsButton';
import { CategoriesAnalytics } from '@/components/CategoriesAnalytics';
import { PickerSheet, type PickerOption } from '@/components/PickerSheet';
import { FeatureSlots } from '@/features';
import { useOwnMoney } from '@/hooks/useOwnMoney';
import { useT } from '@/hooks/useT';
import { useHaptics } from '@/hooks/useHaptics';
import { buildEditPrefill, encodePrefill } from '@/utils/prefill';
import {
  useTransactions,
  useMonthTotalsByCategory,
  useAccounts,
  useCategoriesWithMeta,
  useEvents,
  useTags,
  useTagsByTransaction,
  useSubcategoryNames,
  useSubcategories,
} from '@/hooks/useAppData';
import { convert as fxConvert, convertAt } from '@/utils/fx';
import { catInfo } from '@/constants/categories';
import { dayStr, formatMoney, formatMonthYear } from '@/utils/format';
import { formatMoneyShort, type CurrencyCode } from '@/constants/currency';
import { kv } from '@/utils/kv';
import type { Transaction } from '@/utils/db/schema';
import { ARROW, bidi, dirIcon, dirX, sgn } from '@/utils/direction';
import { routeKey, transferSide } from '@/utils/transfers';

/** `earned`: the net has income in it. */
type Section = { title: string; net: number; earned: boolean; scheduled?: boolean; data: Transaction[] };

export default function Activity() {
  const own = useOwnMoney();
  const t = useT();
  const router = useRouter();
  const haptics = useHaptics();
  const currency = (kv.get('currency') ?? 'USD') as CurrencyCode;

  // ── Month anchor ─────────────────────────────────────────────────
  const [month, setMonth] = useState(() => {
    const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d;
  });
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const stepMonth = (delta: number) => {
    haptics.tap();
    setMonth((d) => new Date(d.getFullYear(), d.getMonth() + delta, 1));
  };
  const goToToday = () => {
    haptics.tap();
    const d = new Date();
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
  };
  const monthLabel = useMemo(() => formatMonthYear(month), [month]);
  const listMonthKey = useMemo(
    () => `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`,
    [month],
  );
  const now = new Date();
  const isCurrentMonth = month.getFullYear() === now.getFullYear() && month.getMonth() === now.getMonth();
  const isFutureMonth = month.getTime() > now.getTime();

  // ── Filters ──────────────────────────────────────────────────────
  const [filterCat, setFilterCat] = useState<string | null>(null);
  // Only inside its own category: another category, or none, drops it.
  const subcategories = useSubcategories();
  const [subPicked, setFilterSub] = useState<string | null>(null);
  const filterSub = subcategories.some((s) => s.id === subPicked && s.categoryId === filterCat) ? subPicked : null;
  const [filterEvent, setFilterEvent] = useState<string | null>(null);
  const [eventPickerOpen, setEventPickerOpen] = useState(false);
  const eventsList = useEvents({ includeArchived: true });
  const tagsList = useTags();
  const tagsByTx = useTagsByTransaction();
  const subNames = useSubcategoryNames();
  const [tagPicked, setFilterTag] = useState<string | null>(null);
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  // A tag deleted or merged away in Settings stops filtering.
  const filterTag = tagsList.some((g) => g.id === tagPicked) ? tagPicked : null;
  /** 'all', or one from → to pair chosen in the breakdown. */
  const [filterTransfers, setFilterTransfers] = useState<string | null>(null);
  const [filterAccount, setFilterAccount] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [halalFilter, setHalalFilter] = useState<string | null>(null);
  const [accountPickerOpen, setAccountPickerOpen] = useState(false);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [pageLimit, setPageLimit] = useState(200);
  const anyFilter = !!(filterCat || filterAccount || search || halalFilter || filterEvent || filterTag || filterTransfers);
  const clearFilters = () => {
    setFilterCat(null); setFilterAccount(null); setSearch(''); setSearchOpen(false); setHalalFilter(null); setFilterEvent(null); setFilterTag(null); setFilterSub(null); setFilterTransfers(null);
  };
  // Transfers have no category: choosing one side lets go of the other.
  const pickTransfers = (key: string | null) => { setFilterTransfers(key); if (key) { setFilterCat(null); setFilterSub(null); } };

  // Deep link: flow://activity?view=categories opens the breakdown sheet.
  const params = useLocalSearchParams<{ view?: string; event?: string; tag?: string }>();
  React.useEffect(() => {
    if (params.view === 'categories') setBreakdownOpen(true);
    else if (params.view === 'list') setBreakdownOpen(false);
  }, [params.view]);
  // flow://activity?event=<id> filters by that event ('' clears).
  React.useEffect(() => {
    if (typeof params.event === 'string') setFilterEvent(params.event || null);
  }, [params.event]);
  React.useEffect(() => {
    if (typeof params.tag === 'string') setFilterTag(params.tag || null);
  }, [params.tag]);
  // Home / Insights hand off a month (and formerly a view) via kv.
  useFocusEffect(useCallback(() => {
    const jump = kv.get('activityJumpToMonth');
    const v = kv.get('activityJumpToView');
    if (typeof jump === 'string' && /^\d{4}-\d{2}$/.test(jump)) {
      const [y, m] = jump.split('-').map(Number);
      setMonth(new Date(y, m - 1, 1));
      kv.delete('activityJumpToMonth');
    }
    if (v === 'categories') setBreakdownOpen(true);
    if (v) kv.delete('activityJumpToView');
  }, []));

  // ── Data ─────────────────────────────────────────────────────────
  const endOfToday = useMemo(() => { const d = new Date(); d.setHours(23, 59, 59, 999); return d.getTime(); }, []);
  // The list stops at today, except when browsing a future month: there
  // every row is a scheduled transaction (e.g. a bill paid early from the
  // Plan tab and dated to its due day), so show them grouped by day.
  const loadedTxns = useTransactions({
    type: filterTransfers ? 'transfer' : undefined,
    monthKey: listMonthKey,
    category: filterCat,
    accountId: filterAccount,
    search: search || undefined,
    halalStatus: halalFilter,
    eventId: filterEvent,
    tagId: filterTag,
    subcategoryId: filterSub,
    dateLte: isFutureMonth ? undefined : endOfToday,
    limit: pageLimit,
  });
  const loadedUpcoming = useTransactions({
    type: filterTransfers ? 'transfer' : undefined,
    category: filterCat,
    accountId: filterAccount,
    search: search || undefined,
    halalStatus: halalFilter,
    eventId: filterEvent,
    tagId: filterTag,
    subcategoryId: filterSub,
    dateGt: endOfToday,
    limit: 100,
  });
  const reachedLimit = loadedTxns.length >= pageLimit;
  const onRoute = useCallback(
    (list: Transaction[]) => (filterTransfers && filterTransfers !== 'all' ? list.filter((x) => routeKey(x) === filterTransfers) : list),
    [filterTransfers],
  );
  const txns = useMemo(() => onRoute(loadedTxns), [onRoute, loadedTxns]);
  const upcomingTxns = useMemo(() => onRoute(loadedUpcoming), [onRoute, loadedUpcoming]);
  const monthTransfers = useTransactions({
    monthKey: listMonthKey,
    type: 'transfer',
    dateLte: isFutureMonth ? undefined : endOfToday,
    limit: 10_000,
  });
  const hasAnyTxns = useTransactions({ limit: 1 }).length > 0;

  const { flow, expectedIncome, vsPrev, perDay, projected } = useMonthSummary(month);

  // Category chips: top 5 by spend in the VIEWED month.
  const allCategories = useCategoriesWithMeta();
  // Category chips: every category used in the viewed month — spending
  // first, then income — each sorted by amount. The row scrolls, so
  // nothing hides behind a "More" sheet.
  const expenseTotals = useMonthTotalsByCategory(listMonthKey, 'expense');
  const incomeTotals = useMonthTotalsByCategory(listMonthKey, 'income');
  const usedCategories = useMemo(() => {
    const build = (totals: { category: string; total: number }[], kind: 'expense' | 'income') => {
      const sum = new Map(totals.map((m) => [m.category, m.total]));
      return allCategories
        .filter((c) => (sum.get(c.id) ?? 0) > 0)
        .sort((a, b) => (sum.get(b.id) ?? 0) - (sum.get(a.id) ?? 0))
        .map((c) => ({ ...c, total: sum.get(c.id) ?? 0, kind }));
    };
    return [...build(expenseTotals, 'expense'), ...build(incomeTotals, 'income')];
  }, [allCategories, expenseTotals, incomeTotals]);

  const accounts = useAccounts({ includeArchived: true });
  const accountCcy = useMemo(() => {
    const m = new Map<string, CurrencyCode>();
    accounts.forEach((a) => m.set(a.id, ((a.currency ?? currency) as CurrencyCode)));
    return m;
  }, [accounts, currency]);
  const transferTotal = useMemo(
    () => monthTransfers.reduce((s, x) => s + convertAt(x.amount, accountCcy.get(x.accountId ?? '') ?? currency, currency, x.date), 0),
    [monthTransfers, accountCcy, currency],
  );
  const accountName = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);
  const accountMeta = useMemo(
    () => new Map(accounts.map((a) => [a.id, { icon: a.icon, color: a.color }])),
    [accounts],
  );
  const labelFor = (tx: Transaction): string | undefined => {
    if (tx.type === 'transfer') {
      const from = accountName.get(tx.accountId ?? '');
      const to = accountName.get(tx.toAccountId ?? '');
      return from && to ? `${bidi(from)} ${ARROW} ${bidi(to)}` : (from ?? to);
    }
    return accountName.get(tx.accountId ?? '');
  };

  const sections = useMemo<Section[]>(() => {
    const g = new Map<string, Transaction[]>();
    txns.forEach((tx) => {
      const k = dayStr(tx.date);
      const arr = g.get(k) ?? [];
      arr.push(tx);
      g.set(k, arr);
    });
    const out: Section[] = Array.from(g.entries()).map(([day, ts]) => {
      let net = 0;
      ts.forEach((tx) => {
        if (tx.type === 'transfer') return;
        const v = tx.amountMain ?? fxConvert(tx.amount, accountCcy.get(tx.accountId ?? '') ?? currency, currency);
        net += tx.type === 'income' ? v : -v;
      });
      // Days after today only occur when browsing a future month; tag
      // them so rows carry the amber "scheduled" marker.
      const scheduled = ts.some((tx) => tx.date > endOfToday);
      return { title: day, net, earned: ts.some((tx) => tx.type === 'income'), data: ts, scheduled };
    });
    if (isCurrentMonth && upcomingTxns.length > 0) {
      out.push({ title: t('activity.scheduledSection'), net: 0, earned: false, scheduled: true, data: upcomingTxns });
    }
    return out;
  }, [txns, upcomingTxns, isCurrentMonth, endOfToday, accountCcy, currency, t]);

  // ── Actions ──────────────────────────────────────────────────────
  const edit = (tx: Transaction) =>
    router.push({ pathname: '/add', params: { prefill: buildEditPrefill(tx) } } as never);
  const repeat = (tx: Transaction) =>
    router.push({
      pathname: '/add',
      params: {
        prefill: encodePrefill({
          type: tx.type,
          category: tx.category ?? undefined,
          accountId: tx.accountId,
          toAccountId: tx.toAccountId ?? undefined,
          note: tx.note ?? undefined,
          originalCurrency: tx.originalCurrency ?? undefined,
          tagIds: tagsByTx.get(tx.id)?.map((g) => g.id),
          subcategoryId: tx.subcategoryId ?? undefined,
        }),
      },
    } as never);

  // Swipe the totals card to change month.
  const monthSwipe = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-24, 24])
    .failOffsetY([-12, 12])
    .onEnd((e) => {
      if (dirX(e.translationX) < -60) stepMonth(1);
      else if (dirX(e.translationX) > 60) stepMonth(-1);
    });

  const activeTag = tagsList.find((g) => g.id === filterTag);
  const tagChip = tagsList.length > 0 && (
    <Chip label={activeTag?.name ?? t('tags.title')} active={!!activeTag} color={activeTag?.color} icon="pound" onPress={() => setTagPickerOpen(true)} />
  );

  const Header = (
    <View style={styles.headerBlock}>
      <View style={styles.periodRow}>
        <Pressable onPress={() => stepMonth(-1)} hitSlop={8} style={styles.periodArrow} accessibilityRole="button" accessibilityLabel={t('activity.month.prev')}>
          <MaterialCommunityIcons name={dirIcon('chevron-left')} size={22} color={theme.text2} />
        </Pressable>
        <View style={styles.periodMid}>
          <Pressable onPress={() => setMonthPickerOpen(true)} style={styles.periodLabel} accessibilityRole="button" accessibilityLabel={t('activity.month.pick')} accessibilityValue={{ text: monthLabel }}>
            <Text style={styles.periodLabelText} numberOfLines={1}>{monthLabel}</Text>
            <MaterialCommunityIcons name="chevron-down" size={16} color={theme.text2} />
          </Pressable>
          {!isCurrentMonth && (
            <Pressable onPress={goToToday} hitSlop={6} style={styles.todayPill} accessibilityRole="button" accessibilityLabel={t('date.today')}>
              <Text style={styles.todayPillText}>{t('date.today')}</Text>
            </Pressable>
          )}
        </View>
        <Pressable onPress={() => stepMonth(1)} hitSlop={8} style={styles.periodArrow} accessibilityRole="button" accessibilityLabel={t('activity.month.next')}>
          <MaterialCommunityIcons name={dirIcon('chevron-right')} size={22} color={theme.text2} />
        </Pressable>
      </View>

      <GestureDetector gesture={monthSwipe}>
        <View style={styles.totalsCard}>
          <MonthArc
            expense={flow.expense}
            income={flow.income}
            expectedIncome={expectedIncome}
            perDay={perDay}
            currency={currency}
          />
          <Pressable
            onPress={() => setBreakdownOpen(true)}
            style={[styles.iconBtn, styles.breakdownBtn]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('activity.seeBreakdown')}
          >
            <MaterialCommunityIcons name="chart-bar" size={20} color={theme.accent} />
          </Pressable>
          <MonthCompareLine vsPrev={vsPrev} projected={flow.expense > 0 ? projected : null} currency={currency} />
        </View>
      </GestureDetector>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow} keyboardShouldPersistTaps="handled">
        <Chip label={t('activity.allChip')} active={!anyFilter} onPress={clearFilters} />
        {/* Search is an action, not a filter value — it sits by All as an
            icon-only chip and stays lit while a search is active. */}
        <Chip iconOnly label={t('activity.search')} active={searchOpen || !!search} icon="magnify" onPress={() => setSearchOpen((v) => !v)} />
        {/* A chosen tag moves next to All, or nothing on screen says the
            list is filtered. */}
        {filterTag && tagChip}
        {(monthTransfers.length > 0 || filterTransfers) && (() => {
          const [from, to] = (filterTransfers ?? '').split('>');
          // The total covers every account, so it goes when one is chosen.
          const label = to
            ? `${bidi(accountName.get(from) ?? '?')} ${ARROW} ${bidi(accountName.get(to) ?? '?')}`
            : filterAccount ? t('activity.transfers') : `${t('activity.transfers')} ${formatMoneyShort(transferTotal, currency)}`;
          return (
            <Chip label={label} active={!!filterTransfers} color={theme.transfer} icon="swap-horizontal" onPress={() => pickTransfers(filterTransfers ? null : 'all')} />
          );
        })()}
        {usedCategories.map((c) => (
          <Chip
            key={`${c.kind}-${c.id}`}
            label={`${bidi(c.name)} ${c.kind === 'income' && own.hidden ? own.short(c.total, currency) : formatMoneyShort(c.total, currency, undefined, c.kind === 'income' ? '+' : '')}`}
            active={filterCat === c.id}
            color={c.color}
            onPress={() => { setFilterCat(filterCat === c.id ? null : c.id); setFilterSub(null); setFilterTransfers(null); }}
          />
        ))}
        {filterCat && !usedCategories.some((c) => c.id === filterCat) && (
          <Chip label={catInfo(filterCat).name} active color={catInfo(filterCat).color} onPress={() => setFilterCat(null)} />
        )}
        <Chip
          label={filterAccount ? (accountName.get(filterAccount) ?? '') : t('activity.filter.allAccounts')}
          active={!!filterAccount}
          icon="wallet-outline"
          onPress={() => setAccountPickerOpen(true)}
        />
        {eventsList.length > 0 && (
          <Chip
            label={filterEvent ? (eventsList.find((e) => e.id === filterEvent)?.name ?? '') : t('activity.filter.event')}
            active={!!filterEvent}
            color={eventsList.find((e) => e.id === filterEvent)?.color}
            icon="calendar-star"
            onPress={() => setEventPickerOpen(true)}
          />
        )}
        {!filterTag && tagChip}
        <FeatureSlots.HistoryFilterExtras value={halalFilter} onChange={setHalalFilter} />
        {anyFilter && (
          <Chip label={t('activity.filter.clear')} active={false} icon="close" onPress={clearFilters} />
        )}
      </ScrollView>
      {/* The chosen category's subcategories, as a second row. */}
      {filterCat && subcategories.some((s) => s.categoryId === filterCat) && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow} keyboardShouldPersistTaps="handled">
          {subcategories.filter((s) => s.categoryId === filterCat).map((s) => (
            <Chip key={s.id} label={s.name} active={filterSub === s.id} color={catInfo(filterCat).color} onPress={() => setFilterSub(filterSub === s.id ? null : s.id)} />
          ))}
        </ScrollView>
      )}
      {(searchOpen || !!search) && (
        <SearchBar value={search} onChange={setSearch} placeholder={t('activity.searchPlaceholder')} />
      )}

      <FeatureSlots.ActivityHeaderExtras />
    </View>
  );

  const Empty = (() => {
    const variant = anyFilter ? 'filtered' : hasAnyTxns ? 'period' : 'fresh';
    const iconName = variant === 'filtered' ? 'filter-off-outline' : variant === 'period' ? 'chart-bar' : 'inbox-outline';
    return (
      <View style={styles.emptyWrap}>
        <MaterialCommunityIcons name={iconName} size={48} color={theme.text3} />
        <Text style={styles.emptyTitle}>{t(`activity.empty.${variant}.title`)}</Text>
        <Text style={styles.emptyHint}>{t(`activity.empty.${variant}.hint`)}</Text>
      </View>
    );
  })();

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.top}>
        <Text style={styles.title}>{t('activity.title')}</Text>
        <HeaderSettingsButton />
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(tx) => tx.id}
        stickySectionHeadersEnabled
        initialNumToRender={12}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scroll}
        ListHeaderComponent={Header}
        ListEmptyComponent={Empty}
        renderSectionHeader={({ section }) => (
          <View style={styles.dayHeader}>
            <Text style={[styles.dayLabel, section.scheduled && styles.scheduledLabel]}>{section.title}</Text>
            {section.net !== 0 && (
              <Text style={[styles.dayTotal, { color: section.net > 0 ? theme.accent : theme.text2 }]}>
                {section.earned && own.hidden ? '' : section.net > 0 ? sgn('+') : sgn('−')}{section.earned ? own.money(section.net, currency) : formatMoney(Math.abs(section.net), currency)}
              </Text>
            )}
          </View>
        )}
        renderItem={({ item: tx, section }) => (
          <View style={{ paddingBottom: 2, opacity: section.scheduled ? 0.85 : 1 }}>
            <TransactionRow
              t={tx}
              side={transferSide(tx, filterAccount)}
              currency={currency}
              accountLabel={labelFor(tx)}
              fromCurrency={accountCcy.get(tx.accountId ?? '')}
              toCurrency={tx.toAccountId ? accountCcy.get(tx.toAccountId) : undefined}
              accountIcon={accountMeta.get(tx.accountId ?? '')?.icon}
              accountColor={accountMeta.get(tx.accountId ?? '')?.color}
              tag={section.scheduled ? { text: t('activity.scheduled'), color: '#F59E0B' } : undefined}
              tags={tagsByTx.get(tx.id)}
              subcategory={subNames.get(tx.subcategoryId ?? '')}
              onPressMore={() => edit(tx)}
              onRepeat={() => repeat(tx)}
            />
          </View>
        )}
        ListFooterComponent={
          <View>
            {reachedLimit && (
              <Pressable onPress={() => setPageLimit((n) => n + 200)} style={({ pressed }) => [styles.loadMore, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={t('activity.loadMore')}>
                <Text style={styles.loadMoreText}>{t('activity.loadMore')}</Text>
              </Pressable>
            )}
          </View>
        }
      />

      {/* Full category table — the old Categories view, now on demand. */}
      <Modal visible={breakdownOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setBreakdownOpen(false)}>
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          <View style={styles.modalHead}>
            <Text style={styles.modalTitle}>{t('analytics.breakdown')}</Text>
            <Pressable onPress={() => setBreakdownOpen(false)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.close')}>
              <MaterialCommunityIcons name="close" size={22} color={theme.text2} />
            </Pressable>
          </View>
          <CategoriesAnalytics
            rangeStart={month.getTime()}
            rangeEnd={new Date(month.getFullYear(), month.getMonth() + 1, 1).getTime()}
            periodLabel={monthLabel}
            onPrevPeriod={() => stepMonth(-1)}
            onNextPeriod={() => stepMonth(1)}
            onToday={isCurrentMonth ? undefined : goToToday}
            onPickPeriod={() => { setBreakdownOpen(false); setMonthPickerOpen(true); }}
            accountId={filterAccount}
            currency={currency}
            onSelectCategory={(id, sub) => { setFilterCat(id); setFilterSub(sub ?? null); setFilterTransfers(null); setBreakdownOpen(false); }}
            onSelectTransfers={(key) => { pickTransfers(key ?? 'all'); setBreakdownOpen(false); }}
          />
        </SafeAreaView>
      </Modal>

      <PickerSheet
        visible={monthPickerOpen}
        title={t('activity.month.pick')}
        selected={listMonthKey}
        options={Array.from({ length: 24 }, (_, i) => {
          const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); d.setMonth(d.getMonth() - i);
          return { value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: formatMonthYear(d) } as PickerOption<string>;
        })}
        onPick={(iso) => { const [y, m] = iso.split('-').map(Number); setMonth(new Date(y, m - 1, 1)); }}
        onClose={() => setMonthPickerOpen(false)}
      />
      <PickerSheet
        visible={accountPickerOpen}
        title={t('activity.filter.account')}
        selected={filterAccount ?? ''}
        options={[
          { value: '', label: t('activity.filter.allAccounts'), icon: 'wallet-outline' },
          ...accounts.filter((a) => a.archived !== 1).map<PickerOption<string>>((a) => ({ value: a.id, label: a.name, icon: 'wallet-outline', iconColor: a.color })),
        ]}
        onPick={(id) => setFilterAccount(id || null)}
        onClose={() => setAccountPickerOpen(false)}
      />
      <PickerSheet
        visible={eventPickerOpen}
        title={t('activity.filter.event')}
        selected={filterEvent ?? ''}
        options={[
          { value: '', label: t('activity.filter.allEvents'), icon: 'calendar-star' },
          ...eventsList.map<PickerOption<string>>((e) => ({ value: e.id, label: e.name, icon: e.icon as never, iconColor: e.color })),
        ]}
        onPick={(id) => setFilterEvent(id || null)}
        onClose={() => setEventPickerOpen(false)}
      />
      <PickerSheet
        visible={tagPickerOpen}
        title={t('tags.title')}
        selected={filterTag ?? ''}
        options={[
          { value: '', label: t('activity.filter.allTags'), icon: 'pound' },
          ...tagsList.map<PickerOption<string>>((g) => ({ value: g.id, label: g.name, icon: 'pound', iconColor: g.color })),
        ]}
        onPick={(id) => setFilterTag(id || null)}
        onClose={() => setTagPickerOpen(false)}
      />
    </SafeAreaView>
  );
}

function Chip({ label, active, onPress, color, icon, iconOnly }: {
  label: string;
  active: boolean;
  onPress: () => void;
  color?: string;
  icon?: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  /** Round chip with just the icon; `label` becomes the accessibility label. */
  iconOnly?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, iconOnly && styles.chipIconOnly, active && { backgroundColor: color ?? theme.accent, borderColor: 'transparent' }]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
    >
      {icon && <MaterialCommunityIcons name={icon} size={iconOnly ? 16 : 14} color={active ? theme.bg : theme.text2} />}
      {!iconOnly && <Text style={[styles.chipText, active && { color: theme.bg }]} numberOfLines={1}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.bg },
  top: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: theme.text1, fontSize: sizes.xxxl, fontFamily: font.displayBold },
  scroll: { paddingHorizontal: spacing.lg, paddingBottom: TAB_END_SPACE },
  headerBlock: { gap: spacing.md, paddingBottom: spacing.sm },
  periodRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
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
  periodArrow: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.bg2 },
  periodLabel: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radii.md, backgroundColor: theme.bg2, flexShrink: 1 },
  periodLabelText: { color: theme.text1, fontSize: sizes.md, fontFamily: font.bodySemi, flexShrink: 1 },
  totalsCard: {
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: theme.bg2,
    borderWidth: 1,
    borderColor: theme.border,
    gap: spacing.sm,
  },
  breakdownBtn: { position: 'absolute', top: spacing.md, right: spacing.md },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.bg3 },
  chipRow: { gap: 8, paddingVertical: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.bg2,
    maxWidth: 200,
  },
  chipIconOnly: { paddingHorizontal: 10, gap: 0 },
  chipText: { color: theme.text2, fontSize: sizes.sm, fontFamily: font.body },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.bg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  dayLabel: { color: theme.text2, fontSize: sizes.sm, fontFamily: font.body, textTransform: 'uppercase' },
  scheduledLabel: { color: '#F59E0B' },
  dayTotal: { fontSize: sizes.sm, fontFamily: font.bodySemi },
  emptyWrap: { alignItems: 'center', gap: 6, marginTop: spacing.xxl, paddingHorizontal: spacing.lg },
  emptyTitle: { color: theme.text1, fontSize: sizes.md, fontFamily: font.bodySemi, textAlign: 'center' },
  emptyHint: { color: theme.text3, fontSize: sizes.sm, textAlign: 'center' },
  modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  modalTitle: { color: theme.text1, fontSize: sizes.xl, fontFamily: font.displayBold },
  loadMore: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.md, marginTop: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.bg2 },
  loadMoreText: { color: theme.text2, fontSize: sizes.sm, fontFamily: font.bodySemi },
});
