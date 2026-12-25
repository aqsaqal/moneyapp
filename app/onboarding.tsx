// First-launch onboarding: language (step 1) → currency (step 2) →
// first account (step 3, skippable). Steps 1-2 pre-select a detected
// default plus 3-6 regional alternatives, with a "More" affordance that
// opens a searchable list covering the full set. Selecting an RTL
// language flips layout before advancing. Step 3 creates one account so
// Home, predictions and the first Smart Add work from minute one.

import React, { useMemo, useState } from 'react';
import {
  DeviceEventEmitter,
  FlatList,
  DevSettings,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as Localization from 'expo-localization';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { theme, spacing, font, sizes, radii } from '@/constants/theme';
import { APP_NAME } from '@/constants/flavor';
import {
  CURRENCIES,
  type CurrencyCode,
} from '@/constants/currency';
import {
  defaultCurrencyForRegion,
  defaultLocaleForRegion,
  currencyAlternativesFor,
} from '@/constants/regionCurrency';
import {
  LOCALES,
  languageAlternativesForRegion,
  localeSearchHaystack,
  normalizeQuery,
  type LocaleDef,
} from '@/constants/locales';
import { kv } from '@/utils/kv';
import { setLocale as setI18nLocale, type LocaleCode } from '@/utils/i18n';
import { useT } from '@/hooks/useT';
import { upsertAccount } from '@/hooks/useAppData';
import { enterDemoProfile } from '@/utils/db/demoSeed';
import { RTL, commitDirection, dirIcon, tracking } from '@/utils/direction';
import { isRtlLocale } from '@/utils/intlLocale';
import { reloadAppAsync } from 'expo';
import { Input } from '@/components/Input';

type FirstAccountType = 'cash' | 'bank' | 'credit' | 'savings';
const FIRST_ACCOUNT_TYPES: { value: FirstAccountType; icon: string; color: string; mci: React.ComponentProps<typeof MaterialCommunityIcons>['name'] }[] = [
  { value: 'cash', icon: 'Wallet', color: '#00E09E', mci: 'wallet-outline' },
  { value: 'bank', icon: 'Banknote', color: '#818CF8', mci: 'bank-outline' },
  { value: 'credit', icon: 'CreditCard', color: '#FF6B8A', mci: 'credit-card-outline' },
  { value: 'savings', icon: 'PiggyBank', color: '#FFBE44', mci: 'piggy-bank-outline' },
];
interface FirstAccount { name: string; type: FirstAccountType; balance: number }

// Pick the closest supported locale for a system locale. Exact match
// first, then region-driven, then language-prefix, finally en-US.
function detectLocale(): LocaleCode {
  const sys = Localization.getLocales()[0];
  if (!sys) return 'en-US';
  const sysCode = sys.languageTag;
  if (LOCALES.some((l) => l.code === sysCode)) return sysCode as LocaleCode;
  const regionLocale = defaultLocaleForRegion(sys.regionCode, '');
  if (regionLocale && LOCALES.some((l) => l.code === regionLocale)) {
    return regionLocale as LocaleCode;
  }
  const langPrefix = sys.languageCode + '-';
  const byLang = LOCALES.find((l) => l.code.startsWith(langPrefix));
  if (byLang) return byLang.code;
  return 'en-US';
}

function detectCurrency(localeOverride?: LocaleCode): CurrencyCode {
  // Locale-driven first (kk-KZ → KZT, ru-RU → RUB, …) — matches the spec's
  // priority order: "Selected language locale > IP geolocation > USD".
  const fromLocale = localeOverride ?? detectLocale();
  const region = fromLocale.split('-')[1]?.toUpperCase();
  const fromRegion = region ? defaultCurrencyForRegion(region) : null;
  if (fromRegion && fromRegion !== 'USD') return fromRegion;
  // Fall back to device's reported currency, then region inference.
  const sys = Localization.getLocales()[0];
  const c = (sys?.currencyCode ?? '').toUpperCase();
  if (c && c in CURRENCIES) return c as CurrencyCode;
  return defaultCurrencyForRegion(sys?.regionCode);
}

// Root layout shows this screen in place of the navigator until
// onboarding is finished, then swaps the navigator in (see app/_layout).
let onDone: (() => void) | null = null;
export function setOnboardingDoneHandler(fn: (() => void) | null) { onDone = fn; }

async function reloadForDirection() {
  if (__DEV__) DevSettings.reload();
  else await reloadAppAsync('direction');
}

export default function Onboarding() {
  const router = useRouter();
  const t = useT();

  // Auto-detect from device locale + region. User can override either.
  // A language chosen just before the direction flipped is kept across
  // that reload, and the flow goes on at the currency.
  const resumed = useMemo(() => kv.get('onboardingLocale') as LocaleCode | undefined, []);
  const initialLocale = useMemo<LocaleCode>(() => {
    const detected = resumed ?? detectLocale();
    setI18nLocale(detected);
    return detected;
  }, [resumed]);
  const [locale, setLocale] = useState<LocaleCode>(initialLocale);
  const [currency, setCurrency] = useState<CurrencyCode>(() => detectCurrency(initialLocale));
  // Dev: /onboarding?step=account opens on a later step (screenshots).
  const devStep = useLocalSearchParams<{ step?: string }>().step;
  const [step, setStep] = useState<'language' | 'currency' | 'account'>(
    __DEV__ && (devStep === 'currency' || devStep === 'account') ? devStep : resumed ? 'currency' : 'language',
  );

  const region = Localization.getLocales()[0]?.regionCode ?? null;

  async function pickLanguage(code: LocaleCode) {
    setLocale(code);
    setI18nLocale(code);
    // Step 1 → Step 2: re-derive currency from the chosen language so
    // a user who picks kk-KZ from a US device still lands on KZT.
    setCurrency(detectCurrency(code));
    if (commitDirection(code)) {
      // The layout only flips on a reload: do it now, so the rest of the
      // flow already runs the right way.
      kv.set('onboardingLocale', code);
      try {
        await reloadForDirection();
        return;
      } catch {
        /* go on in the old direction; finish() tries again */
      }
    }
    setStep('currency');
  }

  // Runs once: a second call (double tap) would create a second account,
  // and after the switch into the Demo profile would write the chosen
  // currency over the Demo profile's own.
  const finished = React.useRef(false);
  async function finish(account: FirstAccount | null, demo = false) {
    if (finished.current) return;
    finished.current = true;
    kv.set('locale', locale);
    kv.delete('onboardingLocale');
    kv.set('currency', currency);
    if (account) {
      const meta = FIRST_ACCOUNT_TYPES.find((x) => x.value === account.type) ?? FIRST_ACCOUNT_TYPES[0];
      try {
        upsertAccount({
          id: `acct_${Date.now()}`,
          name: account.name.trim(),
          type: account.type,
          // Credit cards: the user typed what they owe.
          balance: account.type === 'credit' ? -Math.abs(account.balance) : account.balance,
          creditLimit: null,
          icon: meta.icon,
          color: meta.color,
          sortOrder: Date.now(),
          currency: null, // inherit the main currency just chosen
          isRiba: null,
          includeInTotal: 1,
          archived: 0,
        });
      } catch { /* never block finishing onboarding */ }
    }
    kv.setBool('onboardingCompleted', true);
    kv.set('startGuide', 'on');
    kv.set('firstRunAt', String(Date.now()));
    // "Try with sample data": land inside the Demo profile, seeded in the
    // language just chosen. The user's own profile stays empty behind it.
    if (demo) {
      try { enterDemoProfile(); } catch { /* fall through to the empty Home */ }
    }
    if (Platform.OS !== 'web' && isRtlLocale(locale) !== RTL) {
      try {
        await reloadForDirection();
        return;
      } catch {
        /* go on in the old direction; the next start has the right one */
      }
    }
    if (onDone) onDone();
    else router.replace('/');
  }

  // Dev: the screenshot controller can finish onboarding without taps
  // (`onboarding:skip` / `onboarding:demo`), to exercise the hand-off to Home.
  React.useEffect(() => {
    if (!__DEV__) return;
    const sub = DeviceEventEmitter.addListener('dev:onboarding', (how: string) => { void finish(null, how === 'demo'); });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale, currency]);

  if (step === 'language') {
    return (
      <LanguageStep
        detected={locale}
        region={region}
        onPick={(c) => void pickLanguage(c)}
        t={t}
      />
    );
  }

  if (step === 'currency') {
    return (
      <CurrencyStep
        currency={currency}
        onChangeCurrency={setCurrency}
        onBack={() => setStep('language')}
        onFinish={() => setStep('account')}
        t={t}
      />
    );
  }

  return (
    <AccountStep
      currency={currency}
      onBack={() => setStep('currency')}
      onCreate={(a) => void finish(a)}
      onSkip={() => void finish(null)}
      onDemo={() => void finish(null, true)}
      t={t}
    />
  );
}

// ────────────────────────────────────────────────────────────────────
// Step 3 — First account (skippable)
// ────────────────────────────────────────────────────────────────────

function AccountStep({
  currency,
  onBack,
  onCreate,
  onSkip,
  onDemo,
  t,
}: {
  currency: CurrencyCode;
  onBack: () => void;
  onCreate: (a: FirstAccount) => void;
  onSkip: () => void;
  onDemo: () => void;
  t: (k: string, v?: Record<string, string | number>) => string;
}) {
  const [name, setName] = useState(() => t('onboarding.account.defaultName'));
  const [type, setType] = useState<FirstAccountType>('cash');
  const [balance, setBalance] = useState('');
  const balanceRef = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const def = CURRENCIES[currency];
  const balanceNum = parseFloat(balance.replace(',', '.'));
  const canCreate = name.trim().length > 0 && (balance.trim() === '' || Number.isFinite(balanceNum));
  const create = () => {
    Keyboard.dismiss();
    onCreate({ name, type, balance: Number.isFinite(balanceNum) ? balanceNum : 0 });
  };

  // The keyboard used to sit over the Create button on smaller phones
  // with no way to dismiss it; the content now scrolls above it, Return
  // on the name field moves to the balance, and Done on the balance
  // dismisses (or creates when the form is valid).
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
      <ScrollView
        style={{ flex: 1 }}
        // Side padding belongs to the content: on the scroll view itself iOS
        // counts it twice on one side when the layout runs right to left.
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
      >
        <Pressable onPress={onBack} hitSlop={10} style={styles.backBtn} accessibilityRole="button">
          <MaterialCommunityIcons name={dirIcon('arrow-left')} size={22} color={theme.text1} />
          <Text style={styles.backText}>{t('common.back')}</Text>
        </Pressable>

        <Text style={styles.section}>{t('onboarding.account.title')}</Text>
        <Text style={styles.hint}>{t('onboarding.account.hint')}</Text>

        <View style={styles.typeRow}>
          {FIRST_ACCOUNT_TYPES.map((o) => {
            const active = o.value === type;
            return (
              <Pressable
                key={o.value}
                onPress={() => {
                  setType(o.value);
                  // Keep the default name in step with the type until the
                  // user types their own.
                  const defaults = FIRST_ACCOUNT_TYPES.map((x) => t(`accountType.${x.value}`));
                  if (!name.trim() || defaults.includes(name) || name === t('onboarding.account.defaultName')) {
                    setName(o.value === 'cash' ? t('onboarding.account.defaultName') : t(`accountType.${o.value}`));
                  }
                }}
                style={[styles.typeChip, active && { borderColor: o.color, backgroundColor: `${o.color}22` }]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <MaterialCommunityIcons name={o.mci} size={18} color={active ? o.color : theme.text2} />
                <Text style={[styles.typeChipText, active && { color: o.color }]}>{t(`accountType.${o.value}`)}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.fieldLabel}>{t('onboarding.account.name')}</Text>
        <Input
          value={name}
          onChangeText={setName}
          style={styles.input}
          placeholder={t('account.namePlaceholder')}
          placeholderTextColor={theme.text3}
          autoCorrect={false}
          returnKeyType="next"
          blurOnSubmit={false}
          onSubmitEditing={() => balanceRef.current?.focus()}
        />

        <Text style={styles.fieldLabel}>
          {type === 'credit' ? t('onboarding.account.balanceOwed') : t('onboarding.account.balance')}
        </Text>
        <View style={styles.balanceRow}>
          <Text style={styles.balanceSymbol}>{def.symbolNative}</Text>
          <Input
            ref={balanceRef}
            value={balance}
            onChangeText={setBalance}
            style={[styles.input, { flex: 1 }]}
            placeholder="0"
            placeholderTextColor={theme.text3}
            keyboardType="decimal-pad"
            returnKeyType="done"
            onSubmitEditing={() => (canCreate ? create() : Keyboard.dismiss())}
          />
          <Text style={styles.balanceCode}>{currency}</Text>
        </View>

        <Pressable
          onPress={create}
          style={[styles.cta, !canCreate && { opacity: 0.5 }]}
          disabled={!canCreate}
          accessibilityRole="button"
        >
          <Text style={styles.ctaText}>{t('onboarding.account.create')}</Text>
        </Pressable>
        <Pressable onPress={onSkip} style={styles.skipLink} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.skipLinkText}>{t('onboarding.account.skip')}</Text>
        </Pressable>
        <Pressable onPress={onDemo} style={styles.demoLink} accessibilityRole="button" hitSlop={8}>
          <MaterialCommunityIcons name="flask-outline" size={16} color={theme.accent} />
          <Text style={styles.demoLinkText}>{t('onboarding.account.demo')}</Text>
        </Pressable>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ────────────────────────────────────────────────────────────────────
// Step 1 — Language
// ────────────────────────────────────────────────────────────────────

function LanguageStep({
  detected,
  region,
  onPick,
  t,
}: {
  detected: LocaleCode;
  region: string | null;
  onPick: (code: LocaleCode) => void;
  t: (k: string) => string;
}) {
  const [searchOpen, setSearchOpen] = useState(false);

  const detectedDef = LOCALES.find((l) => l.code === detected) ?? LOCALES[0];
  const altCodes = languageAlternativesForRegion(region, detected);
  const alts = altCodes
    .map((c) => LOCALES.find((l) => l.code === c))
    .filter((l): l is LocaleDef => !!l);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.scroll}>
        <View style={styles.brandWrap}>
          <Text style={styles.welcome}>{t('onboarding.welcome')}</Text>
          <Text style={styles.brand}>{APP_NAME}</Text>
        </View>

        <Text style={styles.section}>{t('onboarding.chooseLanguage')}</Text>

        <Pressable
          onPress={() => onPick(detectedDef.code)}
          style={[styles.option, styles.optionActive]}
          accessibilityRole="button"
          accessibilityState={{ selected: true }}
        >
          <Text style={[styles.optionText, { color: theme.bg }]}>{detectedDef.name}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <MaterialCommunityIcons name="check" size={20} color={theme.bg} />
          </View>
        </Pressable>

        <View style={{ gap: 8, marginTop: spacing.md }}>
          {alts.map((l) => (
            <Pressable
              key={l.code}
              onPress={() => onPick(l.code)}
              style={styles.option}
              accessibilityRole="button"
            >
              <Text style={styles.optionText}>{l.name}</Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          onPress={() => setSearchOpen(true)}
          style={styles.moreLink}
          accessibilityRole="button"
        >
          <Text style={styles.moreLinkText}>{t('onboarding.moreLanguages')}</Text>
          <MaterialCommunityIcons name={dirIcon('chevron-right')} size={18} color={theme.accent} />
        </Pressable>
      </View>

      <LanguageSearchModal
        visible={searchOpen}
        selected={detected}
        onClose={() => setSearchOpen(false)}
        onPick={(c) => {
          setSearchOpen(false);
          onPick(c);
        }}
        t={t}
      />
    </SafeAreaView>
  );
}

function LanguageSearchModal({
  visible,
  selected,
  onClose,
  onPick,
  t,
}: {
  visible: boolean;
  selected: LocaleCode;
  onClose: () => void;
  onPick: (code: LocaleCode) => void;
  t: (k: string) => string;
}) {
  const [query, setQuery] = useState('');
  const list = useMemo(() => {
    const q = normalizeQuery(query);
    if (!q) return LOCALES;
    return LOCALES.filter((l) => localeSearchHaystack(l).includes(q));
  }, [query]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.modalSafe}>
        <View style={styles.modalHeader}>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={t('common.close')}>
            <MaterialCommunityIcons name="close" size={22} color={theme.text1} />
          </Pressable>
          <Text style={styles.modalTitle}>{t('onboarding.chooseLanguage')}</Text>
          <View style={{ width: 22 }} />
        </View>
        <View style={styles.searchWrap}>
          <MaterialCommunityIcons name="magnify" size={16} color={theme.text3} />
          <Input
            value={query}
            onChangeText={setQuery}
            placeholder={t('common.search')}
            placeholderTextColor={theme.text3}
            style={styles.search}
            autoCorrect={false}
            autoFocus
          />
        </View>
        <FlatList
          data={list}
          keyExtractor={(l) => l.code}
          renderItem={({ item }) => {
            const picked = item.code === selected;
            return (
              <Pressable onPress={() => onPick(item.code)} style={styles.modalRow}>
                <Text style={[styles.modalRowName, picked && { color: theme.accent }]}>
                  {item.name}
                </Text>
                {picked && (
                  <MaterialCommunityIcons name="check" size={18} color={theme.accent} />
                )}
              </Pressable>
            );
          }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: spacing.xl }}
        />
      </SafeAreaView>
    </Modal>
  );
}

// ────────────────────────────────────────────────────────────────────
// Step 2 — Currency
// ────────────────────────────────────────────────────────────────────

function CurrencyStep({
  currency,
  onChangeCurrency,
  onBack,
  onFinish,
  t,
}: {
  currency: CurrencyCode;
  onChangeCurrency: (c: CurrencyCode) => void;
  onBack: () => void;
  onFinish: () => void;
  t: (k: string) => string;
}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const altCodes = currencyAlternativesFor(currency);
  const def = CURRENCIES[currency];

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.scroll}>
        <Pressable onPress={onBack} hitSlop={10} style={styles.backBtn} accessibilityRole="button">
          <MaterialCommunityIcons name={dirIcon('arrow-left')} size={22} color={theme.text1} />
          <Text style={styles.backText}>{t('common.back')}</Text>
        </Pressable>

        <Text style={styles.section}>{t('onboarding.chooseCurrency')}</Text>

        <Pressable
          onPress={() => {}}
          style={[styles.option, styles.optionActive]}
          accessibilityRole="button"
          accessibilityState={{ selected: true }}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.optionText, { color: theme.bg }]}>
              {currency} · {def.symbolNative}  {def.name}
            </Text>
          </View>
          <MaterialCommunityIcons name="check" size={20} color={theme.bg} />
        </Pressable>

        <View style={{ gap: 8, marginTop: spacing.md }}>
          {altCodes.map((c) => {
            const d = CURRENCIES[c];
            return (
              <Pressable
                key={c}
                onPress={() => onChangeCurrency(c)}
                style={styles.option}
                accessibilityRole="button"
              >
                <Text style={styles.optionText}>
                  {c} · {d.symbolNative}  {d.name}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={() => setSearchOpen(true)}
          style={styles.moreLink}
          accessibilityRole="button"
        >
          <Text style={styles.moreLinkText}>{t('onboarding.searchCurrency')}</Text>
          <MaterialCommunityIcons name={dirIcon('chevron-right')} size={18} color={theme.accent} />
        </Pressable>

        <Pressable onPress={onFinish} style={styles.cta} accessibilityRole="button">
          <Text style={styles.ctaText}>{t('common.next')}</Text>
        </Pressable>
      </View>

      <CurrencySearchModal
        visible={searchOpen}
        selected={currency}
        onClose={() => setSearchOpen(false)}
        onPick={(c) => {
          setSearchOpen(false);
          onChangeCurrency(c);
        }}
        t={t}
      />
    </SafeAreaView>
  );
}

function CurrencySearchModal({
  visible,
  selected,
  onClose,
  onPick,
  t,
}: {
  visible: boolean;
  selected: CurrencyCode;
  onClose: () => void;
  onPick: (c: CurrencyCode) => void;
  t: (k: string) => string;
}) {
  const [query, setQuery] = useState('');
  const list = useMemo(() => {
    const allCodes = Object.keys(CURRENCIES) as CurrencyCode[];
    const q = normalizeQuery(query);
    if (!q) return allCodes;
    // Score rows: exact-code = 0, starts-with = 1, contains = 2.
    const scored = allCodes
      .map((c) => {
        const d = CURRENCIES[c];
        const codeLow = c.toLowerCase();
        const nameLow = d.name.toLowerCase();
        const sym = d.symbolNative.toLowerCase();
        if (codeLow === q) return [c, 0] as const;
        if (codeLow.startsWith(q) || nameLow.startsWith(q)) return [c, 1] as const;
        if (codeLow.includes(q) || nameLow.includes(q) || sym.includes(q)) {
          return [c, 2] as const;
        }
        return [c, -1] as const;
      })
      .filter(([, s]) => s >= 0)
      .sort((a, b) => a[1] - b[1])
      .map(([c]) => c);
    return scored;
  }, [query]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.modalSafe}>
        <View style={styles.modalHeader}>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={t('common.close')}>
            <MaterialCommunityIcons name="close" size={22} color={theme.text1} />
          </Pressable>
          <Text style={styles.modalTitle}>{t('onboarding.chooseCurrency')}</Text>
          <View style={{ width: 22 }} />
        </View>
        <View style={styles.searchWrap}>
          <MaterialCommunityIcons name="magnify" size={16} color={theme.text3} />
          <Input
            value={query}
            onChangeText={setQuery}
            placeholder={t('currencyPicker.search')}
            placeholderTextColor={theme.text3}
            style={styles.search}
            autoCapitalize="characters"
            autoCorrect={false}
            autoFocus
          />
        </View>
        <FlatList
          data={list}
          keyExtractor={(c) => c}
          renderItem={({ item }) => {
            const d = CURRENCIES[item];
            const picked = item === selected;
            return (
              <Pressable onPress={() => onPick(item)} style={styles.modalRow}>
                <Text style={[styles.modalCode, picked && { color: theme.accent }]}>{item}</Text>
                <Text style={[styles.modalSymbol, picked && { color: theme.accent }]}>
                  {d.symbolNative}
                </Text>
                <Text style={[styles.modalRowName, { flex: 1 }, picked && { color: theme.accent }]}>
                  {d.name}
                </Text>
                {picked && (
                  <MaterialCommunityIcons name="check" size={18} color={theme.accent} />
                )}
              </Pressable>
            );
          }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: spacing.xl }}
        />
      </SafeAreaView>
    </Modal>
  );
}

// ────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.bg },
  scroll: { flex: 1, paddingHorizontal: spacing.xl, paddingTop: spacing.lg },
  scrollContent: { paddingHorizontal: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing.xl },
  brandWrap: { marginBottom: spacing.lg },
  welcome: { color: theme.text2, fontSize: sizes.md, marginTop: spacing.lg },
  brand: { color: theme.text1, fontSize: 48, fontFamily: font.displayBold },
  section: {
    color: theme.text2,
    fontSize: sizes.sm,
    textTransform: 'uppercase',
    letterSpacing: tracking(1),
    marginBottom: spacing.md,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: theme.bg2,
    borderWidth: 1,
    borderColor: theme.border,
  },
  optionActive: { backgroundColor: theme.accent, borderColor: 'transparent' },
  optionText: { color: theme.text1, fontSize: sizes.md, fontFamily: font.body },
  moreLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.lg,
    paddingVertical: spacing.sm,
    gap: 4,
  },
  moreLinkText: { color: theme.accent, fontSize: sizes.md, fontFamily: font.bodySemi },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    marginBottom: spacing.md,
  },
  backText: { color: theme.text1, fontSize: sizes.md },
  cta: {
    marginTop: 'auto',
    marginBottom: spacing.lg,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: theme.accent,
    alignItems: 'center',
  },
  ctaText: { color: theme.bg, fontSize: sizes.lg, fontWeight: '700' },
  hint: { color: theme.text3, fontSize: sizes.sm, lineHeight: 20, marginTop: -spacing.sm, marginBottom: spacing.md },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.lg },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.bg2,
  },
  typeChipText: { color: theme.text2, fontSize: sizes.sm, fontFamily: font.bodySemi },
  fieldLabel: { color: theme.text2, fontSize: sizes.xs, textTransform: 'uppercase', letterSpacing: tracking(0.5), marginBottom: 6 },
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
    marginBottom: spacing.lg,
  },
  balanceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  balanceSymbol: { color: theme.text2, fontSize: sizes.lg, fontFamily: font.bodySemi, marginBottom: spacing.lg },
  balanceCode: { color: theme.text3, fontSize: sizes.sm, marginBottom: spacing.lg },
  skipLink: { alignItems: 'center', paddingVertical: spacing.sm },
  demoLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: spacing.sm, marginBottom: spacing.md },
  demoLinkText: { color: theme.accent, fontSize: sizes.sm, fontFamily: font.bodySemi },
  skipLinkText: { color: theme.text2, fontSize: sizes.sm, fontFamily: font.bodySemi },
  // search modal
  modalSafe: { flex: 1, backgroundColor: theme.bg },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  modalTitle: { color: theme.text1, fontSize: sizes.lg, fontFamily: font.displayBold },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    paddingVertical: 8,
    backgroundColor: theme.bg2,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: theme.border,
  },
  search: {
    flex: 1,
    color: theme.text1,
    fontSize: sizes.sm,
    fontFamily: font.body,
    paddingVertical: 0,
  },
  modalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.border,
  },
  modalRowName: { color: theme.text1, fontSize: sizes.md, flex: 1 },
  modalCode: { color: theme.text2, fontSize: sizes.sm, width: 50, fontFamily: font.bodySemi },
  modalSymbol: { color: theme.text3, fontSize: sizes.md, width: 40 },
});
