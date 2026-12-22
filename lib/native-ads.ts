// The one advertisement, on the results page of the phone apps; see components/app/ResultsAd.tsx.
// It is general, never chosen for the person, so the apps don't ask to track anyone.
import {
  AdMob,
  AdmobConsentDebugGeography,
  AdmobConsentStatus,
  BannerAdPluginEvents,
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

/** Asks for consent where the law wants it, before anything else is sent to Google. */
async function prepare() {
  let info = await consent();
  if (info.status === AdmobConsentStatus.REQUIRED && info.isConsentFormAvailable)
    info = await AdMob.showConsentForm();
  if (!info.canRequestAds) return false;
  await AdMob.initialize({ maxAdContentRating: MaxAdContentRating.General });
  return true;
}

/** Whether ads may be shown. Offline it can't be known, so the next hand asks again. */
const mayShow = () =>
  (ready ??= prepare().catch((error) => {
    ready = null;
    throw error;
  }));

/**
 * Puts the banner `margin` above the phone's own bar, and reports its height whenever that
 * changes: 0 while there is none. Returns what takes it away.
 */
export function showBanner(margin: number, onHeight: (height: number) => void): () => void {
  let gone = false;
  const listening = AdMob.addListener(BannerAdPluginEvents.SizeChanged, ({ height }) => {
    if (!gone) onHeight(height);
  });
  const show = async () => {
    if (!(await mayShow()) || gone) return;
    await AdMob.showBanner({
      adId: settings.admob[Capacitor.getPlatform() === "ios" ? "ios" : "android"].banner,
      adSize: BannerAdSize.ADAPTIVE_BANNER,
      position: BannerAdPosition.BOTTOM_CENTER,
      margin,
      npa: true,
      // Showing oneself real ads gets an account closed.
      isTesting: !RELEASE,
    });
    if (gone) await AdMob.removeBanner();
  };
  // Without an ad the game is only better.
  show().catch(console.warn);
  return () => {
    gone = true;
    void listening.then((listener) => listener.remove());
    AdMob.removeBanner().catch(() => {});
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
