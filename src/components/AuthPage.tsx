"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { accountRequest } from "./AccountPanel";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "@/lib/demo-accounts";

export default function AuthPage({ demoEnabled = false }: { demoEnabled?: boolean }) {
  const router = useRouter();
  const [register, setRegister] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [city, setCity] = useState("kanpur");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [demoEmail, setDemoEmail] = useState<string>(DEMO_ACCOUNTS[0].email);
  const demo = DEMO_ACCOUNTS.find((account) => account.email === demoEmail)!;
  const input = "mt-1 min-h-12 w-full rounded-xl border-2 border-ink/30 bg-paper px-3 focus:border-brand";
  return <main className="min-h-dvh border-t-8 border-ink">
    <header className="mx-auto flex max-w-6xl items-center justify-between border-b-2 border-ink px-5 py-6">
      <p className="text-3xl font-extrabold tracking-tighter">CIVIC<span className="text-[#c94308]">FLOW</span></p>
      <span className="rounded-full border-2 border-ink bg-white px-4 py-2 text-xs font-bold tracking-wider">KANPUR + SAHARANPUR</span>
    </header>
    <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-12 lg:min-h-[calc(100dvh-110px)] lg:grid-cols-[1.15fr_1fr] lg:py-16">
      <section>
        <div className="intro-badges"><span>UTTAR PRADESH / CIVIC TECH</span><span>EVERY SHIFT COUNTS</span></div>
        <h1 className="text-5xl font-extrabold leading-[1.02] tracking-tight sm:text-7xl">Cleaner streets.<br /><span className="text-brand">Starts with you.</span></h1>
        <p className="mt-6 max-w-lg text-lg text-soft">Report garbage heaps, prioritise what matters, and plan a better clearance route for every shift.</p>
        <div className="mt-8 flex flex-wrap gap-3 text-sm font-bold"><span className="rounded-lg border-2 border-ink bg-white px-4 py-3 shadow-[3px_3px_0_var(--color-ink)]">01 / REPORT</span><span className="rounded-lg border-2 border-ink bg-[#fa6420] px-4 py-3 shadow-[3px_3px_0_var(--color-ink)]">02 / PRIORITISE</span><span className="rounded-lg border-2 border-ink bg-brand px-4 py-3 text-white shadow-[3px_3px_0_var(--color-ink)]">03 / CLEAR</span></div>
        <p className="mt-8 text-sm text-soft">One workspace for residents, sanitation crews, supervisors and administrators.</p>
      </section>
      <section aria-labelledby="auth-title" className="rounded-2xl border-2 border-ink bg-white p-6 shadow-[6px_7px_0_var(--color-ink)] sm:p-8">
        <div role="group" aria-label="Choose login or registration" className="mb-7 grid grid-cols-2 gap-1 rounded-xl border-2 border-ink p-1">
          {[false, true].map((mode) => <button key={String(mode)} aria-pressed={register === mode} disabled={busy} onClick={() => { setRegister(mode); setError(""); setPassword(""); setConfirmation(""); }} className={`min-h-11 rounded-lg font-bold ${register === mode ? "bg-ink text-white" : "text-soft hover:bg-paper"}`}>{mode ? "Register" : "Login"}</button>)}
        </div>
        <h2 id="auth-title" className="text-3xl font-extrabold">{register ? "Join your city's clean-up." : "Welcome back."}</h2>
        <p className="mb-6 mt-2 text-sm text-soft">{register ? "Create a resident account to report and follow clearance progress." : "Sign in to open your CivicFlow dashboard."}</p>
        {!register && demoEnabled && <div className="mb-6 rounded-xl border-2 border-ink bg-paper p-4 shadow-[3px_3px_0_var(--color-ink)]">
          <div className="mb-3 flex items-center justify-between gap-2"><h3 className="font-extrabold">Try a sample account</h3><span className="rounded-full bg-brand px-2 py-1 text-xs font-bold text-white">LOCAL SAMPLE</span></div>
          <label htmlFor="demo-account" className="text-sm font-semibold">Choose a role and city</label>
          <select id="demo-account" disabled={busy} value={demoEmail} onChange={(e) => { setDemoEmail(e.target.value); setError(""); }} className={input}>
            {[...new Set(DEMO_ACCOUNTS.map((account) => account.group))].map((group) => <optgroup key={group} label={group}>{DEMO_ACCOUNTS.filter((account) => account.group === group).map((account) => <option key={account.email} value={account.email}>{account.label}</option>)}</optgroup>)}
          </select>
          <p className="mt-3 text-sm text-soft">{demo.description}</p>
          <dl className="mt-3 grid gap-1 text-sm"><div><dt className="inline font-semibold">Email: </dt><dd className="inline break-all"><code>{demo.email}</code></dd></div><div><dt className="inline font-semibold">Password: </dt><dd className="inline"><code>{DEMO_PASSWORD}</code></dd></div></dl>
          <button type="button" disabled={busy} onClick={async () => {
            if (busy) return;
            setBusy(true); setError("");
            try {
              const data = await accountRequest("/api/auth/login", { email: demo.email, password: DEMO_PASSWORD });
              router.replace(`/dashboard?city=${data.user.city ?? "kanpur"}`);
              router.refresh();
            } catch (e) { setError((e as Error).message); setBusy(false); }
          }} className="mt-4 min-h-12 w-full rounded-xl border-2 border-ink bg-brand px-3 font-bold text-white disabled:opacity-60">{busy ? "Opening dashboard…" : `Sign in with sample → ${demo.label}`}</button>
          <p className="mt-3 text-xs text-soft">Explore with local sample data, or use your own login below.</p>
        </div>}
        <form className="grid gap-4" onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setError("");
          if (register && password !== confirmation) { setError("Passwords do not match."); return; }
          setBusy(true);
          try {
            const data = await accountRequest(register ? "/api/auth/register" : "/api/auth/login", { email, password, ...(register ? { name, city } : {}) });
            router.replace(`/dashboard?city=${data.user.city ?? "kanpur"}`);
            router.refresh();
          } catch (e) { setError((e as Error).message); setBusy(false); }
        }}>
          {register && <label className="font-semibold">Full name<input required maxLength={100} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={input} /></label>}
          <label className="font-semibold">Email address<input required type="email" maxLength={254} autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={input} /></label>
          <label className="font-semibold">Password<input required type="password" minLength={register ? 10 : 1} maxLength={256} autoComplete={register ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} className={input} />{register && <span className="text-xs font-normal text-soft">Use at least 10 characters.</span>}</label>
          {register && <>
            <label className="font-semibold">Confirm password<input required type="password" autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} className={input} /></label>
            <label className="font-semibold">Your city<select value={city} onChange={(e) => setCity(e.target.value)} className={input}><option value="kanpur">Kanpur</option><option value="saharanpur">Saharanpur</option></select></label>
          </>}
          {error && <p role="alert" className="rounded-lg bg-high-tint p-3 text-sm text-high">{error}</p>}
          <button disabled={busy} type="submit" className="mt-1 min-h-12 rounded-xl border-2 border-ink bg-[#fa6420] px-4 font-extrabold text-ink shadow-[3px_3px_0_var(--color-ink)] disabled:opacity-60">{busy ? "Opening your dashboard…" : register ? "Create account & continue →" : "Login to dashboard →"}</button>
        </form>
        <p className="mt-6 border-t border-rule pt-4 text-sm text-soft">{register ? "Need staff access? Ask your administrator for a Crew, Supervisor or Admin account." : "Forgot your password? Ask your administrator to reset it."}</p>
      </section>
    </div>
  </main>;
}
