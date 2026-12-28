// Account detail screen — reached by tapping an account in Me → Accounts.
//
// Layout (top → bottom):
//   - Header: back chevron · account name · ⋯ menu
//   - Balance + type
//   - Compact 6-month balance line chart (computed from txns)
//   - "Transactions" section header + "+ Add" button
//   - Month card: income, expenses, transfers in and out
//   - Infinite-paginated transaction list for this account

import React, { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, spacing, font, sizes, radii } from '@/constants/theme';
import { useOwnMoney } from '@/hooks/useOwnMoney';
import { useT } from '@/hooks/useT';
import { useOncePress } from '@/hooks/useOncePress';
import { kv } from '@/utils/kv';
import { formatMoney, type CurrencyCode } from '@/constants/currency';
import {
  useAccounts,
  useTransactions,
  deleteAccountCascade,
  countAccountTransactions,
  upsertAccount,
  useTagsByTransaction,
  useSubcategoryNames,
} from '@/hooks/useAppData';
import { useAccountHistory } from '@/hooks/useAccountHistory';
import { BalanceChart } from '@/components/BalanceChart';
import { ACCOUNT_PERIODS, type Period } from '@/components/MonthPage';
import { TransactionRow } from '@/components/TransactionRow';
import { AccountSheet } from '@/components/AccountSheet';
import { AccountMonthCard } from '@/components/AccountMonthCard';
import { Icon } from '@/components/Icon';
import { buildEditPrefill, encodePrefill } from '@/utils/prefill';
import { ARROW, bidi, dirIcon, tracking } from '@/utils/direction';
import { transferSide } from '@/utils/transfers';
import { numericDate } from '@/utils/intlLocale';

const PAGE = 50;

export default function AccountDetail() {
  const own = useOwnMoney();
  const t = useT();
  const router = useRouter();
  const tagsByTx = useTagsByTransaction();
  const subNames = useSubcategoryNames();
  const params = useLocalSearchParams<{ id: string }>();
  const id = typeof params.id === 'string' ? params.id : Array.isArray(params.id) ? params.id[0] : '';
  const accounts = useAccounts({ includeArchived: true });
  const account = useMemo(() => accounts.find((a) => a.id === id), [accounts, id]);

  const [limit, setLimit] = useState(PAGE);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [period, setPeriod] = useState<Period>(6);

  const txns = useTransactions({ accountId: id, limit });
  const reachedLimit = txns.length >= limit;
  const ac = (account?.currency as CurrencyCode | null | undefined)
    ?? ((kv.get('currency') ?? 'USD') as CurrencyCode);

  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const ccyOf = (accountId: string | null) => (accountById.get(accountId ?? '')?.currency as CurrencyCode | null | undefined) ?? undefined;

  const { days, since } = useAccountHistory(account, period);
  const change = days[days.length - 1].balance - days[0].balance;
  const periodKey = period === 1 ? '1m' : period === 12 ? '1y' : period === 96 ? 'all' : `${period}m`;
  const changeText = `${own.plusMinus(change)}${own.money(Math.abs(change), ac)} ${t(`account.chart.subtitle.${periodKey}`)}`;
  const openChart = useOncePress(() =>
    router.push({ pathname: '/account-balance', params: { id, months: String(period) } } as never),
  );

  if (!account) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <MaterialCommunityIcons name={dirIcon('chevron-left')} size={26} color={theme.text2} />
          </Pressable>
          <View />
          <View />
        </View>
        <View style={styles.empty}>
          <Text style={styles.emptyText}>{t('account.notFound')}</Text>
        </View>
      </SafeAreaView>
    );
  }

  const archive = () => {
    upsertAccount({ ...account, archived: account.archived === 1 ? 0 : 1 });
    setMenuOpen(false);
  };

  const adjust = () => {
    setMenuOpen(false);
    setEditOpen(true);
  };

  const onDelete = () => {
    setMenuOpen(false);
    const { direct: directCount, transfers: transferCount } = countAccountTransactions(account.id);

    // Pop the screen FIRST, then delete on the next tick. The detail
    // screen reads `account` from useAccounts; after deletion that read
    // returns undefined and any render-in-flight would dereference a
    // missing row. Unmounting first sidesteps the race entirely.
    const acctId = account.id;
    const acctRef = account;
    const doDelete = () => {
      router.back();
      setTimeout(() => deleteAccountCascade(acctId), 0);
    };

    // Clean account (no operations, no transfers) — skip the
    // archive-vs-delete dance. A single "Delete <name>?" confirm is
    // less confusing than reading "0 ops will be deleted, 0 transfers
    // preserved."
    if (directCount === 0 && transferCount === 0) {
      Alert.alert(
        t('account.deleteConfirm.title'),
        `${acctRef.name} — ${t('common.cannotBeUndone')}`,
        [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('common.delete'), style: 'destructive', onPress: doDelete },
        ],
      );
      return;
    }

    // Has data: archive is the safer default; delete walks through a
    // second confirmation so the "..." button still surfaces the
    // destructive option but doesn't fire it accidentally.
    const summary = t('account.delete.body', {
      name: acctRef.name,
      balance: acctRef.balance.toFixed(2),
      currency: ac,
      directCount,
      transferCount,
    });
    Alert.alert(t('account.delete.title'), summary, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('account.archive'),
        onPress: () => {
          upsertAccount({
            ...acctRef,
            archived: 1,
            includeInTotal: 0,
          } as typeof acctRef);
          router.back();
        },
      },
      {
        text: t('common.delete') + '…',
        style: 'destructive',
        onPress: () => {
          Alert.alert(
            t('account.deleteConfirm.title'),
            t('account.deleteConfirm.body', { name: acctRef.name, directCount, transferCount }),
            [
              { text: t('common.cancel'), style: 'cancel' },
              { text: t('common.delete'), style: 'destructive', onPress: doDelete },
            ],
          );
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Fixed header */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel={t('common.back')}>
          <MaterialCommunityIcons name={dirIcon('chevron-left')} size={26} color={theme.text1} />
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>{account.name}</Text>
        <Pressable
          onPress={() => setMenuOpen(true)}
          hitSlop={10}
          accessibilityLabel={t('common.menu')}
        >
          <MaterialCommunityIcons name="dots-horizontal" size={22} color={theme.text2} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Balance + type */}
        <View style={styles.balanceWrap}>
          <View style={styles.iconChip}>
            <Icon name={account.icon} size={28} color={account.color} />
          </View>
          <View style={styles.balanceRow}>
            <Text
              style={[styles.balance, { color: account.balance < 0 && !own.hidden ? theme.expense : theme.text1 }]}
              adjustsFontSizeToFit
              numberOfLines={1}
            >
              {own.minus(account.balance)}{own.money(account.balance, ac)}
            </Text>
            <Pressable
              onPress={() => setEditOpen(true)}
              hitSlop={10}
              style={styles.balanceEditBtn}
              accessibilityRole="button"
              accessibilityLabel={t('account.adjustBalance')}
            >
              <MaterialCommunityIcons name="pencil-outline" size={18} color={theme.text2} />
            </Pressable>
          </View>
          <Text style={styles.type}>
            {t(`account.type.${account.type}`)}
            {since != null && (
              <Text style={styles.typeSince}>
                {'  ·  '}
                {t('account.since', { date: numericDate(new Date(since), kv.get('locale')) })}
              </Text>
            )}
          </Text>
          {account.archived === 1 && (
            <View style={styles.archivedRow}>
              <MaterialCommunityIcons name="archive-outline" size={14} color={theme.warning} />
              <Text style={styles.archivedText}>
                {account.archivedAt
                  ? t('account.archivedOn', { date: numericDate(new Date(account.archivedAt), kv.get('locale')) })
                  : t('categories.archived')}
              </Text>
            </View>
          )}
        </View>

        {/* The figure and the chart open the full page. */}
        {since != null && (
          <View style={styles.chartCard}>
            <View style={styles.chartHead}>
              <Text style={styles.sectionLabel}>{t('account.chart.title')}</Text>
              <View style={styles.periodRow}>
                {ACCOUNT_PERIODS.map((p) => {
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
                      <Text style={[styles.periodText, active && styles.periodTextActive]}>{t(p.labelKey)}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <Pressable onPress={openChart} style={{ gap: spacing.sm }} accessibilityRole="button" accessibilityLabel={`${t('account.chart.title')}, ${changeText}`}>
              <View style={styles.chartHead}>
                <Text style={[styles.chartSubtitle, { color: change < 0 && !own.hidden ? theme.expense : theme.accent }]}>{changeText}</Text>
                <MaterialCommunityIcons name={dirIcon('chevron-right')} size={20} color={theme.text3} />
              </View>
              <BalanceChart days={days} color={account.color} currency={ac} height={110} />
            </Pressable>
          </View>
        )}

        <AccountMonthCard accountId={account.id} currency={ac} />

        {/* Transactions header + Add */}
        <View style={styles.txHead}>
          <Text style={styles.sectionLabel}>{t('account.transactions')}</Text>
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/add',
                params: { prefill: encodePrefill({ accountId: account.id }) },
              } as never)
            }
            hitSlop={6}
            style={styles.addRow}
          >
            <MaterialCommunityIcons name="plus" size={14} color={theme.text2} />
            <Text style={styles.addText}>{t('common.add')}</Text>
          </Pressable>
        </View>

        {txns.length === 0 ? (
          <View style={styles.empty}>
            <MaterialCommunityIcons name="inbox-outline" size={36} color={theme.text3} />
            <Text style={styles.emptyText}>{t('account.empty')}</Text>
          </View>
        ) : (
          <View style={{ gap: 2 }}>
            {txns.map((tx) => (
              <TransactionRow
                key={tx.id}
                t={tx}
                currency={ac}
                side={transferSide(tx, account.id)}
                tag={tx.applied === 0 ? { text: t('activity.scheduled'), color: '#F59E0B' } : undefined}
                accountLabel={tx.type === 'transfer'
                  ? `${bidi(accountById.get(tx.accountId ?? '')?.name ?? '?')} ${ARROW} ${bidi(accountById.get(tx.toAccountId ?? '')?.name ?? '?')}`
                  : undefined}
                fromCurrency={tx.type === 'transfer' ? ccyOf(tx.accountId) : undefined}
                toCurrency={tx.type === 'transfer' ? ccyOf(tx.toAccountId) : undefined}
                tags={tagsByTx.get(tx.id)}
                subcategory={subNames.get(tx.subcategoryId ?? '')}
                onPressMore={() =>
                  router.push({
                    pathname: '/add',
                    params: { prefill: buildEditPrefill(tx) },
                  } as never)
                }
              />
            ))}
            {reachedLimit && (
              <Pressable
                onPress={() => setLimit((n) => n + PAGE)}
                style={({ pressed }) => [styles.loadMore, pressed && { opacity: 0.7 }]}
              >
                <Text style={styles.loadMoreText}>{t('activity.loadMore')}</Text>
              </Pressable>
            )}
          </View>
        )}
      </ScrollView>

      {/* ⋯ action sheet */}
      {menuOpen && (
        <>
          <Pressable style={styles.backdrop} onPress={() => setMenuOpen(false)} />
          <SafeAreaView style={styles.sheet} edges={['bottom']}>
            <Pressable style={styles.sheetItem} onPress={() => { setMenuOpen(false); setEditOpen(true); }}>
              <MaterialCommunityIcons name="pencil-outline" size={18} color={theme.text1} />
              <Text style={styles.sheetText}>{t('common.edit')}</Text>
            </Pressable>
            <Pressable style={styles.sheetItem} onPress={adjust}>
              <MaterialCommunityIcons name="scale-balance" size={18} color={theme.text1} />
              <Text style={styles.sheetText}>{t('account.adjustBalance')}</Text>
            </Pressable>
            <Pressable style={styles.sheetItem} onPress={archive}>
              <MaterialCommunityIcons
                name={account.archived === 1 ? 'archive-arrow-up-outline' : 'archive-outline'}
                size={18}
                color={theme.text1}
              />
              <Text style={styles.sheetText}>
                {t(account.archived === 1 ? 'account.unarchive' : 'account.archive')}
              </Text>
            </Pressable>
            <Pressable style={styles.sheetItem} onPress={onDelete}>
              <MaterialCommunityIcons name="trash-can-outline" size={18} color={theme.expense} />
              <Text style={[styles.sheetText, { color: theme.expense }]}>{t('common.delete')}</Text>
            </Pressable>
          </SafeAreaView>
        </>
      )}

      <AccountSheet
        visible={editOpen}
        account={account}
        onClose={() => setEditOpen(false)}
      />
    </SafeAreaView>
  );
}


const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  title: { color: theme.text1, fontSize: sizes.xl, fontFamily: font.displayBold, flex: 1, textAlign: 'center', marginHorizontal: spacing.md },
  scroll: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
  balanceWrap: { alignItems: 'center', gap: 4 },
  iconChip: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: theme.bg2, borderWidth: 1, borderColor: theme.border,
    alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm,
  },
  balance: { color: theme.text1, fontSize: 36, fontFamily: font.displayBold },
  balanceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  balanceEditBtn: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.bg3,
  },
  type: { color: theme.text3, fontSize: sizes.sm },
  typeSince: { color: theme.text3, fontSize: sizes.sm },
  archivedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    backgroundColor: `${theme.warning}22`,
    borderRadius: radii.md,
  },
  archivedText: { color: theme.warning, fontSize: sizes.xs, fontFamily: font.bodySemi },
  chartCard: {
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: theme.bg2,
    borderWidth: 1,
    borderColor: theme.border,
    gap: spacing.sm,
  },
  chartHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chartSubtitle: { fontSize: sizes.sm, fontFamily: font.bodySemi },
  periodRow: {
    flexDirection: 'row',
    backgroundColor: theme.bg3,
    borderRadius: radii.pill,
    padding: 2,
    gap: 2,
  },
  periodBtn: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: radii.pill },
  periodBtnActive: { backgroundColor: theme.accent },
  periodText: { color: theme.text2, fontSize: 11, fontFamily: font.bodySemi },
  periodTextActive: { color: theme.bg },
  txHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionLabel: { color: theme.text2, fontSize: sizes.xs, textTransform: 'uppercase', letterSpacing: tracking(1) },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  addText: {
    color: theme.text2,
    fontSize: sizes.sm,
    fontFamily: font.body,
    textTransform: 'uppercase',
    letterSpacing: tracking(1),
  },
  empty: { padding: spacing.xl, alignItems: 'center', gap: spacing.md, borderRadius: radii.lg, backgroundColor: theme.bg2, borderWidth: 1, borderColor: theme.border },
  emptyText: { color: theme.text3, fontSize: sizes.sm, textAlign: 'center' },
  loadMore: { padding: spacing.md, alignItems: 'center', marginTop: spacing.sm },
  loadMoreText: { color: theme.accent, fontSize: sizes.sm, fontFamily: font.bodySemi },
  backdrop: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    backgroundColor: theme.bg1,
    borderTopLeftRadius: radii.lg, borderTopRightRadius: radii.lg,
    padding: spacing.sm,
  },
  sheetItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.md },
  sheetText: { color: theme.text1, fontSize: sizes.md, fontFamily: font.body },
});
