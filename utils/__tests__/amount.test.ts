import { evalAmount, evalExpr, roundTo } from '../amount';

function eq(got: unknown, want: unknown, label: string) {
  if (!Object.is(got, want)) throw new Error(`${label}: got ${String(got)}, want ${String(want)}`);
}
eq(roundTo(0.1 + 0.2, 2), 0.3, 'sum noise');
eq(roundTo(1234.5600000000013, 2), 1234.56, 'balance noise');
eq(roundTo(-87.30000000000001, 2), -87.3, 'negative noise');
eq(roundTo(1.005, 2), 1.01, 'half up');
eq(roundTo(-1e-13, 2), 0, 'no minus zero');
eq(roundTo(1234.56, 0), 1235, 'no decimals (yen)');
eq(roundTo(1.23456, 3), 1.235, 'three decimals (dinar)');
eq(roundTo(5555555.55, 2), 5555555.55, 'large');
eq(roundTo(NaN, 2), NaN, 'not a number');
eq(evalExpr('10/4'), 2.5, 'divide');
eq(evalExpr('2+3*4'), 20, 'left to right');
eq(evalExpr('100+'), 100, 'trailing operator');
eq(evalExpr('-50.25'), -50.25, 'negative balance');
eq(evalExpr('-50+20'), -30, 'negative start');
eq(evalExpr('50%'), 0.5, 'percent');
eq(evalExpr('5/0'), NaN, 'divide by zero');
eq(evalExpr(''), NaN, 'empty');
eq(evalExpr('-'), NaN, 'only a minus');
eq(evalAmount('2+3*4'), 14, 'times first');
eq(evalAmount('100-20/4'), 95, 'divide first');
eq(evalAmount('4*6'), 24, 'product');
eq(evalAmount('100+'), 100, 'mid-typing');
eq(evalAmount('5/0'), NaN, 'on the way to 5/0.5');
eq(evalAmount('5/0.5'), 10, 'divide by a half');
eq(evalAmount('abc'), NaN, 'not an amount');
console.log('All amount cases passed.');
