import { Pool, type PoolClient } from "pg";
let pool: Pool | undefined;
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const error = (message: string, status = 400) =>
  json({ error: message }, status);

export async function serve(work: (db: PoolClient) => Promise<Response>) {
  const url = process.env.DATABASE_URL;
  const local = process.env.DEV_LOCAL_DATABASE === "true" && process.env.NODE_ENV !== "production";
  if (!url && !local) return error("not_configured", 503);
  try {
    if (!local && !pool) {
      pool = new Pool({
        connectionString: url,
        max: 4,
        connectionTimeoutMillis: 6000,
      });
      pool.on("error", () => console.error("Idle database connection failed"));
    }
    const db = local ? await (await import("./local-database")).connectLocal() as unknown as PoolClient : await pool!.connect();
    let broken = false;
    try {
      await db.query("BEGIN ISOLATION LEVEL READ COMMITTED");
      const res = await work(db);
      await db.query("COMMIT");
      return res;
    } catch (e) {
      try {
        await db.query("ROLLBACK");
      } catch {
        broken = true;
      }
      throw e;
    } finally {
      db.release(broken);
    }
  } catch (e) {
    const { code, message } = e as { code?: string; message?: string };
    console.error("Heap API failed", code ?? "", message ?? ""); // never log the request or connection string
    return error("database_unavailable", 503);
  }
}
