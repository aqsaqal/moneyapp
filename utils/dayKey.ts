/** Calendar days as YYYY-MM-DD in the user's own time zone.
 *  `toISOString().slice(0, 10)` is the day in UTC: west of Greenwich a
 *  picked day came back as the day before, east of it the small hours
 *  counted as yesterday. */
export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Noon of that day, so a time zone or clock change of a few hours cannot
 *  move it to a neighbouring one. Null when the text is not a day. */
export function dayFromKey(key: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  return dayKey(d) === key.trim() ? d : null;
}

/** The day of a stored timestamp. Goals saved before 1.5 hold midnight UTC
 *  of the picked day, so those are read in UTC. */
export function storedDayKey(ms: number): string {
  return ms % 86_400_000 === 0 ? new Date(ms).toISOString().slice(0, 10) : dayKey(new Date(ms));
}
