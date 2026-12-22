import type settings from "@/app-settings.json";

export type AppSettings = typeof settings;

/** Google's own ids for trying out adverts. Real ones must replace them before a release. */
const TEST_ADS = "ca-app-pub-3940256099942544";

/** What still has to be filled in before the app can go to the stores. */
export function unfinished(settings: AppSettings): string[] {
  const { admob } = settings;
  const problems: [boolean, string][] = [
    [settings.storeName.includes("PLACEHOLDER"), "storeName: the name shown in the stores."],
    [settings.appId.startsWith("com.example."), "appId: it can never change after the first upload."],
    [settings.siteUrl.includes(".workers.dev"), "siteUrl: your own domain."],
    [settings.contactEmail.endsWith("@example.com"), "contactEmail: where players can reach you."],
    [!/^(?!X+$)[A-Z0-9]{10}$/.test(settings.appleTeamId), "appleTeamId: from your Apple developer account."],
    [settings.androidCertificates.length === 0, "androidCertificates: SHA-256 fingerprints, from the Play Console."],
    ...Object.entries(admob).flatMap(([platform, ids]) =>
      Object.entries(ids).map(([kind, id]): [boolean, string] => [
        id.startsWith(TEST_ADS),
        `admob.${platform}.${kind}: still Google’s test id.`,
      ]),
    ),
  ];
  return problems.flatMap(([wrong, text]) => (wrong ? [text] : []));
}
