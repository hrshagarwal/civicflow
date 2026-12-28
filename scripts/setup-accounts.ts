// Run: node --env-file=.env.local --import tsx scripts/setup-accounts.ts
// Creates missing tables/accounts only. Never resets an existing password.
import { Pool } from "pg";
import { readFile, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { hashPassword } from "../src/lib/passwords";
import { localDatabase } from "../src/lib/local-database";

async function main() {
if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL in .env.local first.");
const local = process.argv.includes("--local");
const localStore = local ? await localDatabase() : null;
const pool = local ? null : new Pool({ connectionString: process.env.DATABASE_URL });
const db = { query: async (sql: string, args?: unknown[]) => localStore ? localStore.db.query(sql, args) : pool!.query(sql, args) };
try {
  const present = await db.query("SELECT to_regclass('public.heaps') AS name");
  if (!present.rows[0].name) await db.query(await readFile("schema.sql", "utf8"));
  if (!localStore) await db.query(await readFile("migrations/001-accounts.sql", "utf8"));
  const created: object[] = [];
  for (const [role, city] of [["admin", null], ["supervisor", "kanpur"], ["crew", "kanpur"], ["resident", "kanpur"], ["supervisor", "saharanpur"], ["crew", "saharanpur"]] as const) {
    const email = `${role}${city && role !== "resident" ? "." + city : ""}@civicflow.local`;
    const password = randomBytes(18).toString("base64url");
    const name = `${role[0].toUpperCase() + role.slice(1)}${city ? " · " + city : ""}`;
    const { rows } = await db.query("INSERT INTO civic_users(name,email,password_hash,role,city) VALUES($1,$2,$3,$4,$5) ON CONFLICT(email) DO NOTHING RETURNING id", [name,email,await hashPassword(password),role,city]);
    if (rows.length) created.push({ email, password, role, city });
  }
  if (created.length) {
    // Append on subsequent runs so earlier credentials are not lost.
    const previous = await readFile(".env.accounts.local", "utf8").catch(() => "");
    await writeFile(".env.accounts.local", previous + "\n# Private generated account credentials — never commit\n" + JSON.stringify(created, null, 2) + "\n", { mode: 0o600 });
  }
  console.log(`Account tables ready; ${created.length} accounts created. New passwords are in ignored .env.accounts.local.`);
} catch (error) {
  console.error("Account setup failed:", (error as { code?: string }).code ?? "connection or migration error");
  process.exitCode = 1;
} finally { if (localStore) await localStore.db.close(); else await pool!.end(); }
}
void main();
