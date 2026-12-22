// Tells phones that our invitations open in our apps. Both read these addresses over https.
import settings from "../app-settings.json";
import { reply } from "./reply";

const { appId, appleTeamId, androidCertificates } = settings;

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

/** Null for any other address. Until app-settings.json is filled in, there is nothing to say. */
export function appLinks({ pathname }: URL): Response | null {
  const file = Object.hasOwn(FILES, pathname) ? FILES[pathname] : null;
  if (!file) return null;
  const body = file();
  return body ? reply(body) : reply({ error: "Not found." }, 404);
}
