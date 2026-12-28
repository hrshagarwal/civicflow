import { createHash, randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { serve } from "./database";
import { hashPassword, verifyPassword } from "./passwords";
import { ROLES, canPlan, type Account } from "./roles";
import { city as citySchema, centres, distance } from "./heap-contract";

const COOKIE = "civicflow_session";
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const fields = "id,name,email,role,city,active";
const result = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: string, status: number) => result({ error }, status);
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  return req.headers.get("sec-fetch-site") !== "cross-site" && (!origin || origin === new URL(req.url).origin);
}
function token(req: Request) {
  return req.headers.get("cookie")?.split(";").map((s) => s.trim()).find((s) => s.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1) ?? "";
}
function cookie(value: string, age: number) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}
export async function sessionUser(db: PoolClient, req: Request): Promise<Account | null> {
  const value = token(req);
  if (!/^[a-f0-9]{64}$/.test(value)) return null;
  const { rows } = await db.query(`SELECT ${fields.split(",").map((f) => "u." + f).join(",")} FROM civic_users u JOIN civic_sessions s ON s.user_id=u.id WHERE s.token_hash=$1 AND s.expires>now() AND u.active=true`, [hash(value)]);
  return rows[0] ?? null;
}
async function limited(db: PoolClient, key: string, maximum = 10) {
  await db.query("DELETE FROM civic_auth_limits WHERE expires<=now()");
  const { rows } = await db.query("INSERT INTO civic_auth_limits(key,hits,expires) VALUES($1,1,now()+interval '15 minutes') ON CONFLICT(key) DO UPDATE SET hits=civic_auth_limits.hits+1 WHERE civic_auth_limits.hits<$2 RETURNING hits", [hash(key), maximum]);
  return rows.length === 0;
}
export const getSession = (req: Request) => serve(async (db) => result({ user: await sessionUser(db, req), local: process.env.DEV_LOCAL_DATABASE === "true" && process.env.NODE_ENV !== "production" }));
export async function login(req: Request) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const body = await req.json().catch(() => null);
  const input = z.strictObject({ email: z.email().max(254).transform((s) => s.toLowerCase()), password: z.string().min(1).max(256) }).safeParse(body);
  return serve(async (db) => {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
    const accountKey = input.success ? input.data.email : "invalid";
    if (await limited(db, "ip:" + ip, 60) || await limited(db, "user:" + accountKey)) return fail("Too many attempts. Try again in 15 minutes.", 429);
    if (!input.success) return fail("Invalid email or password.", 401);
    const { rows } = await db.query(`SELECT ${fields},password_hash FROM civic_users WHERE email=$1`, [input.data.email]);
    const user = rows[0];
    // A missing account still performs the same password derivation.
    const ok = await verifyPassword(input.data.password, user?.password_hash ?? "0".repeat(32) + ":" + "0".repeat(128));
    if (!user?.active || !ok) return fail("Invalid email or password.", 401);
    await db.query("DELETE FROM civic_auth_limits WHERE key=$1", [hash("user:" + accountKey)]);
    const value = randomBytes(32).toString("hex");
    await db.query("DELETE FROM civic_sessions WHERE expires<=now() OR token_hash=$1", [hash(token(req))]);
    await db.query("INSERT INTO civic_sessions(token_hash,user_id,expires) VALUES($1,$2,now()+interval '12 hours')", [hash(value), user.id]);
    const { password_hash: _, ...publicUser } = user;
    void _;
    const response = result({ user: publicUser });
    response.headers.set("Set-Cookie", cookie(value, 43200));
    return response;
  });
}
export const logout = (req: Request) => {
  if (!sameOrigin(req)) return Promise.resolve(fail("forbidden", 403));
  return serve(async (db) => {
    await db.query("DELETE FROM civic_sessions WHERE token_hash=$1", [hash(token(req))]);
    const response = result({ ok: true });
    response.headers.set("Set-Cookie", cookie("", 0));
    return response;
  });
};
export async function register(req: Request) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const body = await req.json().catch(() => null);
  const parsed = z.strictObject({ name: z.string().trim().min(1).max(100), email: z.email().max(254).transform((s) => s.toLowerCase()), password: z.string().min(10).max(256), city: citySchema }).safeParse(body);
  return serve(async (db) => {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
    if (await limited(db, "register:" + ip, 5)) return fail("Too many registrations. Try again in 15 minutes.", 429);
    if (!parsed.success) return fail("Provide your name, a valid email, city and a password of at least 10 characters.", 400);
    const input = parsed.data;
    // Never accept a role from self-registration. Staff accounts are admin-issued.
    const { rows } = await db.query(`INSERT INTO civic_users(name,email,password_hash,role,city) VALUES($1,$2,$3,'resident',$4) ON CONFLICT(email) DO NOTHING RETURNING ${fields}`, [input.name, input.email, await hashPassword(input.password), input.city]);
    if (!rows.length) return fail("An account already uses this email. Please log in.", 409);
    const value = randomBytes(32).toString("hex");
    await db.query("DELETE FROM civic_sessions WHERE expires<=now() OR token_hash=$1", [hash(token(req))]);
    await db.query("INSERT INTO civic_sessions(token_hash,user_id,expires) VALUES($1,$2,now()+interval '12 hours')", [hash(value), rows[0].id]);
    const response = result({ user: rows[0] }, 201);
    response.headers.set("Set-Cookie", cookie(value, 43200));
    return response;
  });
}
const accountInput = z.strictObject({ name: z.string().trim().min(1).max(100), email: z.email().max(254).transform((s) => s.toLowerCase()), role: z.enum(ROLES), city: citySchema.nullable(), password: z.string().min(10).max(256) }).refine((u) => u.role === "admin" || u.city !== null);
export async function users(req: Request) {
  if (req.method !== "GET" && !sameOrigin(req)) return fail("forbidden", 403);
  const body = req.method === "GET" ? null : await req.json().catch(() => null);
  return serve(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(419,1)");
    const admin = await sessionUser(db, req);
    if (admin?.role !== "admin") return fail("forbidden", 403);
    if (req.method === "GET") return result({ users: (await db.query(`SELECT ${fields} FROM civic_users ORDER BY role,email`)).rows });
    if (req.method === "POST") {
      const parsed = accountInput.safeParse(body);
      if (!parsed.success) return fail("Provide a name, valid email, role, city and a password of at least 10 characters.", 400);
      const u = parsed.data;
      const { rows } = await db.query(`INSERT INTO civic_users(name,email,role,city,password_hash) VALUES($1,$2,$3,$4,$5) ON CONFLICT(email) DO NOTHING RETURNING ${fields}`, [u.name, u.email, u.role, u.city, await hashPassword(u.password)]);
      return rows.length ? result({ user: rows[0] }, 201) : fail("Email already exists.", 409);
    }
    const parsed = z.strictObject({ id: z.uuid(), active: z.boolean(), role: z.enum(ROLES), city: citySchema.nullable(), password: z.string().min(10).max(256).optional() }).refine((u) => u.role === "admin" || u.city !== null).safeParse(body);
    if (!parsed.success) return fail("invalid_account", 400);
    const u = parsed.data;
    // Admins cannot remove their own access; this also protects the last active admin.
    if (u.id === admin.id) return fail("Use another administrator to change this account.", 400);
    const { rows } = await db.query(`UPDATE civic_users SET active=$1,role=$2,city=$3,password_hash=coalesce($4,password_hash) WHERE id=$5 RETURNING ${fields}`, [u.active, u.role, u.city, u.password ? await hashPassword(u.password) : null, u.id]);
    await db.query("DELETE FROM civic_sessions WHERE user_id=$1", [u.id]);
    return rows.length ? result({ user: rows[0] }) : fail("not_found", 404);
  });
}
const settingsInput = z.strictObject({ limit: z.number().min(1).max(15), capacity: z.number().min(1).max(15), depot: z.tuple([z.number(), z.number()]), weights: z.strictObject({ size: z.number().min(0).max(50), days: z.number().min(0).max(50), water: z.number().min(0).max(50), drain: z.number().min(0).max(50), sensitive: z.number().min(0).max(50) }) });
export async function shiftSettings(req: Request) {
  const city = citySchema.safeParse(new URL(req.url).searchParams.get("city"));
  if (!city.success) return fail("invalid_city", 400);
  if (req.method !== "GET" && !sameOrigin(req)) return fail("forbidden", 403);
  const body = req.method === "GET" ? null : await req.json().catch(() => null);
  return serve(async (db) => {
    if (req.method === "GET") return result({ settings: (await db.query("SELECT settings FROM civic_shift_settings WHERE city=$1", [city.data])).rows[0]?.settings ?? null });
    const user = await sessionUser(db, req);
    if (!canPlan(user, city.data)) return fail("forbidden", 403);
    const parsed = settingsInput.safeParse(body);
    if (!parsed.success || distance({ lat: parsed.data.depot[0], lng: parsed.data.depot[1] }, { lat: centres[city.data][0], lng: centres[city.data][1] }) > 1700) return fail("invalid_settings", 400);
    await db.query("INSERT INTO civic_shift_settings(city,settings,updated_by) VALUES($1,$2,$3) ON CONFLICT(city) DO UPDATE SET settings=$2,updated_by=$3,updated_at=now()", [city.data, JSON.stringify(parsed.data), user!.id]);
    return result({ settings: parsed.data });
  });
}
