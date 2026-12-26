import { rewriteForCurrencyChange } from '../db/currencyChange';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require('node:sqlite');

const raw = new DatabaseSync(':memory:');
raw.exec(`
  CREATE TABLE accounts (id TEXT, balance REAL, currency TEXT);
  CREATE TABLE transactions (account_id TEXT, to_account_id TEXT);
  CREATE TABLE recurring (id TEXT, amount REAL, currency TEXT);
  CREATE TABLE goals (id TEXT, currency TEXT);
  CREATE TABLE debts (id TEXT, currency TEXT);
  CREATE TABLE events (id TEXT, budget REAL, budget_currency TEXT);
  CREATE TABLE custom_categories (id TEXT, monthly_budget REAL, budget_currency TEXT);
  CREATE TABLE net_worth_snapshots (date TEXT, assets REAL, debt REAL, net REAL);
  INSERT INTO accounts VALUES ('money', 50, NULL), ('spent', 0, NULL), ('received', 0, NULL), ('unused', 0, NULL), ('euro', 5, 'EUR');
  INSERT INTO transactions VALUES ('spent', NULL), ('money', 'received');
  INSERT INTO recurring VALUES ('rent', 1650, NULL), ('gym', 20, 'EUR');
  INSERT INTO goals VALUES ('g', NULL);
  INSERT INTO debts VALUES ('d', NULL);
  INSERT INTO events VALUES ('trip', 300, NULL), ('free', NULL, NULL);
  INSERT INTO custom_categories VALUES ('food', 400, NULL), ('plain', NULL, NULL);
  INSERT INTO net_worth_snapshots VALUES ('2026-11-30', 100, 40, 60);
`);
rewriteForCurrencyChange({ runSync: (sql, args) => raw.prepare(sql).run(...args) }, 'USD', 500);

function eq(got: unknown, want: unknown, label: string) {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}
const col = (sql: string) => raw.prepare(sql).all().map((r: Record<string, unknown>) => Object.values(r)[0]);
eq(col('SELECT currency FROM accounts'), ['USD', 'USD', 'USD', null, 'EUR'], 'accounts');
eq(col('SELECT currency FROM recurring'), ['USD', 'EUR'], 'bills');
eq(col('SELECT currency FROM goals'), ['USD'], 'goals');
eq(col('SELECT currency FROM debts'), ['USD'], 'debts');
eq(col('SELECT budget_currency FROM events'), ['USD', null], 'events');
eq(col('SELECT budget_currency FROM custom_categories'), ['USD', null], 'budgets');
eq(Object.values(raw.prepare('SELECT assets, debt, net FROM net_worth_snapshots').get()), [50000, 20000, 30000], 'net worth history');
console.log('All currency change cases passed.');
