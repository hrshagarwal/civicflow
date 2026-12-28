// Development only. Never used as a fallback for a production database failure.
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

type Local = { db: PGlite; available: Promise<void> };
const shared = globalThis as typeof globalThis & { civicLocal?: Promise<Local> };
export async function localDatabase() {
  if (process.env.NODE_ENV === "production") throw new Error("Local development storage is disabled in production.");
  if (!shared.civicLocal) shared.civicLocal = (async () => {
    const db = new PGlite(resolve(".civicflow-local"));
    const result = await db.query<{ name: string | null }>("SELECT to_regclass('public.heaps') AS name");
    if (!result.rows[0].name) await db.exec(await readFile("schema.sql", "utf8"));
    await db.exec(await readFile("migrations/001-accounts.sql", "utf8"));
    return { db, available: Promise.resolve() };
  })();
  return shared.civicLocal;
}
export async function connectLocal() {
  const local = await localDatabase();
  const previous = local.available;
  let release!: () => void;
  local.available = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  return { release, query: (sql: string, args?: unknown[]) => local.db.query(sql, args) };
}
