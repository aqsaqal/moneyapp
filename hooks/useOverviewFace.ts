// Which side of the pair was picked last: Net worth or Cash flow. The Accounts
// overview card and the switch on the full pages share it. Kept per profile;
// Cash flow until something is picked.

import { useSyncExternalStore } from 'react';
import { kv } from '@/utils/kv';

export type Face = 'net' | 'flow';

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const read = (): Face => (kv.get('accountsOverviewFace') === 'net' ? 'net' : 'flow');

export function pickOverviewFace(face: Face) {
  kv.set('accountsOverviewFace', face);
  listeners.forEach((fn) => fn());
}

export const useOverviewFace = (): Face => useSyncExternalStore(subscribe, read);
