// WidgetSync — mounted once in the root layout. Pushes Safe to spend, the
// same figures as on Home, to the widgets whenever they change (and on every
// return to the foreground).

import React, { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { theme, activeThemeIsLight } from '@/constants/theme';
import { APP_NAME } from '@/constants/flavor';
import { formatMoney, formatMoneyCompact, type CurrencyCode } from '@/constants/currency';
import { toneColor, verdictText } from '@/components/SafeToSpendCard';
import { monthKey } from '@/utils/format';
import { getLocale } from '@/utils/i18n';
import { dateText } from '@/utils/intlLocale';
import { encodePrefill } from '@/utils/prefill';
import { usePro } from '@/utils/pro';
import { nextBill, safeAhead, safeToSpend } from '@/utils/safeToSpend';
import { useT } from '@/hooks/useT';
import { useCategoriesWithMeta, useCategorySpendSince, useMonthTotalsByCategory } from '@/hooks/useAppData';
import { useOwnMoney } from '@/hooks/useOwnMoney';
import { useSafeToSpend } from '@/hooks/useSafeToSpend';
import { APP_SCHEME, pushWidgetSnapshot, type WidgetDay, type WidgetSnapshot } from '@/utils/widget';
import { RTL } from '@/utils/direction';

const DAYS_AHEAD = 7;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const shortName = (name: string) => (name.length > 18 ? `${name.slice(0, 17).trimEnd()}…` : name);

export function WidgetSync() {
  const t = useT();
  const pro = usePro();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setTick((x) => x + 1); });
    return () => sub.remove();
  }, []);

  const now = new Date();
  const today = iso(now);
  const safe = useSafeToSpend();
  const own = useOwnMoney();
  const { currency } = safe;
  const totals = useMonthTotalsByCategory(monthKey(now), 'expense');
  const cats = useCategoriesWithMeta();
  const spend30 = useCategorySpendSince(30);

  const snap = useMemo<WidgetSnapshot>(() => {
    const thisMonth = now.getMonth();
    const isPaid = (id: string, month: Date) => (month.getMonth() === thisMonth ? safe.paidIds : safe.paidNextIds).has(id);

    // The widget redraws at midnight without Flow running, so it gets the
    // coming days worked out ahead and picks the one it is.
    const days: WidgetDay[] = [];
    for (let i = 0; i < DAYS_AHEAD && safe.plannedIncome > 0; i++) {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      // A new month without recurring income has nothing to go by yet.
      if (date.getMonth() !== thisMonth && safe.next.expectedIncome <= 0) break;
      const r = safeToSpend(safeAhead(safe.input, i, safe.next));
      const due = nextBill(safe.bills, date, isPaid);
      let next = '';
      let alert = '';
      if (due) {
        // Isolated: an Arabic name in English text would pull the amount round.
        const name = `\u2068${shortName(due.bill.name)}\u2069`;
        const amount = formatMoney(due.bill.amount, (due.bill.currency ?? currency) as CurrencyCode, undefined, 0);
        if (due.inDays < 0) alert = t('widget.overdueShort', { amount });
        next = due.inDays < 0
          ? t('widget.overdue', { name, amount })
          : t('widget.nextBill', {
              name,
              amount,
              when: due.inDays === 0
                ? t('homeAction.due.today')
                : dateText(new Date(date.getFullYear(), date.getMonth(), date.getDate() + due.inDays), getLocale(), { weekday: 'short' }),
            });
      }
      days.push({
        date: iso(date),
        perDay: formatMoneyCompact(r.perDay, currency, true),
        average: r.average > 0
          ? t(r.averageOf === 'last' ? 'hero.average.last' : 'hero.average.short', { amount: formatMoneyCompact(r.average, currency) })
          : '',
        daysLeft: r.daysLeft === 1 ? t('hero.daysLeft.last') : t('home.daysLeft', { n: r.daysLeft }),
        verdict: own.hidden && r.tone === 'good'
          ? t('widget.onTrack')
          : verdictText(r, t, (n) => (Math.abs(n) < 100 ? own.money(n, currency, 0) : own.compact(n, currency))),
        tone: toneColor(r.tone),
        next,
        alert,
        nextColor: due && due.inDays < 0 ? theme.expense : theme.text2,
      });
    }

    // Top spending categories this month, for the large widget.
    const catMeta = new Map(cats.map((c) => [c.id, c]));
    const top = [...totals]
      .sort((a, b) => b.total - a.total)
      .slice(0, 3)
      .map((x) => ({
        label: catMeta.get(x.category)?.name ?? x.category,
        color: catMeta.get(x.category)?.color ?? theme.text3,
        value: formatMoneyCompact(x.total, currency),
      }));

    const addUrl = (category?: string) => `${APP_SCHEME}://add?prefill=${encodePrefill({ type: 'expense', category })}`;
    const quickTop = cats
      .filter((c) => c.type !== 'income')
      .map((c) => ({ c, s: spend30.get(c.id) ?? 0 }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 3)
      .map(({ c }) => ({ label: c.name, color: c.color, url: addUrl(c.id) }));

    return {
      v: 2,
      rtl: RTL,
      pro,
      homeUrl: `${APP_SCHEME}://`,
      addUrl: addUrl(),
      lockedText: t('widget.locked', { app: APP_NAME }),
      lockedUrl: `${APP_SCHEME}://paywall?feature=widgets`,
      emptyText: t('widget.open', { app: APP_NAME }),
      staleText: t(days.length ? 'widget.stale' : 'widget.open', { app: APP_NAME }),
      colors: {
        bg: theme.bg1, bg2: theme.bg3, accent: theme.accent, onAccent: theme.bg, text1: theme.text1, text2: theme.text2,
        text3: theme.text3, border: theme.border,
      },
      title: t('hero.safeToSpend'),
      aDay: t('hero.aDay'),
      days,
      topTitle: t('widget.topMonth'),
      top,
      quickTitle: t('widget.quickAdd'),
      quick: [...quickTop, { label: t('widget.more'), color: theme.text3, url: `${APP_SCHEME}://category-grid` }],
    };
    // `tick` and `activeThemeIsLight()` are deliberate extra inputs: a
    // foreground return or a theme reload must re-run this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [safe, own, totals, cats, spend30, pro, t, tick, today, activeThemeIsLight()]);

  useEffect(() => { pushWidgetSnapshot(snap); }, [snap]);
  return null;
}
