"use client";

import css from "./Site.module.css";
import { ThemeButton } from "./ThemePicker";
import { SiteNav, usePeople, type Section } from "./SiteNav";

/** A page of the site, under its header. `extra` goes at the right of the header. */
export function SitePage({
  current,
  extra,
  children,
}: {
  current?: Section;
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  const people = usePeople();
  return (
    <div className={css.page}>
      <header className={css.header}>
        <SiteNav current={current} people={people} />
        <div className={css.extra}>
          {extra}
          <ThemeButton />
        </div>
      </header>
      <main className={css.body}>{children}</main>
    </div>
  );
}
