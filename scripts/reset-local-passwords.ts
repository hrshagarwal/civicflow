// Stop the dev server first. Supply CIVICFLOW_ACCOUNT_PASSWORD in the environment.
import { readFile, writeFile } from "node:fs/promises";
import { localDatabase } from "../src/lib/local-database";
import { hashPassword } from "../src/lib/passwords";

async function main() {
  const password = process.env.CIVICFLOW_ACCOUNT_PASSWORD;
  if (!password || password.length < 10) throw new Error("Supply CIVICFLOW_ACCOUNT_PASSWORD (at least 10 characters).");
  const { db } = await localDatabase();
  try {
    const text = await readFile(".env.accounts.local", "utf8");
    const accounts = [...text.matchAll(/\[[\s\S]*?\]/g)].flatMap((m) => JSON.parse(m[0]));
    const { rows } = await db.query<{ email: string }>("SELECT email FROM civic_users");
    const emails = new Set(rows.map((u) => u.email));
    await db.exec("BEGIN");
    for (const { email } of rows) await db.query("UPDATE civic_users SET password_hash=$1 WHERE email=$2", [await hashPassword(password), email]);
    await db.exec("DELETE FROM civic_sessions; DELETE FROM civic_auth_limits; COMMIT;");
    await writeFile(".env.accounts.local", "# Private local account credentials — never commit\n" + JSON.stringify(accounts.map((a) => emails.has(a.email) ? { ...a, password } : a), null, 2) + "\n", { mode: 0o600 });
    console.log(`Updated ${rows.length} local account passwords and revoked all local sessions. Private credential file updated.`);
  } finally { await db.close(); }
}
void main();
