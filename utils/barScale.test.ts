import assert from 'node:assert';
import { barHeights } from './barScale';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

// Nothing spent, one day spent.
assert.deepStrictEqual(barHeights([]), []);
assert.deepStrictEqual(barHeights([0, 0]), [0, 0]);
assert.deepStrictEqual(barHeights([0, 40]), [0, 1]);

// An even month keeps plain proportions.
const even = barHeights([20, 40, 30, 10]);
near(even[0], 0.5); near(even[1], 1); near(even[3], 0.25);

// Rent: still the tallest, the others readable and in true proportion.
const rent = barHeights([1650, 30, 60, 20, 0, 40]);
near(rent[0], 1);
near(rent[2] / rent[1], 2);
assert.ok(rent[1] > 0.2, 'an ordinary day is visible beside rent');
assert.strictEqual(rent[4], 0);

// More money is never a shorter bar, and nothing leaves the chart.
const days = [5, 12, 30, 31, 64, 65, 90, 200, 800, 1650, 9000];
const h = barHeights(days);
h.forEach((x, i) => { assert.ok(x > 0 && x <= 1); if (i) assert.ok(x > h[i - 1]); });
// Above the threshold growth slows down.
assert.ok(h[9] - h[8] < (h[1] - h[0]) / 7 * 850);

console.log('barScale ok');
