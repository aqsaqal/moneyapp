/** Ordering rules for the category manager. Every category holds ONE sort
 *  position, while "both" categories are listed in the Expense and the
 *  Income tab, so saving one tab's order has to respect the other's. */

/** One sequence that satisfies `edited` (the tab the user just arranged)
 *  and keeps `other`'s own rows where they were around the shared ones.
 *  Where the two tabs disagree about shared rows, `edited` wins. */
export function mergeTabOrders(edited: string[], other: string[]): string[] {
  const inOther = new Set(other);
  const shared = edited.filter((id) => inOther.has(id));
  if (shared.length === 0) return edited;
  const isShared = new Set(shared);
  // `other` with its shared slots refilled in the edited order.
  let k = 0;
  const rest = other.map((id) => (isShared.has(id) ? shared[k++] : id));
  const out: string[] = [];
  let i = 0;
  let j = 0;
  for (const s of shared) {
    while (edited[i] !== s) out.push(edited[i++]);
    while (rest[j] !== s) out.push(rest[j++]);
    out.push(s);
    i++;
    j++;
  }
  return out.concat(edited.slice(i), rest.slice(j));
}

/** Pinned rows always list first. A row dropped among them joins them, and
 *  a pinned row dropped below an unpinned one leaves them, so the list
 *  keeps the order it was dropped in. Returns the new pin state when it
 *  has to change, else null. */
export function pinAfterDrop(rows: { id: string; isPinned: boolean }[], to: number): boolean | null {
  const row = rows[to];
  if (!row) return null;
  if (!row.isPinned && rows.slice(to + 1).some((r) => r.isPinned)) return true;
  if (row.isPinned && rows.slice(0, to).some((r) => !r.isPinned)) return false;
  return null;
}
