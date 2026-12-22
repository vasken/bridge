/** What the site is called, in one place. */
export const SITE = {
  name: "Bridge",
  description:
    "Play bridge online with friends, join a public table, or practise against the computer.",
  /** Set NEXT_PUBLIC_SITE_URL when building, or shared links have no picture. */
  url: process.env.NEXT_PUBLIC_SITE_URL,
};
export const titled = (page: string) => `${page} | ${SITE.name}`;
