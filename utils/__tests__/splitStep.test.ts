import { splitStep } from '../splitStep';

const cases: [number, number, number][] = [
  // total, currency decimals, expected step
  [100, 2, 1],
  [1, 2, 0.01],
  [0.1, 2, 0.01],
  [10, 2, 0.1],
  [18, 2, 0.1],
  [250, 2, 2],
  [999, 2, 5],
  [1000, 2, 10],
  [118235.26, 2, 1000],
  [50, 0, 1],
  [12000, 0, 100],
  [1, 3, 0.01],
  [0, 2, 0.01],
];
for (const [total, decimals, want] of cases) {
  const got = splitStep(total, decimals);
  if (got !== want) throw new Error(`splitStep(${total}, ${decimals}) = ${got}, want ${want}`);
}
console.log('All splitStep cases passed.');
