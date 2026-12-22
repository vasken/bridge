import type { Metadata } from "next";
import { Contact } from "@/components/site/Contact";
import css from "@/components/site/Site.module.css";
import { SitePage } from "@/components/site/SitePage";
import { ADSENSE } from "@/lib/site";

export const metadata: Metadata = { title: "Privacy policy" };

// What it says has to match worker/moderation.ts, lib/native-ads.ts, components/site/WebAd.tsx and the forms described
// in docs/mobile-app.md.
export default function PrivacyPage() {
  return (
    <SitePage>
      <h1 className={css.heading}>Privacy policy</h1>
      <p className={css.lead}>
        BridgeSeat doesn’t require an account. This policy explains the data used by the app and website.
      </p>
      <p className={css.small}>Last updated: 22 December 2026</p>
      <div className={css.prose}>
        <h2>Your name</h2>
        <p>
          Other players can see your name at the table. At public tables, it also appears in the
          table list. You can use a nickname.
        </p>
        <h2>Game data</h2>
        <p>
          Solo games and scores are stored locally on your device or in your browser.
          Shared tables save player names, cards, scores and the IDs needed to reconnect players.
          Public tables are deleted after about an hour without any connections. Private tables
          are deleted after about 30 days without use. Private tables aren’t listed publicly;
          anyone with an invitation link can open them.
        </p>
        <h2>Your player ID</h2>
        <p>
          At public tables, a random player ID is kept in a browser cookie or secure storage
          in the mobile app.{" "}
          It is valid for 180 days and is used for seats, reports, blocks and suspensions. It
          isn’t an account, but it can be linked to the names and games you play. Private tables
          use a separate saved ID to reconnect you. Your name and settings are also saved locally.
        </p>
        <h2>Reports and blocks</h2>
        <p>
          If you report or block another player, we save both player IDs. Reports also include the
          player’s name, the reason, the table and the time. Reports may be emailed to us. For one week, we keep
          a hash of the reporter’s network address to help detect reports from the same person
          using several IDs. Reports, blocks and suspension records are deleted from the game
          database after 180 days without an update. Report emails are separate from that
          database and aren’t covered by its automatic deletion schedule.
        </p>
        <h2>Session analysis and sharing</h2>
        <p>
          On the website, hand records and scoring files are read in your browser. Choosing
          Copy link saves a copy of the session on our server for 90 days. It includes the
          deals, results and any player names in the session. Anyone with the link can view
          the whole session, including other pairs’ results.
        </p>
        <p>
          Full link puts the session data in the link itself without saving it on our
          server. These links have no automatic expiry, and copies held by other people
          can’t be withdrawn by deleting data from our server.
        </p>
        <h2>Ads</h2>
        {ADSENSE ? (
          <>
            <p>
              The website shows ads from Google AdSense below the full review of a hand. Google’s
              ad script loads when you open a review, not before. We ask for non-personalised ads
              only. Third-party vendors, including Google, use cookies to serve ads. Google’s
              advertising cookies can let it and its partners serve ads based on visits to this
              and other websites. For the ads here they are used to limit how often you see an
              ad, to measure ads and to prevent fraud. Google also receives your IP address and
              details of your browser.
            </p>
            <p>
              Where required, Google’s message asks for your consent first. You can change your
              answer with Ad choices, under the ad. You can opt out of personalised advertising
              everywhere in{" "}
              <a href="https://www.google.com/settings/ads" className={css.textLink}>
                Google’s Ads Settings
              </a>
              .
            </p>
          </>
        ) : (
          <p>The website has no ads.</p>
        )}
        <p>
          The mobile apps request non-personalised ads from Google AdMob.
          An ad may appear with the result after a hand, never during play. It can be loaded in
          advance while you play. Non-personalised ads still involve data collection: Google may
          receive your IP address, approximate location, app- or developer-scoped device identifiers,
          app interactions, crash and performance data, and information about ads shown or tapped.
          This data is used for advertising, measurement and fraud prevention. BridgeSeat doesn’t
          request access to Apple’s advertising identifier or Android’s advertising ID.
        </p>
        <p>
          In the apps, where required, we ask for consent before requesting ads. You can revisit
          your choice in More → Ad choices when that option is available.{" "}
          <a href="https://policies.google.com/technologies/partner-sites" className={css.textLink}>
            How Google uses this data
          </a>
        </p>
        <h2>Hosting</h2>
        <p>
          Cloudflare hosts the website and shared tables and checks for bots before you join a
          public table. It processes request and connection data, including your IP address, to
          provide and protect the service. We also keep operational logs for troubleshooting.
          Connections to the live service are encrypted.{" "}
          <a href="https://www.cloudflare.com/privacypolicy/" className={css.textLink}>
            Cloudflare’s privacy policy
          </a>
        </p>
        <h2>Contacting us</h2>
        <p>
          If you email us, we receive your email address and the information you send. We use
          it to respond to your request. Support correspondence and report emails are not
          automatically deleted with game records.
        </p>
        <h2>Deleting your data</h2>
        <p>
          Clearing this site’s data in your browser removes its saved player ID, scores and
          settings. Removing the mobile app does not delete data on our servers. Some identifiers
          in secure device storage may also survive reinstalling the app.{" "}
          To ask about, correct or request deletion of data we hold, email us with the name you
          used, when you played, and a table or shared-session link if you have one. Names aren’t
          unique, so we may need more information to find the right records and verify the
          request. We can’t remove copies already held by other players or delete data held
          independently by Google or Cloudflare through the game’s deletion process.
        </p>
        <Contact />
      </div>
    </SitePage>
  );
}
