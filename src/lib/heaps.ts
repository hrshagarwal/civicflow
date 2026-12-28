// Saved heaps: localStorage per city, on this device only.

import { demoHeaps, mergeReport, WEIGHTS, type City, type Heap, type Plan, type Reason, type Weights } from "./planner";

/** What the photo check said when a heap was cleared. None of these is proof. */
export type AfterCheck = "none" | "seen" | "unchecked" | "no-photo";
/** `at` is when `days` was counted, so the age keeps growing. Demo heaps have none and stay fixed. */
export type Saved = Heap & { at?: number; before?: string; cleared?: boolean; clearedAt?: number; after?: string; check?: AfterCheck;
  from?: "server" | "queued"; // shared with the team, or waiting to be sent
  shareId?: string }; // reused if sharing is tried again, so the server counts it once
export type NewHeap = Pick<Saved, "lat" | "lng" | "size" | "days" | "water" | "before">;

export const CITIES = ["kanpur", "saharanpur"] as const;
export type CityKey = (typeof CITIES)[number];
export type LatLng = [number, number];

export const heapsKey = (city: string) => `civicflow:heaps:${city}`;
export const depotKey = (city: string) => `civicflow:depot:${city}`;
const DAY = 864e5;

export function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

export function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // storage full or blocked: the caller tells the user
  }
}

const valid = (h: Saved) =>
  h && typeof h.id === "string" && Number.isFinite(h.lat) && Number.isFinite(h.lng) && [1, 2, 3].includes(h.size) && Number.isFinite(h.days);

/** Saved heaps, or the demo set on the first visit. */
export function loadHeaps(city: City): Saved[] {
  const saved = read<Saved[]>(heapsKey(city.key));
  return Array.isArray(saved) ? saved.filter(valid) : demoHeaps(city);
}

/** Save; if storage is full, give up the oldest photos (cleared heaps first) rather than any report. */
export function saveHeaps(city: string, heaps: Saved[]) {
  let list = heaps;
  for (;;) {
    if (write(heapsKey(city), list)) return { heaps: list, ok: true, dropped: list !== heaps };
    const old = list.filter((h) => h.before || h.after).sort((a, b) => +!!b.cleared - +!!a.cleared || (a.clearedAt ?? a.at ?? 0) - (b.clearedAt ?? b.at ?? 0))[0];
    if (!old) return { heaps, ok: false, dropped: false };
    list = list.map((h) => (h === old ? { ...h, before: undefined, after: undefined } : h));
  }
}

/** Open heaps with `days` counted up to now. */
export const openHeaps = (heaps: Saved[], now = Date.now()): Saved[] =>
  heaps.filter((h) => !h.cleared).map((h) => {
    const more = h.at ? Math.max(0, Math.floor((now - h.at) / DAY)) : 0;
    return more ? { ...h, days: h.days + more, at: h.at! + more * DAY } : h;
  });

/** Add a report, or fold it into an open heap at the same spot. */
export function addReport(heaps: Saved[], h: NewHeap) {
  const now = Date.now(), open = openHeaps(heaps, now);
  const fresh: Saved = { ...h, id: `r-${now}-${Math.random().toString(36).slice(2, 6)}`, at: now };
  const { heaps: next, merged } = mergeReport(open, fresh) as { heaps: Saved[]; merged: boolean };
  const hit = next.find((x) => !open.includes(x))!;
  const saved = { ...hit, before: hit.before ?? h.before };
  return { heaps: [...next.map((x) => (x === hit ? saved : x)), ...heaps.filter((x) => x.cleared)], saved, merged };
}

/** The street file is a square reaching radius_m from the centre in each direction, not a circle. */
export function inArea(city: City, [lat, lng]: LatLng) {
  const reach = city.radius_m + 10, k = 111320, c = Math.cos((city.centre[0] * Math.PI) / 180);
  return Math.abs(lat - city.centre[0]) * k <= reach && Math.abs(lng - city.centre[1]) * k * c <= reach;
}

export const navUrl = (h: { lat: number; lng: number }) =>
  `https://www.google.com/maps/dir/?api=1&destination=${h.lat.toFixed(6)},${h.lng.toFixed(6)}`;

/** Our plan against a simple rule, under the same limits. km > 0 means ours is shorter. */
export function compare(best: Plan, rule: Plan) {
  const points = best.points - rule.points, km = (rule.metres - best.metres) / 1000;
  return { kind: points > 0 ? "more" : km >= 0.05 ? "shorter" : "tie", points, km } as const;
}

/** Score at which a heap counts as high or medium priority. Shown to the user in the points panel. */
export const PRIORITY = { high: 60, medium: 35 };
export type Level = "high" | "medium" | "low";
export const level = (score: number): Level => (score >= PRIORITY.high ? "high" : score >= PRIORITY.medium ? "medium" : "low");

export const REASONS = Object.keys(WEIGHTS) as Reason[];

/** Scale to a total of 100. All zeros means nothing to rank by, so the defaults apply. */
export function normalise(w: Weights): Weights {
  const sum = REASONS.reduce((a, k) => a + w[k], 0);
  return sum > 0 ? (Object.fromEntries(REASONS.map((k) => [k, (w[k] * 100) / sum])) as Weights) : WEIGHTS;
}

export function loadWeights(): Weights {
  const w = read<Weights>("civicflow:weights");
  return w && REASONS.every((k) => Number.isFinite(w[k]) && w[k] >= 0 && w[k] <= 50) ? w : WEIGHTS;
}
