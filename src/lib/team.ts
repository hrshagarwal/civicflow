// The shared team list: server heaps, reports waiting to send, and how to change them.
// sync.ts is loaded on demand so its validator stays out of the first download.

import { useCallback, useEffect, useRef, useState } from "react";
import { read, write, type AfterCheck, type CityKey, type NewHeap, type Saved } from "./heaps";
import { metres } from "./planner";
import type { HeapPatch, ReportInput, SharedHeap } from "./sync";

/** device: no server set up. shared: list is live. offline: the server did not answer last time. */
export type Mode = "checking" | "device" | "shared" | "offline";
export type EditError = "forbidden" | "gone" | "busy" | "offline";

const EVERY_MS = 20_000;
const QUEUE = "civicflow:report:"; // the key sync.ts retries from
const load = () => import("./sync");
const status = (e: unknown) => (e as { status?: number }).status;

const fromServer = (h: SharedHeap): Saved => ({ id: h.id, lat: h.lat, lng: h.lng, size: h.size, days: h.days, water: h.water, reports: h.reports, from: "server" });

function readQueue(city: CityKey): Saved[] {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(QUEUE))
      .map((k) => read<ReportInput>(k))
      .filter((r): r is ReportInput => r?.city === city)
      .map(({ clientId, lat, lng, size, days, water }) => ({ id: clientId, lat, lng, size, days, water, from: "queued" }));
  } catch {
    return [];
  }
}

const same = (next: Saved[]) => (prev: Saved[]) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next);

export function useTeam(city: CityKey | null) {
  const [mode, setMode] = useState<Mode>("checking");
  const [remote, setRemote] = useState<Saved[]>([]);
  const [queued, setQueued] = useState<Saved[]>([]);
  const refresh = useRef<() => void>(() => {});
  const current = useRef(city);

  useEffect(() => {
    current.current = city;
    if (!city) return;
    let live = true, busy = false, again = false;
    setMode("checking"); setRemote([]); setQueued(readQueue(city));
    const run = async () => {
      if (!live || document.hidden) return;
      if (busy) { again = true; return; } // the answer on its way may be out of date
      busy = true;
      try {
        const sync = await load();
        await sync.flushReports().catch(() => {});
        const { heaps } = await sync.listHeaps(city);
        if (live && !again) { setRemote(same(heaps.map(fromServer))); setMode("shared"); }
      } catch (e) {
        if (!live) return;
        const off = status(e) === 503 && (e as Error).message === "not_configured";
        setMode(off ? "device" : "offline");
        if (off) stop();
      } finally {
        busy = false;
        if (live) setQueued(same(readQueue(city)));
        if (again) { again = false; run(); }
      }
    };
    const timer = setInterval(run, EVERY_MS);
    const stop = () => { clearInterval(timer); events.forEach(([on, name]) => on.removeEventListener(name, run)); };
    const events = [[window, "focus"], [window, "online"], [document, "visibilitychange"]] as const;
    events.forEach(([on, name]) => on.addEventListener(name, run));
    refresh.current = run;
    run();
    return () => { live = false; stop(); };
  }, [city]);

  const upsert = (h: Saved) => setRemote((all) => [...all.filter((x) => x.id !== h.id), h]);

  /** Send one report. "refused" means the server will never take it, so the caller keeps it on the device. */
  const report = useCallback(async (h: NewHeap, clientId: string = crypto.randomUUID()): Promise<Saved | "queued" | "refused"> => {
    if (!city) return "refused";
    const key = QUEUE + clientId, { lat, lng, size, days, water } = h;
    const input: ReportInput = { clientId, city, lat, lng, size, days, water };
    const parked = write(key, input); // parked first, so closing the page mid-send loses nothing
    if (parked) setQueued(readQueue(city));
    try {
      const r = await (await load()).reportHeap(input);
      if ("queued" in r) return "queued";
      const saved = fromServer(r.heap);
      if (current.current === city) upsert(saved);
      return saved;
    } catch {
      try { localStorage.removeItem(key); } catch {}
      return "refused";
    } finally {
      if (current.current === city) { setQueued(readQueue(city)); refresh.current(); }
    }
  }, [city]);

  const change = useCallback(async (id: string, patch: HeapPatch, code: string): Promise<EditError | null> => {
    try {
      const { heap } = await (await load()).updateHeap(id, patch, code);
      if (heap.cleared) setRemote((all) => all.filter((x) => x.id !== id)); else upsert(fromServer(heap));
      refresh.current();
      return null;
    } catch (e) {
      const s = status(e);
      if (s === 409 || s === 404) refresh.current();
      return s === 403 ? "forbidden" : s === 409 || s === 404 ? "gone" : s === 429 ? "busy" : "offline";
    }
  }, []);

  const cancel = useCallback((clientId: string) => {
    try { localStorage.removeItem(QUEUE + clientId); } catch {}
    if (city) setQueued(readQueue(city));
  }, [city]);

  return { mode, remote, queued, report, change, cancel };
}

/** The server has no "photo not checked" value; "no-photo" claims the least. */
export const PROOF: Record<AfterCheck, "photo-clear" | "photo-still-visible" | "no-photo"> = {
  none: "photo-clear", seen: "photo-still-visible", unchecked: "no-photo", "no-photo": "no-photo",
};

// Photos of shared heaps never leave this device. They are matched by place, because a queued report gets its server id later.
export type Shot = { lat: number; lng: number; src: string };
const shotsKey = (city: string) => `civicflow:photos:${city}`;
export const loadShots = (city: string) => read<Shot[]>(shotsKey(city)) ?? [];
export function addShot(city: string, shots: Shot[], shot: Shot) {
  let list = [...shots, shot].slice(-40);
  while (list.length && !write(shotsKey(city), list)) list = list.slice(1);
  return list;
}
export const shotFor = (shots: Shot[], h: { lat: number; lng: number }) =>
  shots.findLast((s) => metres([s.lat, s.lng], [h.lat, h.lng]) <= 30)?.src;
