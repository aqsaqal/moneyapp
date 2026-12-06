// Where the legal pages are hosted. Source files live on the `main`
// branch of github.com/aqsaqal/moneyapp under /docs, rendered by
// GitHub Pages with the `jekyll-theme-minimal` theme.
//
// Two flavors → two sets of URLs. The Amanah pages add Islamic-feature
// disclosures (zakat calculator, nisab refresh provider, halal tagging,
// sadaqa privacy guarantees) that don't apply to the generic Flow build.
// Babel inlines process.env.APP_FLAVOR so the unused branch DCE's per
// build.
//
// The App Store and Play Store store-listing entries MUST match the
// URL surfaced here for the corresponding flavor.

import { Platform } from 'react-native';

const IS_ISLAMIC = process.env.APP_FLAVOR === 'islamic';
const BASE = 'https://aqsaqal.github.io/moneyapp';

export const PRIVACY_POLICY_URL = IS_ISLAMIC
  ? `${BASE}/amanah/privacy/`
  : `${BASE}/flow/privacy/`;

export const TERMS_URL = IS_ISLAMIC
  ? `${BASE}/amanah/terms/`
  : `${BASE}/flow/terms/`;

export const SUPPORT_EMAIL = 'ak.saken@gmail.com';

// Store page of this flavor on this platform, for "Share" in Settings.
// null where there is no public page yet (the row is hidden then).
export const STORE_URL: string | null = Platform.select({
  ios: IS_ISLAMIC ? null : 'https://apps.apple.com/app/id6780137104',
  android: IS_ISLAMIC
    ? null
    : 'https://play.google.com/store/apps/details?id=com.moneyflow.generic',
  default: null,
}) ?? null;
