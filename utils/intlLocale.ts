// The locale tag to give Intl and toLocale*String. Three languages bring
// defaults that do not fit Flow: ar-SA counts Hijri months, fa-IR Persian
// ones, and all three can print their own digits. Flow's months are
// Gregorian and its number pad is 0-9, so both are pinned.

const RTL_LANGS = ['ar', 'fa', 'he', 'ur'];
const PINNED = ['ar', 'fa', 'ur'];

const lang = (code: string) => code.split('-')[0].toLowerCase();

/** Languages written right to left. The one rule for the whole app. */
export function isRtlLocale(code?: string | null): boolean {
  return !!code && RTL_LANGS.includes(lang(code));
}

/** The locale tag with the calendar and digits Flow counts in. */
export function intlLocale(code: string): string;
export function intlLocale(code?: string | null): string | undefined;
export function intlLocale(code?: string | null): string | undefined {
  if (!code) return undefined;
  if (!PINNED.includes(lang(code)) || code.includes('-u-')) return code;
  return `${code}-u-ca-gregory-nu-latn`;
}

/** The locale for plain numbers: 1,234.50 where the digits are pinned. */
export function numberLocale(code?: string | null): string | undefined {
  return code && PINNED.includes(lang(code)) ? 'en-US' : code || undefined;
}

/** Arabic (٠-٩) and Persian (۰-۹) digits as 0-9. The iPhone's formatter
 *  ignores the `nu` part of the tag, so its output needs this. */
export function latinDigits(s: string): string {
  return s.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) & 0xf));
}

/** A date in the app language. */
export function dateText(d: Date, code: string | null | undefined, options: Intl.DateTimeFormatOptions): string {
  return latinDigits(d.toLocaleDateString(intlLocale(code), options));
}

/** An all-digit date (25/12/2026). It follows the phone's region, not the
 *  app language, except where the app language pins the calendar. */
export function numericDate(d: Date, appLocale?: string | null): string {
  if (appLocale && PINNED.includes(lang(appLocale))) return latinDigits(d.toLocaleDateString(intlLocale(appLocale)));
  // The resolved tag has no region format in it, so name it only to pin it.
  const phone = new Intl.DateTimeFormat().resolvedOptions().locale;
  return latinDigits(d.toLocaleDateString(PINNED.includes(lang(phone)) ? intlLocale(phone) : undefined));
}
