"use client";

import settings from "@/app-settings.json";
import table from "@/components/bridge-design/Table.module.css";
import { Contact } from "@/components/site/Contact";
import css from "@/components/site/Site.module.css";
import { LegalLinks } from "@/components/site/SiteNav";
import { SitePage } from "@/components/site/SitePage";
import { ThemePicker } from "@/components/site/ThemePicker";
import { HapticsSwitch } from "./HapticsSwitch";

/** The apps' settings, and what the stores want within reach. */
export function More() {
  return (
    <SitePage current="more">
      <h1 className={css.heading}>More</h1>
      <div className={css.settings}>
        <ThemePicker />
        <div className={table.menuSwitch}>
          <HapticsSwitch />
        </div>
        <nav aria-label="About" className={css.linkList}>
          <LegalLinks />
        </nav>
        <Contact />
        <p className={css.small}>Version {settings.version}</p>
      </div>
    </SitePage>
  );
}
