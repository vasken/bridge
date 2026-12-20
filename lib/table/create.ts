/** Opens a new shared table and returns its id. */
export async function createTable(): Promise<string> {
  const response = await fetch("/api/tables", { method: "POST" });
  if (!response.ok) throw new Error(`Creating a table failed: ${response.status}`);
  return ((await response.json()) as { id: string }).id;
}
