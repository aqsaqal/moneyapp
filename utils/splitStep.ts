/** Drag increment for the Split bars: a hundredth of the total, rounded
 *  down to 1 / 2 / 5 × 10^n so drags land on round figures ($100 → $1,
 *  $1 → $0.01, KZT 120,000 → 1,000). Never finer than the currency's
 *  smallest unit, so $0.10 still moves by a cent. */
export function splitStep(total: number, decimals: number): number {
  const minUnit = Math.pow(10, -decimals);
  if (!(total > 0)) return minUnit;
  const raw = total / 100;
  // The epsilon absorbs float noise, so exact powers keep their own step.
  const exp = Math.floor(Math.log10(raw) + 1e-9);
  const mag = Math.pow(10, exp);
  const lead = raw / mag + 1e-9;
  const step = (lead >= 5 ? 5 : lead >= 2 ? 2 : 1) * mag;
  return Number(Math.max(step, minUnit).toFixed(decimals));
}
