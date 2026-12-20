import type { TableRoom } from "./table-room";

export type TablesEnv = {
  TABLES: DurableObjectNamespace<TableRoom>;
  /** Set only for local development, where Next proxies from another port. */
  ANY_ORIGIN?: string;
};
