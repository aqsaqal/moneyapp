// The native "rate this app" sheet, asked for once per install.
//
// When: at least two weeks after the first run, with real use behind it
// (ten or more entries in the person's own profile), at a good moment —
// Home says "On track". The OS decides whether the sheet actually shows
// and never tells us, so the flag records that we asked, not the outcome.

import { kv } from '@/utils/kv';

const WAIT_MS = 14 * 24 * 60 * 60 * 1000;
const MIN_ENTRIES = 10;

/** Installs that predate 1.4 have no first-run stamp; start their clock now. */
export function stampFirstRun(): void {
  if (!kv.get('firstRunAt')) kv.set('firstRunAt', String(Date.now()));
}

export function ratingDue(ctx: { onTrack: boolean; entries: number; inDemo: boolean }): boolean {
  if (kv.getBool('ratingAsked', false)) return false;
  if (!ctx.onTrack || ctx.inDemo || ctx.entries < MIN_ENTRIES) return false;
  const first = Number(kv.get('firstRunAt') ?? 0);
  return first > 0 && Date.now() - first >= WAIT_MS;
}

export async function askForRating(): Promise<void> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const StoreReview = require('expo-store-review') as typeof import('expo-store-review');
    if (!(await StoreReview.isAvailableAsync())) return;
    kv.setBool('ratingAsked', true);
    await StoreReview.requestReview();
  } catch {
    /* module missing in an old dev build, or the store refused: try another day */
  }
}
