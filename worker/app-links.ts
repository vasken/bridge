// Tells phones that our invitations open in our apps. Both read these addresses over https.
import settings from "../app-settings.json";
import { reply } from "./reply";

const { appId, appleTeamId, androidCertificates, admob, adsense } = settings;

const FILES: Record<string, () => unknown> = {
  "/.well-known/apple-app-site-association": () =>
    !/^X+$/.test(appleTeamId) && {
      applinks: { details: [{ appIDs: [`${appleTeamId}.${appId}`], components: [{ "/": "/t/*" }] }] },
    },
  "/.well-known/assetlinks.json": () =>
    androidCertificates.length > 0 && [
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: appId,
          sha256_cert_fingerprints: androidCertificates,
        },
      },
    ],
};

/** Tells advertisers that Google sells our ads. The last part is Google's own id. */
function sellers(publishers: string[]) {
  return new Response([...new Set(publishers)].map((id) => `google.com, ${id}, DIRECT, f08c47fec0942fa0\n`).join(""), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

/** Null for any other address. Until app-settings.json is filled in, there is nothing to say. */
export function appLinks({ pathname }: URL): Response | null {
  if (pathname === "/app-ads.txt")
    return sellers(Object.values(admob).map(({ app }) => app.slice("ca-app-".length).split("~")[0]));
  if (pathname === "/ads.txt" && adsense.client) return sellers([adsense.client.slice("ca-".length)]);
  const file = Object.hasOwn(FILES, pathname) ? FILES[pathname] : null;
  if (!file) return null;
  const body = file();
  return body ? reply(body) : reply({ error: "Not found." }, 404);
}
