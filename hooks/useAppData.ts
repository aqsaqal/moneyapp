// useAppData — replaces v4's ~25 useState hooks with a Drizzle-backed store.
// Queries return live rows; mutations commit to SQLite and poke a version bump
// so consumers re-render. Avoids the "deserialize whole blob on every render"
// problem that a single JSON column would have.
//
// Usage:
//   const { transactions, addTransaction, deleteTransaction } = useAppData();

import { useCallback, useEffect, useMemo, useState } from 'react';
import { and, desc, eq, gt, gte, like, lt, lte, or, sql, isNull, ne } from 'drizzle-orm';
import { getDB, getRawDB } from '@/utils/db/client';
import {
  accounts,
  budgets,
  customCategories,
  debts,
  goals,
  paidItems,
  recurring,
  transactions,
  type Account,
  type Budget,
  type CustomCategory,
  type Debt,
  type Goal,
  type NewBudget,
  type NewCustomCategory,
  type NewDebt,
  type NewGoal,
  type NewTransaction,
  type PaidItem,
  type Recurring,
  type Transaction, events, type SpendEvent, type NewSpendEvent, tags, type Tag, subcategories, type Subcategory } from '@/utils/db/schema';
import { monthKey } from '@/utils/format';
import { seedIfEmpty } from '@/utils/db/seed';
import { onProfileChange } from '@/utils/profiles';
import { rewriteForCurrencyChange } from '@/utils/db/currencyChange';
import { snapshotTodayIfMissing, refreshTodaySnapshot, backfillNetWorthHistory } from '@/utils/netWorthSnapshot';
import { ensureDemoProfile } from '@/utils/db/demoSeed';
import { FX_TTL_MS, convert as fxConvert, convertAt as fxConvertAt, oldestFetchedAt, refreshRates } from '@/utils/fx';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, localizedSeededName } from '@/constants/categories';
import { ICON_MAP } from '@/constants/icons';
import { kv } from '@/utils/kv';
import { getLocale, tForLocale } from '@/utils/i18n';
import { LOCALES } from '@/constants/locales';

// Single process-wide version counter that all hooks watch. Bumped on every
// mutation so useEffect-driven re-queries fire.
type Listener = () => void;
const listeners = new Set<Listener>();
let version = 0;
function bump() {
  version += 1;
  listeners.forEach((l) => l());
}

/** Public escape hatch so non-DB events (e.g. flipping the currency-format
 *  preset in Settings, changing the display currency) can force every
 *  useVersion-subscribed view to re-render against the same global tick.
 *  Without this, formatMoney reads the new preset on next render — but no
 *  one tells React anything changed, so visible balances stay stale until
 *  the next unrelated mutation or an app restart. */
export function bumpVersion(): void {
  bump();
}

// Profile switch invalidates everything: getDB() will reopen against the
// new profile's .db file, so we also need every subscribed query to re-run.
// One-time wiring at module load.
onProfileChange(() => {
  // Re-seed in case the new profile is empty.
  void seedIfEmpty();
  // Capture today's snapshot for the freshly-active profile.
  try { snapshotTodayIfMissing(); } catch { /* swallow */ }
  bump();
});
export function useVersion(): number {
  const [, setV] = useState(0);
  useEffect(() => {
    const l = () => setV((x) => x + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return version;
}

// ---- Boot ----

let booted = false;
let bootPromise: Promise<void> | null = null;

export function bootAppData(): Promise<void> {
  if (booted) return Promise.resolve();
  if (!bootPromise) {
    bootPromise = (async () => {
      getDB(); // opens + creates tables
      await seedIfEmpty();
      // Phase 10w: one-time migration — copy any pre-existing standalone
      // `budgets` rows onto the matching custom_categories row so the
      // category becomes the single source of truth.
      try { migrateBudgetsToCategories(); } catch { /* idempotent; safe to ignore */ }
      // One-time repair: the account sheet used to store a loan's
      // "amount owed" as typed (positive), so loans counted as assets.
      // Flip any positive 'debt' balance negative (and any negative
      // 'receivable' positive). Gated per profile by kv flag.
      try { repairLiabilitySigns(); } catch { /* best-effort */ }
      // One-time: Plan → Debts now reads loan / credit ACCOUNTS; a
      // standalone `debts` row (no accountId) gets linked to an account
      // with the same name, or a loan account is created for it.
      try { linkStandaloneDebts(); } catch { /* best-effort */ }
      // Stored main-currency amounts for rows written before the column.
      try { backfillAmountMain(); } catch { /* best-effort */ }
      // Phase 10z: settle any scheduled transactions whose date has
      // passed since the last launch. Idempotent, fast (single SELECT
      // + per-row UPDATE inside a transaction).
      try { applyDueTransactions(); } catch { /* never block boot */ }
      // Phase 10p: capture today's net-worth snapshot once per app launch.
      // No-op when today's row already exists.
      try { snapshotTodayIfMissing(); } catch { /* never block boot on this */ }
      // One-shot backfill of historical month-end snapshots so the 6m/
      // 1y/all chart views aren't sparse 2-month strips. Idempotent —
      // gated per profile by kv.netWorthBackfillDone. Runs after today's
      // snapshot so the present-day row is the authority at the cutover.
      try { backfillNetWorthHistory(); } catch { /* never block boot on this */ }
      // Demo profile bootstrap — one-shot, gated by kv flag so that
      // deleting Demo doesn't get auto-re-created on next launch.
      try {
        if (!kv.getBool('demoProfileAttempted', false)) {
          ensureDemoProfile();
          kv.setBool('demoProfileAttempted', true);
        }
      } catch { /* demo seed is best-effort; never block boot */ }
      // Profile switch is bootAppData's one-off; re-run the snapshot
      // + backfill for the newly activated profile, and bump the global
      // version so the React caches that didn't depend on the profile
      // counter (useAccounts, useMonthlyNetWorth, etc.) re-fetch.
      const offProfile = (await import('@/utils/profiles')).onProfileChange(() => {
        // Same one-shot repairs as boot — flags are profile-scoped.
        try { repairLiabilitySigns(); } catch { /* */ }
        try { linkStandaloneDebts(); } catch { /* */ }
        try { backfillAmountMain(); } catch { /* */ }
        try { snapshotTodayIfMissing(); } catch { /* */ }
        try { backfillNetWorthHistory(); } catch { /* */ }
        bump();
      });
      // Keep the listener alive for the app lifetime — boot only runs
      // once, so this binding outlives anything else here.
      void offProfile;
      // Always-on FX refresh whenever the cache is stale or empty. Multi-
      // source fallback (open.er-api → fxratesapi → frankfurter), so a
      // single provider outage doesn't strand the user. Non-blocking;
      // failures are silent because identity-fallback is acceptable for a
      // user with no multi-currency accounts.
      try {
        const lastFetched = oldestFetchedAt();
        const stale = lastFetched === 0 || Date.now() - lastFetched > FX_TTL_MS;
        if (stale) {
          void refreshRates()
            .then(() => {
              // Rates just arrived — today's snapshot may have been
              // written with identity conversions; recompute it.
              try { refreshTodaySnapshot(); } catch { /* */ }
              bump();
            })
            .catch(() => { /* offline / all sources down */ });
        }
      } catch { /* never block boot */ }
      // Phase 10q.2: islamic-only metals refresh when the toggle is on
      // and the cache is stale. Fire-and-forget, non-blocking.
      if (process.env.APP_FLAVOR === 'islamic') {
        try {
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          const { isStale, refreshMetals } = require('@/features/islamic/zakat/metalsRefresh');
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          const { kv: kvMod } = require('@/utils/kv');
          if (kvMod.getBool('islamic.nisabAutoRefresh', false) && isStale()) {
            void refreshMetals().catch(() => {/* offline / quota — keep fallback */});
          }
        } catch { /* never block boot */ }
      }
      booted = true;
      // Phase 10t: resync local bill reminders so the device queue matches
      // the current `recurring` table after every cold start. Fire-and-
      // forget — failures are silent (notifications are non-critical).
      void resyncReminders();
    })();
  }
  return bootPromise;
}

export function useAppDataReady(): boolean {
  const [ready, setReady] = useState(booted);
  useEffect(() => {
    if (!booted) bootAppData().then(() => setReady(true));
  }, []);
  return ready;
}

// ---- Queries ----

export interface UseTransactionsOpts {
  monthKey?: string;        // 'YYYY-MM'
  category?: string | null;
  /** Either side of a transfer: money that came in belongs to it too. */
  accountId?: string | null;
  type?: 'expense' | 'income' | 'transfer' | null;
  search?: string;
  halalStatus?: string | null;
  /** Hard cap on rows returned. Default: see DEFAULT_TX_LIMIT below. */
  limit?: number;
  /** Inclusive upper bound on date (epoch ms). Used to exclude future-
   *  dated transactions from "what's already happened" rollups —
   *  Disposable, budgets, insights — so a scheduled future expense
   *  doesn't shrink today's headline numbers. */
  dateLte?: number;
  /** Exclusive lower bound on date (epoch ms). For the Upcoming
   *  section on Activity: only rows with date > end-of-today. */
  dateGt?: number;
  /** Only rows tagged with this event. */
  eventId?: string | null;
  /** Only rows carrying this tag. */
  tagId?: string | null;
  /** Only rows in this subcategory. */
  subcategoryId?: string | null;
}

/** Default page size for transaction queries when no limit is passed.
 *  Activity tab can still page beyond this via the "Load more" affordance.
 *  Without a default, a heavy user (10k+ tx) pulls everything into JS each
 *  re-render, OOMs older devices. */
export const DEFAULT_TX_LIMIT = 200;

function monthRange(key: string): [number, number] {
  const [y, m] = key.split('-').map(Number);
  const start = new Date(y, m - 1, 1).getTime();
  const end = new Date(y, m, 1).getTime();
  return [start, end];
}

export function useTransactions(opts: UseTransactionsOpts = {}): Transaction[] {
  useVersion();
  const db = getDB();
  return useMemo(() => {
    const clauses = [];
    if (opts.monthKey) {
      const [s, e] = monthRange(opts.monthKey);
      clauses.push(and(gte(transactions.date, s), lt(transactions.date, e)));
    }
    if (opts.category) clauses.push(eq(transactions.category, opts.category));
    if (opts.accountId) clauses.push(or(eq(transactions.accountId, opts.accountId), eq(transactions.toAccountId, opts.accountId))!);
    if (opts.type) clauses.push(eq(transactions.type, opts.type));
    if (opts.halalStatus) clauses.push(eq(transactions.halalStatus, opts.halalStatus));
    if (opts.search) {
      const s = `%${opts.search}%`;
      clauses.push(or(
        like(transactions.note, s),
        like(transactions.category, s),
        sql`${transactions.id} IN (SELECT tt.transaction_id FROM transaction_tags tt JOIN tags g ON g.id = tt.tag_id WHERE g.name LIKE ${s})`,
        sql`${transactions.subcategoryId} IN (SELECT id FROM subcategories WHERE name LIKE ${s})`,
      )!);
    }
    if (typeof opts.dateLte === 'number') clauses.push(lte(transactions.date, opts.dateLte));
    if (typeof opts.dateGt === 'number') clauses.push(gt(transactions.date, opts.dateGt));
    if (opts.eventId) clauses.push(eq(transactions.eventId, opts.eventId));
    if (opts.tagId) clauses.push(sql`${transactions.id} IN (SELECT transaction_id FROM transaction_tags WHERE tag_id = ${opts.tagId})`);
    if (opts.subcategoryId) clauses.push(eq(transactions.subcategoryId, opts.subcategoryId));
    const where = clauses.length ? and(...clauses) : undefined;
    let q = db.select().from(transactions).where(where).orderBy(desc(transactions.date));
    // Always cap. The caller can override with an explicit limit; otherwise
    // we apply the safety default to keep memory bounded.
    const cap = opts.limit ?? DEFAULT_TX_LIMIT;
    q = q.limit(cap) as typeof q;
    return q.all();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, opts.monthKey, opts.category, opts.accountId, opts.type, opts.search, opts.halalStatus, opts.limit, opts.dateLte, opts.dateGt, opts.eventId, opts.tagId, opts.subcategoryId]);
}

export interface UseAccountsOpts {
  /** Default false — archived accounts are hidden so pickers don't let
   *  users select retired wallets / credit cards. The Accounts tab opts
   *  in via { includeArchived: true } and renders them dimmed. */
  includeArchived?: boolean;
}

export function useAccounts(opts: UseAccountsOpts = {}): Account[] {
  useVersion();
  const db = getDB();
  const includeArchived = opts.includeArchived ?? false;
  return useMemo(() => {
    const all = db.select().from(accounts).orderBy(accounts.sortOrder).all();
    return includeArchived ? all : all.filter((a) => a.archived !== 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, includeArchived]);
}

/** Phase 10w: budgets are now stored on custom_categories.monthly_budget.
 *  Legacy callers still get { id, category, limit } via this synth view. */
export function useBudgets(): Budget[] {
  useVersion();
  const raw = getRawDB();
  return useMemo(() => {
    try {
      const rows = raw.getAllSync(
        `SELECT id, monthly_budget AS lim FROM custom_categories
          WHERE monthly_budget IS NOT NULL
            AND (archived IS NULL OR archived != 1)`,
      ) as Array<{ id: string; lim: number }>;
      return rows.map((r) => ({ id: r.id, category: r.id, limit: r.lim }));
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}

/** Read all categories (seeded + customs) with their monthly_budget /
 *  budget_currency / pinned / archived metadata. Surfaced here so the
 *  Settings → Categories management surface and Plan → Budgets
 *  dashboard share the same source of truth. */
export interface CategoryWithMeta {
  id: string;
  name: string;
  icon: string;
  color: string;
  type: 'expense' | 'income' | 'both';
  isSystem: boolean;
  isPinned: boolean;
  archived: boolean;
  monthlyBudget: number | null;
  budgetCurrency: string | null;
  rolloverEnabled: boolean;
  sortOrder: number;
  budgetAlertsSent: string | null;
}

export function useCategoriesWithMeta(): CategoryWithMeta[] {
  useVersion();
  const raw = getRawDB();
  return useMemo(() => {
    // Start with seeded categories so even uncustomized ones show up in
    // Settings; merge custom_categories rows on top (shadow by id).
    const out = new Map<string, CategoryWithMeta>();
    // Sort_order seeded from array index × 10 so the picker honours the
    // canonical order defined in constants/categories.ts. (×10 leaves
    // gaps for custom user reorders to slot between seeded entries
    // without rewriting every neighbour.)
    EXPENSE_CATEGORIES.forEach((c, i) => {
      out.set(c.id, {
        id: c.id, name: localizedSeededName(c.id, c.name), icon: c.icon, color: c.color, type: 'expense',
        isSystem: c.id === 'other' || c.id === 'adjustment',
        isPinned: false, archived: false,
        monthlyBudget: null, budgetCurrency: null, rolloverEnabled: false,
        sortOrder: (i + 1) * 10, budgetAlertsSent: null,
      });
    });
    INCOME_CATEGORIES.forEach((c, i) => {
      const existing = out.get(c.id);
      if (existing) {
        existing.type = 'both';
      } else {
        out.set(c.id, {
          id: c.id, name: localizedSeededName(c.id, c.name), icon: c.icon, color: c.color, type: 'income',
          isSystem: c.id === 'other_in' || c.id === 'adjustment',
          isPinned: false, archived: false,
          monthlyBudget: null, budgetCurrency: null, rolloverEnabled: false,
          sortOrder: (i + 1) * 10, budgetAlertsSent: null,
        });
      }
    });
    try {
      const rows = raw.getAllSync(
        `SELECT id, name, icon, color, type, is_system, is_pinned, sort_order,
                archived, monthly_budget, budget_currency, rollover_enabled,
                budget_alerts_sent, name_translations
           FROM custom_categories`,
      ) as Array<{
        id: string; name: string; icon: string; color: string; type: string;
        is_system: number | null; is_pinned: number | null;
        sort_order: number | null; archived: number | null;
        monthly_budget: number | null; budget_currency: string | null;
        rollover_enabled: number | null; budget_alerts_sent: string | null;
        name_translations: string | null;
      }>;
      const activeLocale = getLocale();
      for (const r of rows) {
        // Resolve display name: active locale override → `name` field.
        let displayName = r.name;
        if (r.name_translations) {
          try {
            const map = JSON.parse(r.name_translations) as Record<string, string>;
            if (typeof map[activeLocale] === 'string') displayName = map[activeLocale];
          } catch {
            /* malformed JSON — fall back to `name` */
          }
        }
        out.set(r.id, {
          // Rows created before Phase 10x may still hold a Lucide-style
          // name ("MoreHorizontal"); resolve it so every consumer can hand
          // the icon straight to MaterialCommunityIcons.
          id: r.id, name: displayName, icon: ICON_MAP[r.icon] ?? r.icon, color: r.color,
          type: (r.type as 'expense' | 'income' | 'both'),
          // Reordering a seeded category stores a row without the flag;
          // "Other" must stay a system category all the same.
          isSystem: r.is_system === 1 || (out.get(r.id)?.isSystem ?? false),
          isPinned: r.is_pinned === 1,
          archived: r.archived === 1,
          monthlyBudget: r.monthly_budget,
          budgetCurrency: r.budget_currency,
          rolloverEnabled: r.rollover_enabled === 1,
          // 0 = never placed by the user (a reorder writes 10 and up). A
          // seeded category then keeps its own place; editing it or giving
          // it a budget used to throw it to the top.
          sortOrder: r.sort_order || (out.get(r.id)?.sortOrder ?? 0),
          budgetAlertsSent: r.budget_alerts_sent,
        });
      }
    } catch {
      /* swallow */
    }
    return Array.from(out.values());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}

/** Persist budget + flags onto a category. Inserts an override row when
 *  the category is seeded-only and has no existing custom_categories row. */
export function setCategoryMeta(id: string, patch: CategoryMetaPatch): void {
  writeCategoryMeta(id, patch);
  bump();
}

type CategoryMetaPatch = Partial<{
  isPinned: boolean;
  archived: boolean;
  monthlyBudget: number | null;
  budgetCurrency: string | null;
  rolloverEnabled: boolean;
  sortOrder: number;
  name: string;
  icon: string;
  color: string;
  type: 'expense' | 'income' | 'both';
}>;

/** The write behind setCategoryMeta, without the redraw, so a reorder can
 *  save many rows and refresh once. */
function writeCategoryMeta(
  id: string,
  patch: CategoryMetaPatch,

): void {
  const raw = getRawDB();
  // Look up the seeded defaults so a fresh insert has icon/color/etc.
  const seededExpense = EXPENSE_CATEGORIES.find((c) => c.id === id);
  const seededIncome = INCOME_CATEGORIES.find((c) => c.id === id);
  const seeded = seededExpense ?? seededIncome;
  const existing = raw.getFirstSync(
    `SELECT id FROM custom_categories WHERE id = ?`,
    [id],
  ) as { id: string } | undefined;
  if (!existing) {
    // Create: build a per-locale name map.
    //   - If the caller supplied a name (user-typed), flood-fill it across
    //     all 50 locales so the new custom category reads consistently
    //     until they re-edit in a specific language.
    //   - If no name was supplied (e.g. reorder of a seeded category that
    //     never had a custom row before), populate each locale with the
    //     seeded translation from i18n via tForLocale so we don't clobber
    //     the user's localized display with the English seeded label.
    const initialName = patch.name ?? seeded?.name ?? id;
    const floodFilled: Record<string, string> = {};
    if (patch.name != null) {
      for (const l of LOCALES) floodFilled[l.code] = initialName;
    } else if (seeded) {
      for (const l of LOCALES) {
        floodFilled[l.code] = tForLocale(l.code, `cat.${id}`) || seeded.name;
      }
    } else {
      for (const l of LOCALES) floodFilled[l.code] = initialName;
    }
    raw.runSync(
      `INSERT INTO custom_categories
         (id, name, icon, color, type, created_at, is_pinned, archived,
          monthly_budget, budget_currency, rollover_enabled, sort_order,
          name_translations)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        initialName,
        patch.icon ?? seeded?.icon ?? 'dots-horizontal',
        patch.color ?? seeded?.color ?? '#8888AA',
        patch.type ?? (seededIncome && !seededExpense ? 'income' : 'expense'),
        Date.now(),
        patch.isPinned ? 1 : 0,
        patch.archived ? 1 : 0,
        patch.monthlyBudget ?? null,
        patch.budgetCurrency ?? null,
        patch.rolloverEnabled ? 1 : 0,
        patch.sortOrder ?? 0,
        JSON.stringify(floodFilled),
      ],
    );
  } else {
    const sets: string[] = [];
    const args: Array<string | number | null> = [];
    const push = (col: string, val: string | number | null) => {
      sets.push(`${col} = ?`);
      args.push(val);
    };
    if (patch.name != null) {
      // Edit-of-name: update ONLY the active locale's entry in the
      // translations map; leave other locales' values alone. Also keep
      // the `name` column in sync with the active-locale string so
      // legacy code paths don't regress.
      push('name', patch.name);
      const existingRow = raw.getFirstSync(
        `SELECT name_translations FROM custom_categories WHERE id = ?`,
        [id],
      ) as { name_translations: string | null } | undefined;
      let map: Record<string, string> = {};
      if (existingRow?.name_translations) {
        try { map = JSON.parse(existingRow.name_translations); } catch { map = {}; }
      }
      // Ensure every locale has *some* value, defaulting to the new name
      // for any locale we haven't yet recorded — keeps the picker readable
      // in unfamiliar languages until the user explicitly edits there.
      for (const l of LOCALES) {
        if (typeof map[l.code] !== 'string') map[l.code] = patch.name;
      }
      map[getLocale()] = patch.name;
      push('name_translations', JSON.stringify(map));
    }
    if (patch.icon != null) push('icon', patch.icon);
    if (patch.color != null) push('color', patch.color);
    if (patch.type != null) push('type', patch.type);
    if (patch.isPinned != null) push('is_pinned', patch.isPinned ? 1 : 0);
    if (patch.archived != null) push('archived', patch.archived ? 1 : 0);
    if ('monthlyBudget' in patch) push('monthly_budget', patch.monthlyBudget ?? null);
    if ('budgetCurrency' in patch) push('budget_currency', patch.budgetCurrency ?? null);
    if (patch.rolloverEnabled != null) push('rollover_enabled', patch.rolloverEnabled ? 1 : 0);
    if (patch.sortOrder != null) push('sort_order', patch.sortOrder);
    if (sets.length === 0) return;
    args.push(id);
    raw.runSync(`UPDATE custom_categories SET ${sets.join(', ')} WHERE id = ?`, args);
  }
}

/** Count expense transactions referencing this category (any date).
 *  Used by the delete-with-archive-instead guard. */
export function categoryTxnCount(id: string): number {
  const raw = getRawDB();
  const row = raw.getFirstSync(
    `SELECT COUNT(*) AS c FROM transactions WHERE category = ?`,
    [id],
  ) as { c: number } | undefined;
  return row?.c ?? 0;
}

/** Recency-weighted category frequency for the Smart Add chip strip.
 *  Looks back N days and counts expense transactions per category. */
export function useCategoryFrequency(opts: { days?: number } = {}): Map<string, number> {
  useVersion();
  const raw = getRawDB();
  const days = opts.days ?? 60;
  return useMemo(() => {
    const since = Date.now() - days * 86_400_000;
    try {
      const rows = raw.getAllSync(
        `SELECT category, COUNT(*) AS c
           FROM transactions
          WHERE type = 'expense' AND category IS NOT NULL AND date >= ?
          GROUP BY category`,
        [since],
      ) as Array<{ category: string; c: number }>;
      return new Map(rows.map((r) => [r.category, r.c]));
    } catch {
      return new Map();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, days]);
}

export function useRecurring(): Recurring[] {
  useVersion();
  const db = getDB();
  return useMemo(() => db.select().from(recurring).all(), [version]);
}

export function useGoals(): Goal[] {
  useVersion();
  const db = getDB();
  return useMemo(
    () => db.select().from(goals).orderBy(goals.createdAt).all(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version],
  );
}

export function useDebts(): Debt[] {
  useVersion();
  const db = getDB();
  return useMemo(
    () => db.select().from(debts).orderBy(debts.createdAt).all(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version],
  );
}

export function useCustomCategories(): CustomCategory[] {
  useVersion();
  const db = getDB();
  return useMemo(
    () => db.select().from(customCategories).orderBy(customCategories.createdAt).all(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version],
  );
}

export function upsertCustomCategory(c: NewCustomCategory): void {
  const db = getDB();
  const existing = db.select().from(customCategories).where(eq(customCategories.id, c.id)).get();
  if (existing) db.update(customCategories).set(c).where(eq(customCategories.id, c.id)).run();
  else db.insert(customCategories).values(c).run();
  bump();
}

export function deleteCustomCategory(id: string): void {
  getDB().delete(customCategories).where(eq(customCategories.id, id)).run();
  bump();
}

export function usePaidItemsForMonth(key: string): PaidItem[] {
  useVersion();
  const db = getDB();
  return useMemo(
    () => db.select().from(paidItems).where(eq(paidItems.monthKey, key)).all(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version, key],
  );
}

/** What the recurring income items add up to for a month, in the main
 *  currency, skipped ones left out. Planned income is the LARGER of this
 *  and what has come in, never the sum: some people mark a salary
 *  "received" on Plan, others log it by hand and never touch the recurring
 *  row, and the maximum counts it once either way. The cost is that a
 *  one-off bonus hides a still-pending recurring income until it arrives,
 *  which errs on the careful side. Shared by Home, the widget and Activity. */
export function useRecurringIncome(key: string): number {
  const items = useRecurring();
  const paid = usePaidItemsForMonth(key);
  const main = (kv.get('currency') ?? 'USD') as string;
  return useMemo(() => {
    const skipped = new Set(paid.filter((p) => p.transactionId === '__skip__').map((p) => p.recurringId));
    return items
      .filter((r) => r.type === 'income' && !skipped.has(r.id))
      .reduce((s, r) => s + (r.currency && r.currency !== main ? fxConvert(r.amount, r.currency, main) : r.amount), 0);
  }, [items, paid, main]);
}

// ---- Aggregations (SQL, not JS array reduce) ----

export interface CategoryTotal {
  category: string;
  total: number;
}

/** Income + expense totals for a month, summed in SQL (no row cap).
 *  Replaces the previous "load N txns + reduce in JS" pattern on Home
 *  that silently dropped older transactions once the user crossed the
 *  DEFAULT_TX_LIMIT row count — e.g. a day-1 salary fell out of the
 *  result set on day 21 of a busy month. Excludes 'adjustment'
 *  category (manual balance reconciliation, not real flow) and
 *  scheduled-but-not-yet-applied transactions. */
export function useMonthFlow(
  key: string,
  dateLte: number = Date.now(),
  /** Count scheduled (not yet applied) rows too — used when the Activity
   *  tab browses a future month, where nothing has been applied yet. */
  includeScheduled = false,
): { income: number; expense: number } {
  useVersion();
  const raw = getRawDB();
  return useMemo(() => {
    const [s, e] = monthRange(key);
    // amount_main = the row's value in the main currency at the rate of
    // its day (backfilled at boot). Sum it directly; fall back to the raw
    // amount only for rows that somehow still lack it.
    const row = raw.getFirstSync<{ income: number; expense: number }>(
      `SELECT
         COALESCE(SUM(CASE WHEN type = 'income'  THEN COALESCE(amount_main, amount) END), 0) AS income,
         COALESCE(SUM(CASE WHEN type = 'expense' THEN COALESCE(amount_main, amount) END), 0) AS expense
       FROM transactions
       WHERE date >= ?
         AND date <  ?
         AND date <= ?
         AND (category IS NULL OR category != 'adjustment')
         ${includeScheduled ? '' : 'AND (applied IS NULL OR applied = 1)'}`,
      [s, e, dateLte],
    );
    return { income: row?.income ?? 0, expense: row?.expense ?? 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, key, dateLte, includeScheduled]);
}

/** Returns a converter that folds an account-currency amount into the
 *  user's default (display) currency. Includes archived accounts so
 *  historical rows still convert. Use it wherever a JS-side reduce over
 *  transaction rows feeds a number shown in the default currency. */
export function useToDefaultCurrency(): (amount: number, accountId: string | null | undefined) => number {
  const accts = useAccounts({ includeArchived: true });
  const defaultCcy = kv.get('currency') ?? 'USD';
  return useMemo(() => {
    const m = new Map<string, string>();
    accts.forEach((a) => m.set(a.id, a.currency ?? defaultCcy));
    return (amount: number, accountId: string | null | undefined) =>
      fxConvert(amount, m.get(accountId ?? '') ?? defaultCcy, defaultCcy);
  }, [accts, defaultCcy]);
}

export function useMonthTotalsByCategory(
  key: string,
  type: 'expense' | 'income' = 'expense',
  /** Leave one transaction out: the one being edited, whose new amount
   *  the caller adds itself. */
  excludeId?: string,
): CategoryTotal[] {
  useVersion();
  const db = getDB();
  return useMemo(() => {
    const [s, e] = monthRange(key);
    // Phase 10z: cap at "now" so a scheduled future expense doesn't
    // inflate the category bar before it actually fires. The upper
    // bound is whichever is smaller — end-of-month or right-now.
    const cap = Math.min(e, Date.now());
    // amount_main is the row's value in the main currency at the rate of
    // its day; totals are always in the main currency.
    return db
      .select({
        category: transactions.category,
        total: sql<number>`SUM(COALESCE(${transactions.amountMain}, ${transactions.amount}))`.as('total'),
      })
      .from(transactions)
      .where(and(
        eq(transactions.type, type),
        gte(transactions.date, s),
        lt(transactions.date, cap),
        excludeId ? ne(transactions.id, excludeId) : undefined,
      ))
      .groupBy(transactions.category)
      .all()
      .filter((r): r is CategoryTotal => !!r.category) as CategoryTotal[];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, key, type, excludeId]);
}

export interface DayTotal {
  day: number;
  amount: number;
}

export function useDailySpend(key: string): DayTotal[] {
  useVersion();
  return useMemo(() => {
    const [s, e] = monthRange(key);
    const raw = getRawDB();
    // strftime works on unix seconds; we store ms.
    const rows = raw.getAllSync<{ day: number; amount: number }>(
      `SELECT CAST(strftime('%d', date/1000, 'unixepoch', 'localtime') AS INTEGER) AS day,
              SUM(COALESCE(amount_main, amount)) AS amount
         FROM transactions
        WHERE type = 'expense' AND date >= ? AND date < ?
        GROUP BY day
        ORDER BY day`,
      [s, e],
    );
    // Fill missing days with 0.
    const dim = new Date(new Date(s).getFullYear(), new Date(s).getMonth() + 1, 0).getDate();
    const map = new Map<number, number>(rows.map((r) => [r.day, r.amount ?? 0]));
    return Array.from({ length: dim }, (_, i) => ({ day: i + 1, amount: map.get(i + 1) ?? 0 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, key]);
}

/** Spending that is not a bill (no recurring item behind it), before today
 *  and today, up to now. For another month pass its end as `upTo`: all of it
 *  counts as before. Summed in SQL, so a busy month is not cut short. */
export function useVariableSpend(key: string, upTo?: number): { before: number; today: number; entries: number } {
  useVersion();
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return useMemo(() => {
    const [s, e] = monthRange(key);
    const row = getRawDB().getFirstSync<{ before: number; today: number; entries: number }>(
      `SELECT
         COALESCE(SUM(CASE WHEN type = 'expense' AND recurring_id IS NULL AND date <  ? THEN COALESCE(amount_main, amount) END), 0) AS before,
         COALESCE(SUM(CASE WHEN type = 'expense' AND recurring_id IS NULL AND date >= ? THEN COALESCE(amount_main, amount) END), 0) AS today,
         COUNT(*) AS entries
       FROM transactions
       WHERE date >= ? AND date < ? AND date <= ?
         AND type IN ('income', 'expense')
         AND (category IS NULL OR category != 'adjustment')
         AND (applied IS NULL OR applied = 1)`,
      [midnight, midnight, s, e, upTo ?? Date.now()],
    );
    return { before: row?.before ?? 0, today: row?.today ?? 0, entries: row?.entries ?? 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, key, midnight, upTo]);
}

export function useNetBalance(): number {
  useVersion();
  const db = getDB();
  return useMemo(() => {
    const main = kv.get('currency') ?? 'USD';
    return db
      .select({ balance: accounts.balance, currency: accounts.currency, archived: accounts.archived, inc: accounts.includeInTotal })
      .from(accounts)
      .all()
      .filter((a) => a.archived !== 1 && a.inc !== 0)
      .reduce((s, a) => s + fxConvert(a.balance, a.currency ?? main, main), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}

// ---- Mutations ----

function newId(prefix = 't'): string {
  return `${prefix}${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

export interface AddTxnInput {
  type: 'expense' | 'income' | 'transfer';
  amount: number;
  category?: string | null;
  accountId: string;
  toAccountId?: string | null;
  note?: string | null;
  halalStatus?: string | null;
  date?: number;
  recurringId?: string | null;
  /** Phase 10m: optional URI of the receipt image stored on the device. */
  receiptImagePath?: string | null;
  /** Phase 10q.3: optional asnaf tag for zakat/sadaqa/qurban recipients. */
  asnaf?: string | null;
  /** Multi-currency: when the user paid in a different currency than the
   *  account, `amount` is in account-currency (FX-converted) and these
   *  preserve the original entry. */
  originalAmount?: number | null;
  originalCurrency?: string | null;
  /** Cross-currency transfer credit amount in the TO account's currency.
   *  When omitted on a transfer, the To side is credited with `amount`
   *  (legacy / same-currency behavior). */
  toAmount?: number | null;
  /** Events / trips: tag the row with an event (null = none). */
  eventId?: string | null;
  tagIds?: string[];
  subcategoryId?: string | null;
}

/** Pre-flight checks. Throws AccountValidationError with `code='cash_negative'`
 *  when the transaction would drop a Cash-type account below zero. Callers
 *  catch the error and prompt the user; non-cash accounts are exempt. */
export class AccountValidationError extends Error {
  constructor(public code: 'cash_negative', public details: { accountId: string; projected: number }) {
    super(`account-validation:${code}`);
  }
}

function checkCashNegative(
  input: { type: AddTxnInput['type']; amount: number; accountId: string; toAccountId?: string | null },
) {
  const db = getDB();
  // The account-id we deduct from in the relevant direction:
  //   transfer  → accountId is the "from"  → projected = balance - amount
  //   expense   → accountId balance       → projected = balance - amount
  //   income    → no negative projection (adds)
  if (input.type === 'income') return;
  const acc = db.select().from(accounts).where(eq(accounts.id, input.accountId)).get();
  if (!acc || acc.type !== 'cash') return;
  const projected = acc.balance - input.amount;
  if (projected < 0) {
    throw new AccountValidationError('cash_negative', { accountId: input.accountId, projected });
  }
}

export function addTransaction(
  input: AddTxnInput,
  opts: { skipCashCheck?: boolean } = {},
): Transaction {
  const db = getDB();
  const raw = getRawDB();
  const now = Date.now();
  const txDate = input.date ?? now;
  // Phase 10z: future-dated transactions are SCHEDULED, not yet
  // executed. Their row gets `applied = 0`; the balance does NOT
  // move on insert. The boot-time applyDueTransactions() pass debits
  // the account once the date has arrived.
  const isFuture = txDate > now;
  if (!isFuture && !opts.skipCashCheck) checkCashNegative(input);
  const id = newId();
  const row: NewTransaction = {
    id,
    type: input.type,
    amount: input.amount,
    category: input.category ?? null,
    accountId: input.accountId,
    toAccountId: input.toAccountId ?? null,
    note: input.note ?? null,
    halalStatus: input.halalStatus ?? null,
    recurringId: input.recurringId ?? null,
    eventId: input.eventId ?? null,
    subcategoryId: input.subcategoryId ?? null,
    receiptImagePath: input.receiptImagePath ?? null,
    asnaf: input.asnaf ?? null,
    originalAmount: input.originalAmount ?? null,
    originalCurrency: input.originalCurrency ?? null,
    toAmount: input.toAmount ?? null,
    date: txDate,
    createdAt: now,
    applied: isFuture ? 0 : 1,
    amountMain: mainAmountFor(input.type, input.amount, input.accountId, txDate),
  };
  raw.withTransactionSync(() => {
    db.insert(transactions).values(row).run();
    if (input.tagIds?.length) writeTagLinks(id, input.tagIds);
    if (isFuture) {
      // Scheduled — don't touch account balances yet. Editing or
      // deletion before the date is a no-op on balances; once the
      // boot pass applies it, those reversals work like any normal tx.
      return;
    }
    // Account balance updates (only for already-applied / past-or-now txns).
    if (input.type === 'transfer' && input.toAccountId) {
      // Cross-currency: debit From in source currency, credit To in
      // destination currency. Same-currency falls through to the
      // legacy single-amount path via `toAmount ?? amount`.
      const credit = input.toAmount ?? input.amount;
      db.update(accounts).set({ balance: sql`${accounts.balance} - ${input.amount}` }).where(eq(accounts.id, input.accountId)).run();
      db.update(accounts).set({ balance: sql`${accounts.balance} + ${credit}` }).where(eq(accounts.id, input.toAccountId)).run();
    } else if (input.type === 'income') {
      db.update(accounts).set({ balance: sql`${accounts.balance} + ${input.amount}` }).where(eq(accounts.id, input.accountId)).run();
    } else {
      db.update(accounts).set({ balance: sql`${accounts.balance} - ${input.amount}` }).where(eq(accounts.id, input.accountId)).run();
    }
    if (input.type === 'expense' && input.category && input.note && !input.recurringId) {
      bumpMerchantMemoryInline(raw, input.note, input.category, input.accountId, now);
    }
  });
  // Phase 10p: balances just moved, so the cached snapshot for today is
  // stale. Recompute and INSERT-OR-REPLACE so the Net Worth chart reads
  // the current state on the next render.
  try { refreshTodaySnapshot(); } catch { /* never block the write path */ }
  bump();
  return { ...row } as Transaction;
}

/** Boot-time pass: any future-dated transaction whose date has now
 *  arrived gets its balance change applied and `applied` flips to 1.
 *  Safe to run on every cold launch (idempotent: applied=1 rows are
 *  skipped). */
export function applyDueTransactions(): number {
  const raw = getRawDB();
  const db = getDB();
  const now = Date.now();
  type Row = {
    id: string; type: 'expense' | 'income' | 'transfer';
    amount: number; account_id: string; to_account_id: string | null;
    to_amount: number | null;
  };
  const rows = raw.getAllSync(
    `SELECT id, type, amount, account_id, to_account_id, to_amount
       FROM transactions
      WHERE applied = 0 AND date <= ?`,
    [now],
  ) as Row[];
  if (rows.length === 0) return 0;
  raw.withTransactionSync(() => {
    for (const r of rows) {
      if (r.type === 'transfer' && r.to_account_id) {
        // Cross-currency credit when to_amount is set; legacy fallback
        // is the single `amount` value (same-currency or pre-fix rows).
        const credit = r.to_amount ?? r.amount;
        db.update(accounts).set({ balance: sql`${accounts.balance} - ${r.amount}` }).where(eq(accounts.id, r.account_id)).run();
        db.update(accounts).set({ balance: sql`${accounts.balance} + ${credit}` }).where(eq(accounts.id, r.to_account_id)).run();
      } else if (r.type === 'income') {
        db.update(accounts).set({ balance: sql`${accounts.balance} + ${r.amount}` }).where(eq(accounts.id, r.account_id)).run();
      } else {
        db.update(accounts).set({ balance: sql`${accounts.balance} - ${r.amount}` }).where(eq(accounts.id, r.account_id)).run();
      }
      raw.runSync(`UPDATE transactions SET applied = 1 WHERE id = ?`, [r.id]);
    }
  });
  if (rows.length > 0) bump();
  return rows.length;
}

/** Inline duplicate of bumpMerchantMemory to avoid pulling useSmartPredict into
 *  this file's import graph (would create a cycle). Kept in sync with the
 *  exported version in hooks/useSmartPredict.ts. */
function bumpMerchantMemoryInline(
  raw: ReturnType<typeof getRawDB>,
  note: string,
  category: string,
  accountId: string,
  now: number,
) {
  const tokens = note
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3);
  for (const tok of tokens) {
    raw.runSync(
      `INSERT INTO merchant_memory (text, category, account_id, count, last_used)
       VALUES (?, ?, ?, 1, ?)
       ON CONFLICT(text) DO UPDATE SET
         category = excluded.category,
         account_id = excluded.account_id,
         count = merchant_memory.count + 1,
         last_used = excluded.last_used`,
      [tok, category, accountId, now],
    );
  }
}

export function deleteTransaction(id: string): void {
  const db = getDB();
  const raw = getRawDB();
  const existing = db.select().from(transactions).where(eq(transactions.id, id)).get();
  if (!existing) return;
  // Phase 10z: only reverse balances when the transaction was already
  // applied. Scheduled-but-not-yet-fired rows (applied = 0) never
  // touched the account balance, so deleting them is a pure row
  // remove — no balance correction needed.
  const wasApplied = existing.applied !== 0;
  raw.withTransactionSync(() => {
    if (wasApplied) {
      if (existing.type === 'transfer' && existing.toAccountId) {
        // Reverse with the same split that applied it: undo the To-side
        // credit in TO currency, undo the From-side debit in FROM
        // currency. Legacy rows (toAmount null) undo with `amount`.
        const credit = existing.toAmount ?? existing.amount;
        db.update(accounts).set({ balance: sql`${accounts.balance} + ${existing.amount}` }).where(eq(accounts.id, existing.accountId)).run();
        db.update(accounts).set({ balance: sql`${accounts.balance} - ${credit}` }).where(eq(accounts.id, existing.toAccountId)).run();
      } else if (existing.type === 'income') {
        db.update(accounts).set({ balance: sql`${accounts.balance} - ${existing.amount}` }).where(eq(accounts.id, existing.accountId)).run();
      } else {
        db.update(accounts).set({ balance: sql`${accounts.balance} + ${existing.amount}` }).where(eq(accounts.id, existing.accountId)).run();
      }
    }
    db.delete(transactions).where(eq(transactions.id, id)).run();
    db.delete(paidItems).where(eq(paidItems.transactionId, id)).run();
  });
  try { refreshTodaySnapshot(); } catch { /* never block delete path */ }
  bump();
}

/** Update a transaction with full balance reconciliation. If amount, type,
 *  accountId, or toAccountId change, the old account-balance impact is
 *  reversed and the new one re-applied within a single SQLite transaction
 *  so partial states never persist. Pure-metadata edits (note, category,
 *  halalStatus, date) skip the balance dance. */
export function updateTransaction(id: string, patch: Partial<Transaction>): void {
  const db = getDB();
  const raw = getRawDB();
  const existing = db.select().from(transactions).where(eq(transactions.id, id)).get();
  if (!existing) return;

  // A subcategory belongs to one category; it can't follow to another.
  if (patch.category !== undefined && patch.category !== existing.category && patch.subcategoryId === undefined) {
    patch = { ...patch, subcategoryId: null };
  }
  const next = { ...existing, ...patch };
  if (
    patch.amount !== undefined || patch.type !== undefined ||
    patch.accountId !== undefined || patch.date !== undefined
  ) {
    patch = { ...patch, amountMain: mainAmountFor(next.type, next.amount, next.accountId, next.date) };
  }
  const balanceTouched =
    patch.amount !== undefined && patch.amount !== existing.amount ||
    patch.type !== undefined && patch.type !== existing.type ||
    patch.accountId !== undefined && patch.accountId !== existing.accountId ||
    patch.toAccountId !== undefined && patch.toAccountId !== existing.toAccountId ||
    patch.toAmount !== undefined && patch.toAmount !== existing.toAmount;

  raw.withTransactionSync(() => {
    if (balanceTouched) {
      // 1. Reverse old balance effects.
      if (existing.type === 'transfer' && existing.toAccountId) {
        const oldCredit = existing.toAmount ?? existing.amount;
        db.update(accounts).set({ balance: sql`${accounts.balance} + ${existing.amount}` }).where(eq(accounts.id, existing.accountId)).run();
        db.update(accounts).set({ balance: sql`${accounts.balance} - ${oldCredit}` }).where(eq(accounts.id, existing.toAccountId)).run();
      } else if (existing.type === 'income') {
        db.update(accounts).set({ balance: sql`${accounts.balance} - ${existing.amount}` }).where(eq(accounts.id, existing.accountId)).run();
      } else {
        db.update(accounts).set({ balance: sql`${accounts.balance} + ${existing.amount}` }).where(eq(accounts.id, existing.accountId)).run();
      }
      // 2. Apply new balance effects.
      if (next.type === 'transfer' && next.toAccountId) {
        const newCredit = next.toAmount ?? next.amount;
        db.update(accounts).set({ balance: sql`${accounts.balance} - ${next.amount}` }).where(eq(accounts.id, next.accountId)).run();
        db.update(accounts).set({ balance: sql`${accounts.balance} + ${newCredit}` }).where(eq(accounts.id, next.toAccountId)).run();
      } else if (next.type === 'income') {
        db.update(accounts).set({ balance: sql`${accounts.balance} + ${next.amount}` }).where(eq(accounts.id, next.accountId)).run();
      } else {
        db.update(accounts).set({ balance: sql`${accounts.balance} - ${next.amount}` }).where(eq(accounts.id, next.accountId)).run();
      }
    }
    db.update(transactions).set(patch).where(eq(transactions.id, id)).run();
  });
  try { refreshTodaySnapshot(); } catch { /* never block update path */ }
  bump();
}

export function setHalalStatus(id: string, status: Transaction['halalStatus']): void {
  updateTransaction(id, { halalStatus: status });
}

// ---- Phase 10w: budgets→categories migration ----

/** Copy any rows from the legacy standalone `budgets` table onto the
 *  matching custom_categories row. Idempotent: skips when the target
 *  row already has monthly_budget set, and deletes the legacy row only
 *  after the merge succeeds. Safe to run on every boot. */
function migrateBudgetsToCategories() {
  const raw = getRawDB();
  let legacy: Array<{ id: string; category: string; limit: number }> = [];
  try {
    legacy = raw.getAllSync(`SELECT id, category, "limit" FROM budgets`) as typeof legacy;
  } catch {
    return;
  }
  if (legacy.length === 0) return;
  const defaultCurrency = kv.get('currency') ?? 'USD';

  const seededLookup = new Map<string, { name: string; icon: string; color: string; type: 'expense' | 'income' }>();
  for (const c of EXPENSE_CATEGORIES) {
    seededLookup.set(c.id, { name: c.name, icon: c.icon, color: c.color, type: 'expense' });
  }
  for (const c of INCOME_CATEGORIES) {
    if (!seededLookup.has(c.id)) {
      seededLookup.set(c.id, { name: c.name, icon: c.icon, color: c.color, type: 'income' });
    }
  }

  raw.withTransactionSync(() => {
    for (const b of legacy) {
      const existing = raw.getFirstSync(
        `SELECT id, monthly_budget FROM custom_categories WHERE id = ?`,
        [b.category],
      ) as { id: string; monthly_budget: number | null } | undefined;
      if (existing) {
        if (existing.monthly_budget == null) {
          raw.runSync(
            `UPDATE custom_categories SET monthly_budget = ?, budget_currency = ? WHERE id = ?`,
            [b.limit, defaultCurrency, b.category],
          );
        }
      } else {
        const seeded = seededLookup.get(b.category);
        const name = seeded?.name ?? b.category;
        const icon = seeded?.icon ?? 'dots-horizontal';
        const color = seeded?.color ?? '#8888AA';
        const type = seeded?.type ?? 'expense';
        raw.runSync(
          `INSERT INTO custom_categories (id, name, icon, color, type, created_at, monthly_budget, budget_currency)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [b.category, name, icon, color, type, Date.now(), b.limit, defaultCurrency],
        );
      }
      raw.runSync(`DELETE FROM budgets WHERE id = ?`, [b.id]);
    }
  });
  bump();
}

// ---- Accounts ----

/** Reorder accounts. Caller passes the IDs in the new display order;
 *  we batch-update sort_order to N×10 so future inserts have room
 *  between existing rows without renumbering. */
/** Plan's Debts segment treats loan / credit accounts as the single
 *  source of truth; `debts` rows only carry APR + minimum keyed by
 *  accountId. Rows created before that (no accountId) are linked here:
 *  same-name loan/credit account → link; otherwise create a loan
 *  account carrying the row's balance (negative). Runs once per
 *  profile (kv is profile-scoped). */
export function linkStandaloneDebts(opts: { force?: boolean } = {}): void {
  if (!opts.force && kv.getBool('debtsLinkedToAccounts_v1', false)) return;
  const db = getDB();
  const defaultCurrency = kv.get('currency') ?? 'USD';
  const rows = db.select().from(debts).all().filter((d) => !d.accountId);
  const accts = db.select().from(accounts).all();
  const norm = (s: string) => s.trim().toLowerCase();
  let changed = false;
  for (const d of rows) {
    let target = accts.find(
      (a) => (a.type === 'debt' || a.type === 'credit') && norm(a.name) === norm(d.name),
    );
    if (!target) {
      const id = `acct_debt_${d.id}`;
      db.insert(accounts).values({
        id,
        name: d.name,
        type: 'debt',
        balance: -Math.abs(d.balance),
        creditLimit: null,
        icon: 'CreditCard',
        color: d.color,
        sortOrder: Date.now(),
        currency: d.currency && d.currency !== defaultCurrency ? d.currency : null,
        isRiba: null,
        includeInTotal: 1,
        archived: 0,
      }).run();
      target = db.select().from(accounts).where(eq(accounts.id, id)).get();
    }
    if (target) {
      db.update(debts).set({ accountId: target.id }).where(eq(debts.id, d.id)).run();
      changed = true;
    }
  }
  kv.setBool('debtsLinkedToAccounts_v1', true);
  if (changed) {
    try { refreshTodaySnapshot(); } catch { /* best-effort */ }
    bump();
  }
}

/** Main-currency amount for a non-transfer row, using the rate of the
 *  row's day. Null for transfers (they net to zero across accounts). */
function mainAmountFor(
  type: string,
  amount: number,
  accountId: string,
  dateMs: number,
  accountCcyById?: Map<string, string | null>,
): number | null {
  if (type === 'transfer') return null;
  const main = kv.get('currency') ?? 'USD';
  let acctCcy: string | null | undefined = accountCcyById?.get(accountId);
  if (acctCcy === undefined) {
    const a = getDB().select({ currency: accounts.currency }).from(accounts).where(eq(accounts.id, accountId)).get();
    acctCcy = a?.currency ?? null;
  }
  return fxConvertAt(amount, acctCcy ?? main, main, dateMs);
}

/** Fill / recompute `amount_main`. `onlyMissing` (default) touches rows
 *  that have no value yet (pre-column rows, imported backups); with
 *  force=true every non-transfer row is recomputed — used when the main
 *  currency changes or an account's currency is edited (scope it with
 *  `accountId`). Per-profile kv flag gates the boot run. */
export function backfillAmountMain(opts: { force?: boolean; accountId?: string; ignoreFlag?: boolean } = {}): number {
  if (!opts.force && !opts.accountId && !opts.ignoreFlag && kv.getBool('amountMainBackfilled_v1', false)) return 0;
  const raw = getRawDB();
  const db = getDB();
  const ccyById = new Map<string, string | null>(
    db.select({ id: accounts.id, currency: accounts.currency }).from(accounts).all().map((a) => [a.id, a.currency]),
  );
  const where = [`type != 'transfer'`];
  const args: (string | number)[] = [];
  if (!opts.force) where.push(`amount_main IS NULL`);
  if (opts.accountId) { where.push(`account_id = ?`); args.push(opts.accountId); }
  const rows = raw.getAllSync(
    `SELECT id, type, amount, account_id, date FROM transactions WHERE ${where.join(' AND ')}`,
    args,
  ) as Array<{ id: string; type: string; amount: number; account_id: string; date: number }>;
  if (rows.length > 0) {
    raw.withTransactionSync(() => {
      for (const r of rows) {
        const v = mainAmountFor(r.type, r.amount, r.account_id, r.date, ccyById);
        raw.runSync(`UPDATE transactions SET amount_main = ? WHERE id = ?`, [v, r.id]);
      }
    });
  }
  if (!opts.accountId) kv.setBool('amountMainBackfilled_v1', true);
  if (rows.length > 0) bump();
  return rows.length;
}

/** Switch the main currency, keeping what every stored amount is worth. */
export function changeMainCurrency(next: string): void {
  const prev = kv.get('currency') ?? 'USD';
  if (prev === next) return;
  const raw = getRawDB();
  const rate = fxConvert(1, prev, next);
  raw.withTransactionSync(() => rewriteForCurrencyChange(raw, prev, rate));
  kv.set('currency', next);
  // Every stored main-currency amount is in the old unit.
  backfillAmountMain({ force: true });
  try { refreshTodaySnapshot(); } catch { /* snapshot is best-effort */ }
  bump();
}

/** Loans must be ≤ 0 and receivables ≥ 0 in storage. Fixes rows written
 *  before the account sheet applied the sign. Idempotent; runs once per
 *  profile (kv is profile-scoped). */
export function repairLiabilitySigns(opts: { force?: boolean } = {}): void {
  if (!opts.force && kv.getBool('liabilitySignsRepaired_v1', false)) return;
  const raw = getRawDB();
  raw.withTransactionSync(() => {
    raw.runSync(`UPDATE accounts SET balance = -ABS(balance) WHERE type = 'debt' AND balance > 0`);
    raw.runSync(`UPDATE accounts SET balance = ABS(balance) WHERE type = 'receivable' AND balance < 0`);
  });
  kv.setBool('liabilitySignsRepaired_v1', true);
  try { refreshTodaySnapshot(); } catch { /* snapshot is best-effort */ }
}

export function reorderAccounts(orderedIds: string[]): void {
  const db = getDB();
  const raw = getRawDB();
  raw.withTransactionSync(() => {
    orderedIds.forEach((id, i) => {
      db.update(accounts).set({ sortOrder: (i + 1) * 10 }).where(eq(accounts.id, id)).run();
    });
  });
  bump();
}

/** Reorder categories. Persists the new order across both custom and
 *  seeded categories — seeded ones get a stub row in custom_categories
 *  on first reorder (same upsert path used for budgets and pinning).
 *  Caller passes IDs in the new display order; sort_order = (i+1)*10. */
export function reorderCategories(
  orderedIds: string[],
  pin?: { id: string; isPinned: boolean },
): void {
  getRawDB().withTransactionSync(() => {
    orderedIds.forEach((id, i) => {
      writeCategoryMeta(id, {
        sortOrder: (i + 1) * 10,
        ...(pin?.id === id ? { isPinned: pin.isPinned } : null),
      });
    });
  });
  bump();
}

export function upsertAccount(a: typeof accounts.$inferInsert): void {
  const db = getDB();
  const existing = db.select().from(accounts).where(eq(accounts.id, a.id)).get();
  // Stamp archived_at when the flag transitions 0 → 1; clear it on
  // unarchive so re-archiving later writes a fresh timestamp.
  const willArchive = a.archived === 1 && existing?.archived !== 1;
  const willUnarchive = a.archived !== 1 && existing?.archived === 1;
  const next = willArchive
    ? { ...a, archivedAt: Date.now() }
    : willUnarchive
      ? { ...a, archivedAt: null }
      : a;
  if (existing) db.update(accounts).set(next).where(eq(accounts.id, a.id)).run();
  else db.insert(accounts).values(next).run();
  // Account currency changed → every row on it converts differently.
  if (existing && (existing.currency ?? null) !== (a.currency ?? null)) {
    try { backfillAmountMain({ force: true, accountId: a.id }); } catch { /* best-effort */ }
  }
  try { refreshTodaySnapshot(); } catch { /* never block account write */ }
  bump();
}

export function deleteAccount(id: string): void {
  const db = getDB();
  // Low-level: removes the account row WITHOUT touching transactions.
  // Callers typically want deleteAccountCascade() — see below.
  db.delete(accounts).where(eq(accounts.id, id)).run();
  try { refreshTodaySnapshot(); } catch { /* never block delete path */ }
  bump();
}

/** What deleting an account would remove and keep: all of it, not only the
 *  rows a screen has loaded. */
export function countAccountTransactions(id: string): { direct: number; transfers: number } {
  const r = getRawDB().getFirstSync<{ direct: number; transfers: number }>(
    `SELECT COALESCE(SUM(type != 'transfer'), 0) AS direct, COALESCE(SUM(type = 'transfer'), 0) AS transfers
       FROM transactions WHERE account_id = ? OR (type = 'transfer' AND to_account_id = ?)`,
    [id, id],
  );
  return r ?? { direct: 0, transfers: 0 };
}

/**
 * Cascade delete with the semantics the user expects:
 *   • Direct expense/income transactions on this account → deleted
 *   • Transfers involving this account → kept; the account row is renamed
 *     to "Deleted: <original>" and archived so the reference still
 *     resolves, but it won't show in account pickers or net-worth totals.
 *   • If there are no references, the account row is hard-deleted.
 *
 * Returns counts so the success toast can report "N transactions removed,
 * M transfers preserved." Idempotent at the row level.
 */
export function deleteAccountCascade(id: string): { txnsDeleted: number; transfersPreserved: number } {
  const db = getDB();
  const raw = getRawDB();
  const acc = db.select().from(accounts).where(eq(accounts.id, id)).get();
  if (!acc) return { txnsDeleted: 0, transfersPreserved: 0 };

  const direct = raw.getAllSync<{ id: string }>(
    `SELECT id FROM transactions WHERE account_id = ? AND type IN ('expense', 'income')`,
    [id],
  );
  for (const t of direct) {
    db.delete(transactions).where(eq(transactions.id, t.id)).run();
  }

  const transfers = raw.getAllSync<{ id: string }>(
    `SELECT id FROM transactions WHERE type = 'transfer' AND (account_id = ? OR to_account_id = ?)`,
    [id, id],
  );

  if (transfers.length === 0) {
    // No transfer refs — hard-delete the row.
    db.delete(accounts).where(eq(accounts.id, id)).run();
  } else {
    // Preserve transfer history by renaming + archiving so the lookup
    // still resolves to a stable record but the account is invisible
    // in pickers / totals.
    db.update(accounts).set({
      name: `Deleted: ${acc.name}`,
      archived: 1,
      includeInTotal: 0,
      balance: 0,
    }).where(eq(accounts.id, id)).run();
  }

  try { refreshTodaySnapshot(); } catch { /* never block delete path */ }
  bump();
  return { txnsDeleted: direct.length, transfersPreserved: transfers.length };
}

// ---- Budgets (Phase 10w: now stored on categories) ----

/** Legacy shape — id here is the *category id*. Routes through
 *  setCategoryMeta so the budget lives on the canonical row. */
export function upsertBudget(b: NewBudget): void {
  const defaultCurrency = kv.get('currency') ?? 'USD';
  setCategoryMeta(b.category, {
    monthlyBudget: b.limit,
    budgetCurrency: defaultCurrency,
  });
}

/** `id` here is the category id (we synthesize id=category in useBudgets). */
export function deleteBudget(id: string): void {
  setCategoryMeta(id, { monthlyBudget: null, budgetCurrency: null });
}

// ---- Goals (Phase 10l) ----

export function upsertGoal(g: NewGoal): void {
  const db = getDB();
  const existing = db.select().from(goals).where(eq(goals.id, g.id)).get();
  if (existing) db.update(goals).set(g).where(eq(goals.id, g.id)).run();
  else db.insert(goals).values(g).run();
  bump();
}

export function deleteGoal(id: string): void {
  getDB().delete(goals).where(eq(goals.id, id)).run();
  bump();
}

// ---- Events / trips ----

export function useEvents(opts: { includeArchived?: boolean } = {}): SpendEvent[] {
  useVersion();
  const db = getDB();
  const includeArchived = opts.includeArchived ?? false;
  return useMemo(() => {
    const rows = db.select().from(events).orderBy(desc(events.startDate)).all();
    return includeArchived ? rows : rows.filter((e) => e.archived !== 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, includeArchived]);
}

export function upsertEvent(e: NewSpendEvent): void {
  const db = getDB();
  const existing = db.select().from(events).where(eq(events.id, e.id)).get();
  if (existing) db.update(events).set(e).where(eq(events.id, e.id)).run();
  else db.insert(events).values(e).run();
  bump();
}

/** Removes the event; its transactions stay and just lose the tag. */
export function deleteEvent(id: string): void {
  getRawDB().runSync('UPDATE transactions SET event_id = NULL WHERE event_id = ?', [id]);
  getDB().delete(events).where(eq(events.id, id)).run();
  bump();
}

// ---- Subcategories ----

/** All of them, by name. One list for the app; callers filter by category. */
export function useSubcategories(): Subcategory[] {
  useVersion();
  const db = getDB();
  return useMemo(() => {
    return db.select().from(subcategories).all().sort((a, b) => a.name.localeCompare(b.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}

/** Subcategory id → name, for list rows. */
export function useSubcategoryNames(): Map<string, string> {
  const all = useSubcategories();
  return useMemo(() => new Map(all.map((s) => [s.id, s.name])), [all]);
}

export function useSubcategoryCounts(): Map<string, number> {
  useVersion();
  return useMemo(() => {
    const rows = getRawDB().getAllSync<{ id: string; n: number }>(
      'SELECT subcategory_id AS id, COUNT(*) AS n FROM transactions WHERE subcategory_id IS NOT NULL GROUP BY subcategory_id',
    );
    return new Map(rows.map((r) => [r.id, r.n]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}

/** The category's subcategory with this name, ignoring case and outer spaces. */
export function findSubcategoryByName(categoryId: string, name: string, exceptId?: string): Subcategory | undefined {
  const key = name.trim().toLocaleLowerCase();
  return getDB().select().from(subcategories).where(eq(subcategories.categoryId, categoryId)).all()
    .find((s) => s.id !== exceptId && s.name.trim().toLocaleLowerCase() === key);
}

export function createSubcategory(categoryId: string, name: string): Subcategory {
  const row: Subcategory = { id: newId(), categoryId, name: name.trim(), createdAt: Date.now() };
  getDB().insert(subcategories).values(row).run();
  bump();
  return row;
}

export function renameSubcategory(id: string, name: string): void {
  getDB().update(subcategories).set({ name: name.trim() }).where(eq(subcategories.id, id)).run();
  bump();
}

/** Its entries stay in the category (trigger sub_deleted). */
export function deleteSubcategory(id: string): void {
  getDB().delete(subcategories).where(eq(subcategories.id, id)).run();
  bump();
}

// ---- Tags ----

export function useTags(): Tag[] {
  useVersion();
  const db = getDB();
  return useMemo(() => {
    return db.select().from(tags).all().sort((a, b) => a.name.localeCompare(b.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}

/** How many entries carry each tag. */
export function useTagCounts(): Map<string, number> {
  useVersion();
  return useMemo(() => {
    const rows = getRawDB().getAllSync<{ tag_id: string; n: number }>(
      'SELECT tag_id, COUNT(*) AS n FROM transaction_tags GROUP BY tag_id',
    );
    return new Map(rows.map((r) => [r.tag_id, r.n]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}

/** Tags per entry, for list rows. One query for the whole list; the arrays
 *  keep their identity until something changes, so memoized rows hold. */
export function useTagsByTransaction(): Map<string, Tag[]> {
  const all = useTags();
  return useMemo(() => {
    const byId = new Map(all.map((g) => [g.id, g]));
    const out = new Map<string, Tag[]>();
    if (byId.size === 0) return out;
    const rows = getRawDB().getAllSync<{ transaction_id: string; tag_id: string }>(
      'SELECT transaction_id, tag_id FROM transaction_tags',
    );
    for (const r of rows) {
      const g = byId.get(r.tag_id);
      if (!g) continue;
      const list = out.get(r.transaction_id);
      if (list) list.push(g);
      else out.set(r.transaction_id, [g]);
    }
    return out;
  }, [all]);
}

export function getTransactionTagIds(txId: string): string[] {
  return getRawDB()
    .getAllSync<{ tag_id: string }>('SELECT tag_id FROM transaction_tags WHERE transaction_id = ?', [txId])
    .map((r) => r.tag_id);
}

/** Replaces an entry's tags. No bump: callers do that. */
function writeTagLinks(txId: string, tagIds: string[]): void {
  const raw = getRawDB();
  raw.runSync('DELETE FROM transaction_tags WHERE transaction_id = ?', [txId]);
  for (const id of tagIds) {
    raw.runSync('INSERT OR IGNORE INTO transaction_tags (transaction_id, tag_id) VALUES (?, ?)', [txId, id]);
  }
}

export function setTransactionTags(txId: string, tagIds: string[]): void {
  getRawDB().withTransactionSync(() => writeTagLinks(txId, tagIds));
  bump();
}

/** The tag with this name, ignoring case and outer spaces. */
export function findTagByName(name: string, exceptId?: string): Tag | undefined {
  const key = name.trim().toLocaleLowerCase();
  return getDB().select().from(tags).all().find((g) => g.id !== exceptId && g.name.trim().toLocaleLowerCase() === key);
}

export function countTags(): number {
  return getDB().select().from(tags).all().length;
}

export function createTag(name: string, color: string): Tag {
  const row: Tag = { id: newId(), name: name.trim(), color, createdAt: Date.now() };
  getDB().insert(tags).values(row).run();
  bump();
  return row;
}

export function updateTag(id: string, patch: { name?: string; color?: string }): void {
  getDB().update(tags).set(patch).where(eq(tags.id, id)).run();
  bump();
}

/** Entries stay; they only lose the tag (trigger tt_tag_deleted). */
export function deleteTag(id: string): void {
  getDB().delete(tags).where(eq(tags.id, id)).run();
  bump();
}

/** Every entry tagged `fromId` becomes tagged `intoId`; `fromId` is removed. */
export function mergeTag(fromId: string, intoId: string): void {
  if (fromId === intoId) return;
  const raw = getRawDB();
  raw.withTransactionSync(() => {
    raw.runSync(
      'INSERT OR IGNORE INTO transaction_tags (transaction_id, tag_id) SELECT transaction_id, ? FROM transaction_tags WHERE tag_id = ?',
      [intoId, fromId],
    );
    raw.runSync('DELETE FROM tags WHERE id = ?', [fromId]);
  });
  bump();
}

export function setTransactionEvent(txId: string, eventId: string | null): void {
  getRawDB().runSync('UPDATE transactions SET event_id = ? WHERE id = ?', [eventId, txId]);
  bump();
}

export function attachTransactionsToEvent(txIds: string[], eventId: string): void {
  if (txIds.length === 0) return;
  const raw = getRawDB();
  const stmt = raw.prepareSync('UPDATE transactions SET event_id = ? WHERE id = ?');
  try {
    for (const id of txIds) stmt.executeSync([eventId, id]);
  } finally {
    stmt.finalizeSync();
  }
  bump();
}

export function eventCoversDate(e: Pick<SpendEvent, 'startDate' | 'endDate'>, ms: number): boolean {
  return ms >= e.startDate && ms <= e.endDate;
}

export type EventStatus = 'active' | 'upcoming' | 'past';
export function eventStatus(e: Pick<SpendEvent, 'startDate' | 'endDate'>, now: number = Date.now()): EventStatus {
  if (now < e.startDate) return 'upcoming';
  if (now > e.endDate) return 'past';
  return 'active';
}

/** Whole calendar days in the range (inclusive), min 1. */
export function eventDayCount(e: Pick<SpendEvent, 'startDate' | 'endDate'>): number {
  return Math.max(1, Math.round((e.endDate + 1 - e.startDate) / 86_400_000));
}

export interface EventTotals {
  /** Expense total in the main currency (amount_main at the row's day rate). */
  spent: number;
  income: number;
  count: number;
  byCategory: CategoryTotal[];
}

export function useEventTotals(eventId: string | null | undefined): EventTotals {
  useVersion();
  const raw = getRawDB();
  return useMemo(() => {
    const empty: EventTotals = { spent: 0, income: 0, count: 0, byCategory: [] };
    if (!eventId) return empty;
    const rows = raw.getAllSync<{ type: string; category: string | null; total: number; n: number }>(
      `SELECT type, category, SUM(COALESCE(amount_main, amount)) AS total, COUNT(*) AS n
         FROM transactions
        WHERE event_id = ? AND type != 'transfer'
        GROUP BY type, category`,
      [eventId],
    );
    const out: EventTotals = { ...empty, byCategory: [] };
    for (const r of rows) {
      out.count += r.n;
      if (r.type === 'income') out.income += r.total;
      else {
        out.spent += r.total;
        if (r.category) out.byCategory.push({ category: r.category, total: r.total });
      }
    }
    out.byCategory.sort((a, b) => b.total - a.total);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, eventId]);
}

/** Expense total per category (main currency) over the last `days` days —
 *  orders the Split screen so the regulars come first. */
export function useCategorySpendSince(days: number): Map<string, number> {
  useVersion();
  const raw = getRawDB();
  return useMemo(() => {
    const since = Date.now() - days * 86_400_000;
    const rows = raw.getAllSync<{ category: string; total: number }>(
      `SELECT category, SUM(COALESCE(amount_main, amount)) AS total
         FROM transactions
        WHERE type = 'expense' AND category IS NOT NULL AND date >= ? AND date <= ?
        GROUP BY category`,
      [since, Date.now()],
    );
    return new Map(rows.map((r) => [r.category, r.total]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, days]);
}

/** Expense total per event (main currency) for list screens. */
export function useEventSpentMap(): Map<string, number> {
  useVersion();
  const raw = getRawDB();
  return useMemo(() => {
    const rows = raw.getAllSync<{ event_id: string; total: number }>(
      `SELECT event_id, SUM(COALESCE(amount_main, amount)) AS total
         FROM transactions WHERE event_id IS NOT NULL AND type = 'expense' GROUP BY event_id`,
    );
    return new Map(rows.map((r) => [r.event_id, r.total]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}

/** Expenses inside the event's dates that aren't tagged with any event
 *  and aren't recurring bills — candidates for "add past expenses". */
export function useEventCandidates(e: Pick<SpendEvent, 'startDate' | 'endDate'> | null | undefined): Transaction[] {
  useVersion();
  const db = getDB();
  return useMemo(() => {
    if (!e) return [];
    return db
      .select()
      .from(transactions)
      .where(and(
        eq(transactions.type, 'expense'),
        isNull(transactions.eventId),
        isNull(transactions.recurringId),
        gte(transactions.date, e.startDate),
        lte(transactions.date, e.endDate),
      ))
      .orderBy(desc(transactions.date))
      .limit(500)
      .all();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, e?.startDate, e?.endDate]);
}

// ---- Debts (Phase 10o) ----

export function upsertDebt(d: NewDebt): void {
  const db = getDB();
  const existing = db.select().from(debts).where(eq(debts.id, d.id)).get();
  if (existing) db.update(debts).set(d).where(eq(debts.id, d.id)).run();
  else db.insert(debts).values(d).run();
  bump();
}

export function deleteDebt(id: string): void {
  getDB().delete(debts).where(eq(debts.id, id)).run();
  bump();
}

// ---- Recurring ----

export function upsertRecurring(r: typeof recurring.$inferInsert): void {
  const db = getDB();
  const existing = db.select().from(recurring).where(eq(recurring.id, r.id)).get();
  if (existing) db.update(recurring).set(r).where(eq(recurring.id, r.id)).run();
  else db.insert(recurring).values(r).run();
  bump();
  void resyncReminders();
}

export function deleteRecurring(id: string): void {
  getDB().delete(recurring).where(eq(recurring.id, id)).run();
  bump();
  void resyncReminders();
}

/** Phase 10t — re-emit the device's scheduled bill reminders to match the
 *  current `recurring` table. Fire-and-forget; lazy-required so test
 *  environments without expo-notifications don't blow up. */
async function resyncReminders(): Promise<void> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@/utils/notifications') as typeof import('@/utils/notifications');
    const rows = getDB().select().from(recurring).all();
    await mod.rescheduleAllReminders(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        amount: r.amount,
        dayOfMonth: r.dayOfMonth,
        type: r.type,
      })),
    );
  } catch {
    /* swallow — notifications optional */
  }
}

/** Public hook for the boot path and the Notifications settings row. */
export function syncBillReminders(): Promise<void> {
  return resyncReminders();
}

export function markRecurringPaid(rec: Recurring, date: Date = new Date()): void {
  const key = monthKey(date);
  const txn = addTransaction({
    type: rec.type,
    amount: rec.amount,
    category: rec.category,
    accountId: rec.accountId,
    note: rec.name,
    recurringId: rec.id,
    date: date.getTime(),
  });
  const db = getDB();
  db.insert(paidItems)
    .values({
      id: `${rec.id}_${key}`,
      recurringId: rec.id,
      monthKey: key,
      transactionId: txn.id,
      paidAt: Date.now(),
    })
    .run();
  bump();
}

export function unmarkRecurringPaid(recId: string, key: string): void {
  const db = getDB();
  const item = db
    .select()
    .from(paidItems)
    .where(and(eq(paidItems.recurringId, recId), eq(paidItems.monthKey, key)))
    .get();
  if (!item) return;
  // Skipped rows have a sentinel txn id with no real transaction behind
  // them — just drop the paid_items row, nothing to refund.
  if (item.transactionId !== '__skip__') deleteTransaction(item.transactionId);
  db.delete(paidItems).where(eq(paidItems.id, item.id)).run();
  bump();
}

/** Phase 10v: link an already-created transaction to a recurring item
 *  for the given month (no new tx, just the paid_items row). Used when
 *  the user opens Smart Add prefilled from a recurring row, edits, and
 *  submits — the checkbox then becomes "paid" because a real txn now
 *  exists. */
/** Skip a recurring's payment for one month — inserts a paid_items row
 *  with a sentinel transactionId. Treated as paid for visibility (the
 *  unpaid-this-month set ignores it) without creating a real expense. */
export function skipRecurringForMonth(recId: string, key: string = monthKey()): void {
  const db = getDB();
  db.insert(paidItems)
    .values({
      id: `${recId}_${key}`,
      recurringId: recId,
      monthKey: key,
      transactionId: '__skip__',
      paidAt: Date.now(),
    })
    .onConflictDoNothing()
    .run();
  bump();
}

export function linkRecurringPaid(recId: string, transactionId: string, date: Date = new Date()): void {
  const key = monthKey(date);
  const db = getDB();
  db.insert(paidItems)
    .values({
      id: `${recId}_${key}`,
      recurringId: recId,
      monthKey: key,
      transactionId,
      paidAt: Date.now(),
    })
    .onConflictDoNothing()
    .run();
  bump();
}
