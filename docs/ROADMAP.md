# Flow roadmap

Living document. Dates are when a decision was made, not promises.
Last updated 2026-12-28.

## Status — 2.0 in release

- Flow 2.0 (Android version code 13) has been with the internal testers since
  2026-12-28; the production release (100%) and the new listings were sent to
  Google the same day and go live by themselves on approval. For the App
  Store 2.0 (iOS build 15) is prepared, with texts, pictures and review
  notes; Saken submits it. The code of that iOS build was tapped through on
  the simulator as a new user, minified; not on a real iPhone.
- Flow 1.6.3 (Android version code 12) is live on Google Play, as reported by
  Saken on 2026-12-28. On the App Store Saken withdrew it (iOS build 14) the
  same day for 2.0; it never reached users there.
- Flow 1.6.2 (Android version code 11) is live on Google Play since
  2026-12-27, with new pictures in 14 languages. On the App Store Saken
  withdrew it (iOS build 13) on 2026-12-28 for 1.6.3; it never reached users
  there.
- Flow 1.6.1 (iOS build 12, Android version code 10) was in review at both
  stores when Saken withdrew it on 2026-12-27 for 1.6.2. It never reached
  users.
- Flow 1.6 (Android version code 8) was live on Google Play before it. On the
  App Store 1.5 to 1.6.3 were never released: it goes from 1.4 straight to
  2.0, and What's New there covers them all.
- Flow 1.4 (iOS build 6, Android version code 6) went live on both stores,
  as reported by Saken on 2026-12-10. The live builds were not opened to
  confirm, at their request.
- iOS: submitted 2026-12-10, released automatically on approval. The
  Flow Pro purchase (`flow_pro_lifetime`, non-consumable) was approved
  with 1.3.
- Play: production, full rollout, all countries, submitted 2026-12-10.
  Production access was granted 2026-12-07 (closed test: 15 testers
  through Testers Community); 1.3.0 was the first production release
  that day. Releases go straight to production; the internal track is
  for checking a store build on the S26 first.
- Play trader status: the developer account was declared a trader on
  2026-12-07 (legal name, address, email and phone are public on Play).
  Flow's app-level confirmation, with the Terms of Service link, was
  saved the same day.

Waiting on:

- A fluent read of the machine-translated listings, Russian and Kazakh
  first.
- Nothing from Play on bundle 6: the R8 recommendation is gone (reported
  by Saken, 2026-12-10), so resource shrinking, the optimize preset and
  AGP 9 answered it. The edge-to-edge one remains, as expected: the
  deprecated calls are in React Native, expo-image-picker and three
  library classes, not in Flow's code. Nothing to do until those
  libraries change.
- Not checked since 1.4: the rating prompt firing by itself.
- Checked and working, as reported by Saken on 2026-12-25: receipt
  scanning with the camera, the app and its widgets on a real iPhone,
  and the PDF report's contents (by the Testers Community testers).

## Released — 1.4 (2026-12-10)

Work is on branch `dev` (`sdk-58` was merged into it; the two are the
same).

First minute and ratings:

- First-run guide. "Try with sample data first" on the last onboarding
  step, a getting-started card on Home (account, income, a bill, a first
  purchase; each row opens the right sheet; retires itself when done or
  closed), and a "This is sample data" card inside the Demo profile with
  the way back. New installs only (`kv.startGuide`).
  - Seen working: iOS simulator (iPhone 17 Pro Max, Expo 58.1.1), fresh
    install: onboarding, straight into sample data in the chosen language,
    back to the own profile with the card at 0 of 4, the income row opening
    the new-income sheet.
  - Seen working: S26 demo build, Expo 58.1.1, after clearing the demo
    app: onboarding in German with euros, the sample-data link, sample
    data in German and dollars, back to the own profile at 0 of 4; adding
    an account ticks the first row and unlocks the rest; the income row
    opens "new recurring income" on Plan.
    Then a bill, a purchase and an income, each from its row: 3 of 4,
    then the card retires itself.
  - Changed on the way: the Demo profile always uses USD (its amounts were
    relabelled with the currency picked in onboarding); onboarding finish
    runs once; the Demo profile is rebuilt when the app language differs
    from the one it was seeded in.
- Rating prompt, native, once: two weeks after first run, ten or more
  entries this month, Home on track, not in the Demo profile.
  - Seen working: iOS simulator, requested through the dev controller
    (`rating:ask`): the system "Enjoying Flow?" sheet appears and the
    asked flag is set.
  - Not checked: the timing rule firing by itself after two weeks, and
    Android (Play shows its sheet only to installs that came from Play).
- Share Flow: Settings → About, system share sheet with the store link.
  - Seen working: S26 demo build, Expo 58.1.1: the row opens Android's
    share chooser; Back returns to Settings.
- Safe to spend counts expected income (decided 2026-12-06). Planned
  income for the month is the larger of what has come in and what the
  recurring income items add up to, so a salary that is logged by hand
  and never marked received is not counted twice. Home no longer says
  "Set your income" after a salary was added, or at the start of each
  month before payday. The widget uses the same rule. This raises the
  headline number before payday for existing users.
  - Seen working: iOS simulator, sample profile: the daily number rose by
    the pending freelance income divided by the days left.
    S26 demo build: a profile with a 3,000 salary added and nothing
    received, a 500 bill and a 7 purchase shows 99.72 a day, "On track ·
    2,493 left after bills", where it said "Set your income" before.
- Fixed: scheduled transactions were applied to the account only when the
  app started from scratch. A bill or income entered ahead for next month
  showed in Activity when its date came while the balance stayed put.
  They are now settled when the app comes to the front, when the profile
  changes, and once a minute while it is open.
  - Seen working: iOS simulator: an entry due 45 seconds ahead moved the
    balance within the minute, no restart.
  - Seen working: S26 demo build (2026-12-09): a 3.00 expense dated two
    and a half minutes ahead left the balance at 7.00; with the app left
    open on Accounts it read 10.00 after the time passed, no restart.
- Launch screen: the logo is drawn on a transparent square, so the darker
  tile behind it is gone (both flavors' images regenerated).
  - Seen working: iOS simulator: the logo on the plain launch background.
  - Seen working: S26 demo build, from a screen recording of a cold
    start: the green mark on the plain dark background, no tile.
- Considered and left out: a confirmation on Android Back from Home.
  Testers suggested it; it goes against the platform's own behaviour and
  nothing is lost on exit, since every entry is saved as it is made.

Platform work:

- Expo SDK 54 → 58.1.1 (React Native 0.88), built with Xcode 27.2. From
  April 2027 App Store Connect accepts only uploads built with the iOS 27
  SDK, and the SDK 54 project no longer compiled with Xcode 27 at all.
  Minimum iOS goes from 15.5 to 16.4.
  - Seen working, iOS: unsigned release archive against the iOS 27.2 SDK
    with the scene life cycle and the widget extension; simulator build
    runs on iOS 26.4 and 27.1; every screen opened in the Demo profile.
  - Seen working, Android: S26 demo build (release, R8 on): opens over the
    old install with its data intact, Recreate demo profile, the four
    tabs, charts, add an expense, swipe to delete.
    Also on the S26: notifications (permission, one bill reminder
    scheduled), the PDF month report with Pro on (handed to the share
    sheet; without Pro the paywall opens), and "Add widget" from Home
    (the launcher's pin dialog, the Safe to spend widget placed).
  - Not checked: purchases and Restore (store builds only), how the
    widgets look (Android: on the owner's home screen; iOS: not placed),
    the PDF's contents, receipt scanning (needs the camera or a photo), an
    iPhone in the hand. The islamic flavor was skipped on request.
  - Changed on the way: Nitro modules / MMKV / expo-iap updated (startup
    crash); victory-native 44 on the renamed `react-native-skia` (area
    charts threw); onboarding is rendered in place of the navigator
    rather than as a route (Home arrived as a sheet on top of it); tab
    bar and swipe rows moved to the new APIs; Gradle memory raised in the
    build scripts; the simulator build works again (`SCREENSHOT_SIM=1`).

- Play's two "actions recommended" on release 5 (1.3.0), seen in the
  console on 2026-12-07:
  - R8 optimization. Play listed three gaps. Resource shrinking was off
    by accident: the build scripts appended the Jetifier line to a
    `gradle.properties` with no final newline, which joined two settings
    into one (fixed in both scripts, 2026-12-07). "Optimization isn't
    enabled" and "Android Gradle plugin 9" should both be answered by SDK
    58 (the optimize preset, AGP 9.2.1).
  - Deprecated edge-to-edge APIs (status and navigation bar colours,
    Android 15). The calls come from React Native, Material and
    expo-image-picker, not from Flow's code. SDK 58 may clear some.
  - Seen working: demo build of 2026-12-09 with the two settings on
    separate lines; the log shows R8 and the shrunk-resources step. On
    the S26 it opens over the old data; Home, Activity, Plan, Accounts
    and Settings show their icons, fonts and the Home chart.
  - Not checked: Play's own verdict, which comes only when it analyses
    the 1.4 bundle.
- Fixed: Activity's day headers said "Today", "Yesterday" and "Dec 6" in
  English in every language (also in 1.3.0). They now use the app
  language.
  - Seen working: iOS simulator in German: "6. DEZ.". The "today" label
    itself was not on screen (the sample data had no entry for today).

Release work, started on Saken's word on 2026-12-09:

- Version 1.4.0, iOS build 6, Android version code 6. The 1.4 strings had
  an independent read (fixes in German, French, Korean). What's New and
  release notes written and translated for all twelve languages.
  Screenshots kept from 1.3: none of the eight store screens changed.
- Play: bundle 6 (1.4.0) published to the internal track 2026-12-09 and
  checked there by Saken from the store install; promoted to production
  at 100%, all countries, notes in twelve languages, and submitted for
  review 2026-12-10. Managed publishing is off, so it goes live on
  approval.
- App Store: version 1.4 created with What's New in twelve languages,
  the 1.3 screenshots, new review notes and build 6 attached. Submitted
  by Saken on 2026-12-10; state "Waiting for Review". It releases
  automatically after approval.
- Both went live; Saken reported it on 2026-12-10.

The original entry:

- Release work for 1.4: version and build number bump, the AAB and the iOS
  archive, store listings and What's New, upload and submit on both
  stores (steps in `docs/release-playbook.md`). Nothing here starts on its
  own; everything above is finished and tested first.

## Released on Google Play only — 1.5 (2026-12-25)

Order agreed 2026-12-25, from tester feedback and a mockup. Work is on
`dev`.

Bugs:

- Accounts: the Transfer and Adjust swipe buttons stayed open. Now one
  row at most is open; a touch anywhere else, a scroll or leaving the
  screen closes it, and that tap does not open an account by accident.
  - Seen working: by hand on the iOS simulator (owner) and on the S26
    demo build, 2026-12-25: tap elsewhere, another card, second row,
    scroll, tab switch; both buttons open.
- Categories: reordering. Several causes, all fixed: the sideways
  Expense / Income pager could take the touch and leave the row stuck
  (pager locked during a drag; the drag library now handles a cancelled
  touch, in `patches/`); a small handle; every drop saved and redrew row
  by row; a row dropped next to pinned ones jumped back (it now joins or
  leaves the pinned group); a category used for both expense and income
  disturbed the other tab; a budget or an edit moved a built-in category
  to the top.
  - Seen working: unit tests for the ordering rules; iOS simulator: the
    list opens and budgeted categories keep their place.
  - By hand on the iOS simulator (owner, 2026-12-25): dragging also moved
    the whole page, because the screen was an iOS sheet that follows a
    downward drag. The screen is now full screen.
  - Second try by hand: the page stays put and the order is saved, but
    after the drop the rows lay on top of each other. The drag library
    called InteractionManager, which React Native 0.88 (SDK 58, so 1.4
    too) no longer has; its reset after a drop never ran. Fixed in
    `patches/`; it covers account order and tab order as well.
  - Seen working: drag and drop by hand on the iOS simulator after both
    fixes (owner, 2026-12-25); S26 demo build: down three places, back up
    with a sideways drift, order kept after reopening and the same in the
    category grid; account order too.
  - Seen working: S26 demo build: tab order, and rows dragged across the
    pinned group (they gain or lose the pin; the grid follows).
- Add screen: the numpad jumped on the first digit, because the Split
  link appeared then, and again when the over-budget line did. Split is
  now always there and the warning takes the budget line's place.
  - Seen working: iOS simulator, normal and very large text, and the S26
    demo build: same numpad position from 0 to 1,000,000 with the warning
    showing.
  - Seen working: S26 demo build: an amount in euros on a dollar account,
    from 0 to 5,555,555.
- Transfer opened with the same account on both sides when started from
  the first swipe button of some accounts, and could not be saved. It now
  picks another account.
  - Seen working: S26 demo build.

- Days were counted in UTC in places. A goal's date came back one day
  early west of Greenwich, and the day streak could break for part of the
  day; the daily chart and the months in Insights did the same. Now local
  time (`utils/dayKey.ts`); goals saved earlier still read right.
  - Seen working: tests in four time zones; S26 demo build: goal date.
  - Seen working: iOS simulator, five hours ahead of UTC: an entry at 00:10
    today and one at 00:30 on the 1st sit on their own day in the daily
    chart; the second counts for this month in Insights.
- Insights on Home and the subscription check on Plan did not move after a
  new entry until the app restarted.
  - Seen working: iOS simulator, with the screen open while entries were
    added: both, and net worth on Accounts and on its own screen (which
    already refreshed; `components/NetWorthChart.tsx` is not used anywhere).
- A net worth below zero was shown without a minus, on the Accounts card
  and the net worth screen; so was a balance on an account's full-screen
  chart, with its scale, minimum and maximum.
  - Seen working: S26 demo build.
- Split from the add screen lost the chosen date, note, event and scanned
  receipt, and took a foreign amount as if it were in the account's
  currency. All go along now.
  - Seen working: S26 demo build: date, note and event saved.
    iOS simulator: €10 ÷ 3 arrives as $3.56 and is saved with its receipt
    (a made-up file name, no real scan).
- Editing an entry counted it twice in the line above the numpad
  ("Rent: $7 → $14" for a $7 entry), and an entry dated in another month
  was added to this one.
  - Seen working: S26 demo build: the $7 entry reads "$0 → $7".
- Editing an account could show its balance with ten or more decimals.
  Amounts are now rounded to the currency's decimals in the account, bill,
  goal and debt forms, and when an entry is saved (10 ÷ 3, conversions).
  - Seen working: tests; iOS simulator: account form with such a balance,
    €10 ÷ 3 saved as €3.33 and $3.56; S26 demo build: 10 ÷ 3 gives 3.33.
- A minus balance could not be saved from the account numpad.
  On an empty field, minus now starts a negative balance.
  - Seen working: iOS simulator and S26 demo build (field only; the account
    itself was not saved).
- A sum still being typed (10/3) counted as its first number in the line
  above the numpad, the category guess and the account picker.
  - Seen working: S26 demo build: the line above the numpad; the picker
    warns at 600 and not at 600/4 on an account with $180.
    The guess from the amount never reaches the screen: the last used
    category wins over it.
- The tick in the account picker covered part of the amount. Now on the
  icon.
  - Seen working: S26 demo build.
- "May go negative" and "available" in the account picker
  were English in every language. Machine translated.
  - Seen working: iOS simulator in German.
- iPhone, light theme: the calendar was white on white and so was the clock
  at the top. The calendar bug is in 1.4 too.
  - Seen working: iOS simulator, light and dark.

Screens:

- Split: bars move in hundredths of the total, rounded down to a 1/2/5
  figure and never finer than a cent; the far end takes everything.
  - Seen working: iOS simulator: the step reads 1.00, 0.01 and 0.01 for
    totals of 100, 1 and 0.10; unit test for the rest.
  - Seen working: S26 demo build: total 100, a bar dragged to 39 and 67.
- Add screen: one action row under the amount (date, Note, Split,
  Camera) in place of the note field. A note that exists shows its text,
  because notes drive the category suggestions. Note, Split, event
  and camera are icons only (owner, 2026-12-25); a chosen event shows its
  name, because Flow can choose it by date.
  - Seen working: iOS simulator: expense, transfer, with a note, with an
    event, German, Russian; S26 demo build: typing a note.
  - Seen working: S26 demo build: Split, event and Camera buttons (the
    camera opens; no picture taken).
  - Seen working: iOS simulator: a scheduled date with an event in German
    (it was cut off; it shrinks now). S26 demo build: two currencies, a
    note and the budget line together; the last numpad row was under the
    navigation bar, the empty space above the date is gone.
- Today in one tap: in Activity and its breakdown while another month is
  shown (Plan had it), and in every date picker (add, split, events,
  goals), which now share one component.
  - Seen working: S26 demo build: Activity from October back to December,
    the date dialog on the add screen; the button in the breakdown.
    Pickers in split, events and goals too. iOS simulator: all of them
    seen (opened by a temporary edit, not by hand); Today run by a script.
    Tapped by hand on iOS (owner, 2026-12-25).
- Activity: an arc with total expenses inside, income, percent left and
  spend per day below. Measured against expected income, since Flow has
  no overall monthly budget. No second ring: it would repeat the arc.
  Built. Green to 80% of income, yellow to 100%, red above. A finished
  month uses only what came in. The rule for expected income is now one
  function shared with Home and the widget (`useRecurringIncome`).
  - Seen working: iOS simulator: this month, a finished month, over
    income, no income, a nine-digit amount; German, Russian, Kazakh. S26
    demo build, light theme: this, last and next month, text at 1.5×.
- The monthly recap card and the streak it showed are removed (owner,
  2026-12-25): the arc shows the same month. Its button on the Activity
  card now opens the breakdown, and the "See breakdown" link is gone.
  - Seen working: S26 demo build: the button opens the breakdown.
- Accounts: this month's change on the left of the card, the trend line
  on the right. Built.
  - Seen working: iOS simulator, also seven digits in German; S26 demo
    build.
- Home, after the owner's mock (2026-12-25): Safe to spend, the month's
  arc (the same figures as Activity, from one hook), and one wide, low
  card for what needs attention, the most urgent first, swipe for the
  next, dots for how many: overdue bills (one card), bills due within
  three days with date and account, a budget that ran over, a category
  far above its usual month, the running event. Orange or red by urgency,
  an event stays neutral; no card when there is nothing to say (it
  replaced small tiles the same day, after a second mock by the owner).
  The last three entries sit below it
  in one card without a heading. The separate event card left Home; the
  daily bars moved into the opened Safe to spend card.
  Their scale bends above twice the typical day, so rent does not
  flatten the rest. A bill shows in its own currency; cards are white
  in the light theme.
  - Seen working: iOS simulator: dark, light, German, a new profile
    without data, one and three overdue bills, a bill in euros, very large
    text, nothing to warn about. S26
    demo build, by tapping: the opened card with its bars, Open Plan, the
    month card, its chart button, the overdue tile, hiding a tile.
    The recent entries: iOS simulator, light, dark and German; S26 by
    finger: scrolling to the third, tap to edit, a new entry and a
    transfer appearing, swipe to delete. The bent bar scale: iOS
    simulator only (no rent-sized day in the S26 data).
    The wide card: iOS simulator in light and dark, a long name, very
    large text; S26 by finger: swipe, × on the last card, tap.
- Sample data: a renter with a positive net worth, bills before today
  paid, budgets that fit the spending, three subcategories under Food and
  nothing dated later than now (Home and Activity disagreed by such an
  entry).
  - Seen working: iOS simulator, English.
- The current colour themes stay; the mockup's lime is not adopted.

- A swiped entry row stayed open after "repeat" or a cancelled delete.
  - Seen working: S26 demo build, both; iOS simulator: repeat.

Features (moved here from 1.6 on 2026-12-25, owner; the bugs and screens
above are done and wait for these):

- Subcategories, one level deep, Pro. They inherit the category's icon,
  colour and budget. One tap still picks the category; subcategories are
  offered as chips on the add screen. Shown as "Category › Subcategory"
  in Activity, found by search, usable in Split.
  Built 2026-12-25: a `subcategories` table and `transactions.
  subcategory_id`; totals and budgets still go by category alone. Made
  and edited in the category's edit window; chips on the add screen and
  in Split (one per category) once a category has any; a second filter
  row in Activity; shares in the breakdown; a CSV column; in the backup.
  Making one needs Pro, using one that exists does not.
  Added the same day (owner): a picked category that has none shows one
  "+ New subcategory" chip on the add screen, for everyone; without Pro
  it opens the Pro page. Not for a category the app only guessed.
  - Seen working: Android emulator, by tapping: the chip without Pro, with
    Pro (made one, it was selected), S26 size, large text.
- Bug (owner, 2026-12-25): an expense category stayed picked after
  switching to Income, showed its subcategories and would have been saved
  on the income; the app's guesses did the same. A category now counts
  only for its own type (`utils/entryCategory.ts`, tested), and ✓ with no
  category opens the category list. The date on the add screen keeps its
  space next to a trip's name.
  - Seen working: Android emulator, by tapping: Food, Income, back to
    Expense; ✓ on Income; the date at three sizes.
  - Seen working: iOS simulator: all of these screens; moving an entry to
    another category, rename, delete and backup restore run by a script.
    S26 demo build, by tapping: make, rename, delete, Pro gate, the add
    screen with a note, tags and subcategories all open, a Split with
    one, search, the filter row, "repeat" keeping it.
  - CSV: the query was run on a copy of the sample data; the exported
    file itself was not opened.
- The Pro page keeps its price and buy button at the bottom of the
  screen; with nine features listed they had slid out of view.
  - Seen working: S26 demo build, with and without Pro.
- Tags, global across categories: 3 free, unlimited with Pro. Created,
  renamed, merged and deleted in one place; a quick row on the add
  screen; chips in Activity's rows and filter bar.
  Built 2026-12-25: `tags` and `transaction_tags` tables, a # button and
  tag row on the add screen, carried into Split and "repeat", shown on
  every entry row, found by search, filter in Activity, Settings → Tags,
  a tags column in the CSV. Backup format is now version 5: a 1.4 app
  refuses a 1.5 backup and says it is too new.
  - Seen working: iOS simulator: add row, Activity rows and filter,
    Split, edit sheet, paywall; backup restore run by a script, also a
    version 4 backup without tags. S26 demo build, by tapping: making a
    tag from the add screen, an existing name picks that tag, changing an
    entry's tags, search, rename onto an existing name, merge, delete,
    the fourth tag without Pro from both places, the Settings row,
    "repeat" keeping the tag, a Split over two categories tagging both.
    Repeat and Split also on the iOS simulator, run by a script.
  - CSV: the query was run on a copy of the sample data; the exported
    file itself was not opened.
- Tags and subcategories that already exist stay visible without Pro
  (for example after restoring a backup). Both go into the backup file.

Release work, started on Saken's word on 2026-12-25:

- Version 1.5.0, iOS build 7, Android version code 7. New listing texts
  and eight new pictures in all twelve languages on both stores.
- Play: bundle 7 published to the internal track and checked by Saken
  from the store install, then submitted for production on 2026-12-25 at
  100%, all countries, together with the new store listing. Managed
  publishing is off, so it goes live on approval.
- Play's short description no longer says "no ads": Play flagged it as a
  price or promotion word and may not promote the app.
- App Store: version 1.5 with build 7, texts, pictures and review notes
  submitted by Saken on 2026-12-25; state "Waiting for Review". It
  releases automatically after approval.
  - Not checked: the store build itself was not run on an iPhone; the
    main screens were seen in a development build on the simulator.

## Released — 1.6 (2026-12-25)

Was 1.7 until subcategories and tags joined 1.5 (2026-12-25). It comes
after the new screens so that they are mirrored only once.

- Right-to-left support. Started 2026-12-25 on branch `rtl-trial`. The
  trial found that React Native mirrors most of the layout by itself, and
  that Arabic, Persian, Hebrew and Urdu could already be picked in
  Settings in 1.5 and earlier, with these faults, now fixed on the branch:
  - Months were Hijri in Arabic (December showed as Rajab) and Persian in
    Persian; digits were mixed. Now Gregorian and 0-9 everywhere; the
    "Arabic digits" setting is gone.
  - Three different rules decided the direction, and Settings flipped it
    for Arabic only. Now one rule (`utils/intlLocale.ts`).
  - Arrows, switches, month swipes, the Split slider, arcs, line charts,
    the sideways pages (Categories opened Income under the Expense tab),
    text fields, minus signs and the currency symbol's side.
  - Seen working: iOS simulator, sample data: main screens in Arabic,
    four of them in Urdu. English compared with `dev` pixel by pixel on
    ten screens: unchanged, except net worth amounts now stay on one line.
  - Seen working: S26, Flow Demo, Arabic, 2026-12-25: language change
    from Settings and back to English, month swipes, row swipes (repeat
    and delete shown), warning cards, Categories paging and drag, Split
    bars, category and bill sheets, light theme. Found and fixed there:
    the symbol's side in the Add screen's big amount and in Activity's
    category chips.
  - Seen working: test emulator, 2026-12-25: first start in Arabic and
    Urdu (the layout now flips right after the language is chosen, not at
    the end), Urdu screens, dragging accounts, tabs and pinned
    categories, both widgets at their first size in both languages on an
    English phone (they now follow Flow's language, not the phone's), the
    month PDF in both languages, the year PDF in Urdu (export only).
  - PDF report: translated into Arabic and Urdu, English for the rest.
    Bug fixed, live in 1.5: amounts in other currencies were printed and
    added up as if they were the main currency.
    Decided 2026-12-25: no 1.5.1, this and the Arabic fixes ship with 1.6.
  - Not checked: the larger Android widget sizes right to left; iOS
    widgets on a phone (only drawn on the Mac from the same code); the
    PDF on iOS. Seen once and not again: two accounts blank for a moment
    after a drag that scrolled the page (emulator).
  - Sample data has Arabic and Urdu names (2026-12-25); not seen on a
    screen yet.
- Arabic, the thirteenth language, on top of that: app strings (complete
  on the branch, Urdu too: 66 texts were missing in each), both
  store listings and a set of captioned screenshots. Machine translation
  only, like the other twelve (decided 2026-12-09).
  - Digits: Western (123) everywhere, in Arabic and Urdu alike (decided
    2026-12-09). Banking apps in the Gulf mostly do this, North Africa
    uses them anyway, and the number pad, typed amounts and CSV export
    then need no second digit set. In code: format with the locale's
    `-u-nu-latn` variant, since plain `ar` gives Arabic-Indic digits in
    several countries.
  - Currency: where the language puts it, which is after the amount
    with the currency's own symbol (100.00 ر.س), the same locale
    formatting the other languages get. Settings → currency format
    already lets a user choose the other order.
- Urdu, the fourteenth, after Arabic: the layout work is shared, so it
  is translation, listings and screenshots. Machine translation only.
  Expected return is small (many Urdu speakers use English phones;
  few purchases from Pakistan); it is here because it is cheap once
  right-to-left works.
- Both languages for Amanah as well, when that flavor is next built.

Release work, started on Saken's word on 2026-12-25:

- Version 1.6.0, iOS build 8, Android version code 8. Arabic and Urdu
  listings with eight pictures each on both stores; notes in all
  fourteen languages.
- Play: bundle 8 published to the internal track by Saken; the
  production release (100%) and the two new listings submitted by Saken,
  in review.
- App Store: 1.5 was withdrawn from review on Saken's word and never
  reached the App Store; 1.4 goes straight to 1.6, so What's New covers
  both. Build 8 attached; submitted by Saken.
  - Seen working: the Play build, installed fresh on the test emulator:
    first start in Arabic, making an account, saving a purchase.
  - Seen on the iOS simulator, development build only: eight screens in
    Arabic and Urdu with sample data.
  - Seen working: a release version of the same code on a clean iOS
    simulator, by tapping, after submitting: first start in Arabic (it
    reloads and goes on at the currency), making an account, saving a
    purchase, reopening the app, the month PDF.
  - Found there, in build 8, and fixed in iOS build 9: the account step of
    the first start sat against the screen edge right to left; the large
    widget was cut off at the top and bottom on a small iPhone; the PDF's
    colour dots by category were missing.
  - Seen working on the simulator with the fixes: those three; first start
    and the four tabs in Urdu; changing the language in Settings (Urdu,
    English, Arabic); the Safe to spend widget in Arabic in three sizes.
  - 2026-12-25: 1.6 with build 8 withdrawn from Apple's review; the owner
    submitted it again with build 9, since approved (reported by Saken). Android stays at build 8.
  - Not checked: build 9 itself on an iPhone; the Quick add and Lock Screen
    widgets in Arabic on iOS.

## Done — 1.6.1 (submitted 2026-12-26, withdrawn 2026-12-27, ships inside 1.6.2)

Asked for by Saken on 2026-12-26 (as "1.5.1"; the stores need a number
above 1.6).

- The currency sign is the same everywhere; with USD it already was. Three
  causes, all fixed: the headline font had only $ € £ ¥, so ₸ ₽ ₺ ₹ came
  from another font (now added to it, `scripts/merge-fonts.py`); short
  amounts always put the sign in front, whatever the language or the chosen
  format; with no format chosen the iPhone wrote "KZT" for ₸.
- Safe to spend on Home and the month summary on Home and Activity: no
  decimals from 100, thousands from 10 000 (63.6k), whole thousands from
  100 000 (634k, 1234k).
  Safe to spend is rounded down, never up. Opening its card shows exact
  amounts in the breakdown.
  - Seen working on the iOS simulator in tenge: Home, Activity and Accounts
    in Russian, English, and with a format chosen; Home in Urdu in dollars.
  - Seen working on the S26 (Flow Demo): the closed and the opened Safe to
    spend card in dollars and tenge; Activity and Accounts in tenge.
- Changing the main currency keeps what everything is worth. "No currency"
  used to mean "the main currency of the moment", so a 2,400 dollar bill
  became 2,400 tenge; now the old currency is written onto accounts, bills,
  income, goals, debts, event and category budgets first, and the net worth
  history is converted at today's rate (`utils/db/currencyChange.ts`). An
  empty, unused account follows the new currency.
  - Seen working on the S26 (Flow Demo), dollars to tenge and back: Home,
    Accounts, and in Plan bills, income, budgets, goals, debts, events. All
    totals at one rate; the way back gives the same cents.
  - Someone who changed currency in an older version keeps the wrong
    amounts: which ones were meant cannot be told afterwards.
- The Open Plan link in the opened Safe to spend card is gone; Plan is in
  the bottom bar.
- The "Convert budgets?" question on a currency change speaks the app's
  language, all 50 (machine translated).
  - Seen working on the iOS simulator in Russian, German, Urdu and English;
    both answers, and converting to tenge and back gives the same budgets.
  - Still English: rare error messages and some screen reader labels.
- Seen working on the iOS simulator (iPhone 17 Pro Max, development build),
  2026-12-26: dollars to tenge and back through Settings; Home, Accounts,
  Plan bills, income, goals, debts and events; budgets in tenge.
- An account in another currency says "USD" under its name on iOS too, not
  "Usd". Seen working on the iOS simulator; in iOS build 11 only, Android
  always showed it right.
- Release work, started 2026-12-26: version 1.6.1, iOS build 12, Android
  version code 10; notes in 14 languages (machine translated). Demo switches
  checked off in both store builds. Not checked: the store builds
  themselves on a phone.

## In release — 1.6.2 (design approved and built 2026-12-27)

Design and pictures: `docs/superpowers/specs/2026-12-27-home-1.6.2-design.md`.

- [x] Safe to spend card: shorter, days include today, ends in projected
  savings. Seen on the S26 (Flow Demo, English), the Android emulator (Urdu,
  English) and the iPhone simulator (English, German, Russian). The sums are
  in `utils/safeToSpend.ts`, tested, and shared by Home and the widget.
- [x] Widget: one answer, the next or overdue bill, a + button. Android on the
  emulator: small, wide, one row high, tomorrow, January 1, and past the seven
  days ("Open Flow to update"). On the S26 (Flow Demo): 2x2, and full width at
  one, two and three rows; top categories only from three rows, bigger type
  below that (Saken, 2026-12-27). iPhone on the simulator: medium with real
  numbers, small and large in the gallery with sample numbers.
- [x] Hide amounts: an eye button on Home and Accounts. Seen on the S26 on all
  tabs, an account's page and net worth, and after closing the app; on the
  widget on both systems.
- [x] From feedback (Saken agreed, 2026-12-27): the month's projection counts
  unpaid bills; Avg/day uses finished days and says "with bills"; "Counts X
  not received yet" while income is awaited; an overdue bill also on the small
  and one-row widgets, not on the Home card (it has its own tile); no plus or
  minus beside hidden amounts; readable greys in every theme; "1 foreign
  account". Seen on the S26, the emulator (light, large text, income awaited)
  and the iPhone simulator (English, Russian, Kazakh; small and medium widget).
  Turned down: counting only received income, comparing the projection with
  last month's total.
- Not seen on a screen: the amber and red verdicts, the first three days of a
  month (tests only), the iPhone Lock Screen widget, the other languages.
- [x] New store pictures of Home and every other screen, 14 languages,
  2026-12-27. Plan is the earlier picture except in Arabic and Urdu: late in a
  month every sample bill is paid and the list is empty. There is no store
  picture of the widget.
- [x] Release work, 2026-12-27. Play: live. App Store: submitted, in Apple's
  queue. Demo switches checked off in both builds.

## In release — 1.6.3 (design approved and submitted 2026-12-28)

From Lokesh's feedback, agreed with Saken. Transfers are neither spending nor
income: no total or summary card changes. All of it is free.

- [x] Bug: an account's page, and Activity filtered by account, listed only
  transfers going out. Both sides now, with + and −; between two currencies
  the account's own amount comes first.
- [x] Account page: a month card with arrows (income, expenses, transferred in
  and out) and 1m on the balance chart (the last 30 days).
- [x] Activity: a Transfers chip with the month's total, after search; hidden
  in a month without transfers.
- [x] Breakdown: a Transfers section under the categories, one line per
  from → to pair; a tap opens those transfers.
- [x] Account chart: scheduled entries no longer count as if they had happened;
  their rows say "Scheduled". Hidden amounts: no + or − before the stars there.
  Delete account: the warning counts all transactions, not the 50 loaded.
- [x] Scrolling Activity and an account's list no longer opens a row's delete or
  repeat: 30 points sideways are needed, and up or down movement goes to the
  list (`patches/react-native-gesture-handler`; Accounts rows too). Before and
  after compared on the S26 with the same curved thumb movement.
- Sums in `utils/transfers.ts`, tested. Seen on the iPhone simulator: English,
  Greek (amounts hidden), Arabic; two currencies.
- [x] Seen on the S26 (Flow Demo, 2026-12-27 phone time): chip, breakdown, account
  page, 1m, month arrow, account filter, hidden amounts, delete warning.
- [x] Release work, started 2026-12-28. Saken withdrew 1.6.2 from the App Store
  for it. Android code 12: on Play's internal track, production release
  prepared. iOS build 14: attached to 1.6.3, every text and the 1.6.2 pictures
  in place (the pictured screens did not change). Saken submitted both.

## Next build — 2.0

Planned as 1.6.4; Saken made it 2.0 on 2026-12-28.

- [x] Accounts, Show archived: the Transfer and Adjust buttons showed through
  the faded card (reported by Saken from the S26, 2026-12-28). Only the card's
  contents fade now; excluded accounts had the same fault. An archived account
  no longer slides open, since transfers don't offer archived accounts. Seen on
  the iPhone simulator.
- [x] The same seen on the S26, in the dark theme (2026-12-28).
- [x] Cash flow: its own page instead of the same chart again (drawing agreed
  by Saken 2026-12-28). Saved in the period and its part of income, a column
  per month, and for the tapped month what changed against the month before;
  the running month is compared with the same days only. Opens with the card's
  period. New texts in 50 languages by machine. Seen on the iPhone simulator:
  light, dark, amounts hidden, German, Arabic, All, the jump to Activity.
- [x] The Cash flow page seen on the S26: months, All, amounts hidden, the jump
  to Activity (2026-12-28).
- [x] Cash flow: the last link touched the S26's button bar; space added, seen
  on the S26 (2026-12-28).
- [x] Safe to spend, opened: a "See cash flow" link under the daily bars. The
  running month on the Cash flow page shows Home's verdict ("On track to save
  ~…"), since unpaid bills make it differ from what is saved so far. Seen on
  the S26 and on the iPhone simulator, also in Arabic with amounts hidden
  (2026-12-28). The screen reader action for the link is not tried.
- [x] Net worth: redesigned as a pair with Cash flow (drawing agreed by Saken
  2026-12-28). A column per month, and for the tapped month which accounts
  moved it, with "Other changes" for what they do not explain; an account opens
  its page. Fixed with it: hidden amounts still showed the percentage (page and
  Accounts card) and real bar heights; "All" squeezed 25 months into one width;
  the first history calculation put entries from a month's last day into the
  next month (new profiles only, stored history is left as it is). New texts in
  50 languages by machine. Seen on the iPhone simulator: light, dark, amounts
  hidden, Arabic, All, an account and back.
- [x] Net worth seen on the S26: opens with the card's period, All, an older
  month, an account and back (2026-12-28).
- [x] Accounts card, Cash flow side, amounts hidden: income bars are grey and
  equally high. Seen on the S26 (2026-12-28).
- [x] Accounts, overview card tidied (drawing agreed by Saken 2026-12-28):
  Cash flow shows one figure, saved per month and its part of income, with the
  full page's bars; Net worth has month names, and assets and debts are in the
  tiles only. Both sides are equally high, the periods sit beside the switch
  (below it where words are long). Seen on the iPhone simulator (light, dark
  and hidden, Greek, Swahili, Arabic) and on the S26 (dark, hidden).
- [x] Account balance, new full page and calmer small chart (drawing agreed by
  Saken 2026-12-28): every day's balance instead of one a week (lowest and
  highest were wrong), dates, a zero line, a finger on the chart shows that
  day, month by month with what came in and went out. Opens with the period
  picked on the account page. "Since" on the account page is the real first
  entry, not the oldest of the 50 loaded. Drawn with SVG: the chart library
  sometimes stayed empty on the S26. Seen on the iPhone simulator (light,
  Greek in dark, Arabic, hidden, debt, euro, no entries) and the S26 (dark,
  hidden, 8 of 8 openings drawn).
- [x] Net worth and Cash flow pages: a switch between the two on top, as on the
  overview card (asked by Saken 2026-12-28). Period and tapped month stay when
  switching; the overview card shows the side picked last. Opening Cash flow
  from Safe to spend alone does not turn the card over. Account page: a debt
  has its minus. Seen on the iPhone simulator (also French, Swahili, Arabic)
  and on the S26, from the overview card and from Safe to spend.
- [x] Cash flow is the first side of the overview and the one shown until
  another is picked (Saken, 2026-12-28).
- [ ] Release work, started 2026-12-28: Google Play first, then the App Store
  (Saken withdrew 1.6.3 there for 2.0). Android code 13, iOS build 15. Store
  picture 7 shows Cash flow; the other seven are those of 1.6.2. Sent to
  Google 2026-12-28; the App Store version is ready for Saken to submit.

## Later

- Sync and household sharing, end-to-end encrypted. The subscription anchor;
  Pro included.
- Apple Watch, Wear OS (home screen widgets shipped in 1.3).
- AI monthly review and spike explanations (API cost, so subscription).
- Trip cost splitting with friends; shared events.
- Split a saved entry: the parts replace the original, which today can only
  be split while adding it.
- Reports: yearly PDF, tax CSV packs, scheduled backups to Drive / iCloud.

## Growth levers (no ad spend)

Baseline 2026-11: ~15 installs/month with no marketing. Finance apps
convert 2–5% of installs to a paid tier, so installs matter more than the
paywall.

Done with 1.3.0: captioned screenshots (eight per language, composed by
`scripts/store-shots.py`), localized listings in twelve languages, and the
listing copy rewritten around search terms. Left:

1. **Rating prompt** — built for 1.4.
2. **Onboarding → first minute** — built for 1.4.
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
