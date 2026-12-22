import type { Metadata } from "next";
import Link from "next/link";
import css from "@/components/site/Site.module.css";
import { SitePage } from "@/components/site/SitePage";
import { Contact } from "@/components/site/Contact";

export const metadata: Metadata = { title: "Terms of use" };

export default function TermsPage() {
  return (
    <SitePage>
      <h1 className={css.heading}>Terms of use</h1>
      <p className={css.lead}>These terms cover the BridgeSeat app and website.</p>
      <p className={css.small}>Last updated: 22 December 2026</p>
      <div className={css.prose}>
        <h2>Playing on BridgeSeat</h2>
        <p>
          BridgeSeat is free to play. Solo games work offline; playing with others needs an internet
          connection. There are no cash prizes or wagering. The mobile apps may show an ad between hands.
        </p>
        <h2>Your name</h2>
        <p>
          Choose a name that isn’t hateful, sexual, threatening or insulting. Don’t impersonate
          someone else or include anyone’s private information.
        </p>
        <h2>How you play</h2>
        <p>
          Mistakes and lost connections happen. Don’t deliberately disrupt a game by stalling,
          repeatedly leaving, or making random bids or plays. Don’t cheat by inspecting hidden
          cards, sharing them with another player, or playing more than one seat at a table.
        </p>
        <h2>Reports and moderation</h2>
        <p>
          At a public table, open Players to report or block someone, or vote to remove them.
          We review reports and may suspend access to public tables for breaking these rules.
          Reports from several players can also temporarily restrict access while we review them.
          You can contact us about a report or suspension using the address below.
        </p>
        <h2>Blocking and removing players</h2>
        <p>
          A block prevents future joins at public tables using the same saved player IDs. It
          doesn’t remove someone from your current table or apply to private tables. Blocks are
          stored for 180 days and don’t reliably carry over to a new device or player ID.
          Removing someone from the current table requires at least two votes and a majority
          of the other human players.
        </p>
        <h2>Computer play and availability</h2>
        <p>
          Computer players and hand analysis can make mistakes. The analysis assumes all four
          hands are visible, so a suggested play may not be obvious from the cards you could see.
          Shared tables are for casual play; a player’s device may receive the computer’s cards
          to run a computer player.
        </p>
        <p>
          We may change BridgeSeat or stop running the service. We can’t guarantee uninterrupted
          access or that saved games and scores will always be available. These terms do not
          limit any rights you have under applicable law.
        </p>
        <h2>Your privacy</h2>
        <p>
          The <Link href="/privacy" className={css.textLink}>privacy policy</Link> explains what
          data BridgeSeat uses, who receives it, and how to request deletion.
        </p>
        <Contact />
      </div>
    </SitePage>
  );
}
