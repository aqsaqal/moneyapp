// Heights for a row of daily bars, 0..1 of the chart.
//
// One big day (rent) on a plain scale flattens every other day. Up to a
// threshold of twice the typical spending day, bars keep their true
// proportions; above it they grow ever more slowly (logarithm), so the
// big day is still the tallest but the rest stay readable. Months without
// such a day are drawn to plain scale.

/** Share of the chart that the threshold reaches when it is in use. */
const KNEE_HEIGHT = 0.6;

export function barHeights(amounts: number[]): number[] {
  const spent = amounts.filter((a) => a > 0).sort((a, b) => a - b);
  if (spent.length === 0) return amounts.map(() => 0);
  const max = spent[spent.length - 1];
  const mid = spent.length >> 1;
  const median = spent.length % 2 ? spent[mid] : (spent[mid - 1] + spent[mid]) / 2;
  const knee = median * 2;
  // Bending only pays off when the plain scale would squeeze the threshold
  // below the height it gets here.
  if (knee / max >= KNEE_HEIGHT) return amounts.map((a) => Math.max(0, a) / max);
  const span = Math.log(max / knee);
  return amounts.map((a) => {
    if (a <= 0) return 0;
    if (a <= knee) return (a / knee) * KNEE_HEIGHT;
    return KNEE_HEIGHT + (1 - KNEE_HEIGHT) * (Math.log(a / knee) / span);
  });
}
