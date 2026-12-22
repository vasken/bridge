import settings from "@/app-settings.json";

/** What the site is called, in one place. */
export const SITE = {
  name: settings.name,
  description:
    "Play bridge online with friends, join a public table, or practise against the computer.",
  /** Set NEXT_PUBLIC_SITE_URL when building, or shared links have no picture. */
  url: process.env.NEXT_PUBLIC_SITE_URL,
};
/** Where players can reach the owner, or null until app-settings.json has a real address. */
export const CONTACT = settings.contactEmail.endsWith("@example.com") ? null : settings.contactEmail;
/** The website's ads, or null until app-settings.json has the ids of a real account. */
export const ADSENSE =
  /^ca-pub-\d{16}$/.test(settings.adsense.client) && /^\d+$/.test(settings.adsense.unit)
    ? settings.adsense
    : null;
export const titled = (page: string) => `${page} | ${SITE.name}`;
