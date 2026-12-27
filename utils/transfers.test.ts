import { accountFlow, transferRoutes, transferSide } from './transfers';

let failed = 0;
function eq(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { failed++; console.error(`✗ ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
}

const tx = (o: object) => ({ type: 'transfer' as const, amount: 100, toAmount: null, accountId: 'a', toAccountId: 'b', category: null, applied: 1, date: 0, ...o });

eq('out', transferSide(tx({}), 'a'), 'out');
eq('in', transferSide(tx({}), 'b'), 'in');
eq('another account', transferSide(tx({}), 'c'), undefined);
eq('no account chosen', transferSide(tx({}), null), undefined);
eq('an expense has no side', transferSide(tx({ type: 'expense' }), 'a'), undefined);

const all = [
  tx({}),
  tx({ amount: 10, toAmount: 5000 }),                       // $10 arrives as 5000 in b's currency
  tx({ accountId: 'b', toAccountId: 'a', amount: 700 }),
  tx({ type: 'expense', accountId: 'b', toAccountId: null, amount: 30 }),
  tx({ type: 'income', accountId: 'b', toAccountId: null, amount: 50 }),
  tx({ type: 'income', accountId: 'b', toAccountId: null, amount: 999, category: 'adjustment' }),
  tx({ amount: 400, applied: 0 }),                          // scheduled
  tx({ type: 'expense', accountId: 'c', toAccountId: null, amount: 77 }),
];
eq('b: own currency, no corrections, nothing scheduled', accountFlow(all, 'b'), { income: 50, expense: 30, in: 5100, out: 700 });
eq('a: what left it', accountFlow(all, 'a'), { income: 0, expense: 0, in: 700, out: 110 });

eq('routes, each way its own', transferRoutes(all, (x) => x.amount).map((r) => [r.key, r.total]), [['b>a', 700], ['a>b', 510]]);

if (failed) process.exit(1);
console.log('transfers: all passed');
