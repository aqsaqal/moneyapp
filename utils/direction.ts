// Right-to-left support. React Native mirrors rows, margins and left/right
// by itself; this covers what it does not: arrows, sideways movement,
// drawings and the sign in front of an amount. In a left-to-right language
// every helper returns its input unchanged.
//
// The direction is fixed when the app starts: changing it needs a reload.

import { I18nManager, Platform, type TransformsStyle } from 'react-native';
import { kv } from '@/utils/kv';
import { isRtlLocale } from '@/utils/intlLocale';

export const RTL = I18nManager.isRTL;

/** A sideways distance: translateX, a swipe's translationX. */
export const dirX = (x: number): number => (RTL ? -x : x);

const MIRROR: Record<string, string> = {
  'chevron-left': 'chevron-right',
  'chevron-right': 'chevron-left',
  'arrow-left': 'arrow-right',
  'arrow-right': 'arrow-left',
};
/** Icons that point forward or back. */
export function dirIcon<T extends string>(name: T): T {
  return (RTL ? (MIRROR[name] ?? name) : name) as T;
}

/** Charts and arcs: time and progress run from the right. Not for
 *  drawings with text in them, it would come out mirrored. */
export const mirrored: TransformsStyle | undefined = RTL ? { transform: [{ scaleX: -1 }] } : undefined;

/** A sign that stays on the left of the digits after it, in text that
 *  still runs right to left. */
export const sgn = (sign: string): string => (RTL && sign ? `\u200F\u200E${sign}` : sign);

/** A name that may be in another script, at the start of a line: the line
 *  still runs in the app's direction. */
export const bidi = (name: string): string => (RTL ? `\u200F\u2068${name}\u2069` : name);

/** The arrow in "before → after". */
export const ARROW = RTL ? '←' : '→';

/** Letter spacing tears joined scripts such as Arabic apart. */
export const tracking = (n: number): number => (RTL ? 0 : n);

/** Pages side by side: React Native counts x from the left edge, and right
 *  to left the first page is the one furthest right. */
export const pageX = (page: number, count: number, width: number): number =>
  (RTL ? count - 1 - page : page) * width;
export const pageAt = (x: number, count: number, width: number): number => {
  const i = Math.max(0, Math.min(count - 1, Math.round(x / width)));
  return RTL ? count - 1 - i : i;
};

/** Set the direction a language needs. True when a reload is due. */
export function commitDirection(locale: string): boolean {
  if (Platform.OS === 'web') return false;
  const want = isRtlLocale(locale);
  if (want === I18nManager.isRTL) return false;
  I18nManager.allowRTL(want);
  I18nManager.forceRTL(want);
  kv.set('rtlSetForLocale', locale);
  return true;
}
