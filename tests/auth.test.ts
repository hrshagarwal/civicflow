import { test, before, beforeEach, after, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { PGlite } from "@electric-sql/pglite";
import { login, register, logout, getSession, users, shiftSettings } from "../src/lib/auth";
import { create, edit } from "../src/lib/heap-api";
import { hashPassword } from "../src/lib/passwords";
import type { Role } from "../src/lib/roles";

const db = new PGlite();
const origin = "http://localhost";
const password = "Test-account-password-123!";
let passwordHash: string;
const cookies = new Map<string, string>();
function request(path: string, body?: object, cookie = "", method = "POST", extra: Record<string, string> = {}) {
  return new Request(origin + path, { method: body ? method : "GET", headers: { cookie, origin, "content-type": "application/json", ...extra }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
async function signIn(role: string) {
  const response = await login(request("/api/auth/login", { email: `${role}@test.local`, password }));
  assert.equal(response.status, 200);
  return response.headers.get("set-cookie")!.split(";")[0];
}
before(async () => {
  await db.exec(readFileSync("schema.sql", "utf8"));
  await db.exec(readFileSync("migrations/001-accounts.sql", "utf8"));
  let available = Promise.resolve();
  mock.method(Pool.prototype, "connect", async () => {
    const wait = available;
    let release!: () => void;
    available = new Promise<void>((resolve) => { release = resolve; });
    await wait;
    return { release, query: (sql: string, args?: unknown[]) => db.query(sql, args) };
  });
  passwordHash = await hashPassword(password);
});
beforeEach(async () => {
  process.env.DATABASE_URL = "postgres://localhost/test";
  delete process.env.ALLOW_LEGACY_CREW_CODE;
  process.env.CREW_CODE = "old-shared-crew-code";
  await db.exec("TRUNCATE civic_shift_settings,civic_sessions,civic_users,civic_auth_limits,heap_receipts,heaps,heap_limits CASCADE");
  cookies.clear();
  for (const role of ["admin", "supervisor", "crew", "resident"] as Role[]) {
    await db.query("INSERT INTO civic_users(name,email,password_hash,role,city) VALUES($1,$2,$3,$4,$5)", [role, role + "@test.local", passwordHash, role, role === "admin" ? null : "kanpur"]);
    cookies.set(role, await signIn(role));
  }
});
after(async () => { mock.restoreAll(); await db.close(); });
test("registration signs in residents, normalizes emails and prevents self-assigned staff roles", async () => {
  const input = { name: "New Resident", email: "New.Resident@TEST.local", password: "hackup@2026", city: "saharanpur" };
  assert.equal((await register(request("/api/auth/register", { ...input, role: "admin" }))).status, 400);
  assert.equal((await register(request("/api/auth/register", input, "", "POST", { origin: "https://other.example" }))).status, 403);
  const response = await register(request("/api/auth/register", input));
  assert.equal(response.status, 201);
  const data = await response.json();
  assert.equal(data.user.role, "resident");
  assert.equal(data.user.city, "saharanpur");
  assert.equal(data.user.email, "new.resident@test.local");
  assert.equal(data.user.password_hash, undefined);
  const cookie = response.headers.get("set-cookie")!.split(";")[0];
  assert.equal((await (await getSession(request("/api/auth/session", undefined, cookie))).json()).user.id, data.user.id);
  assert.equal((await users(request("/api/admin/users", undefined, cookie))).status, 403);
  assert.equal((await register(request("/api/auth/register", input))).status, 409);
  assert.equal((await login(request("/api/auth/login", { email: input.email, password: input.password }))).status, 200);
});
test("registration rejects weak passwords and throttles repeated attempts", async () => {
  const input = { name: "Resident", email: "new@test.local", password: "short", city: "kanpur" };
  for (let i = 0; i < 5; i++) assert.equal((await register(request("/api/auth/register", input))).status, 400);
  assert.equal((await register(request("/api/auth/register", input))).status, 429);
});
test("sessions hide hashes, reject forged/expired cookies and revoke on logout", async () => {
  const cookie = cookies.get("crew")!;
  const response = await getSession(request("/api/auth/session", undefined, cookie));
  const data = await response.json();
  assert.equal(data.user.role, "crew");
  assert.equal(data.user.password_hash, undefined);
  assert.equal((await (await getSession(request("/api/auth/session", undefined, "civicflow_session=" + "a".repeat(64)))).json()).user, null);
  assert.equal((await logout(request("/api/auth/logout", {}, cookie))).status, 200);
  assert.equal((await (await getSession(request("/api/auth/session", undefined, cookie))).json()).user, null);
  const fresh = await signIn("crew");
  await db.exec("UPDATE civic_sessions SET expires=now()-interval '1 minute'");
  assert.equal((await (await getSession(request("/api/auth/session", undefined, fresh))).json()).user, null);
});
test("login validates credentials, rate limits attempts, blocks cross-origin and sets cookie flags", async () => {
  const response = await login(request("/api/auth/login", { email: "crew@test.local", password }));
  assert.match(response.headers.get("set-cookie")!, /HttpOnly; SameSite=Strict/);
  assert.equal((await login(request("/api/auth/login", { email: "crew@test.local", password }, "", "POST", { origin: "https://other.example" }))).status, 403);
  for (let i = 0; i < 10; i++) await login(request("/api/auth/login", { email: "missing@test.local", password: "wrong" }));
  assert.equal((await login(request("/api/auth/login", { email: "missing@test.local", password: "wrong" }))).status, 429);
});
test("admin creates scoped users; role changes revoke existing sessions; self-lockout denied", async () => {
  const admin = cookies.get("admin")!;
  for (const role of ["crew", "resident", "supervisor"]) assert.equal((await users(request("/api/admin/users", undefined, cookies.get(role)))).status, 403);
  assert.equal((await users(request("/api/admin/users", { name: "New", email: "new@test.local", role: "crew", city: "saharanpur", password }, admin))).status, 201);
  const accounts = (await (await users(request("/api/admin/users", undefined, admin))).json()).users;
  assert.ok(accounts.every((a: object) => !("password_hash" in a)));
  const crew = accounts.find((a: { role: string; city: string }) => a.role === "crew" && a.city === "kanpur");
  assert.equal((await users(request("/api/admin/users", { id: crew.id, active: false, role: "resident", city: "kanpur" }, admin, "PATCH"))).status, 200);
  assert.equal((await (await getSession(request("/api/auth/session", undefined, cookies.get("crew")))).json()).user, null);
  const self = accounts.find((a: { role: string }) => a.role === "admin");
  assert.equal((await users(request("/api/admin/users", { id: self.id, active: false, role: "resident", city: "kanpur" }, admin, "PATCH"))).status, 400);
});
async function heap(city = "kanpur") {
  const response = await create(request("/api/heaps", { clientId: crypto.randomUUID(), city, lat: city === "kanpur" ? 26.452 : 29.966, lng: city === "kanpur" ? 80.3068 : 77.548, size: 1, days: 1, water: false }));
  assert.equal(response.status, 201);
  return (await response.json()).heap.id;
}
test("shared heap permissions enforced on server, including city scope and no crew-code bypass", async () => {
  const id = await heap();
  assert.equal((await edit(request("/api/heaps/" + id, { water: true }, "", "PATCH", { "x-crew-code": "old-shared-crew-code" }), id)).status, 403);
  assert.equal((await edit(request("/api/heaps/" + id, { proof: "no-photo" }, cookies.get("resident"), "PATCH"), id)).status, 403);
  assert.equal((await edit(request("/api/heaps/" + id, { water: true }, cookies.get("crew"), "PATCH"), id)).status, 403);
  assert.equal((await edit(request("/api/heaps/" + id, { water: true }, cookies.get("supervisor"), "PATCH"), id)).status, 200);
  assert.equal((await edit(request("/api/heaps/" + id, { proof: "no-photo" }, cookies.get("crew"), "PATCH"), id)).status, 200);
  const other = await heap("saharanpur");
  assert.equal((await edit(request("/api/heaps/" + other, { proof: "no-photo" }, cookies.get("supervisor"), "PATCH"), other)).status, 403);
  assert.equal((await edit(request("/api/heaps/" + other, { proof: "no-photo" }, cookies.get("admin"), "PATCH"), other)).status, 200);
});
test("only city supervisors and admin publish shift settings; crew can read them", async () => {
  const settings = { limit: 5, capacity: 6, depot: [26.452, 80.3068], weights: { size: 30, days: 20, water: 30, drain: 10, sensitive: 10 } };
  for (const role of ["resident", "crew"]) assert.equal((await shiftSettings(request("/api/settings?city=kanpur", settings, cookies.get(role), "PUT"))).status, 403);
  assert.equal((await shiftSettings(request("/api/settings?city=saharanpur", settings, cookies.get("supervisor"), "PUT"))).status, 403);
  assert.equal((await shiftSettings(request("/api/settings?city=kanpur", settings, cookies.get("supervisor"), "PUT"))).status, 200);
  assert.deepEqual((await (await shiftSettings(request("/api/settings?city=kanpur", undefined, cookies.get("crew")))).json()).settings, settings);
});
