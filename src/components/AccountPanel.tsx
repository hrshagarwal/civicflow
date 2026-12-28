"use client";

import { useEffect, useState } from "react";
import { ROLES, ROLE_LABELS, type Account, type Role } from "@/lib/roles";
import Modal from "./Modal";

export async function accountRequest(path: string, body?: object, method = "POST") {
  const res = await fetch(path, { cache: "no-store", ...(body ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error === "not_configured" ? "Sign-in needs a database connection. Public reporting remains available." : data.error === "database_unavailable" ? "Account service is unavailable. Please try again later." : data.error);
  return data;
}
export function useAccount(initialUser: Account | null = null) {
  const [user, setUser] = useState<Account | null>(initialUser);
  const [ready, setReady] = useState(false);
  const [local, setLocal] = useState(false);
  const refresh = async () => {
    try { const data = await accountRequest("/api/auth/session"); setUser(data.user); setLocal(!!data.local); }
    catch { setUser(null); }
    finally { setReady(true); }
  };
  useEffect(() => {
    void refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  return { user, setUser, ready, refresh, local };
}

export default function AccountPanel({ user, onUser, onClose }: { user: Account | null; onUser: (user: Account | null) => void; onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [users, setUsers] = useState<Account[]>([]);
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("crew");
  const [city, setCity] = useState("kanpur");
  const [message, setMessage] = useState("");
  const refreshUsers = async () => setUsers((await accountRequest("/api/admin/users")).users);
  useEffect(() => {
    if (user?.role === "admin") refreshUsers().catch((e) => setError(e.message));
  }, [user?.role]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError(""); setMessage("");
    try { await action(); } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const input = "min-h-12 w-full rounded-xl border border-rule bg-paper px-3";
  return <Modal title={user ? "My account" : "Sign in to CivicFlow"} closeLabel="Close" onClose={onClose}>
    {error && <p role="alert" className="text-high">{error}</p>}
    {message && <p role="status" className="text-brand">{message}</p>}
    {!user ? <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => { const data = await accountRequest("/api/auth/login", { email, password }); onUser(data.user); setPassword(""); onClose(); }); }}>
      <p className="text-soft">Sign in to open your dashboard. Staff accounts are issued by the administrator.</p>
      <label>Email<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={input} /></label>
      <label>Password<input type="password" autoComplete="current-password" required maxLength={256} value={password} onChange={(e) => setPassword(e.target.value)} className={input} /></label>
      <button disabled={busy} className="min-h-12 rounded-xl bg-brand font-bold text-white">{busy ? "Signing in…" : "Sign in"}</button>
      <p className="text-sm text-soft">Forgot your password? Ask your administrator to reset it.</p>
    </form> : <>
      <div className="rounded-xl border border-rule bg-paper p-4"><b>{user.name}</b><p>{user.email}</p><p>{ROLE_LABELS[user.role]} · {user.city ?? "Both cities"}</p></div>
      <button disabled={busy} className="min-h-11 rounded-xl border border-ink font-bold" onClick={() => void run(async () => { await accountRequest("/api/auth/logout", {}); onUser(null); onClose(); })}>Sign out</button>
      {user.role === "admin" && <>
        <h3 className="text-xl font-bold">Manage accounts</h3>
        <p className="text-sm text-soft">Access is scoped to a city. Updating an account signs it out on all devices.</p>
        {users.map((account) => <AccountRow key={account.id} account={account} self={account.id === user.id} disabled={busy} onSave={(changes) => run(async () => { await accountRequest("/api/admin/users", changes, "PATCH"); await refreshUsers(); setMessage("Account updated."); })} />)}
        <h3 className="text-lg font-bold">Create an account</h3>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => { await accountRequest("/api/admin/users", { name, email, password, role, city: role === "admin" ? null : city }); setName(""); setEmail(""); setPassword(""); await refreshUsers(); setMessage("Account created. Share its password privately with the account owner."); }); }}>
          <label>Name<input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className={input} /></label>
          <label>Email<input required type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} className={input} /></label>
          <label>Temporary password<input required type="password" autoComplete="new-password" minLength={10} maxLength={256} value={password} onChange={(e) => setPassword(e.target.value)} className={input} /></label>
          <label>Role<select value={role} onChange={(e) => setRole(e.target.value as Role)} className={input}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select></label>
          {role !== "admin" && <label>City<select value={city} onChange={(e) => setCity(e.target.value)} className={input}><option value="kanpur">Kanpur</option><option value="saharanpur">Saharanpur</option></select></label>}
          <button disabled={busy} className="min-h-12 rounded-xl bg-brand font-bold text-white">Create account</button>
        </form>
      </>}
    </>}
  </Modal>;
}
function AccountRow({ account, self, disabled, onSave }: { account: Account; self: boolean; disabled: boolean; onSave: (body: object) => Promise<void> }) {
  const [role, setRole] = useState(account.role);
  const [city, setCity] = useState(account.city ?? "kanpur");
  const [active, setActive] = useState(account.active);
  const [password, setPassword] = useState("");
  return <form className="grid gap-2 rounded-xl border border-rule p-3" onSubmit={(e) => { e.preventDefault(); void onSave({ id: account.id, active, role, city: role === "admin" ? null : city, ...(password ? { password } : {}) }).then(() => setPassword("")); }}>
    <b>{account.name}{self && " (you)"}</b><p className="break-all text-sm">{account.email}</p>
    <fieldset disabled={disabled || self} className="grid gap-2 disabled:opacity-60">
      <label>Role<select aria-label={`Role for ${account.email}`} value={role} onChange={(e) => setRole(e.target.value as Role)} className="min-h-11 w-full border border-rule">{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select></label>
      {role !== "admin" && <label>City<select value={city} onChange={(e) => setCity(e.target.value as Account["city"] & string)} className="min-h-11 w-full border border-rule"><option value="kanpur">Kanpur</option><option value="saharanpur">Saharanpur</option></select></label>}
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />Account enabled</label>
      <label>Reset password (optional)<input type="password" minLength={10} maxLength={256} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="min-h-11 w-full border border-rule px-2" /></label>
      <button className="min-h-11 rounded-xl border border-ink font-bold">Save account</button>
    </fieldset>
  </form>;
}
