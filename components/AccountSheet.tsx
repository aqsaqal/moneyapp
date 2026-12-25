// AccountSheet — modal form for adding/editing an account.
//
// Fields:
//   Type:        Cash / Bank / Credit / Savings / Debt / Investment (PickerSheet)
//   Name:        free text
//   Balance:     numeric (signed; debt accounts default negative)
//   Limit:       numeric, only for type='credit'
//   Color:       8 preset accent colors
//   Currency:    per-account ISO override
//   Riba flag:   islamic builds only
//   Archive:     hide from active list (edit mode only)
//   Include:     toggle for net-worth math (edit mode only)
//
// Manual balance update: if the user changes the balance while editing an
// existing account, we DON'T silently overwrite. We force an "Adjustment"
// transaction (per design call — audit trail beats silent override) so the
// new balance is explainable from Activity. The "Update silently" path is
// intentionally absent; if a user really wants no trail they can delete the
// adjustment txn afterwards.

import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, spacing, font, sizes, radii } from '@/constants/theme';
import { SettingRow } from '@/components/Sections';
import { NumpadInputSheet } from '@/components/NumpadInputSheet';
import { PickerSheet, type PickerOption } from '@/components/PickerSheet';
import { CurrencyPickerSheet } from '@/components/CurrencyPickerSheet';
import { Icon } from '@/components/Icon';
import {
  upsertAccount,
  deleteAccount,
  deleteAccountCascade,
  addTransaction,
  useTransactions,
} from '@/hooks/useAppData';
import { CURRENCIES, amountText, roundMoney, type CurrencyCode } from '@/constants/currency';
import { useT } from '@/hooks/useT';
import { useHaptics } from '@/hooks/useHaptics';
import { showToast } from '@/components/Toast';
import { kv } from '@/utils/kv';
import type { Account } from '@/utils/db/schema';
import { closeOrDismissKeyboard } from '@/utils/keyboard';
import { dirX, sgn, tracking } from '@/utils/direction';
import { Input } from '@/components/Input';

export type AccountType = 'cash' | 'bank' | 'credit' | 'savings' | 'debt' | 'investment' | 'receivable';

const TYPES: { value: AccountType; label: string; icon: string; defaultColor: string }[] = [
  { value: 'cash', label: 'Cash', icon: 'Wallet', defaultColor: '#00E09E' },
  { value: 'bank', label: 'Bank', icon: 'Banknote', defaultColor: '#818CF8' },
  { value: 'credit', label: 'Credit Card', icon: 'CreditCard', defaultColor: '#FF6B8A' },
  { value: 'savings', label: 'Savings', icon: 'PiggyBank', defaultColor: '#FFBE44' },
  { value: 'debt', label: 'Debt / Loan', icon: 'CreditCard', defaultColor: '#F472B6' },
  { value: 'investment', label: 'Investment', icon: 'TrendingUp', defaultColor: '#06B6D4' },
  { value: 'receivable', label: 'Owed to me', icon: 'ArrowDownLeft', defaultColor: '#2DD4BF' },
];

/** The sheet shows liabilities and receivables as plain positive
 *  amounts ("amount owed"); storage carries the sign. Loans are
 *  always ≤ 0, receivables always ≥ 0, every other type as typed. */
function signedBalance(type: AccountType, n: number): number {
  if (!Number.isFinite(n)) return n;
  if (type === 'debt') return -Math.abs(n);
  if (type === 'receivable') return Math.abs(n);
  return n;
}
function displayBalance(type: AccountType, n: number): number {
  return type === 'debt' || type === 'receivable' ? Math.abs(n) : n;
}

// Account-icon palette — Lucide-style names that resolve through
// ICON_MAP in constants/icons.tsx. Curated to cover the common
// account vibes (cash, bank, savings, credit, salary, gift, home,
// travel, investment, charity). The Account type's default icon
// stays in the list so users can revert.
const ACCOUNT_ICON_OPTIONS: string[] = [
  'Wallet', 'Banknote', 'Cash', 'PiggyBank', 'CreditCard', 'Bank', 'Building',
  'TrendingUp', 'Chart', 'Bitcoin', 'Coins', 'Briefcase', 'Receipt',
  'Home', 'Car', 'Plane', 'Gift', 'Heart', 'Star', 'Target', 'Shield', 'Umbrella', 'Key',
  'School', 'Baby', 'Coffee', 'ShoppingCart', 'Smartphone', 'Zap', 'Droplet', 'Wifi', 'Package', 'Calendar',
];

const PALETTE = [
  '#00E09E', '#818CF8', '#FF6B8A', '#FFBE44',
  '#F472B6', '#34D399', '#60A5FA', '#A78BFA',
];

export interface AccountSheetProps {
  visible: boolean;
  /** When editing, pass the existing Account; when creating, omit. */
  account?: Account;
  /** Type preselected on create (e.g. Plan → "Add debt" opens as a loan). */
  initialType?: AccountType;
  onClose: () => void;
}

export function AccountSheet({ visible, account, initialType: initialTypeProp, onClose }: AccountSheetProps) {
  const t = useT();
  const haptics = useHaptics();
  // Every successful save path ends here: haptic + toast + close.
  const finishSaved = () => {
    haptics.success();
    showToast(t('toast.saved.account'));
    onClose();
  };
  const editing = !!account;
  const defaultCurrency = (kv.get('currency') ?? 'USD') as CurrencyCode;
  const [type, setType] = useState<AccountType>(account?.type ?? initialTypeProp ?? 'cash');
  const [name, setName] = useState(account?.name ?? '');
  // Rounded for the field: a stored balance carries the noise of every
  // addition so far (1234.5600000000013).
  const accountCcy = (account?.currency as CurrencyCode | null | undefined) ?? defaultCurrency;
  const initialBalance = () =>
    account ? amountText(displayBalance(account.type as AccountType, account.balance), accountCcy) : '';
  const [balance, setBalance] = useState(initialBalance);
  const [limit, setLimit] = useState(amountText(account?.creditLimit, accountCcy));
  // Open-state for the shared NumpadInputSheet. Each field that takes
  // an amount routes through here so the user gets the same numpad
  // UX as Smart Add (compact variant, ✓ spans 3 rows).
  const [numpadField, setNumpadField] = useState<'balance' | 'limit' | null>(null);
  const [color, setColor] = useState(account?.color ?? '#00E09E');
  const [currency, setCurrency] = useState<CurrencyCode>(
    (account?.currency as CurrencyCode | null | undefined) ?? defaultCurrency,
  );
  const [isRiba, setIsRiba] = useState<boolean>(account?.isRiba === 1);
  const [archived, setArchived] = useState<boolean>(account?.archived === 1);
  const [includeInTotal, setIncludeInTotal] = useState<boolean>(account?.includeInTotal !== 0);
  const [typePicker, setTypePicker] = useState(false);
  const [currencyPicker, setCurrencyPicker] = useState(false);
  // Icon override: null = inherit the account-type default (existing
  // behavior), any string = the legacy-Lucide icon name picked from
  // ACCOUNT_ICON_OPTIONS below. Initialized from the stored value when
  // editing; null on create so changing the type still updates the icon.
  const [iconOverride, setIconOverride] = useState<string | null>(
    account?.icon && account.icon !== TYPES.find((t) => t.value === (account?.type ?? 'cash'))?.icon
      ? account.icon
      : null,
  );

  // Cascade-delete confirmation needs transaction counts so the user can
  // see what they're about to remove. Pulled here (not on first render of
  // the alert) so the count is fresh.
  const accountTxns = useTransactions({
    accountId: account?.id ?? null,
    limit: 1000,
  });

  // Reset form when the sheet opens for a different account.
  useEffect(() => {
    if (visible) {
      const initialType = account?.type ?? initialTypeProp ?? 'cash';
      setType(initialType);
      setName(account?.name ?? '');
      setBalance(initialBalance());
      setLimit(amountText(account?.creditLimit, accountCcy));
      setColor(account?.color ?? TYPES.find((t) => t.value === initialType)!.defaultColor);
      setCurrency((account?.currency as CurrencyCode | null | undefined) ?? defaultCurrency);
      setIsRiba(account?.isRiba === 1);
      setArchived(account?.archived === 1);
      setIncludeInTotal(account?.includeInTotal !== 0);
      const typeDefault = TYPES.find((t) => t.value === initialType)?.icon;
      setIconOverride(account?.icon && account.icon !== typeDefault ? account.icon : null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, account]);

  const typeMeta = useMemo(() => TYPES.find((t) => t.value === type)!, [type]);

  const commitSave = (opts: { skipBalanceCheck?: boolean } = {}) => {
    // Empty balance → 0. Letting the user save a new account with just
    // a name (no typed 0) avoids a friction point on every first add.
    const balanceNum = signedBalance(
      type,
      balance.trim() === '' ? 0 : parseFloat(balance.replace(',', '.')),
    );
    if (!name.trim() || !Number.isFinite(balanceNum)) {
      Alert.alert(t('common.required'), t('account.nameBalanceRequired'));
      return;
    }
    const id = account?.id ?? `acct_${Date.now()}`;

    // Manual-balance reconciliation: if the user edited the balance on an
    // existing account, force them to acknowledge the gap with an
    // Adjustment transaction. This preserves auditability — "where did
    // this $500 come from?" always has an Activity row to point at.
    const balanceChanged =
      editing && account && balanceNum !== roundMoney(account.balance, currency);

    const writeMeta = () => {
      upsertAccount({
        id,
        name: name.trim(),
        type,
        // An existing account keeps its balance here; a changed one is
        // moved by the adjustment txn (via addTransaction's accounting).
        balance: account ? account.balance : balanceNum,
        creditLimit: type === 'credit' ? parseFloat(limit) || null : null,
        icon: iconOverride ?? typeMeta.icon,
        color,
        sortOrder: account?.sortOrder ?? Date.now(),
        currency: currency === defaultCurrency ? null : currency,
        isRiba: process.env.APP_FLAVOR === 'islamic' ? (isRiba ? 1 : 0) : null,
        includeInTotal: includeInTotal ? 1 : 0,
        archived: archived ? 1 : 0,
      });
    };

    if (balanceChanged && !opts.skipBalanceCheck) {
      const diff = roundMoney(balanceNum - account!.balance, currency);
      const sign = diff > 0 ? sgn('+') : sgn('−');
      Alert.alert(
        t('account.reconcile.title'),
        t('account.reconcile.body', {
          sign,
          amount: Math.abs(diff).toFixed(2),
          currency,
        }),
        [
          { text: t('common.cancel'), style: 'cancel' },
          {
            text: t('account.reconcile.skip'),
            onPress: () => {
              // Overwrite the balance directly — no Adjustment txn, no
              // Activity row. Useful when the user just typo'd the
              // opening balance and wants a clean fix.
              upsertAccount({
                id,
                name: name.trim(),
                type,
                balance: balanceNum,
                creditLimit: type === 'credit' ? parseFloat(limit) || null : null,
                icon: iconOverride ?? typeMeta.icon,
                color,
                sortOrder: account?.sortOrder ?? Date.now(),
                currency: currency === defaultCurrency ? null : currency,
                isRiba: process.env.APP_FLAVOR === 'islamic' ? (isRiba ? 1 : 0) : null,
                includeInTotal: includeInTotal ? 1 : 0,
                archived: archived ? 1 : 0,
              });
              finishSaved();
            },
          },
          {
            text: t('account.reconcile.create'),
            onPress: () => {
              writeMeta();
              addTransaction({
                type: diff > 0 ? 'income' : 'expense',
                amount: Math.abs(diff),
                // Phase 10y: reconciliations land in "Other" instead of
                // a dedicated 'adjustment' category — keeps the picker
                // lean and avoids a system category most users never
                // file by manually. The note still flags it as a
                // reconciliation in Activity.
                category: diff > 0 ? 'other_in' : 'other',
                accountId: id,
                note: t('account.reconcile.note'),
                date: Date.now(),
              });
              finishSaved();
            },
          },
        ],
      );
      return;
    }

    writeMeta();
    finishSaved();
  };

  const save = () => commitSave();

  const askDelete = () => {
    if (!account) return;
    const directCount = accountTxns.filter(
      (t) => (t.type === 'expense' || t.type === 'income') && t.accountId === account.id,
    ).length;
    const transferCount = accountTxns.filter(
      (t) => t.type === 'transfer' && (t.accountId === account.id || t.toAccountId === account.id),
    ).length;

    const summary = t('account.delete.body', {
      name: account.name,
      balance: account.balance.toFixed(2),
      currency,
      directCount,
      transferCount,
    });

    Alert.alert(t('account.delete.title'), summary, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('account.archive'),
        onPress: () => {
          upsertAccount({
            ...account,
            archived: 1,
            includeInTotal: 0,
          } as typeof account);
          onClose();
        },
      },
      {
        text: t('common.delete') + '…',
        style: 'destructive',
        onPress: () => confirmCascade(directCount, transferCount),
      },
    ]);
  };

  const confirmCascade = (directCount: number, transferCount: number) => {
    if (!account) return;
    Alert.alert(
      t('account.deleteConfirm.title'),
      t('account.deleteConfirm.body', { name: account.name, directCount, transferCount }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => {
            const res = deleteAccountCascade(account.id);
            void res;
            onClose();
          },
        },
      ],
    );
  };

  // Unused legacy callsite — keep the export shape stable.
  void deleteAccount;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={closeOrDismissKeyboard(onClose)} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.kav}
        pointerEvents="box-none"
      >
      <SafeAreaView style={styles.sheet} edges={['bottom']}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={t('common.close')}>
            <MaterialCommunityIcons name="close" size={22} color={theme.text2} />
          </Pressable>
          <Text style={styles.title}>{editing ? t('account.edit') : t('account.new')}</Text>
          <Pressable onPress={save} hitSlop={10} accessibilityLabel={t('common.save')}>
            <MaterialCommunityIcons name="check" size={22} color={theme.accent} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <SettingRow
            label={t('account.field.type')}
            hint={t(`accountType.${typeMeta.value}`)}
            icon="shape-outline"
            onPress={() => setTypePicker(true)}
          />

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>{t('account.field.name')}</Text>
            <Input
              value={name}
              onChangeText={setName}
              placeholder={t('account.namePlaceholder')}
              placeholderTextColor={theme.text3}
              style={styles.input}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>
              {type === 'debt'
                ? t('account.field.amountOwed')
                : type === 'receivable'
                  ? t('account.field.amountOwedToYou')
                  : t('account.field.balance')}
            </Text>
            <Pressable
              onPress={() => setNumpadField('balance')}
              style={styles.input}
              accessibilityRole="button"
              accessibilityLabel={t('account.field.balance')}
            >
              <Text style={[styles.inputText, !balance && styles.inputPlaceholder]} numberOfLines={1}>
                {balance || '0'}
              </Text>
            </Pressable>
            {editing && account && (() => {
              const entered = signedBalance(type, parseFloat(balance.replace(',', '.')));
              if (!Number.isFinite(entered) || entered === roundMoney(account.balance, currency)) return null;
              return (
                <Text style={styles.adjustHint}>
                  {t('account.adjustHint', {
                    sign: entered - account.balance >= 0 ? sgn('+') : sgn('−'),
                    diff: Math.abs(entered - account.balance).toFixed(2),
                    currency,
                  })}
                </Text>
              );
            })()}
          </View>

          {type === 'credit' && (
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>{t('account.field.creditLimit')}</Text>
              <Pressable
                onPress={() => setNumpadField('limit')}
                style={styles.input}
                accessibilityRole="button"
                accessibilityLabel={t('account.field.creditLimit')}
              >
                <Text style={[styles.inputText, !limit && styles.inputPlaceholder]} numberOfLines={1}>
                  {limit || '0'}
                </Text>
              </Pressable>
            </View>
          )}

          <SettingRow
            label={t('me.currency')}
            hint={
              editing
                ? t('account.currencyLocked', { currency })
                : `${currency} · ${CURRENCIES[currency].symbolNative} ${CURRENCIES[currency].name}`
            }
            icon="currency-usd"
            // Per design call: currency is locked once an account exists.
            // Changing it retroactively would break balances on every
            // historical transaction (which are stored in this account's
            // currency). To switch, archive the account and create a new
            // one in the desired currency.
            onPress={editing ? undefined : () => setCurrencyPicker(true)}
          />

          {/* Phase 10v: edit-only behavior toggles. */}
          {editing && (
            <>
              <Pressable
                onPress={() => setIncludeInTotal((v) => !v)}
                style={styles.toggleRow}
                accessibilityRole="switch"
                accessibilityState={{ checked: includeInTotal }}
              >
                <MaterialCommunityIcons
                  name="sigma"
                  size={18}
                  color={includeInTotal ? theme.accent : theme.text2}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.toggleLabel}>{t('account.includeInTotal.label')}</Text>
                  <Text style={styles.toggleHint}>
                    {t('account.includeInTotal.hint')}
                  </Text>
                </View>
                <View style={[styles.toggle, includeInTotal && { backgroundColor: theme.accent }]}>
                  <View style={[styles.toggleKnob, includeInTotal && { transform: [{ translateX: dirX(18) }] }]} />
                </View>
              </Pressable>

              <Pressable
                onPress={() => setArchived((v) => !v)}
                style={styles.toggleRow}
                accessibilityRole="switch"
                accessibilityState={{ checked: archived }}
              >
                <MaterialCommunityIcons
                  name="archive-outline"
                  size={18}
                  color={archived ? theme.warning : theme.text2}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.toggleLabel}>{t('account.archiveToggle.label')}</Text>
                  <Text style={styles.toggleHint}>
                    {t('account.archiveToggle.hint')}
                  </Text>
                </View>
                <View style={[styles.toggle, archived && { backgroundColor: theme.warning }]}>
                  <View style={[styles.toggleKnob, archived && { transform: [{ translateX: dirX(18) }] }]} />
                </View>
              </Pressable>
            </>
          )}

          {/* Islamic-only riba flag. Babel inlines APP_FLAVOR; the entire
              JSX below DCEs in generic builds. */}
          {process.env.APP_FLAVOR === 'islamic' && (
            <Pressable
              onPress={() => setIsRiba((v) => !v)}
              style={[
                styles.toggleRow,
                isRiba && { backgroundColor: `${theme.warning}11`, borderColor: `${theme.warning}55` },
              ]}
              accessibilityRole="switch"
              accessibilityState={{ checked: isRiba }}
            >
              <MaterialCommunityIcons
                name={isRiba ? 'alert-circle' : 'alert-circle-outline'}
                size={18}
                color={isRiba ? theme.warning : theme.text2}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.toggleLabel}>{t('me.account.riba.label')}</Text>
                <Text style={styles.toggleHint}>
                  {t('me.account.riba.hint')}
                </Text>
              </View>
              <View style={[styles.toggle, isRiba && { backgroundColor: theme.warning }]}>
                <View style={[styles.toggleKnob, isRiba && { transform: [{ translateX: dirX(18) }] }]} />
              </View>
            </Pressable>
          )}

          <CurrencyPickerSheet
            visible={currencyPicker}
            title={t('me.currency')}
            selected={currency}
            onPick={setCurrency}
            onClose={() => setCurrencyPicker(false)}
          />

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>{t('profile.field.color')}</Text>
            <View style={styles.palette}>
              {PALETTE.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setColor(c)}
                  style={[styles.swatch, { backgroundColor: c }, color === c && styles.swatchSel]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: color === c }}
                  accessibilityLabel={`Color ${c}`}
                />
              ))}
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>{t('account.icon')}</Text>
            <View style={styles.palette}>
              {ACCOUNT_ICON_OPTIONS.map((iconName) => {
                const active = (iconOverride ?? typeMeta.icon) === iconName;
                return (
                  <Pressable
                    key={iconName}
                    onPress={() => setIconOverride(iconName === typeMeta.icon ? null : iconName)}
                    style={[styles.iconSwatch, active && { borderColor: color }]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`Icon ${iconName}`}
                  >
                    <Icon name={iconName} size={20} color={active ? color : theme.text2} />
                  </Pressable>
                );
              })}
            </View>
          </View>

          {editing && (
            <Pressable onPress={askDelete} style={styles.deleteRow} accessibilityRole="button">
              <MaterialCommunityIcons name="trash-can-outline" size={18} color={theme.expense} />
              <Text style={styles.deleteText}>{t('account.deleteAccount')}</Text>
            </Pressable>
          )}

          <PickerSheet
            visible={typePicker}
            title={t('account.field.type')}
            options={TYPES.map<PickerOption<AccountType>>((tp) => ({
              value: tp.value,
              label: t(`accountType.${tp.value}`),
            }))}
            selected={type}
            onPick={(t) => {
              setType(t);
              // Update the color to the type's default if user hasn't customized.
              const oldDefault = TYPES.find((x) => x.value === type)?.defaultColor;
              if (color === oldDefault) {
                setColor(TYPES.find((x) => x.value === t)!.defaultColor);
              }
            }}
            onClose={() => setTypePicker(false)}
          />
        </ScrollView>

        <NumpadInputSheet
          visible={numpadField != null}
          title={
            numpadField === 'limit'
              ? t('account.field.creditLimit')
              : type === 'debt'
                ? t('account.field.amountOwed')
                : type === 'receivable'
                  ? t('account.field.amountOwedToYou')
                  : t('account.field.balance')
          }
          initial={
            numpadField === 'limit'
              ? parseFloat(limit) || null
              : parseFloat(balance) || null
          }
          currency={currency as CurrencyCode}
          allowZero={numpadField === 'balance'}
          // What is owed is typed as a plain amount; its sign follows the type.
          allowNegative={numpadField === 'balance' && type !== 'debt' && type !== 'receivable'}
          onSubmit={(v) => {
            if (numpadField === 'limit') setLimit(String(v));
            else setBalance(String(v));
            setNumpadField(null);
          }}
          onClose={() => setNumpadField(null)}
        />
      </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.55)' },
  // KAV covers the full modal area; justifyContent: flex-end pins the
  // sheet to the bottom edge. When the soft keyboard opens, KAV grows
  // its bottom padding so the sheet (and the focused input inside)
  // slides up instead of being hidden.
  kav: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '92%',
    backgroundColor: theme.bg1,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: spacing.md,
    paddingTop: spacing.sm,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.border,
    marginBottom: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  title: { color: theme.text1, fontSize: sizes.lg, fontFamily: font.displayBold },
  scroll: { gap: spacing.md, paddingBottom: spacing.lg },
  field: { gap: 6 },
  fieldLabel: { color: theme.text2, fontSize: sizes.xs, textTransform: 'uppercase', letterSpacing: tracking(0.5) },
  input: {
    backgroundColor: theme.bg2,
    color: theme.text1,
    fontFamily: font.body,
    fontSize: sizes.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: theme.border,
  },
  // Tappable Pressable styled like the TextInputs — shown when the
  // field's value comes from NumpadInputSheet (balance, credit limit).
  inputText: { color: theme.text1, fontFamily: font.body, fontSize: sizes.md },
  inputPlaceholder: { color: theme.text3 },
  adjustHint: { color: theme.text3, fontSize: sizes.xs, fontStyle: 'italic' },
  palette: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: 'transparent' },
  iconSwatch: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: theme.bg3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchSel: { borderColor: theme.text1 },
  deleteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: spacing.md,
    marginTop: spacing.lg,
  },
  deleteText: { color: theme.expense, fontSize: sizes.sm, fontFamily: font.bodySemi },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: theme.bg2,
    borderWidth: 1,
    borderColor: theme.border,
  },
  toggleLabel: { color: theme.text1, fontSize: sizes.md },
  toggleHint: { color: theme.text3, fontSize: sizes.xs, marginTop: 2 },
  toggle: { width: 40, height: 22, borderRadius: 11, padding: 2, backgroundColor: theme.bg3, justifyContent: 'center' },
  toggleKnob: { width: 18, height: 18, borderRadius: 9, backgroundColor: theme.text1 },
});
