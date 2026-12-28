// Verify the running local portal without printing any credentials or cookies.
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const text = await readFile(".env.accounts.local", "utf8");
const accounts = [...text.matchAll(/\[[\s\S]*?\]/g)].flatMap((m) => JSON.parse(m[0]));
const origin = "http://localhost:3000";
const firstPage = await fetch(origin, { redirect: "manual" });
assert.equal(firstPage.status, 200);
const firstHtml = await firstPage.text();
assert.ok(firstHtml.includes("Login") && firstHtml.includes("Register"));
assert.ok(firstHtml.includes("Try a sample account") && firstHtml.includes('id="demo-account"'));
for (const account of accounts) assert.ok(firstHtml.includes(account.email), `Sample dropdown missing ${account.role} / ${account.city}`);
assert.ok(!firstHtml.includes("THE CLEARANCE MAP"));
const anonymous = await fetch(origin + "/dashboard", { redirect: "manual" });
assert.equal(anonymous.status, 307);
assert.equal(anonymous.headers.get("location"), "/?signin=1");
for (const account of accounts) {
  const response = await fetch(origin + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify({ email: account.email, password: account.password }) });
  assert.equal(response.status, 200, `Sign-in failed for ${account.role}`);
  const cookie = response.headers.get("set-cookie").split(";")[0];
  const session = await (await fetch(origin + "/api/auth/session", { headers: { cookie } })).json();
  assert.equal(session.user.role, account.role);
  assert.equal(session.user.city, account.city);
  const home = await fetch(origin, { headers: { cookie }, redirect: "manual" });
  assert.equal(home.status, 307);
  assert.ok(home.headers.get("location").startsWith("/dashboard"));
  const dashboard = await fetch(origin + "/dashboard", { headers: { cookie }, redirect: "manual" });
  assert.equal(dashboard.status, 200, `Dashboard unavailable for ${account.role}`);
  const html = await dashboard.text();
  assert.ok(html.includes("CIVICFLOW / DASHBOARD") && html.includes("dashboard."), `Missing dashboard for ${account.role}`);
  const users = await fetch(origin + "/api/admin/users", { headers: { cookie } });
  assert.equal(users.status, account.role === "admin" ? 200 : 403);
  assert.equal((await fetch(origin + "/api/auth/logout", { method: "POST", headers: { cookie, origin } })).status, 200);
  assert.equal((await (await fetch(origin + "/api/auth/session", { headers: { cookie } })).json()).user, null);
  console.log(`PASS ${account.role} / ${account.city ?? "both cities"}: sign-in, protected dashboard, scope, admin restriction, sign-out`);
}
