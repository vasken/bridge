// Shared tables alone, for `npm run dev:tables`. `next dev` serves the app and
// forwards /api/tables here.
import type { TablesEnv } from "./env";
import { handleTables } from "./tables";

export { Lobby } from "./lobby";
export { TableRoom } from "./table-room";

export default { fetch: handleTables } satisfies ExportedHandler<TablesEnv>;
