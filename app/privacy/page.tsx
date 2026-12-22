import type { Metadata } from "next";
import { Contact } from "@/components/site/Contact";
import css from "@/components/site/Site.module.css";
import { SitePage } from "@/components/site/SitePage";
import { isApp } from "@/lib/platform";

export const metadata: Metadata = { title: "Privacy" };

// What it says has to match worker/moderation.ts, lib/native-ads.ts and the forms described
// in docs/mobile-app.md.
export default function PrivacyPage() {
  return (
    <SitePage>
      <h1 className={css.heading}>Privacy</h1>
      <p className={css.lead}>
        No account needed. We don’t track you, and we don’t sell your data.
      </p>
      <div className={css.prose}>
        <h2>Your name</h2>
        <p>
          Other players can see your name at the table. At public tables, it also appears in the
          table list. You can use a nickname.
        </p>
        <h2>Game data</h2>
        <p>
          Shared tables save player names, cards and scores. Public tables are deleted about an
          hour after everyone leaves. Private tables are deleted about 30 days after their last
          use. Solo games stay {isApp ? "on your phone or tablet" : "in your browser"}.
        </p>
        <h2>Your player ID</h2>
        <p>
          {isApp
            ? "At public tables, a random ID saved on your device lets you return to your seat."
            : "At public tables, a cookie with a random ID lets you return to your seat."}{" "}
          It lasts 180 days, and we don’t know who it belongs to. Your name and settings are also
          saved {isApp ? "on your device" : "in your browser"}.
        </p>
        <h2>Reports and blocks</h2>
        <p>
          If you report or block another player, we save both player IDs. A report also has the
          reported player’s name, the reason and the time, and we get it by email. For the first
          week we keep a scrambled form of the reporter’s network address, so that one person can’t
          pose as several. Reports, blocks and suspensions are deleted from our server after 180
          days.
        </p>
        <h2>Ads</h2>
        {isApp ? (
          <p>
            Google AdMob shows one ad with the result of a hand. The ads are general, not chosen for
            you, and the app doesn’t use an advertising ID. To show ads, measure them and prevent
            fraud, Google receives your IP address, which gives a rough location, an ID for your
            device that covers only our apps, how the app runs, and the ads you see. Where the law requires it, we ask first, and
            you can change your answer under More.{" "}
            <a href="https://policies.google.com/technologies/partner-sites" className={css.textLink}>
              How Google uses this data
            </a>
          </p>
        ) : (
          <p>This website has no ads. Our apps show one from Google with the result of a hand.</p>
        )}
        <h2>Hosting</h2>
        <p>
          Cloudflare hosts {isApp ? "the tables" : "the site"} and checks for bots before you join a
          public table. It processes your IP address for this check.
        </p>
        <h2>Deleting your data</h2>
        <p>
          {isApp
            ? "Deleting the app deletes the games, scores and settings on your device."
            : "Clearing this site’s data in your browser deletes your player ID, scores and settings."}{" "}
          The rest is deleted by itself, as described above. To have it deleted sooner, write to us
          with the name you used and when you played.
        </p>
        <Contact />
      </div>
    </SitePage>
  );
}
