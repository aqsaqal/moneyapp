import 'dotenv/config';
import type { ExpoConfig } from 'expo/config';
import * as fs from 'fs';
import * as path from 'path';

// Load flavor-specific env file if ENVFILE is set; otherwise use defaults from shell env.
const envfile = process.env.ENVFILE ?? `.env.${process.env.APP_FLAVOR ?? 'generic'}`;
const envPath = path.join(__dirname, envfile);
if (fs.existsSync(envPath)) {
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

const flavor = process.env.APP_FLAVOR ?? 'generic';
const APP_GROUP = `group.${process.env.APP_BUNDLE_ID ?? 'com.moneyflow.generic'}`;
const isIslamic = flavor === 'islamic';

// Per-flavor branded icons — generated from scripts/generate-icons.py.
const ICON = `./assets/${isIslamic ? 'islamic' : 'generic'}/icon.png`;
const ADAPTIVE_ICON = `./assets/${isIslamic ? 'islamic' : 'generic'}/adaptive-icon.png`;
const SPLASH_ICON = `./assets/${isIslamic ? 'islamic' : 'generic'}/splash-icon.png`;
const SPLASH_BG = isIslamic ? '#0E2B25' : '#0F172A';

const config: ExpoConfig = {
  name: process.env.APP_NAME ?? 'Flow',
  slug: isIslamic ? 'amanah' : 'flow',
  scheme: process.env.APP_SCHEME ?? 'flow',
  version: '1.3.0',
  orientation: 'portrait',
  userInterfaceStyle: 'dark',
  icon: ICON,
  ios: {
    bundleIdentifier: process.env.APP_BUNDLE_ID ?? 'com.moneyflow.generic',
    // Signing team for automatic signing — prebuild writes it into the
    // Xcode project so `xcodebuild archive` works from a clean regen.
    appleTeamId: '7WFPU5WEG7',
    // Shared with the widget extension (targets/widget) for the snapshot.
    entitlements: { 'com.apple.security.application-groups': [APP_GROUP] },
    // Increment monotonically per upload to App Store Connect — see the
    // checklist in v2-features.md §1.1. version stays the marketing
    // string ('1.0.0'); buildNumber is what Apple uniques on.
    buildNumber: '5',
    supportsTablet: false,
    icon: ICON,
    requireFullScreen: true,
    infoPlist: {
      // iPhone-only — keeps App Store from demanding iPad screenshots.
      UIDeviceFamily: [1],
      // Flow only uses iOS-provided HTTPS (Apple's TLS) — that's exempt
      // under U.S. encryption export rules. Setting this to false here
      // makes App Store Connect skip the "App Encryption Documentation"
      // prompt on every single build upload.
      ITSAppUsesNonExemptEncryption: false,
      // Voice dictation is deferred to v1.1+. The NSMicrophone /
      // NSSpeechRecognition strings were intentionally removed so the
      // privacy nutrition label doesn't have to declare microphone use.
      // Phase 10m receipt OCR — image picker camera + library access.
      NSCameraUsageDescription:
        'Used to capture receipts. The photo stays on your device; on-device text recognition extracts the total and merchant. No image data leaves the device.',
      NSPhotoLibraryUsageDescription:
        'Used to import a receipt photo from your library so the app can read the total. The image is processed on-device.',
    },
    privacyManifests: {
      // Required-reason API declarations (Apple submission requirement, 2024+).
      // These cover MMKV/UserDefaults reads, SQLite/file timestamps, system
      // boot time used by JS performance.now(), and disk-space checks. None
      // of these access user data — they're system-info APIs Apple wants
      // explicitly justified.
      NSPrivacyAccessedAPITypes: [
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp', NSPrivacyAccessedAPITypeReasons: ['C617.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime', NSPrivacyAccessedAPITypeReasons: ['35F9.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace', NSPrivacyAccessedAPITypeReasons: ['E174.1'] },
      ],
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyCollectedDataTypes: [],
    },
  },
  android: {
    package: process.env.APP_BUNDLE_ID ?? 'com.moneyflow.generic',
    // Increment monotonically per submitted APK / AAB. Once a higher
    // versionCode lands in Play Console you can never re-upload a
    // lower one for that track.
    versionCode: 5,
    adaptiveIcon: {
      foregroundImage: ADAPTIVE_ICON,
      backgroundColor: SPLASH_BG,
    },
    // Voice dictation deferred to v1.1+ — RECORD_AUDIO was removed so
    // the Data safety form doesn't have to declare microphone usage.
    // We *don't* declare READ/WRITE_EXTERNAL_STORAGE — scoped storage
    // (API 30+) makes them ineffective and Play Console flags them.
    // We also exclude SYSTEM_ALERT_WINDOW (some legacy deps merge it in).
    permissions: [
      'android.permission.CAMERA',
    ],
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ],
    // Disable Auto Backup + Device Transfer for the financial DB. Without
    // this, `adb backup` (or any MDM that takes a full backup) extracts
    // the unencrypted moneyflow.db and MMKV in the clear.
    allowBackup: false,
  },
  plugins: [
    // Camera is optional hardware (receipt scanning only) — see plugins/.
    './plugins/withOptionalCamera',
    'expo-router',
    // Launch screen (the top-level `splash` field is gone from the config type).
    ['expo-splash-screen', { image: SPLASH_ICON, imageWidth: 200, resizeMode: 'contain', backgroundColor: SPLASH_BG }],
    'expo-font',
    'expo-sqlite',
    'expo-notifications',
    'expo-local-authentication',
    'expo-localization',
    'expo-iap',
    '@bacons/apple-targets',
    [
      'expo-build-properties',
      {
        android: {
          // Jetifier is harmless and covers any legacy AAR deps that
          // still ship with non-AndroidX classnames.
          enableJetifier: true,
          // R8 minification + resource shrinking in release builds. Play
          // flagged "DEX code optimization below threshold" (obfuscation
          // 1%, fix by Feb 2027). Libraries ship their own consumer keep
          // rules; the extras below cover the ones that reflect at runtime.
          enableProguardInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
          extraProguardRules: [
            '-keep class com.tencent.mmkv.** { *; }',
            '-keep class com.google.mlkit.** { *; }',
            '-dontwarn com.google.mlkit.**',
            '-keep class com.shopify.reactnative.skia.** { *; }',
            '-keep class expo.modules.** { *; }',
          ].join('\n'),
        },
        ios: {
          // @react-native-ml-kit/text-recognition's pod requires 15.5; SDK 58 itself needs 16.4
          // minimum; default Expo target is 15.1 which fails pod install.
          deploymentTarget: '16.4',
        },
      },
    ],
  ],
  experiments: { typedRoutes: true },
  extra: {
    flavor,
    appName: process.env.APP_NAME,
    primaryColor: process.env.PRIMARY_COLOR,
    featuresIslamic: process.env.FEATURES_ISLAMIC === 'true',
    appGroup: APP_GROUP,
  },
};

export default config;
