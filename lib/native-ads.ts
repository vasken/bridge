// The one advertisement, at the end of a hand in the phone apps; see components/app/SlipAd.tsx.
// It is general, never chosen for the person, so the apps don't ask to track anyone.
import {
  AdMob,
  AdmobConsentDebugGeography,
  AdmobConsentStatus,
  BannerAdPosition,
  BannerAdSize,
  MaxAdContentRating,
} from "@capacitor-community/admob";
import { Capacitor } from "@capacitor/core";
import settings from "@/app-settings.json";

const RELEASE = process.env.NEXT_PUBLIC_RELEASE === "1";

/** For trying the consent form: APP_ADS_REGION=EEA npm run app:build. */
const region =
  !RELEASE && process.env.NEXT_PUBLIC_ADS_REGION === "EEA"
    ? { debugGeography: AdmobConsentDebugGeography.EEA }
    : {};
const consent = () => AdMob.requestConsentInfo(region);

let ready: Promise<boolean> | null = null;

/** Prepares Google's ads if that is allowed by now. It never asks anything. */
async function prepare() {
  const { canRequestAds } = await consent();
  if (!canRequestAds) return false;
  await AdMob.initialize({ maxAdContentRating: MaxAdContentRating.General });
  return true;
}

/** Whether ads may be shown. Until they may, such as offline, the next hand looks again. */
async function mayShow() {
  const allowed = await (ready ??= prepare()).catch((error) => {
    ready = null;
    throw error;
  });
  if (!allowed) ready = null;
  return allowed;
}

/** Asks for consent where the law wants it and the person hasn't answered yet. */
export async function askAboutAds() {
  const { status, isConsentFormAvailable } = await consent();
  if (status === AdmobConsentStatus.REQUIRED && isConsentFormAvailable) await AdMob.showConsentForm();
}

type Size = "BANNER" | "MEDIUM_RECTANGLE";
const options = (size: Size) => ({
  adId: settings.admob[Capacitor.getPlatform() === "ios" ? "ios" : "android"].banner,
  adSize: BannerAdSize[size],
  npa: true,
  // Showing oneself real ads gets an account closed.
  isTesting: !RELEASE,
});

/** Loads an ad without showing it. False if none may be shown. */
export async function loadAd(size: Size) {
  if (!(await mayShow())) return false;
  await AdMob.prepareBanner(options(size));
  return true;
}

/** Shows the ad that was loaded, `margin` above the phone's own bar. */
export function showAd(size: Size, margin: number) {
  let hidden = false;
  // One after the other, as the phone may still be putting the ad up.
  let last: Promise<unknown> = AdMob.showBanner({
    ...options(size),
    position: BannerAdPosition.BOTTOM_CENTER,
    margin,
  });
  const then = (next: () => Promise<unknown>) => {
    last = last.then(next).catch(console.warn);
  };
  return {
    hide(hide: boolean) {
      if (hide === hidden) return;
      hidden = hide;
      then(() => (hide ? AdMob.hideBanner() : AdMob.resumeBanner()));
    },
    remove: () => then(() => AdMob.removeBanner()),
  };
}

/** Whether the law gives this person a way to change their choice about ads. */
export const hasAdChoices = () =>
  consent().then(
    ({ privacyOptionsRequirementStatus: status }) => status === ("REQUIRED" as typeof status),
    () => false,
  );

export async function showAdChoices() {
  await AdMob.showPrivacyOptionsForm();
  ready = null; // They may have changed their mind.
}
