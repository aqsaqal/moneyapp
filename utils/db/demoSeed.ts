// Demo profile seed — 24 months of activity across multiple accounts,
// recurring bills, budgets, goals, and debts. Used to populate a
// "Demo" profile so a freshly-installed app feels lived-in and the
// charts/insights have something to draw.
//
// Two entry points:
//   - ensureDemoProfile()   — idempotent; called on fresh install to
//                              create the Demo profile alongside the
//                              user's blank profile. No-op if Demo
//                              already exists.
//   - rebuildDemoProfile()  — destructive rebuild used by the Settings
//                              button when the user wants fresh data.
//                              Drops the existing Demo profile (if any)
//                              and recreates it.
//
// Both wipe/insert *only* the Demo profile's DB — the user's data is
// never touched.

import { kv } from '@/utils/kv';
import { getLocale, t } from '@/utils/i18n';
import { DEMO_TEXT } from './demoText';
import {
  listProfiles,
  createProfile,
  deleteProfile,
  switchActiveProfile,
  getActiveProfileId,
} from '@/utils/profiles';
import { getDB, getRawDB } from './client';
import { accounts, recurring, transactions, goals, debts, paidItems, events, subcategories } from './schema';
import { refreshTodaySnapshot, backfillNetWorthHistory } from '@/utils/netWorthSnapshot';

const DEMO_NAME = 'Demo';

interface SeedResult {
  profileId: string;
  created: boolean; // false when already existed and rebuild==false
}

export function findDemoProfile(): { id: string } | null {
  const p = listProfiles().find((x) => x.name.toLowerCase() === DEMO_NAME.toLowerCase());
  return p ? { id: p.id } : null;
}

/** Idempotent + silent — boot path. Creates the Demo profile if it
 *  doesn't exist yet, leaves the user on whatever profile they were
 *  on before. */
export function ensureDemoProfile(): SeedResult {
  const existing = findDemoProfile();
  if (existing) return { profileId: existing.id, created: false };
  return doSeed({ restoreOriginal: true });
}

/** User-invoked — drops any existing Demo profile, recreates it, and
 *  lands the user inside the new Demo profile so they can explore it. */
export function rebuildDemoProfile(): SeedResult {
  const existing = findDemoProfile();
  if (existing) {
    if (getActiveProfileId() === existing.id) {
      const others = listProfiles().filter((p) => p.id !== existing.id);
      if (others[0]) switchActiveProfile(others[0].id);
    }
    deleteProfile(existing.id);
  }
  return doSeed({ restoreOriginal: false });
}

/** Put the user inside the Demo profile, in the language the app is in
 *  now: rebuilt when it is missing or was seeded in another language. */
export function enterDemoProfile(): void {
  const existing = findDemoProfile();
  if (!existing || kv.get('demoLocale') !== getLocale()) {
    rebuildDemoProfile();
    return;
  }
  switchActiveProfile(existing.id);
}

/** Back from the Demo profile to the user's own (first non-demo) profile. */
export function leaveDemoProfile(): void {
  const demo = findDemoProfile();
  const own = listProfiles().find((p) => p.id !== demo?.id);
  if (own) switchActiveProfile(own.id);
}

function doSeed({ restoreOriginal }: { restoreOriginal: boolean }): SeedResult {
  const original = getActiveProfileId();
  const profile = createProfile({ name: DEMO_NAME, color: '#A78BFA', icon: 'flask-outline' });
  switchActiveProfile(profile.id);
  try {
    // The sample amounts are written in dollars. Pin the Demo profile's
    // own currency so a main currency chosen in onboarding (tenge, yen)
    // is not applied to them through the inherited setting.
    kv.set('currency', 'USD');
    seedAll();
    kv.set('demoLocale', getLocale());
  } finally {
    if (restoreOriginal && original && original !== profile.id) {
      switchActiveProfile(original);
    }
  }
  return { profileId: profile.id, created: true };
}

// ---- Seed body ----------------------------------------------------------

function seedAll(): void {
  seedAccounts();
  seedRecurring();
  seedGoalsAndDebts();
  seedBudgets();
  seedSubcategories();
  seedTransactions();
  seedEvents();
  // The profile-switch boot listener ran backfill before transactions
  // existed, so net_worth_snapshots is empty for this profile. Clear
  // the per-profile "done" gate and force a backfill now that all
  // accounts + 24 months of transactions are in place.
  try {
    const pid = getActiveProfileId();
    const csv = kv.get('netWorthBackfillDoneV2') ?? '';
    const set = new Set(csv.split(',').filter(Boolean));
    set.delete(pid);
    kv.set('netWorthBackfillDoneV2', Array.from(set).join(','));
    refreshTodaySnapshot();
    backfillNetWorthHistory();
  } catch { /* best-effort */ }
}

/** Events / trips: a running trip with tagged spending (store screenshots
 *  show the Home card + event screen) and a finished holiday. */
function seedEvents(): void {
  const db = getDB();
  const now = new Date();
  const day = 86_400_000;
  const sod = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const eod = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
  const tripStart = new Date(now.getTime() - 2 * day);
  const tripEnd = new Date(now.getTime() + 4 * day);
  const holStart = new Date(now.getTime() - 150 * day);
  const holEnd = new Date(now.getTime() - 144 * day);
  db.insert(events).values([
    { id: 'demo-ev-trip', name: L('Miami trip'), icon: 'beach', color: '#F59E0B', startDate: sod(tripStart), endDate: eod(tripEnd), budget: 1200, budgetCurrency: 'USD', archived: 0, createdAt: Date.now() },
    { id: 'demo-ev-hol', name: L('Vacation'), icon: 'airplane', color: '#6366F1', startDate: sod(holStart), endDate: eod(holEnd), budget: 1500, budgetCurrency: 'USD', archived: 0, createdAt: Date.now() },
  ]).run();
  const at = (daysAgo: number, hour: number) => {
    const d = new Date(now.getTime() - daysAgo * day);
    return notLater(new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, 0).getTime());
  };
  const rows: (typeof transactions.$inferInsert)[] = [
    { id: 'demo-ev-t1', type: 'expense', amount: 386, category: 'travel', accountId: 'demo-cc', note: L('Flights'), date: at(12, 11), createdAt: Date.now(), eventId: 'demo-ev-trip' },
    { id: 'demo-ev-t2', type: 'expense', amount: 289, category: 'travel', accountId: 'demo-cc', note: L('Hotel, 2 nights'), date: at(2, 15), createdAt: Date.now(), eventId: 'demo-ev-trip' },
    { id: 'demo-ev-t3', type: 'expense', amount: 42.8, category: 'transport', accountId: 'demo-cc', note: L('Taxi from airport'), date: at(2, 13), createdAt: Date.now(), eventId: 'demo-ev-trip' },
    { id: 'demo-ev-t4', type: 'expense', amount: 68.5, category: 'food', accountId: 'demo-cc', note: L('Dinner at Joe\'s'), date: at(1, 20), createdAt: Date.now(), eventId: 'demo-ev-trip' },
    { id: 'demo-ev-t5', type: 'expense', amount: 24.9, category: 'food', accountId: 'demo-cash', note: L('Beach lunch'), date: at(1, 13), createdAt: Date.now(), eventId: 'demo-ev-trip' },
    { id: 'demo-ev-t6', type: 'expense', amount: 55, category: 'shopping', accountId: 'demo-cc', note: L('Sunscreen & hats'), date: at(0, 10), createdAt: Date.now(), eventId: 'demo-ev-trip' },
    { id: 'demo-ev-h1', type: 'expense', amount: 420, category: 'travel', accountId: 'demo-cc', note: L('Flights'), date: at(165, 10), createdAt: Date.now(), eventId: 'demo-ev-hol' },
    { id: 'demo-ev-h2', type: 'expense', amount: 340, category: 'travel', accountId: 'demo-cc', note: L('Hotel, 2 nights'), date: at(149, 15), createdAt: Date.now(), eventId: 'demo-ev-hol' },
    { id: 'demo-ev-h3', type: 'expense', amount: 38.6, category: 'food', accountId: 'demo-cash', note: L('Beach lunch'), date: at(148, 13), createdAt: Date.now(), eventId: 'demo-ev-hol' },
  ];
  db.insert(transactions).values(rows).run();
}

/** Nothing in the sample data may lie ahead of now: an entry stamped 10:00
 *  and seeded at 8:00 is missing on Home but counted in Activity. */
function notLater(ts: number): number {
  return Math.min(ts, Date.now() - 60_000);
}

function seedAccounts(): void {
  const db = getDB();
  db.insert(accounts).values([
    { id: 'demo-checking', name: L('Main Checking'), type: 'bank',    balance: 4820.45, icon: 'Banknote',   color: '#818CF8', sortOrder: 1, currency: 'USD', includeInTotal: 1 },
    { id: 'demo-savings',  name: L('Savings'),       type: 'savings', balance: 18500.0, icon: 'PiggyBank',  color: '#FFBE44', sortOrder: 2, currency: 'USD', includeInTotal: 1 },
    { id: 'demo-cc',       name: L('Credit Card'),   type: 'credit',  balance: -642.30, creditLimit: 5000, icon: 'CreditCard', color: '#FF6B8A', sortOrder: 3, currency: 'USD', includeInTotal: 1 },
    { id: 'demo-cash',     name: L('Cash'),          type: 'cash',    balance: 180.0,   icon: 'Wallet',     color: '#00E09E', sortOrder: 4, currency: 'USD', includeInTotal: 1 },
    { id: 'demo-carloan',  name: L('Car Loan'),      type: 'debt',    balance: -8240.0, icon: 'Car',        color: '#EAB308', sortOrder: 6, currency: 'USD', includeInTotal: 1 },
  ]).run();
}

function seedRecurring(): void {
  const db = getDB();
  // Categories restricted to the seeded set (constants/categories.ts).
  // 'utilities', 'internet', 'phone', 'insurance', 'loan_payment',
  // 'fitness' don't exist anymore — they all fold into 'bills', the
  // catch-all for fixed-utility expenses ('rent' stays for shelter).
  db.insert(recurring).values([
    { id: 'demo-r-rent',    name: t('cat.rent'),           amount: 1650,  type: 'expense', category: 'rent',     accountId: 'demo-checking', dayOfMonth: 1,  icon: 'Home',       color: '#FB923C' },
    { id: 'demo-r-elec',    name: L('Electric'),         amount: 92.5,  type: 'expense', category: 'bills',    accountId: 'demo-checking', dayOfMonth: 5,  icon: 'Zap',        color: '#EAB308' },
    { id: 'demo-r-water',   name: L('Water'),            amount: 38,    type: 'expense', category: 'bills',    accountId: 'demo-checking', dayOfMonth: 6,  icon: 'Droplet',    color: '#38BDF8' },
    { id: 'demo-r-int',     name: L('Internet'),         amount: 65,    type: 'expense', category: 'bills',    accountId: 'demo-checking', dayOfMonth: 7,  icon: 'Wifi',       color: '#38BDF8' },
    { id: 'demo-r-phone',   name: L('Phone Plan'),       amount: 42,    type: 'expense', category: 'bills',    accountId: 'demo-checking', dayOfMonth: 12, icon: 'Smartphone', color: '#A78BFA' },
    { id: 'demo-r-netflix', name: 'Netflix',          amount: 15.49, type: 'expense', category: 'subs',     accountId: 'demo-cc',       dayOfMonth: 10, icon: 'Star',       color: '#E50914' },
    { id: 'demo-r-spotify', name: 'Spotify',          amount: 11.99, type: 'expense', category: 'subs',     accountId: 'demo-cc',       dayOfMonth: 14, icon: 'Star',       color: '#1DB954' },
    { id: 'demo-r-gym',     name: L('Gym'),              amount: 39.99, type: 'expense', category: 'health',   accountId: 'demo-checking', dayOfMonth: 18, icon: 'Activity',   color: '#4ADE80' },
    { id: 'demo-r-ins',     name: L('Auto Insurance'),   amount: 125,   type: 'expense', category: 'bills',    accountId: 'demo-checking', dayOfMonth: 25, icon: 'Shield',     color: '#A3A3A3' },
    { id: 'demo-r-carloan', name: L('Car Loan Payment'), amount: 320,   type: 'expense', category: 'bills',    accountId: 'demo-checking', dayOfMonth: 20, icon: 'Car',        color: '#EAB308' },
    { id: 'demo-r-salary',  name: L('Salary'),           amount: 4500,  type: 'income',  category: 'salary',   accountId: 'demo-checking', dayOfMonth: 1,  icon: 'Briefcase',  color: '#00E09E' },
    { id: 'demo-r-side',    name: L('Freelance'),        amount: 700,   type: 'income',  category: 'freelance',accountId: 'demo-checking', dayOfMonth: 15, icon: 'TrendingUp', color: '#818CF8' },
  ]).run();
}

function seedGoalsAndDebts(): void {
  const db = getDB();
  const now = Date.now();
  const DAY = 86_400_000;
  db.insert(goals).values([
    { id: 'demo-g-emergency', name: L('Emergency Fund'),  targetAmount: 10000, targetDate: now + 180 * DAY, accountId: 'demo-savings', icon: 'shield-outline',   color: '#10B981', createdAt: now - 540 * DAY },
    { id: 'demo-g-vacation',  name: L('Vacation'),         targetAmount: 3000,  targetDate: now + 120 * DAY, accountId: 'demo-savings', icon: 'beach',            color: '#F97316', createdAt: now - 200 * DAY },
    { id: 'demo-g-downpay',   name: L('House Down Payment'), targetAmount: 50000, targetDate: now + 720 * DAY, accountId: 'demo-savings', icon: 'home-outline',   color: '#A78BFA', createdAt: now - 90 * DAY },
  ]).run();
  db.insert(debts).values([
    { id: 'demo-d-cc',   name: L('Credit Card'), balance: 642.30, apr: 22.99, minPayment: 35, accountId: 'demo-cc',      currency: 'USD', icon: 'credit-card-outline', color: '#FF6B8A', createdAt: now - 600 * DAY },
    { id: 'demo-d-car',  name: L('Car Loan'),    balance: 8240,   apr: 6.5,   minPayment: 320, accountId: 'demo-carloan', currency: 'USD', icon: 'car-outline',         color: '#EAB308', createdAt: now - 400 * DAY },
  ]).run();
}

function seedBudgets(): void {
  // Custom categories table owns the monthly_budget column (Phase 10w).
  // Insert stub rows for the categories we want budgeted; if a row
  // already exists for the category id we update the budget column.
  const raw = getRawDB();
  const rows: { catId: string; name: string; icon: string; color: string; limit: number }[] = [
    { catId: 'food',          name: 'Food',          icon: 'food',                  color: '#FF6B8A', limit: 750 },
    { catId: 'transport',     name: 'Transport',     icon: 'car',                   color: '#818CF8', limit: 350 },
    { catId: 'shopping',      name: 'Shopping',      icon: 'cart-outline',          color: '#FFBE44', limit: 400 },
    { catId: 'entertainment', name: 'Fun',           icon: 'star',                  color: '#FB7185', limit: 160 },
    { catId: 'health',        name: 'Health',        icon: 'heart-outline',         color: '#34D399', limit: 150 },
    { catId: 'bills',         name: 'Bills',         icon: 'flash',                 color: '#F97316', limit: 750 },
  ];
  for (const r of rows) {
    raw.runSync(
      `INSERT OR IGNORE INTO custom_categories
         (id, name, icon, color, type, created_at, monthly_budget, budget_currency, sort_order, is_pinned, archived, rollover_enabled)
       VALUES (?, ?, ?, ?, 'expense', ?, ?, 'USD', 0, 0, 0, 0)`,
      [r.catId, t(`cat.${r.catId}`), r.icon, r.color, Date.now(), r.limit],
    );
    raw.runSync(
      `UPDATE custom_categories
         SET monthly_budget = ?, budget_currency = 'USD'
       WHERE id = ?`,
      [r.limit, r.catId],
    );
  }
}

const SUBS: { id: string; name: string; notes: string[] }[] = [
  { id: 'demo-s-groceries', name: 'Groceries', notes: ['Groceries'] },
  { id: 'demo-s-dinner', name: 'Dinner out', notes: ['Lunch', 'Dinner out', 'Takeout', 'Brunch'] },
  { id: 'demo-s-coffee', name: 'Coffee', notes: ['Coffee'] },
];

function seedSubcategories(): void {
  getDB().insert(subcategories).values(
    SUBS.map((s) => ({ id: s.id, categoryId: 'food', name: L(s.name), createdAt: Date.now() })),
  ).run();
}

/** Sample-data labels in the app's language, so the Demo profile (and the
 *  store screenshots taken from it) is not half English. Falls back to the
 *  English label for languages without a table. */
function L(s: string): string {
  return DEMO_TEXT[getLocale()]?.[s] ?? s;
}

// ---- Transaction generator ---------------------------------------------

interface TxnTemplate {
  category: string;
  accountId: string;
  amount: () => number;
  note?: string;
  /** Per-month frequency: 0..N. */
  perMonth: number;
}

const NOTES_FOOD = ['Groceries', 'Lunch', 'Dinner out', 'Takeout', 'Brunch'];
const NOTES_COFFEE = ['Coffee', 'Latte', 'Espresso', 'Cappuccino'];
// Store captures (dev builds only) must not show other companies' names.
const BRANDS = ['Uber', 'Amazon', 'Target', 'Walmart', 'Best Buy', 'Apple', 'Steam', 'Apple TV+'];
const noBrands = (notes: string[]) => () => {
  if (!(__DEV__ && kv.get('shotClean' as never))) return notes;
  const own = notes.filter((n) => !BRANDS.includes(n));
  return own.length > 0 ? own : [''];
};
const NOTES_TRANSPORT = noBrands(['Gas', 'Uber', 'Bus pass', 'Parking', 'Toll']);
const NOTES_SHOPPING = noBrands(['Amazon', 'Target', 'Walmart', 'Best Buy', 'Apple']);
const NOTES_ENT = noBrands(['Movies', 'Concert', 'Steam', 'Apple TV+', 'Books']);
const NOTES_HEALTH = ['Pharmacy', 'Dental', 'Vitamins', 'Co-pay'];

function pick<T>(arr: T[]): T { return arr[Math.floor(Math.random() * arr.length)]; }
function rand(min: number, max: number): number { return Math.round((Math.random() * (max - min) + min) * 100) / 100; }

const RECURRING_ID: Record<string, string> = {
  rent: 'demo-r-rent', elec: 'demo-r-elec', water: 'demo-r-water', int: 'demo-r-int',
  phone: 'demo-r-phone', netflix: 'demo-r-netflix', spotify: 'demo-r-spotify',
  gym: 'demo-r-gym', ins: 'demo-r-ins', carloan: 'demo-r-carloan',
};

function seedTransactions(): void {
  const db = getDB();
  const now = new Date();
  const MONTHS_BACK = 24;
  const toInsert: (typeof transactions.$inferInsert)[] = [];
  const paid: { recurringId: string; monthStart: Date; transactionId: string }[] = [];

  // Categories restricted to the seeded set. 'coffee' folds back into
  // 'food' (lots of small daily food taps), and 'fuel' folds into
  // 'transport' (cash-paid gas / parking / fares).
  const templates: TxnTemplate[] = [
    { category: 'food',          accountId: 'demo-checking', amount: () => rand(45, 95),  perMonth: 4, note: 'Groceries' },
    { category: 'food',          accountId: 'demo-cc',       amount: () => rand(9, 28),   perMonth: 8 },
    { category: 'food',          accountId: 'demo-cc',       amount: () => rand(3.5, 7),  perMonth: 18, note: 'Coffee' },
    { category: 'transport',     accountId: 'demo-checking', amount: () => rand(28, 55),  perMonth: 4, note: 'Gas' },
    { category: 'transport',     accountId: 'demo-cc',       amount: () => rand(8, 22),   perMonth: 4 },
    { category: 'transport',     accountId: 'demo-cash',     amount: () => rand(5, 18),   perMonth: 6 },
    { category: 'shopping',      accountId: 'demo-cc',       amount: () => rand(18, 110), perMonth: 3 },
    { category: 'entertainment', accountId: 'demo-cc',       amount: () => rand(12, 50),  perMonth: 2 },
    { category: 'health',        accountId: 'demo-checking', amount: () => rand(15, 50),  perMonth: 1 },
  ];

  for (let m = MONTHS_BACK; m >= 0; m--) {
    const monthStart = new Date(now.getFullYear(), now.getMonth() - m, 1);
    const daysInMonth = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
    // For the current month, only emit up to today so future-dated
    // tx don't pollute "today's spend" totals.
    const cap = m === 0 ? now.getDate() : daysInMonth;

    for (const tpl of templates) {
      const n = Math.max(0, Math.round(tpl.perMonth * (cap / daysInMonth) + (Math.random() - 0.5) * 2));
      for (let i = 0; i < n; i++) {
        const day = 1 + Math.floor(Math.random() * cap);
        const d = new Date(monthStart.getFullYear(), monthStart.getMonth(), day,
          8 + Math.floor(Math.random() * 12), Math.floor(Math.random() * 60));
        const noteSrc =
          tpl.category === 'food' ? NOTES_FOOD
          : tpl.category === 'coffee' ? NOTES_COFFEE
          : tpl.category === 'transport' ? NOTES_TRANSPORT()
          : tpl.category === 'shopping' ? NOTES_SHOPPING()
          : tpl.category === 'entertainment' ? NOTES_ENT()
          : tpl.category === 'health' ? NOTES_HEALTH
          : ['Misc'];
        const note = tpl.note ?? pick(noteSrc);
        toInsert.push({
          id: `demo-tx-${m}-${tpl.category}-${i}-${Math.random().toString(36).slice(2, 7)}`,
          type: 'expense',
          amount: tpl.amount(),
          category: tpl.category,
          accountId: tpl.accountId,
          date: notLater(d.getTime()),
          createdAt: Date.now(),
          note: L(note),
          subcategoryId: tpl.category === 'food' ? SUBS.find((x) => x.notes.includes(note))?.id ?? null : null,
        });
      }
    }

    // Recurring expenses (rent, utilities, subs, etc) as real, paid
    // transactions. In the current month only those due before today:
    // the rest stay open, so there is something to tick off on Plan and
    // a new user does not meet a list of overdue bills.
    {
      const recItems: { id: string; cat: string; acct: string; amt: number; day: number; note: string }[] = [
        { id: 'rent',     cat: 'rent',   acct: 'demo-checking', amt: 1650,  day: 1,  note: t('cat.rent') },
        { id: 'elec',     cat: 'bills',  acct: 'demo-checking', amt: 92.5,  day: 5,  note: L('Electric') },
        { id: 'water',    cat: 'bills',  acct: 'demo-checking', amt: 38,    day: 6,  note: L('Water') },
        { id: 'int',      cat: 'bills',  acct: 'demo-checking', amt: 65,    day: 7,  note: L('Internet') },
        { id: 'phone',    cat: 'bills',  acct: 'demo-checking', amt: 42,    day: 12, note: L('Phone Plan') },
        { id: 'netflix',  cat: 'subs',   acct: 'demo-cc',       amt: 15.49, day: 10, note: 'Netflix' },
        { id: 'spotify',  cat: 'subs',   acct: 'demo-cc',       amt: 11.99, day: 14, note: 'Spotify' },
        { id: 'gym',      cat: 'health', acct: 'demo-checking', amt: 39.99, day: 18, note: L('Gym') },
        { id: 'ins',      cat: 'bills',  acct: 'demo-checking', amt: 125,   day: 25, note: L('Auto Insurance') },
        { id: 'carloan',  cat: 'bills',  acct: 'demo-checking', amt: 320,   day: 20, note: L('Car Loan Payment') },
      ];
      for (const r of recItems) {
        const day = Math.min(r.day, daysInMonth);
        if (m === 0 && day >= now.getDate()) continue;
        const d = new Date(monthStart.getFullYear(), monthStart.getMonth(), day, 9, 0);
        toInsert.push({
          id: `demo-rectx-${m}-${r.id}`,
          type: 'expense',
          amount: r.amt,
          category: r.cat,
          accountId: r.acct,
          date: d.getTime(),
          createdAt: Date.now(),
          note: r.note,
          recurringId: RECURRING_ID[r.id],
        });
        paid.push({ recurringId: RECURRING_ID[r.id], monthStart, transactionId: `demo-rectx-${m}-${r.id}` });
      }

      // "Undetected" subscriptions — same note + same amount each month
      // but NOT in the recurring table, so useSubscriptionAudit picks
      // them up as detected candidates on Plan. Only emit in the last
      // 5 months so we have ≥3 months of stable data without
      // dominating the early history.
      if (m > 0 && m <= 5) {
        const ghosts: { id: string; acct: string; amt: number; day: number; note: string }[] = [
          { id: 'adobe',   acct: 'demo-cc', amt: 54.99, day: 4,  note: 'Adobe Creative' },
          { id: 'disney',  acct: 'demo-cc', amt: 7.99,  day: 8,  note: 'Disney Plus' },
          { id: 'chatgpt', acct: 'demo-cc', amt: 20.00, day: 22, note: 'ChatGPT Plus' },
        ];
        for (const g of ghosts) {
          const day = Math.min(g.day, daysInMonth);
          const d = new Date(monthStart.getFullYear(), monthStart.getMonth(), day, 9, 0);
          toInsert.push({
            id: `demo-ghost-${m}-${g.id}`,
            type: 'expense',
            amount: g.amt,
            category: 'subs',
            accountId: g.acct,
            date: d.getTime(),
            createdAt: Date.now(),
            note: g.note,
          });
        }
      }
    }

    // Income — salary on the 1st, freelance on the 15th.
    if (m > 0 || now.getDate() >= 1) {
      const salaryDay = new Date(monthStart.getFullYear(), monthStart.getMonth(), 1, 9, 0);
      toInsert.push({
        id: `demo-inc-salary-${m}`,
        type: 'income',
        amount: 4500,
        category: 'salary',
        accountId: 'demo-checking',
        date: notLater(salaryDay.getTime()),
        recurringId: 'demo-r-salary',
        createdAt: Date.now(),
        note: L('Salary'),
      });
      paid.push({ recurringId: 'demo-r-salary', monthStart, transactionId: `demo-inc-salary-${m}` });
    }
    if (m > 0 || now.getDate() >= 15) {
      const sideDay = new Date(monthStart.getFullYear(), monthStart.getMonth(), Math.min(15, cap), 13, 0);
      if (sideDay.getTime() <= now.getTime()) {
        toInsert.push({
          id: `demo-inc-side-${m}`,
          type: 'income',
          amount: 700 + Math.random() * 200,
          category: 'freelance',
          accountId: 'demo-checking',
          date: sideDay.getTime(),
          recurringId: 'demo-r-side',
          createdAt: Date.now(),
          note: L('Freelance'),
        });
        paid.push({ recurringId: 'demo-r-side', monthStart, transactionId: `demo-inc-side-${m}` });
      }
    }

    // Monthly transfer to Savings on the 2nd.
    if (m > 0) {
      const xfer = new Date(monthStart.getFullYear(), monthStart.getMonth(), 2, 10, 0);
      toInsert.push({
        id: `demo-xfer-${m}`,
        type: 'transfer',
        amount: 300,
        accountId: 'demo-checking',
        toAccountId: 'demo-savings',
        date: xfer.getTime(),
        createdAt: Date.now(),
        note: 'Monthly savings',
      });
    }
  }

  // Single CC → Checking payoff transfer each month (paying down the
  // statement). Skip current month so the CC balance reflects "you owe X".
  for (let m = MONTHS_BACK; m >= 1; m--) {
    const monthStart = new Date(now.getFullYear(), now.getMonth() - m, 1);
    const d = new Date(monthStart.getFullYear(), monthStart.getMonth(), 27, 11, 0);
    toInsert.push({
      id: `demo-ccpay-${m}`,
      type: 'transfer',
      amount: 350 + Math.random() * 200,
      accountId: 'demo-checking',
      toAccountId: 'demo-cc',
      date: d.getTime(),
      createdAt: Date.now(),
      note: 'CC payment',
    });
  }

  // Insert in chunks so we don't blow past the SQL parameter limit.
  const CHUNK = 200;
  for (let i = 0; i < toInsert.length; i += CHUNK) {
    db.insert(transactions).values(toInsert.slice(i, i + CHUNK)).run();
  }

  // Tick those bills and income off on Plan.
  for (const p of paid) {
    const key = `${p.monthStart.getFullYear()}-${String(p.monthStart.getMonth() + 1).padStart(2, '0')}`;
    db.insert(paidItems).values({
      id: `${p.recurringId}_${key}`,
      recurringId: p.recurringId,
      monthKey: key,
      transactionId: p.transactionId,
      paidAt: Date.now(),
    }).onConflictDoNothing().run();
  }
}
