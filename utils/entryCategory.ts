// Which category a new or edited entry gets. A picked or guessed category
// counts only if it belongs to the current type (expense or income), so
// switching the type never saves an income under Food.

export function entryCategory(o: {
  /** Ids offered for the current type. */
  allowed: ReadonlySet<string>;
  /** Picked by the person, on either type. */
  picked: string | null;
  /** The category an entry being edited already has, if the type is unchanged; valid even when archived. */
  original?: string | null;
  /** Best guess first. */
  guesses: (string | null | undefined)[];
}): { picked: string | null; guess: string | null } {
  const fits = (id: string | null | undefined): id is string => !!id && o.allowed.has(id);
  return {
    picked: fits(o.picked) || (!!o.picked && o.picked === o.original) ? o.picked : null,
    guess: o.guesses.find(fits) ?? null,
  };
}
