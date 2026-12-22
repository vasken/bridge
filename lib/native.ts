// What the phone apps ask the phone for. Load it with `import("@/lib/native")`, and only
// `if (isApp)`: next.config.ts leaves it out of the website.
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { Share } from "@capacitor/share";
import { SecureStoragePlugin } from "capacitor-secure-storage-plugin";

/** Null if nothing is kept under this key. */
export const recall = (key: string): Promise<string | null> =>
  SecureStoragePlugin.get({ key }).then(({ value }) => value, () => null);

/** Keeps a secret where other apps and backups can't read it. */
export const keep = (key: string, value: string) => SecureStoragePlugin.set({ key, value });

export const vibrate = (what: "card" | "turn") =>
  Haptics.impact({ style: what === "turn" ? ImpactStyle.Medium : ImpactStyle.Light });

export async function share(link: { title: string; url: string }) {
  await Share.share(link).catch((error) => {
    // Closing the sheet is not a failure.
    if (!/cancel/i.test(String(error))) throw error;
  });
}

export { askAboutAds, hasAdChoices, loadAd, showAd, showAdChoices } from "./native-ads";
