import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { Pool, type PoolClient } from "pg";
import { z } from "zod";
import { city, report, patch, distance, type City } from "./heap-contract";

let pool: Pool | undefined;
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const error = (message: string, status = 400) =>
  json({ error: message }, status);
const digest = (s: string) => createHash("sha256").update(s).digest();

async function serve(work: (db: PoolClient) => Promise<Response>) {
  const url = process.env.DATABASE_URL;
  if (!url) return error("not_configured", 503);
  try {
    if (!pool) {
      pool = new Pool({
        connectionString: url,
        max: 4,
        connectionTimeoutMillis: 6000,
      });
      pool.on("error", () => console.error("Idle database connection failed"));
    }
    const db = await pool.connect();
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
async function lock(db: PoolClient, c: City) {
  // Separate statement so the next snapshot includes the previous writer's commit.
  await db.query("SELECT pg_advisory_xact_lock(417,$1::int)", [
    c === "kanpur" ? 1 : 2,
  ]);
}
const fields = `id,city,lat,lng,size,water,reports,proof,proof IS NOT NULL AS cleared,
 first_seen AS "firstSeen",updated_at AS "updatedAt",
 greatest(0,floor(extract(epoch from (statement_timestamp()-first_seen))/86400)::int) AS days`;
const query = z.strictObject({
  city,
  since: z.iso.datetime({ offset: true }).optional(),
});
export function list(req: Request) {
  return serve(async (db) => {
    const params = new URL(req.url).searchParams;
    const q = query.safeParse(Object.fromEntries(params));
    if (!q.success || params.size !== Object.keys(q.data).length)
      return error("invalid_query");
    const { city: c, since } = q.data;
    await lock(db, c);
    const {
      rows: [{ now }],
    } = await db.query("SELECT clock_timestamp() AS now");
    // Inclusive comparison because JS serializes timestamps to milliseconds.
    const { rows } = await db.query(
      `SELECT ${fields} FROM heaps WHERE city=$1 AND
 (CASE WHEN $2::timestamptz IS NULL THEN proof IS NULL ELSE updated_at >= $2 END)
 ORDER BY updated_at,id`,
      [c, since ?? null],
    );
    return json({ heaps: rows, serverTime: now });
  });
}

/** 30 requests a minute per IP and action. Edits count too, so the crew code cannot be guessed at speed. */
async function allowed(db: PoolClient, req: Request, action: "report" | "edit") {
  const value = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "";
  const ip =
    isIP(value) === 6
      ? new URL("http://[" + value + "]").hostname
      : isIP(value)
        ? value
        : "unknown";
  const key = createHmac(
    "sha256",
    process.env.RATE_LIMIT_SALT || process.env.DATABASE_URL!,
  )
    .update(action + ":" + ip)
    .digest("hex");
  await db.query(
    "DELETE FROM heap_limits WHERE expires <= statement_timestamp()",
  );
  const result = await db.query(
    `INSERT INTO heap_limits(ip_hash,expires,hits)
 VALUES($1,statement_timestamp()+interval '60 seconds',1)
 ON CONFLICT(ip_hash) DO UPDATE SET hits=heap_limits.hits+1
 WHERE heap_limits.hits<30 RETURNING hits`,
    [key],
  );
  return result.rows.length > 0;
}

export async function create(req: Request) {
  const input = process.env.DATABASE_URL
    ? await req.json().catch(() => null)
    : null;
  return serve(async (db) => {
    if (!(await allowed(db, req, "report"))) return error("rate_limited", 429);
    const parsed = report.safeParse(input);
    if (!parsed.success) return error("invalid_report");
    const h = parsed.data;
    const key = digest(h.clientId).toString("hex");
    await lock(db, h.city);
    await db.query("SELECT pg_advisory_xact_lock(418,hashtext($1))", [key]);
    const previous = await db.query(
      `SELECT ${fields} FROM heaps JOIN heap_receipts ON heap_id=id WHERE client_hash=$1`,
      [key],
    );
    if (previous.rows.length) return json({ heap: previous.rows[0] });
    const candidates = await db.query(
      "SELECT id,lat,lng FROM heaps WHERE city=$1 AND proof IS NULL ORDER BY id",
      [h.city],
    );
    let nearest: string | undefined;
    let best = 30;
    for (const row of candidates.rows) {
      const d = distance(h, row);
      if (d <= best) {
        nearest = row.id;
        best = d;
      }
    }
    const values = [h.size, h.days, h.water];
    const {
      rows: [heap],
    } = nearest
      ? await db.query(
          `UPDATE heaps SET size=greatest(size,$1::smallint),
 first_seen=least(first_seen,statement_timestamp()-$2::int*interval '24 hours'),
 water=water OR $3,reports=reports+1,updated_at=clock_timestamp()
 WHERE id=$4 RETURNING ${fields}`,
          [...values, nearest],
        )
      : await db.query(
          `INSERT INTO heaps(size,first_seen,water,city,lat,lng)
 VALUES($1,statement_timestamp()-$2::int*interval '24 hours',$3,$4,$5,$6) RETURNING ${fields}`,
          [...values, h.city, h.lat, h.lng],
        );
    await db.query(
      "INSERT INTO heap_receipts(client_hash,heap_id) VALUES($1,$2)",
      [key, heap.id],
    );
    return json({ heap }, nearest ? 200 : 201);
  });
}
export async function edit(req: Request, id: string) {
  if (!process.env.DATABASE_URL) return error("not_configured", 503);
  const code = process.env.CREW_CODE;
  if (!code || code.trim().length < 8) return error("forbidden", 403);
  const input = await req.json().catch(() => null);
  return serve(async (db) => {
    if (!(await allowed(db, req, "edit"))) return error("rate_limited", 429);
    if (!timingSafeEqual(digest(code), digest(req.headers.get("x-crew-code") ?? "")))
      return error("forbidden", 403);
    if (!z.uuid().safeParse(id).success) return error("invalid_id");
    const parsed = patch.safeParse(input);
    if (!parsed.success) return error("invalid_patch");
    const p = parsed.data;
    const found = await db.query("SELECT city FROM heaps WHERE id=$1", [id]);
    if (!found.rows.length) return error("not_found", 404);
    await lock(db, found.rows[0].city);
    const { rows } = await db.query(
      `UPDATE heaps SET water=coalesce($1,water),size=coalesce($2,size),
 first_seen=coalesce(statement_timestamp()-$3::int*interval '24 hours',first_seen),
 proof=$4,updated_at=clock_timestamp() WHERE id=$5 AND proof IS NULL RETURNING ${fields}`,
      [p.water ?? null, p.size ?? null, p.days ?? null, p.proof ?? null, id],
    );
    return rows.length
      ? json({ heap: rows[0] })
      : error("already_cleared", 409);
  });
}
