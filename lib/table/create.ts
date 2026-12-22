import type { BridgeSystem } from "@/components/bridge-design/rbb-core";
import type { ListedTable } from "./lobby";
import type { Access } from "./protocol";

async function ask<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(
    path,
    body === undefined ? undefined : { method: "POST", body: JSON.stringify(body) },
  );
  if (!response.ok) throw new Error(`${path} failed: ${response.status}`);
  return (await response.json()) as T;
}

/** Opens a new shared table and returns its id. Only guests can open a public one. */
export async function createTable(
  options: { access?: Access; system?: BridgeSystem } = {},
): Promise<string> {
  return (await ask<{ id: string }>("/api/tables", options)).id;
}

/** Finds a seat for a guest at an open table, but not at the table `not`. */
export async function playNow(system: BridgeSystem, not: string | null): Promise<string> {
  return (await ask<{ id: string }>("/api/tables/quick", { system, not })).id;
}

export async function listTables(): Promise<ListedTable[]> {
  return (await ask<{ tables: ListedTable[] }>("/api/tables/open")).tables;
}
