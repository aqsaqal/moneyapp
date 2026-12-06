# Flow roadmap

Living document. Dates are when a decision was made, not promises.
Last updated 2026-12-06.

## Status — 1.3.0

- iOS: 1.3 (build 5) is live on the App Store; the Flow Pro purchase
  (`flow_pro_lifetime`, non-consumable) is approved. 1.2 never went live.
- Play: release 5 (1.3.0) and the twelve-language listing were published
  to the closed track on 2026-11-28. Product `flow_pro_lifetime` is active.
- Play production access: applied 2026-12-06, after the 14-day closed test
  (15 testers through Testers Community, no crashes or bugs reported).
  Google answers by email, usually within 7 days. Keep the closed test
  running until then.

Waiting on:

- Google's approval, then promote release 5 to production. Releases after
  that go straight to production.
- A real purchase and Restore on both stores (App Store live build; Play
  as a license tester).
- A fluent read of the machine-translated listings, Russian and Kazakh
  first.
- Google trader-status declaration (due Feb 2027).

## Next build — 1.4, early 2027

First minute and ratings (what the closed-test report and the growth list
both point at):

- First-run guide: "Try with sample data" at the end of onboarding (one tap
  into the Demo profile) and a three-step card on the empty Home (add
  income, add a bill, log a purchase) that ticks off and disappears.
- Rating prompt, native, once, after a success moment (first month Home
  says "On track").
- Share Flow: a row in Settings that opens the system share sheet with the
  store link. Asked for by the testers; small.
- Considered and left out: a confirmation on Android Back from Home.
  Testers suggested it; it goes against the platform's own behaviour and
  nothing is lost on exit, since every entry is saved as it is made.

Platform work:

- Expo SDK upgrade, built with Xcode 27. The one item with a deadline:
  from April 2027 App Store Connect accepts only uploads built with the
  iOS 27 SDK. Xcode 27.2 is installed on the build machine (2026-12-06,
  macOS 27); what is left is the app side. Today: Expo SDK 54 / RN 0.81.5;
  current Expo is SDK 58. Plan: move up one SDK at a time, re-check the
  patched libraries (draggable-flatlist, reanimated, gesture-handler,
  MMKV), run through both platforms. Also clears the deprecated
  edge-to-edge warning on Play.
- Don't break in landscape on large screens. Android 16 ignores the
  portrait lock on screens 600dp and wider (tablets, unfolded foldables),
  so the phone layout rotates and stretches there. Not a tablet layout:
  cap content width around 600dp and center it, check modals and sheets
  in landscape, check the Plan segment row, Home tiles and the category
  grid, which do their own width math. Test by lifting the portrait lock
  and rotating the S26. Rides along with the SDK upgrade's full
  run-through of every screen.

Last, and only when Saken says to start it:

- Release work for 1.4: version and build number bump, the AAB and the iOS
  archive, store listings and What's New, upload and submit on both
  stores (steps in `docs/release-playbook.md`). Nothing here starts on its
  own; everything above is finished and tested first.

## Later

- Sync and household sharing, end-to-end encrypted. The subscription anchor;
  Pro included.
- Apple Watch, Wear OS (home screen widgets shipped in 1.3).
- AI monthly review and spike explanations (API cost, so subscription).
- Trip cost splitting with friends; shared events.
- Reports: yearly PDF, tax CSV packs, scheduled backups to Drive / iCloud.

## Growth levers (no ad spend)

Baseline 2026-11: ~15 installs/month with no marketing. Finance apps
convert 2–5% of installs to a paid tier, so installs matter more than the
paywall.

Done with 1.3.0: captioned screenshots (eight per language, composed by
`scripts/store-shots.py`), localized listings in twelve languages, and the
listing copy rewritten around search terms. Left:

1. **Rating prompt** — in 1.4.
2. **Onboarding → first minute** — in 1.4.
3. **Community posts** where people compare finance apps (personal-finance
   and privacy communities): "no accounts, no tracking, works offline" is
   what gets asked for there.

### What to measure (store consoles, free)

Installs show the listing works; whether people like the app shows in
what they do afterwards. Readable from ~100 installs/month, no need to
wait for 1,000:

- **Day-30 retention**: 20% good, 10% average, under 5% means the first
  minute isn't landing.
- **First-week uninstalls**: above 50% means the listing promised something
  the app didn't deliver.
- **Active devices ÷ installs**: Flow is meant to be opened most days; this
  is the health number.
- **Written reviews**: five of them say more than any install count.

Milestones: 100 installs/month → read retention and fix the first minute;
1,000 installs/month → the growth levers worked; look at what converts to
Flow Pro.

## Monetisation model

Free to download, everything shipped today stays free. Two paid tiers
later, chosen by what each feature costs us to run:

**Flow Pro — one-time unlock, 9.99.** Decided 2026-11-28, built for 1.3:

- Themes: Graphite, Ink, Espresso (Mint stays free).
- Events and trips beyond one live event.
- Split.
- PDF monthly and yearly reports.
- More than two profiles (the Demo profile does not count).
- Home screen widgets beyond the small Safe to spend one (2026-11-28):
  medium and large Safe to spend (day line, verdict, left this month,
  projected end of month, bills still due, in/out), Quick add (top three
  categories + More, deep links into Smart Add), iOS lock-screen widgets.
  The app writes a pre-formatted snapshot (language, currency, theme
  applied); native widgets only lay it out.
- Every future polish feature of the same kind: envelope budgeting, trip
  summary export, icon packs.

Grandfathered (installs that completed onboarding before the first Pro
build): unlimited events and PDF stay free. Budget rollover, alerts, CSV
export stay free for everyone.

Existing free features that could move to Pro later, ranked by how well
they'd survive the move (core features — multi-currency, backup, categories,
bills, budgets, net worth — never):

1. PDF reports.
2. Events and trips.
3. Split.
4. Budget rollover and envelope-style rules (plain budgets stay free).
5. A third profile (the second stays free).
6. Receipt scanning.

Rule for any such move: grandfather. A flag set on first launch of the
paywall version keeps everything free for installs that predate it; only
new installs see the gate.

**Flow Sync — subscription.** Only features with a monthly cost on our side
or recurring value for the user go here, so the recurring price is honest:

- Sync and multi-device, end-to-end encrypted, with a household mode where
  two people share one profile (server cost).
- AI insights: monthly written review, spike explanations, questions over
  your own data (API cost per user).
- Automatic bank import where open banking exists (EU, UK, Brazil first).
- Apple Watch and Wear OS companions.
- Trip features beyond the basics: split costs with friends, shared events,
  trip summary export.
- Scheduled backups to Drive / iCloud.

Pro is included in Sync. No caps on accounts, bills or categories in either
tier (see below). The store description's "no subscriptions" line changes
only when Sync ships.

## Release process

Steps are in `docs/release-playbook.md`. Per version: finish and test on
the S26 and the iOS simulator; bump version / build number / version
code; prepare the listing; build the AAB and the iOS archive; Play
internal track → closed track → production; App Store version → submit;
store-side products last; after approval check the live build and
update this file. Submit, publish and legal clicks are the user's.

Store listings and screenshots in twelve languages, English the source:
English, Spanish, Portuguese, French, German, Turkish, Indonesian,
Russian, Kazakh, Japanese, Korean, Chinese (Simplified). App Store has no
Kazakh storefront, so Kazakh is Play and in-app only; Spanish is entered
twice there (Spain, Mexico). Machine translations need a fluent read.

## Decided against

- Home period filters (Today / Week / Year): Home stays month-centric;
  Activity and Insights cover other ranges.
- Swiping between tabs: conflicts with month swipe and row swipe actions.
- Caps on accounts, bills or categories as a paywall.

## Done recently

- 1.3.0 (live on iOS 2026-12, Play closed track 2026-11-28): Flow Pro
  (expo-iap, 9.99 one-time; gates on themes, Split, events beyond one, PDF,
  third profile, widgets; paywall with Restore; grandfathering for events
  and PDF), home screen widgets (Safe to spend small/medium/large, lock
  screen on iOS, Quick add), the Home widget nudge card, colour themes
  (Mint, Graphite, Ink, Espresso, each dark and light), Split as a slim row
  above the category grid, keyboard dismissal audit, camera as optional
  hardware, R8 minification + resource shrinking, the Flow Demo build
  (`scripts/build-demo-apk.sh`), and store listings with captioned
  screenshots in twelve languages.

- 1.2.0: Events / trips, Plan month navigation, TestFlight feedback fixes
  (iOS date picker, onboarding keyboard, backup restore keeping categories,
  account reordering on the new architecture), Activity category chips,
  Accounts explainer, icon packs, Tab order, icon-only search chip.
- 1.1.1: Plan month browsing, scheduled bills from future months.
