import type { Lobby } from "./lobby";
import type { Moderation } from "./moderation";
import type { TableRoom } from "./table-room";

export type TablesEnv = {
  TABLES: DurableObjectNamespace<TableRoom>;
  LOBBY: DurableObjectNamespace<Lobby>;
  MODERATION: DurableObjectNamespace<Moderation>;
  /** "on" to let strangers find tables. Friends' tables work either way. */
  PUBLIC_TABLES?: string;
  /** Signs guests' cookies and the links to review reports. Changing it makes everyone a new guest. */
  GUEST_SECRET?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
  // Emails to the owner about reports. Without all four, reports are only stored.
  EMAIL?: SendEmail;
  REPORTS_TO?: string;
  /** An address at a domain that Cloudflare Email Service may send from. */
  REPORTS_FROM?: string;
  /** Where the site is, for the link in the email. */
  SITE_ORIGIN?: string;
  /** Set only for local development, where Next proxies from another port. */
  ANY_ORIGIN?: string;

  // Requests a minute from one address. Missing in local development.
  GUEST_LIMIT?: RateLimit;
  /** Creating tables, "Play now" and saving share links. */
  CREATE_LIMIT?: RateLimit;
  /** Looking at the list or at one table. */
  READ_LIMIT?: RateLimit;
  SOCKET_LIMIT?: RateLimit;
};
