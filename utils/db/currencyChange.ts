// Changing the main currency.
//
// In these tables no currency means "the main currency", so a switch from
// dollars to tenge used to turn a 2,400 dollar bill into a 2,400 tenge one.
// The old currency is written onto such rows first; every screen then
// converts them. An empty, unused account stays unmarked: it follows the
// new main currency, for someone who picked the wrong one at first start.

export interface CurrencyDb {
  runSync(sql: string, args: (string | number)[]): unknown;
}

const UNMARKED: [table: string, column: string, extra: string][] = [
  ['accounts', 'currency', `AND (balance != 0 OR id IN (SELECT account_id FROM transactions)
     OR id IN (SELECT to_account_id FROM transactions WHERE to_account_id IS NOT NULL))`],
  ['recurring', 'currency', ''],
  ['goals', 'currency', ''],
  ['debts', 'currency', ''],
  ['events', 'budget_currency', 'AND budget IS NOT NULL'],
  ['custom_categories', 'budget_currency', 'AND monthly_budget IS NOT NULL'],
];

/** Run inside a transaction. `rate` is what one unit of `prev` is worth in
 *  the new currency today; past net worth is only known at today's rate. */
export function rewriteForCurrencyChange(db: CurrencyDb, prev: string, rate: number): void {
  for (const [table, column, extra] of UNMARKED) {
    db.runSync(`UPDATE ${table} SET ${column} = ? WHERE ${column} IS NULL ${extra}`, [prev]);
  }
  db.runSync(`UPDATE net_worth_snapshots SET assets = assets * ?, debt = debt * ?, net = net * ?`, [rate, rate, rate]);
}
