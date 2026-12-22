import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/table/Page";
import css from "@/components/bridge-design/Table.module.css";
import { archivo } from "../fonts";

export const metadata: Metadata = { title: "Privacy — Bridge" };

export default function PrivacyPage() {
  return (
    <div className={archivo.className}>
      <Page>
        <div className={css.lobby}>
          <div className={css.lobbyHead}>
            <h2>Privacy</h2>
          </div>
          <div className={css.prose}>
            <p>There are no accounts, and nothing here is used for advertising.</p>
            <h3>What other people see</h3>
            <p>
              The name you type is shown to everyone at your table. At a public table it is also
              shown in the list of tables, so choose one you’re happy for strangers to read.
            </p>
            <h3>What is kept</h3>
            <p>
              A shared table stores its players’ names, its cards and its scores. Public tables are
              deleted about an hour after everyone leaves, and private ones about 30 days after
              they were last used. Solo games stay in your browser.
            </p>
            <h3>Cookies</h3>
            <p>
              To play at a public table, your browser gets a cookie holding a random number, which
              returns you to your seat. It lasts 180 days. Your browser also remembers your name and
              settings.
            </p>
            <h3>Who else is involved</h3>
            <p>
              Cloudflare runs our servers and, before you join a public table, checks that you are a
              person. It handles your internet address to do so.
            </p>
          </div>
          <Link href="/" className={css.textButton}>
            Go to the main page
          </Link>
        </div>
      </Page>
    </div>
  );
}
