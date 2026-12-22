"use client";

import * as React from "react";
import { isApp } from "@/lib/platform";
import { ADSENSE } from "@/lib/site";
import css from "./Site.module.css";

type AdsWindow = {
  adsbygoogle?: object[] & { requestNonPersonalizedAds?: 0 | 1 };
  googlefc?: { callbackQueue?: object[]; showRevocationMessage?: () => void };
  __tcfapi?: (
    command: "addEventListener",
    version: 2,
    callback: (data: { gdprApplies?: boolean }, success: boolean) => void,
  ) => void;
};
const ads = () => window as AdsWindow;

/** Google's script, fetched with the first ad and never before. It also asks for consent. */
let script: Promise<void> | null = null;
function loadScript(client: string) {
  return (script ??= new Promise<void>((resolve, reject) => {
    (ads().adsbygoogle ??= []).requestNonPersonalizedAds = 1;
    const tag = document.createElement("script");
    tag.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`;
    tag.async = true;
    tag.crossOrigin = "anonymous";
    tag.onload = () => resolve();
    tag.onerror = () => {
      script = null;
      tag.remove();
      reject(new Error("The ad script didn’t load."));
    };
    document.head.append(tag);
  }));
}

/**
 * The website's one ad. Google forbids ads in floating boxes and warns about buttons such as
 * "Next" beside them, so it goes at the end of a page and never in the slip on the table.
 */
export function WebAd() {
  return !isApp && ADSENSE ? <AdUnit {...ADSENSE} /> : null;
}

function AdUnit({ client, unit }: { client: string; unit: string }) {
  const [blocked, setBlocked] = React.useState(false);
  const [asksConsent, setAsksConsent] = React.useState(false);

  React.useEffect(() => {
    let here = true;
    loadScript(client).then(
      () => {
        // Each push fills one place on the page, so there must still be one.
        if (here) ads().adsbygoogle!.push({});
      },
      () => here && setBlocked(true),
    );
    const consent = (ads().googlefc ??= {});
    (consent.callbackQueue ??= []).push({
      CONSENT_API_READY: () =>
        ads().__tcfapi?.("addEventListener", 2, ({ gdprApplies }, success) => {
          if (here && success) setAsksConsent(!!gdprApplies);
        }),
    });
    return () => {
      here = false;
    };
  }, [client]);

  if (blocked) return null;
  return (
    <aside className={css.webAd} aria-label="Advertisements">
      {/* Google allows only this wording, or "Sponsored links". */}
      <p>Advertisements</p>
      <ins className="adsbygoogle" data-ad-client={client} data-ad-slot={unit} />
      {asksConsent && (
        <button type="button" onClick={() => ads().googlefc?.showRevocationMessage?.()}>
          Ad choices
        </button>
      )}
    </aside>
  );
}
