"use client";

import { Ellipsis, Spade, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { loadFloor } from "@/lib/table/create";
import { isApp } from "@/lib/platform";
import { PUBLIC_TABLES, SITE } from "@/lib/site";
import css from "./Site.module.css";
import { ThemePicker } from "./ThemePicker";

export type Section = "solo" | "tables" | "analysis" | "more";

const COUNT_MS = 60_000;

/** How many people are at the public tables, or null if unknown. Checked while in view. */
export function usePeople(): number | null {
  const [people, setPeople] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (!PUBLIC_TABLES) return;
    let gone = false;
    const check = () => {
      if (document.visibilityState !== "visible") return;
      loadFloor().then(
        (floor) => gone || setPeople(floor.enabled ? floor.people : null),
        () => gone || setPeople(null),
      );
    };
    check();
    const timer = setInterval(check, COUNT_MS);
    return () => {
      gone = true;
      clearInterval(timer);
    };
  }, []);
  return people;
}

type Props = { current?: Section; people: number | null };

function NavLink({
  to,
  current,
  className = "",
  children,
}: {
  to: { href: string; section?: Section };
  current?: Section;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={to.href}
      className={`${css.link} ${className}`}
      aria-current={to.section && to.section === current ? "page" : undefined}
    >
      {children}
    </Link>
  );
}

const SOLO = { href: "/", section: "solo" } as const;
const TABLES = { href: "/play", section: "tables" } as const;
const ANALYSIS = { href: "/analysis", section: "analysis" } as const;
/** Only the apps have this page; see app/more/page.app.tsx. */
const MORE = { href: "/more", section: "more" } as const;
const PRIVACY = { href: "/privacy" };
const TERMS = { href: "/terms" };

function TablesLabel({ people }: { people: number | null }) {
  return (
    <>
      Tables
      {!!people && (
        <span className={css.count}>
          {people}
          <span className="sr-only"> {people === 1 ? "person" : "people"} playing</span>
        </span>
      )}
    </>
  );
}

/** Every link, one above another, for a menu. */
export function SiteLinks({ current, people }: Props) {
  return (
    <nav aria-label="Site" className={css.linkList}>
      <NavLink to={SOLO} current={current}>
        Solo
      </NavLink>
      <NavLink to={TABLES} current={current}>
        <TablesLabel people={people} />
      </NavLink>
      {isApp ? (
        <NavLink to={MORE} current={current}>
          More
        </NavLink>
      ) : (
        <>
          <NavLink to={ANALYSIS} current={current}>
            Analysis
          </NavLink>
          <LegalLinks />
        </>
      )}
    </nav>
  );
}

export function LegalLinks() {
  return (
    <>
      <NavLink to={PRIVACY}>Privacy</NavLink>
      <NavLink to={TERMS}>Terms</NavLink>
    </>
  );
}

/** The apps' way between pages, at the bottom of all but a hand in progress. */
export function AppTabs({ current, people }: Props) {
  const tab = ({ href, section }: { href: string; section: Section }, Icon: LucideIcon, label: React.ReactNode) => (
    <Link href={href} className={css.tab} aria-current={section === current ? "page" : undefined}>
      <Icon size={22} aria-hidden />
      <span>{label}</span>
    </Link>
  );
  return (
    <nav aria-label="Pages" className={css.tabs}>
      {tab(SOLO, Spade, "Solo")}
      {tab(TABLES, Users, <TablesLabel people={people} />)}
      {tab(MORE, Ellipsis, "More")}
    </nav>
  );
}

/** The links in a header. On a phone, `inGame` leaves out the site's name, for room, and
 *  the themes, which are among the game's own options. */
export function SiteNav({ current, people, inGame = false }: Props & { inGame?: boolean }) {
  if (isApp)
    return (
      <div className={css.nav}>
        <NavLink to={TABLES}>
          <TablesLabel people={people} />
        </NavLink>
        <NavLink to={MORE}>More</NavLink>
      </div>
    );
  return (
    <div className={`${css.nav} ${inGame ? css.inGame : ""}`}>
      <Link href="/" className={css.wordmark}>
        {SITE.name}
      </Link>
      <NavLink to={SOLO} current={current} className={css.wideOnly}>
        Solo
      </NavLink>
      <NavLink to={TABLES} current={current}>
        <TablesLabel people={people} />
      </NavLink>
      <NavLink to={ANALYSIS} current={current} className={css.wideOnly}>
        Analysis
      </NavLink>
      <button type="button" className={`${css.link} ${css.menuButton}`} popoverTarget="site-menu">
        More
      </button>
      <div id="site-menu" popover="auto" className={css.menu}>
        <SiteLinks current={current} people={people} />
        {!inGame && (
          <div className={css.menuTheme}>
            <ThemePicker />
          </div>
        )}
      </div>
    </div>
  );
}
