# The phone apps

The iPhone and Android apps are the same Next.js code as the website, exported to files and
wrapped with Capacitor 8. Solo play needs no connection. Shared tables use the same server.

## How it differs from the website

- `APP_BUILD=1` in `next.config.ts` makes the export. `*.app.tsx` files are pages only the app
  has; the website ignores them. Analysis, short links and the API are left out.
- `lib/platform.ts` knows whether this is the app. Phone features are in `lib/native.ts`, which
  the website’s build replaces with nothing: load it only with `import()` under `isApp`.
- Web views block our cookie, so the app keeps its signed guest ID itself and sends it in a header.
- An app stays old while the server moves on. If a change to `lib/table/protocol.ts` breaks old
  apps, raise `VERSION` and `MIN_VERSION` there; they then ask to be updated, and solo play
  goes on.
- An ad is loaded while a hand is played and shown only in the slip with its result:
  `components/app/SlipAd.tsx`.

## Building

Needs Node 22, Xcode 26 and Android Studio.

| Command | For |
| --- | --- |
| `npm run app:ios`, `npm run app:android` | Build and open in Xcode or Android Studio |
| `APP_SERVER=http://localhost:8790 npm run app:build` | An app that talks to a server on this Mac. For the Android emulator, also `adb reverse tcp:8790 tcp:8790` |
| `APP_ADS_REGION=EEA npm run app:build` | An app that asks for consent to ads, as in Europe |
| `npm run app:build -- --release` | The stores. It lists what is missing in `app-settings.json` |

Test builds always show Google’s test ads. Never tap a real ad in your own app: Google
closes accounts for it.

## Before the first release

In this order. Steps 1 to 6 can wait for nothing else.

### 1. Domain

Done for `bridgeseat.com`. For another domain:

1. Add the domain to Cloudflare.
2. In `wrangler.jsonc`, at the top level:
   `"workers_dev": true, "routes": [{ "pattern": "<domain>", "custom_domain": true }]`.
   Without `workers_dev` the old address, and every link sent so far, stops working.
3. Change `siteUrl` in `app-settings.json`, and `NEXT_PUBLIC_SITE_URL` in the `cf:deploy` script.

### 2. Names in `app-settings.json`

- `storeName`: see `store/listing.md`.
- `appId`: usually the domain backwards, such as `com.example.bridge`. **It can never change
  after the first upload.** Register it at developer.apple.com under Identifiers, with
  Associated Domains switched on.
- `appleTeamId`: developer.apple.com, Membership.
- `contactEmail`: shown publicly in the app, on the website and in the stores.

### 3. Android signing key

Done. The key is `~/.bridgeseat-signing/upload.jks`, with its password beside it; Gradle signs releases
with it. **Keep a copy of both files somewhere safe, such as a password manager.** Its SHA-256
fingerprint is in `androidCertificates`.

### 4. AdMob

1. Add an iPhone and an Android app, each with one banner ad unit (it serves both sizes we use). Put the four IDs in
   `app-settings.json`.
2. Privacy and messaging: make a European regulations message for both apps, with a “Do not
   consent” button, and publish it. Without it, players there see no ads.
3. Blocking controls: set the ad content rating to G, and block gambling.
4. After the next deploy, `https://<domain>/app-ads.txt` should match the line AdMob shows
   under Apps, app-ads.txt. The server makes it from the IDs above.

### 5. AdSense, for ads on the website

Optional. The website has no ads, and loads nothing from Google’s ad service, until this is done.
The ad is below the full review of a hand (`components/site/WebAd.tsx`). Don’t move it into the slip
on the table: Google’s rules forbid ads in floating boxes and beside buttons such as “Next”.

1. Do step 1 first, then add the domain in AdSense under Sites. Google reviews the
   site; it usually takes a few days, sometimes 2 to 4 weeks.
2. Put the publisher ID in `adsense.client` (`ca-pub-` and 16 digits) and deploy. `https://<domain>/ads.txt`
   then proves to Google that the site is yours. No ads show yet.
3. Leave Auto ads off, or Google puts ads on the table itself.
4. Privacy and messaging: publish a European regulations message for the site, with a “Do not
   consent” button.
5. Blocking controls: block gambling and other sensitive categories.
6. Make one Display ad unit, Responsive. Put its number in `adsense.unit` and deploy. The privacy
   page then describes the ads by itself.
7. Open a review with `?fc=alwaysshow&fctype=gdpr` in the address. Check that the message appears, that
   no ad loads before you answer, and that “Ad choices” brings it back.

### 6. Reports by email, Turnstile and secrets

`docs/shared-tables.md` has the steps, under “Reports and blocks” and “Deploying”. Do all of them
before turning on public tables. Version 1 of the apps goes out without them. Turnstile’s widget must list the new domain.

### 7. Try it on staging, then go live

1. `npm run cf:deploy:staging`, with its two secrets.
2. `APP_SERVER=https://<staging> npm run app:build`, and play from a real iPhone and a real
   Android phone. Send a report and follow the email’s link.
3. Read `/terms` and `/privacy`: they are your promises, and no lawyer has seen them.
4. Set `publicTables` to `true` in `app-settings.json` and `PUBLIC_TABLES` to `"on"`, and run
   `npm run cf:deploy`. Installed apps show public tables only after an update.
5. Open `https://<domain>/.well-known/apple-app-site-association` and
   `/.well-known/assetlinks.json`. Both should show the app’s ID.

### 8. Upload

1. `npm run app:build -- --release`
2. **iPhone:** `npx cap open ios`, choose Any iOS Device, Product, Archive, Distribute App. It
   appears in TestFlight.
3. **Android:** `./gradlew bundleRelease` in `android/`, then upload
   `app/build/outputs/bundle/release/app-release.aab` to a closed test in the Play Console.
4. **Then** copy Google’s own fingerprint from the Play Console (App signing) into
   `androidCertificates`, beside yours, and run `npm run cf:deploy` again. Google signs the app
   again with its own key, so invitations don’t open the app until this is done. The app needs
   no new build.
5. A **personal** Google account made after 13 November 2023 needs
   [12 testers for 14 days running](https://support.google.com/googleplay/android-developer/answer/14151465)
   before release. Start early.
6. Fill in both store pages from `store/listing.md`. Apple also asks whether you are a trader in
   the EU; if so, your address and phone number are shown there.

### To check on real phones

Simulators can’t show these: the speed of the computer players on an old phone, haptics,
invitations opening the iPhone app, the iPhone share sheet, and a weak connection.

## Later releases

Raise `version` and `build` in `app-settings.json`; `build` must grow with each upload. Deploy
the server first if the app needs it, then repeat step 8.
