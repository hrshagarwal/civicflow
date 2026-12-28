"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { addReport, CITIES, depotKey, heapsKey, inArea, loadHeaps, loadWeights, normalise, openHeaps, read, saveHeaps, write, type AfterCheck, type CityKey, type LatLng, type NewHeap, type Saved } from "@/lib/heaps";
import { buildNet, demoHeaps, metres, planShift, rank, WEIGHTS, type City, type Scored, type Weights } from "@/lib/planner";
import { addShot, loadShots, PROOF, shotFor, useTeam, type EditError, type Shot } from "@/lib/team";
import { STRINGS, type Lang, type Strings } from "@/lib/strings";
import ClearDialog from "./ClearDialog";
import ClearedList from "./ClearedList";
import AccountPanel, { useAccount, accountRequest } from "./AccountPanel";
import { canPlan, canClear, ROLE_LABELS, type Account } from "@/lib/roles";
import HeapList, { Near } from "./HeapList";
import Icon from "./Icon";
import PatrolDialog from "./PatrolDialog";
import ReportDialog from "./ReportDialog";
import ShiftPlan, { DemoTag } from "./ShiftPlan";

const CityMap = dynamic(() => import("./CityMap"), { ssr: false });
const LANG = "civicflow:lang";
type Edit = () => Promise<EditError | null>;
type Note = { text: (t: Strings) => string; undo?: Saved[] };

export default function CivicFlow({ dashboard = false, initialUser = null }: { dashboard?: boolean; initialUser?: Account | null }) {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>("en");
  const [key, setKey] = useState<CityKey | null>(null);
  const [city, setCity] = useState<City | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [heaps, setHeaps] = useState<Saved[]>([]);
  const [depot, setDepot] = useState<LatLng | null>(null);
  const [limit, setLimit] = useState(5);
  const [capacity, setCapacity] = useState(6);
  const [weights, setWeights] = useState<Weights>(WEIGHTS);
  const [selected, setSelected] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [patrolling, setPatrolling] = useState(false);
  const [clearing, setClearing] = useState<Saved | null>(null);
  const account = useAccount(initialUser);
  const [accountOpen, setAccountOpen] = useState(false);
  const [settingsNote, setSettingsNote] = useState("");
  const [sharing, setSharing] = useState(false);
  const [shots, setShots] = useState<Shot[]>([]);
  const [note, setNote] = useState<Note | null>(null);
  const [trouble, setTrouble] = useState<"saveFailed" | "photosDropped" | null>(null);
  const mapBox = useRef<HTMLDivElement>(null), listTitle = useRef<HTMLHeadingElement>(null);
  const latest = useRef<Saved[]>([]); // this device's heaps, current even after a wait for the server
  latest.current = heaps;
  const team = useTeam(key);
  const { remote, queued } = team;
  const t = STRINGS[lang];
  const planning = canPlan(account.user, key ?? "kanpur");
  const clearingAllowed = canClear(account.user, key ?? "kanpur");
  useEffect(() => {
    if (dashboard && account.ready && !account.user) router.replace("/?signin=1");
  }, [dashboard, account.ready, account.user, router]);
  useEffect(() => {
    if (!key || !city || city.key !== key) return;
    let live = true;
    const load = async () => {
      try {
        const { settings } = await accountRequest(`/api/settings?city=${key}`);
        if (!live || !settings) return;
        setLimit(settings.limit); setCapacity(settings.capacity); setWeights(settings.weights); setDepot(settings.depot);
      } catch { /* The locally stored settings remain usable when offline. */ }
    };
    void load();
    const timer = planning ? undefined : setInterval(load, 20000);
    return () => { live = false; clearInterval(timer); };
  }, [key, planning, city]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  useEffect(() => {
    if (read<Lang>(LANG) === "hi") setLang("hi");
    setWeights(loadWeights());
    const q = new URLSearchParams(window.location.search).get("city") as CityKey;
    setKey(CITIES.includes(q) ? q : initialUser?.city ?? "kanpur");
    if (!dashboard && new URLSearchParams(window.location.search).get("signin") === "1") setAccountOpen(true);
  }, [dashboard, initialUser?.city]);

  useEffect(() => {
    if (!key) return;
    const stop = new AbortController();
    setCity(null); setFailed(false); setSelected(null); setMoving(false); setNote(null);
    fetch(`/geo/${key}_city.json`, { signal: stop.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((c: City) => {
        const d = read<LatLng>(depotKey(key));
        setHeaps(loadHeaps(c));
        setShots(loadShots(key));
        setDepot(Array.isArray(d) && inArea(c, d) ? d : c.centre);
        setCity(c);
      })
      .catch(() => { if (!stop.signal.aborted) setFailed(true); });
    // another tab changed the same city's heaps
    const sync = (e: StorageEvent) => { if (e.key === heapsKey(key)) setHeaps(read<Saved[]>(heapsKey(key)) ?? []); };
    window.addEventListener("storage", sync);
    return () => { stop.abort(); window.removeEventListener("storage", sync); };
  }, [key, tries]);

  const net = useMemo(() => city && buildNet(city), [city]);
  const share = useMemo(() => normalise(weights), [weights]);
  const ranked = useMemo(() => (city ? rank([...openHeaps(heaps), ...[...remote, ...queued].map((h) => ({ ...h, before: shotFor(shots, h) }))], city, share) as (Scored & Saved)[] : []), [heaps, remote, queued, shots, city, share]);
  const lazyLimit = useDeferredValue(limit), lazyCapacity = useDeferredValue(capacity);
  const plan = useMemo(() => net && depot && planShift(ranked, net, depot, lazyLimit * 1000, lazyCapacity), [ranked, net, depot, lazyLimit, lazyCapacity]);
  const planned = useMemo(() => new Map(plan?.best.stops.map((h, i) => [h.id, i + 1])), [plan]);
  const at = ranked.findIndex((h) => h.id === selected), chosen = ranked[at];
  const demos = ranked.filter((h) => h.demo).length, cleared = heaps.filter((h) => h.cleared);
  const own = openHeaps(heaps).filter((h) => !h.demo);
  const notice = team.mode === "shared" ? t.sharedNote : team.mode === "offline" ? t.offlineNote : t.deviceOnly;

  const update = (next: Saved[], message: Note | null = null) => {
    const r = saveHeaps(key!, next);
    latest.current = r.heaps;
    setHeaps(r.heaps);
    setTrouble(!r.ok ? "saveFailed" : r.dropped ? "photosDropped" : null);
    setNote(message);
  };
  const edit = (id: string, change: Partial<Saved>, message?: Note) => update(heaps.map((h) => (h.id === id ? { ...h, ...change } : h)), message);
  const leaveRow = () => { setSelected(null); listTitle.current?.focus({ preventScroll: true }); }; // the row with the focus is gone
  const remove = (h: { id: string }) => {
    if (queued.some((q) => q.id === h.id)) { team.cancel(h.id); setNote({ text: (s) => s.didRemove }); return leaveRow(); }
    update(heaps.filter((x) => x.id !== h.id), { text: (s) => s.didRemove, undo: heaps.filter((x) => x.id === h.id) });
    leaveRow();
  };
  /** Shared mutations always use the authenticated, server-checked session. */
  const attempt = async (run: Edit) => {
    if (!clearingAllowed) return setAccountOpen(true);
    const error = await run();
    if (error === "forbidden") { await account.refresh(); setAccountOpen(true); }
    if (error) setNote({ text: (s) => s.editErrors[error] });
  };
  const clear = (h: Saved, check: AfterCheck, after?: string) => {
    if (!clearingAllowed) return setAccountOpen(true);
    setClearing(null);
    const text = (s: Strings) => (h.from ? s.teamCleared : check === "none" ? s.clearedNone : s.didClear);
    const done = { cleared: true, clearedAt: Date.now(), check, after };
    if (!h.from) edit(h.id, done, { text, undo: heaps.filter((x) => x.id === h.id) });
    else attempt(async () => {
      const error = await team.change(h.id, { clear: true, proof: PROOF[check] });
      // keep our own record of it, with the photos, on this device
      const { id, lat, lng, size, days, water, reports, before, from } = h;
      if (!error) update([...latest.current.filter((x) => x.id !== id), { id, lat, lng, size, days, water, reports, before, from, ...done }], { text });
      return error;
    });
    leaveRow();
  };
  const undo = (back: Saved[]) => update([...heaps.filter((h) => !back.some((b) => b.id === h.id)), ...back]);
  const keepShot = (h: NewHeap) => { if (h.before) setShots((all) => addShot(key!, all, { lat: h.lat, lng: h.lng, src: h.before! })); };
  const saveHere = (h: NewHeap, text?: (s: Strings) => string) => {
    const r = addReport(latest.current, h);
    update(r.heaps, { text: text ?? ((s) => (r.merged ? s.merged(r.saved.reports!) : s.saved(...place(r.saved.id, r.heaps)))) });
    setSelected(r.saved.id);
  };
  const place = (id: string, list: Saved[]): [number, number] => {
    const order = rank(openHeaps(list), city!, share);
    return [order.findIndex((o) => o.id === id) + 1, order.length];
  };
  const save = async (h: NewHeap) => {
    setReporting(false);
    if (team.mode === "device" || team.mode === "checking") return saveHere(h);
    keepShot(h);
    const r = await team.report(h);
    if (r === "refused") return saveHere(h, (s) => s.refused);
    if (r === "queued") return setNote({ text: (s) => s.queuedSaved });
    const all = [...latest.current, ...team.remote.filter((x) => x.id !== r.id), r];
    setNote({ text: (s) => (r.reports! > 1 ? s.sharedMerged(r.reports!) : s.sharedSaved(...place(r.id, all))) });
    setSelected(r.id);
  };
  /** Only when the person asks: send reports made before the team list was there. */
  const shareOwn = async () => {
    setSharing(true);
    const mine = own.map((h) => ({ ...h, shareId: h.shareId ?? crypto.randomUUID() }));
    update(latest.current.map((h) => ({ ...h, shareId: mine.find((m) => m.id === h.id)?.shareId ?? h.shareId })));
    let sent = 0;
    for (const h of mine) {
      if ((await team.report(h, h.shareId)) === "refused") continue;
      sent++;
      keepShot(h);
      update(latest.current.filter((x) => x.id !== h.id));
    }
    setNote({ text: (s) => s.shareDone(sent, mine.length - sent) });
    setSharing(false);
  };
  const setWater = (id: string) => {
    if (!planning) return;
    const h = ranked.find((x) => x.id === id)!;
    if (!h.from) return edit(id, { water: !h.water });
    attempt(async () => {
      const error = await team.change(id, { water: !h.water });
      if (!error) setNote({ text: (s) => s.editDone });
      return error;
    });
  };
  const setPriorities = (w: Weights) => {
    if (!planning) return;
    setWeights(w);
    if (!write("civicflow:weights", w)) setTrouble("saveFailed");
  };
  const moveDepot = (p: LatLng) => {
    if (!planning) return;
    setMoving(false);
    if (!inArea(city!, p)) return setNote({ text: (s) => s.outside(`${s.areas[key!]}, ${s.cities[key!]}`, metres(city!.centre, p) / 1000) });
    setDepot(p);
    setTrouble(write(depotKey(key!), p) ? null : "saveFailed");
    setNote({ text: (s) => s.depotMoved });
  };
  const toMap = () => mapBox.current?.scrollIntoView({ block: "start" });
  const toList = (id: string) => document.getElementById(`heap-${id}`)?.scrollIntoView({ block: "center" });
  const pickOnMap = (id: string) => {
    setSelected(id);
    // on a wide screen the map stays in view beside the list, so the list can follow
    if (window.matchMedia("(min-width: 1024px)").matches) requestAnimationFrame(() => toList(id));
  };
  const switchCity = (k: CityKey) => {
    setKey(k);
    window.history.replaceState(null, "", `?city=${k}`);
  };
  const switchLang = () => {
    const l = lang === "hi" ? "en" : "hi";
    setLang(l);
    write(LANG, l);
  };

  const reportButton = (cls: string) => (
    <button onClick={() => setReporting(true)} disabled={!city} className={`min-h-12 items-center justify-center gap-2 rounded-xl bg-sun px-5 font-bold text-ink border-2 border-ink shadow-[3px_3px_0_var(--color-ink)] hover:brightness-105 disabled:bg-rule ${cls}`}>
      <Icon name="camera" />{t.report}
    </button>
  );
  const patrolButton = (cls: string) => <button onClick={() => setPatrolling(true)} disabled={!city} className={`min-h-12 rounded-xl border px-4 font-semibold ${cls}`}>{t.patrol}</button>;
  const quiet = "min-h-11 rounded-xl border border-rule px-3 py-2 text-sm font-semibold hover:bg-card";

  return (
    <div lang={lang} className="mx-auto max-w-[1500px] pb-28 lg:pb-6">
      <header className="portal-header flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 lg:px-6">
        <div className="min-w-0 flex-1">
          <h1 lang="en" className="text-xl font-extrabold sm:text-2xl">CIVIC<span className="text-brand">FLOW</span></h1>
          <p className="text-sm text-soft">{t.tagline}</p>
        </div>
        <button onClick={() => setAccountOpen(true)} className={quiet}>{account.user ? ROLE_LABELS[account.user.role] : "Sign in"}</button>
        {account.user && !dashboard && <button onClick={() => router.push(`/dashboard?city=${account.user?.city ?? key ?? "kanpur"}`)} className={quiet}>Dashboard</button>}
        <button onClick={switchLang} lang={lang === "hi" ? "en" : "hi"} className={`${quiet} lg:order-2`}>{t.switchTo}</button>
        <div role="group" aria-label={t.cityLabel} className="flex w-full gap-1 rounded-xl bg-card p-1 sm:w-auto lg:order-1">
          {CITIES.map((k) => (
            <button key={k} aria-pressed={key === k} onClick={() => switchCity(k)} className={`min-h-11 flex-1 whitespace-nowrap rounded-lg px-4 ${key === k ? "bg-ink font-bold text-white" : "text-ink hover:bg-paper"}`}>
              {t.cities[k]}
            </button>
          ))}
        </div>
        <div className="hidden gap-2 lg:order-3 lg:flex">{patrolButton("border-ink bg-card text-ink hover:bg-paper")}{reportButton("flex")}</div>
      </header>

      {dashboard && account.user ? <section className="portal-intro" aria-label="Dashboard overview">
        <div>
          <div className="intro-badges"><span>CIVICFLOW / DASHBOARD</span><span>{account.user.city ?? "BOTH CITIES"}</span></div>
          <h2>{ROLE_LABELS[account.user.role]}<br /><em>dashboard.</em></h2>
          <p>Welcome, {account.user.name}. {account.user.role === "admin" ? "Manage city operations, accounts and access." : account.user.role === "supervisor" ? "Review reports and publish the next shift’s settings." : account.user.role === "crew" ? "Follow your city’s route and record completed clearances." : "Report garbage heaps and follow clearance progress."}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {account.user.role === "admin" && <button onClick={() => setAccountOpen(true)} className={quiet}>Manage accounts</button>}
            <a href="#operations" className={quiet}>{account.user.role === "resident" ? "View reports" : "Open operations"}</a>
          </div>
        </div>
        <div className="overview-stats" aria-live="polite">
          <div><span>OPEN HEAPS</span><strong>{city ? ranked.length : "—"}</strong><small>Awaiting clearance</small></div>
          <div><span>PLANNED STOPS</span><strong>{plan ? plan.best.stops.length : "—"}</strong><small>Current city shift</small></div>
          <div><span>CLEARED HERE</span><strong>{city ? cleared.length : "—"}</strong><small>Recorded on this device</small></div>
        </div>
      </section> : <section className="portal-intro" aria-label={lang === "en" ? "Shift overview" : "शिफ्ट विवरण"}>
        <div>
          <div className="intro-badges"><span>UTTAR PRADESH / CIVIC TECH</span><span>{lang === "en" ? "TWO CITIES. ONE CLEANER SHIFT." : "दो शहर। एक स्वच्छ शिफ्ट।"}</span></div>
          <h2>{lang === "en" ? <>Cleaner streets.<br /><em>Smarter shifts.</em></> : <>स्वच्छ सड़कें।<br /><em>बेहतर शिफ्ट।</em></>}</h2>
          <p>{lang === "en" ? "Report a heap. Set the priorities. Give every trip a purpose." : "ढेर की रिपोर्ट करें। प्राथमिकता तय करें। हर यात्रा को सार्थक बनाएं।"}</p>
          <div className="workflow-strip">{lang === "en" ? "REPORT → CONFIRM → RANK → ROUTE → CLEAR" : "रिपोर्ट → पुष्टि → प्राथमिकता → मार्ग → सफाई"}</div>
        </div>
        <div className="overview-stats" aria-live="polite">
          <div><span>{lang === "en" ? "OPEN HEAPS" : "खुले ढेर"}</span><strong>{city ? String(ranked.length).padStart(2, "0") : "—"}</strong><small>{lang === "en" ? "Awaiting clearance" : "सफाई शेष"}</small></div>
          <div><span>{lang === "en" ? "PLANNED STOPS" : "नियोजित पड़ाव"}</span><strong>{plan ? String(plan.best.stops.length).padStart(2, "0") : "—"}</strong><small>{lang === "en" ? "One vehicle · one shift" : "एक वाहन · एक शिफ्ट"}</small></div>
          <div><span>{lang === "en" ? "ROUTE DISTANCE" : "मार्ग दूरी"}</span><strong>{plan ? (plan.best.metres / 1000).toFixed(1) : "—"}<sub> km</sub></strong><small>{lang === "en" ? "Return to depot included" : "वापसी सहित"}</small></div>
        </div>
      </section>}

      <div className="mx-4 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rule bg-card px-4 py-3 text-sm lg:mx-6">
        {account.local && <p className="w-full font-bold text-note">Local sample database · Reports and accounts are stored on this computer, not in Neon.</p>}
        <p>{account.user ? `${account.user.name} ? ${ROLE_LABELS[account.user.role]} ? ${account.user.city ?? "Both cities"}` : "Resident view ? Report heaps and track clearance. Staff can sign in to manage a shift."}</p>
        {planning && <button className="min-h-11 rounded-xl bg-brand px-4 font-bold text-white" onClick={async () => {
          try { await accountRequest(`/api/settings?city=${key}`, { limit, capacity, weights, depot }, "PUT"); setSettingsNote("Shift settings published for your city crew."); }
          catch (e) { setSettingsNote((e as Error).message); }
        }}>Publish shift settings</button>}
        {settingsNote && <p role="status" className="w-full">{settingsNote}</p>}
      </div>
      {demos > 0 && (
        <div className="mx-4 mb-3 flex flex-wrap items-center gap-x-3 rounded-xl border border-note/50 bg-card px-3 py-1 text-sm lg:mx-6">
          <DemoTag t={t} /><span className="min-w-0 py-1">{t.demoNote(demos)}</span>
          <button onClick={() => { update(heaps.filter((h) => !h.demo), { text: (s) => s.demoCleared, undo: heaps.filter((h) => h.demo) }); setSelected(null); }} className="min-h-11 font-semibold text-brand underline underline-offset-4">
            {t.demoClear}
          </button>
        </div>
      )}

      <main id="operations" className="grid grid-cols-1 gap-4 px-4 lg:grid-cols-[minmax(0,1fr)_440px] lg:items-start lg:px-6">
        <section aria-label={t.mapTitle} className="map-panel lg:sticky lg:top-4">
          <div className="map-heading"><div><span className="status-dot" />{lang === "en" ? "THE CLEARANCE MAP" : "सफाई का नक्शा"}</div><span>{key ? t.cities[key] : "…"} / {key ? t.areas[key] : "…"}</span></div>
          <div ref={mapBox} className={`relative z-0 h-[46svh] min-h-72 scroll-mt-2 overflow-hidden rounded-2xl border border-rule lg:h-[560px] lg:min-h-96 ${moving ? "picking" : ""}`}>
            {city && plan ? (
              <CityMap city={city} t={t} heaps={ranked} planned={planned} line={plan.best.line} depot={depot!} selected={selected} onSelect={pickOnMap} picking={moving} onPick={moveDepot} onDepot={planning ? moveDepot : undefined} />
            ) : (
              <div role="status" className="grid h-full place-content-center gap-3 p-4 text-center">
                {failed ? <>{t.loadFailed}<button onClick={() => setTries(tries + 1)} className={quiet}>{t.retry}</button></> : t.loading}
              </div>
            )}
            {moving ? (
              <div className="absolute inset-x-2 top-2 z-[1000] flex items-center justify-between gap-2 rounded-xl bg-ink py-1 pl-3 pr-1 text-white">
                <span role="status">{t.pickDepot}<span className="sr-only"> {t.keyboardPick}</span></span>
                <button onClick={() => setMoving(false)} className="min-h-11 shrink-0 px-3 font-bold underline">{t.cancel}</button>
              </div>
            ) : chosen && (
              <div className="absolute inset-x-2 top-2 z-[1000] flex items-center gap-2 rounded-xl border border-rule bg-card py-1 pl-3 pr-1 text-sm lg:hidden">
                <span className="min-w-0 flex-1 truncate"><b>{at + 1}</b> · {t.score} <b>{chosen.score}/100</b> · <Near t={t} name={chosen.near} /></span>
                <button onClick={() => toList(chosen.id)} className="min-h-11 shrink-0 px-2 font-semibold text-brand">{t.showInList}</button>
              </div>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <Key mark={<i className="h-4 w-4 rounded-full bg-brand" />} text={t.legendPlanned} />
            <Key mark={<i className="h-4 w-4 rounded-full border-2 border-dashed border-ink" />} text={t.legendOther} />
            <Key mark={<i className="h-1.5 w-5 bg-brand" />} text={t.legendRoute} />
            <Key mark={<i className="w-5 border-t-4 border-dotted border-water" />} text={t.legendWater} />
            <Key mark={<i className="h-4 w-4 rounded-sm border-2 border-brand/50" />} text={t.legendArea} />
            <Key mark={<i className="h-4 w-4 rounded border border-ink/40 bg-ink" />} text={t.legendDepot} />
            <span className="text-soft">{t.numbersNote}</span>
            <button onClick={() => { setMoving(true); toMap(); }} disabled={!city || !planning} className={quiet}>{t.moveDepot}</button>
          </div>
        </section>

        <div className="flex min-w-0 flex-col gap-4">
          {plan && clearingAllowed && <ShiftPlan editable={planning} t={t} ranked={ranked} plan={plan} limit={limit} onLimit={setLimit} capacity={capacity} onCapacity={setCapacity} weights={weights} onWeights={setPriorities} onSelect={(id) => { setSelected(id); if (!window.matchMedia("(min-width: 1024px)").matches) toMap(); }} />}
          {city && (
            <section aria-labelledby="list-title" className="overflow-hidden rounded-2xl bg-card shadow-card">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-5 pb-3 pt-5">
                <h2 id="list-title" ref={listTitle} tabIndex={-1} className="text-xl font-extrabold">{t.listTitle}</h2>
                <p className="text-sm tabular-nums">{t.open(ranked.length)}</p>
                <p role="status" className={`w-full text-sm font-semibold ${team.mode === "offline" ? "text-note" : "text-brand"}`}>{t.status[team.mode]}</p>
                <p className="w-full text-sm text-soft">{t.listNote}</p>
              </div>
              {team.mode === "shared" && own.length > 0 && (
                <div className="mx-4 mb-3 flex flex-wrap items-center gap-x-3 rounded-xl border border-rule bg-paper px-3 py-2 text-sm">
                  <span>{t.shareAsk(own.length)}</span>
                  <button onClick={shareOwn} disabled={sharing} className="min-h-11 font-semibold text-brand underline underline-offset-4 disabled:text-soft">{t.shareGo}</button>
                </div>
              )}
              {ranked.length ? (
                <HeapList canClear={clearingAllowed} canEdit={planning} t={t} heaps={ranked} planned={planned} shared={team.mode === "shared" || team.mode === "offline"} selected={selected} onSelect={setSelected} onShowMap={toMap} onClear={(id) => setClearing(ranked.find((h) => h.id === id)!)} onWater={setWater} onRemove={(id) => remove({ id })} />
              ) : (
                <div className="px-4 pb-4">
                  <p className="mb-3">{t.empty}</p>
                  <button onClick={() => update([...heaps.filter((h) => !h.demo), ...demoHeaps(city)])} className={quiet}>{t.demoLoad}</button>
                </div>
              )}
              {clearingAllowed && cleared.length > 0 && <ClearedList t={t} lang={lang} heaps={cleared} onBack={(h) => edit(h.id, { cleared: undefined, clearedAt: undefined, check: undefined, after: undefined })} onRemove={remove} />}
              <p className="border-t border-rule px-4 py-3 text-sm text-soft">{notice}</p>
            </section>
          )}
        </div>
      </main>

      <footer className="mt-8 border-t border-rule px-4 text-sm text-soft lg:px-6">
        <p className="py-3">{t.credit} <a href="https://www.openstreetmap.org/copyright" lang="en" className="text-brand underline underline-offset-4">OpenStreetMap contributors</a></p>
      </footer>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[1000] flex flex-col items-center gap-2 p-3 lg:p-6">
        <div role="status" className="pointer-events-auto w-full max-w-lg">
          {(note || trouble) && (
            <div className="flex items-center gap-1 rounded-xl border border-rule bg-ink py-1 pl-4 pr-1 text-white">
              <div className="min-w-0 flex-1 py-1">{note && <p>{note.text(t)}</p>}{trouble && <p className="font-semibold">{t[trouble]}</p>}</div>
              {note?.undo && <button onClick={() => undo(note.undo!)} className="min-h-11 shrink-0 px-3 font-bold underline">{t.undo}</button>}
              <button onClick={() => { setNote(null); setTrouble(null); }} aria-label={t.close} className="grid h-11 w-11 shrink-0 place-items-center"><Icon name="close" /></button>
            </div>
          )}
        </div>
        <div className="pointer-events-auto flex w-full max-w-lg gap-2 rounded-2xl border border-rule bg-card p-2 shadow-lg lg:hidden">{reportButton("flex flex-1")}{patrolButton("border-brand bg-card text-brand hover:bg-paper")}</div>
      </div>

      {clearing && <ClearDialog t={t} title={t.heap(ranked.findIndex((h) => h.id === clearing.id) + 1)} shared={!!clearing.from} onClose={() => setClearing(null)} onClear={(check, after) => clear(clearing, check, after)} />}
      {patrolling && city && <PatrolDialog city={city} t={t} known={ranked.map((h) => [h.lat, h.lng])} onClose={() => setPatrolling(false)} onSave={save} />}
      {accountOpen && <AccountPanel user={account.user} onUser={(user) => { account.setUser(user); setMoving(false); setClearing(null); router.replace(user ? `/dashboard?city=${user.city ?? key ?? "kanpur"}` : "/"); }} onClose={() => setAccountOpen(false)} />}
      {reporting && city && <ReportDialog city={city} t={t} notice={notice} onClose={() => setReporting(false)} onSave={save} />}
    </div>
  );
}

const Key = ({ mark, text }: { mark: React.ReactNode; text: string }) => (
  <span className="flex items-center gap-1.5"><span aria-hidden className="flex w-5 justify-center">{mark}</span>{text}</span>
);
