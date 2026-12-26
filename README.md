# Dragon Buddy Kids — Android Capacitor Project

Ready-to-build Android project wrapping the latest **Dragon Buddy Kids** HTML5/Canvas app (`www/index.html`) with the `window.DragonBilling` adapter ready for Google Play Billing (`com.android.vending.BILLING`).

- **App Name:** Dragon Buddy Kids
- **Package ID:** `com.dragonbuddy.kids`
- **Google Play SKUs configured in `www/index.html`:**
  - Subscription: `vip_dragon_club_monthly`
  - Gem Packs: `gems_50`, `gems_250`, `gems_700`
  - Coin Packs: `coins_500`, `coins_2000`, `coins_6000`
  - Exclusive Dragon Eggs: `egg_nebula`, `egg_solaris`, `egg_sakura`

---

## Option A: Build the `.apk` in GitHub Actions (No Local Install)

1. Unzip this folder and push it to a new GitHub repository (branch `main`).
2. Open the **Actions** tab and run **Build Dragon Buddy Kids APK** (it also runs automatically on push).
3. Download **`Dragon-Buddy-Kids-debug-apk`** from the workflow run's **Artifacts** section and install `app-debug.apk` on your Android phone.

---

## Option B: Build Locally in Android Studio

1. Run `npm install && npx cap add android && npx cap sync android`.
2. Add `<uses-permission android:name="com.android.vending.BILLING" />` from `android/app/src/main/AndroidManifest.snippet.xml` into `android/app/src/main/AndroidManifest.xml`.
3. Run `npx cap open android`, then click **Build → Build Bundle(s) / APK(s) → Build APK(s)** in Android Studio.

---

## Enabling Live Google Play Payments

In `www/index.html`, `window.DragonBilling` automatically detects `window.Capacitor.Plugins.Purchases` (RevenueCat) or the Digital Goods API (`https://play.google.com/billing`). Outside a live Play Store build, it falls back safely to **Demo Preview Mode**.
Before publishing to Google Play:
1. Create matching in-app products and the `vip_dragon_club_monthly` subscription in Google Play Console.
2. Configure your RevenueCat public Android SDK key (or Play Billing backend verification inside `verifyPurchaseWithBackend`).
3. Sign a release `.aab` (`./gradlew bundleRelease`) for Play Console upload.
