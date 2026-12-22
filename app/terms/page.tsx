import type { Metadata } from "next";
import css from "@/components/site/Site.module.css";
import { SitePage } from "@/components/site/SitePage";
import { Contact } from "@/components/site/Contact";

export const metadata: Metadata = { title: "Terms" };

export default function TermsPage() {
  return (
    <SitePage>
      <h1 className={css.heading}>Terms</h1>
      <p className={css.lead}>Be good company at the table. These rules apply wherever you play with others.</p>
      <div className={css.prose}>
        <h2>Your name</h2>
        <p>
          Your name is the only thing you can write that others see. It must not be hateful, sexual,
          threatening or insulting, pretend to be someone else, or give away anyone’s private details.
        </p>
        <h2>How you play</h2>
        <p>
          Don’t spoil the game for others, for example by stalling, by leaving again and again, or by
          bidding and playing at random. Don’t cheat, such as by looking at cards you shouldn’t see or
          playing two seats at one table.
        </p>
        <h2>If someone breaks the rules</h2>
        <p>
          At a public table, open Players to report someone, to block them so that you’re never seated
          together again, or to vote to remove them. We read every report. If several players report
          the same person, that person is kept out of public tables until we’ve looked into it, and we
          can suspend them.
        </p>
        <h2>The game</h2>
        <p>
          Bridge is free, and there is nothing to win or lose but the hand. We may change it, or close
          it, at any time. It comes as it is, without a promise that it always works or that the
          computer’s bids and advice are right.
        </p>
        <Contact />
      </div>
    </SitePage>
  );
}
