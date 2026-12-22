import type { Metadata } from "next";
import css from "@/components/site/Site.module.css";
import { SitePage } from "@/components/site/SitePage";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <SitePage>
      <h1 className={css.heading}>Privacy</h1>
      <p className={css.lead}>No account needed. We don’t use your data for advertising.</p>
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
          use. Solo games stay in your browser.
        </p>
        <h2>Cookies</h2>
        <p>
          A cookie with a random ID lets you return to your seat at public tables. It lasts
          180 days. Your name and settings are also saved in your browser.
        </p>
        <h2>Hosting</h2>
        <p>
          Cloudflare hosts the site and checks for bots before you join a public table.
          It processes your IP address for this check.
        </p>
      </div>
    </SitePage>
  );
}
