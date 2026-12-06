// DueSettler — applies scheduled transactions when their date arrives.
//
// A transaction entered for a future date (a next-month bill marked paid
// ahead, a planned income) is stored with `applied = 0` and does not touch
// the account balance until its date. That used to be settled only once,
// when the app process started. A phone keeps the app alive for days, so
// the date would pass, Activity would list the row as happened, and the
// balance stayed where it was until the next cold start; a profile that
// was not the active one at launch was never settled at all.
//
// Now it runs when this mounts, whenever the app comes back to the
// front, when the profile changes, and once a minute while the app is
// open (so an entry due "today at 9:00" lands while you are looking).

import { useEffect } from 'react';
import { AppState } from 'react-native';
import { applyDueTransactions } from '@/hooks/useAppData';
import { onProfileChange } from '@/utils/profiles';
import { refreshTodaySnapshot } from '@/utils/netWorthSnapshot';

function settle() {
  try {
    if (applyDueTransactions() > 0) {
      // Balances moved: today's net-worth point should show it.
      try { refreshTodaySnapshot(); } catch { /* best-effort */ }
    }
  } catch { /* never surface: the next pass retries */ }
}

export function DueSettler() {
  useEffect(() => {
    settle();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') settle(); });
    const off = onProfileChange(() => { setTimeout(settle, 0); });
    const id = setInterval(() => { if (AppState.currentState === 'active') settle(); }, 60_000);
    return () => { sub.remove(); off(); clearInterval(id); };
  }, []);
  return null;
}
