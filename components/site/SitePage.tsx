"use client";

import css from "./Site.module.css";
import { ThemeButton } from "./ThemePicker";
import { isApp } from "@/lib/platform";
import { AppTabs, SiteNav, usePeople, type Section } from "./SiteNav";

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
  if (isApp)
    return (
      <div className={`${css.page} ${css.withTabs}`}>
        <header className={`${css.header} ${css.appHeader}`}>{extra}</header>
        <main className={css.body}>{children}</main>
        <AppTabs current={current} people={people} />
      </div>
    );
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
