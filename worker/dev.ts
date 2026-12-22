// Shared tables alone, for `npm run dev:tables`. `next dev` serves the app and
// forwards /api/tables here.
import type { TablesEnv } from "./env";
import { reply } from "./reply";
import { ourAnswer } from "./routes";

export { Lobby } from "./lobby";
export { Moderation } from "./moderation";
export { TableRoom } from "./table-room";

export default {
  fetch: (request, env) => ourAnswer(request, env) ?? reply({ error: "Not found." }, 404),
} satisfies ExportedHandler<TablesEnv>;
