/** One line for Workers Logs. Never pass names, player ids, tokens or cards. */
export function log(event: string, details: Record<string, string | number | boolean> = {}) {
  console.log(JSON.stringify({ event, ...details }));
}
