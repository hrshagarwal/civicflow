// CivicFlow planner: ranks garbage heaps and picks the best set one hopper can clear in a shift.

export type City = {
  key: string; label: string; city: string; centre: [number, number]; radius_m: number; km: number;
  nodes: [number, number][];
  edges: { u: number; v: number; m: number; name: string; pts: [number, number][]; water?: number }[];
  waterways: [number, number][][];
  landmarks: [number, number, string, string][]; // lat, lon, name, OSM amenity
};

export type Heap = {
  id: string; lat: number; lng: number;
  size: 1 | 2 | 3; // basket, cart-load, truck-load
  days: number; // days since first seen
  water: boolean; // crew saw standing water here
  reports?: number; // people who reported it, default 1
  demo?: boolean;
};

export type Reason = "size" | "days" | "water" | "drain" | "sensitive";
export type Scored = Heap & { score: number; parts: Record<Reason, number>; near: string | null };

/** Points out of 100. These are our judgement, not fitted to data; a ward officer should set them. */
export type Weights = Record<Reason, number>;
export const WEIGHTS: Weights = { size: 30, days: 20, water: 30, drain: 10, sensitive: 10 };
/** Rough volume per size in cubic metres. An assumption, not a measurement. */
export const LOAD_M3: Record<Heap["size"], number> = { 1: 0.2, 2: 0.8, 3: 2.5 };
const SENSITIVE = new Set(["school", "kindergarten", "college", "hospital", "clinic", "doctors"]);

export function metres(a: [number, number], b: [number, number]) {
  const k = 111320, c = Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180);
  return Math.hypot((a[0] - b[0]) * k, (a[1] - b[1]) * k * c);
}

function toSegment(p: [number, number], a: [number, number], b: [number, number]) {
  const k = 111320, c = Math.cos((p[0] * Math.PI) / 180);
  const ax = (a[1] - p[1]) * k * c, ay = (a[0] - p[0]) * k, bx = (b[1] - p[1]) * k * c, by = (b[0] - p[0]) * k;
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

export function scoreHeap(h: Heap, city: City, weights: Weights = WEIGHTS): Scored {
  const p: [number, number] = [h.lat, h.lng];
  let drain = Infinity;
  for (const w of city.waterways) for (let i = 1; i < w.length; i++) drain = Math.min(drain, toSegment(p, w[i - 1], w[i]));
  let near: string | null = null, nd = 300, sensitive = false;
  for (const [la, lo, name, kind] of city.landmarks) {
    const d = metres(p, [la, lo]);
    if (d < nd) { nd = d; near = name; }
    if (d <= 150 && SENSITIVE.has(kind)) sensitive = true;
  }
  const parts: Record<Reason, number> = {
    size: (weights.size * h.size) / 3,
    days: weights.days * Math.min(1, h.days / 7),
    water: h.water ? weights.water : 0,
    drain: drain <= 100 ? weights.drain : 0,
    sensitive: sensitive ? weights.sensitive : 0,
  };
  return { ...h, parts, near, score: Math.round(Object.values(parts).reduce((a, b) => a + b, 0)) };
}

export const rank = (heaps: Heap[], city: City, weights: Weights = WEIGHTS) =>
  heaps.map((h) => scoreHeap(h, city, weights)).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

/** Fold a new report into an open heap within `withinM` metres, keeping the worse of each value. */
export function mergeReport(heaps: Heap[], h: Heap, withinM = 30): { heaps: Heap[]; merged: boolean } {
  let hit = -1, best = withinM;
  heaps.forEach((o, i) => {
    const d = metres([o.lat, o.lng], [h.lat, h.lng]);
    if (d <= best && !o.demo === !h.demo) { best = d; hit = i; }
  });
  if (hit < 0) return { heaps: [...heaps, h], merged: false };
  const o = heaps[hit];
  const m: Heap = {
    ...o, size: Math.max(o.size, h.size) as Heap["size"], days: Math.max(o.days, h.days),
    water: o.water || h.water, reports: (o.reports ?? 1) + (h.reports ?? 1),
  };
  return { heaps: heaps.map((x, i) => (i === hit ? m : x)), merged: true };
}

// ---------------------------------------------------------------- street network
type Adj = { to: number; m: number; e: number }[][];
export type Net = { city: City; adj: Adj };

export function buildNet(city: City): Net {
  const adj: Adj = city.nodes.map(() => []);
  city.edges.forEach((e, i) => {
    adj[e.u].push({ to: e.v, m: e.m, e: i });
    adj[e.v].push({ to: e.u, m: e.m, e: i });
  });
  return { city, adj };
}

export function nearestNode(city: City, p: [number, number]) {
  let best = 0, bd = Infinity;
  city.nodes.forEach((n, i) => { const d = metres(n, p); if (d < bd) { bd = d; best = i; } });
  return best;
}

export function dijkstra(net: Net, src: number) {
  const n = net.adj.length;
  const dist = new Float64Array(n).fill(Infinity), via = new Int32Array(n).fill(-1), prev = new Int32Array(n).fill(-1);
  const heap: [number, number][] = [[0, src]];
  dist[src] = 0;
  while (heap.length) {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= last[0]) break;
        heap[i] = heap[c];
        i = c;
      }
      heap[i] = last;
    }
    const [d, u] = top;
    if (d > dist[u]) continue;
    for (const { to, m, e } of net.adj[u]) {
      const nd = d + m;
      if (nd < dist[to]) {
        dist[to] = nd; prev[to] = u; via[to] = e;
        let i = heap.push([nd, to]) - 1;
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (heap[p][0] <= heap[i][0]) break;
          [heap[p], heap[i]] = [heap[i], heap[p]];
          i = p;
        }
      }
    }
  }
  return { dist, prev, via };
}

export type Plan = { stops: Scored[]; metres: number; points: number; load: number; line: [number, number][] };
export type Skip = { heap: Scored; reason: "distance" | "capacity" | "tradeoff" | "beyond-top"; cost: number };
export const MAX_STOPS = 12;

/** Exact choice of heaps and order: most priority points within the distance limit and vehicle capacity,
 *  returning to the depot.
 *  Ties go to the shorter route. Dynamic programme over subsets, so it looks at the top MAX_STOPS heaps only. */
export function planShift(ranked: Scored[], net: Net, depot: [number, number], limit: number, capacity = Infinity):
  { best: Plan; nearest: Plan; priority: Plan; skipped: Skip[] } {
  const hs = ranked.slice(0, MAX_STOPS), n = hs.length;
  const at = [nearestNode(net.city, depot), ...hs.map((h) => nearestNode(net.city, [h.lat, h.lng]))];
  const trees = at.map((s) => dijkstra(net, s));
  const D = at.map((_, i) => at.map((t) => trees[i].dist[t]));

  const vol = hs.map((h) => LOAD_M3[h.size]), EPS = 1e-9;
  const full = 1 << n;
  const cost = new Float64Array(full * n).fill(Infinity), from = new Int8Array(full * n).fill(-1);
  for (let j = 0; j < n; j++) cost[(1 << j) * n + j] = D[0][j + 1];
  let bestMask = 0, bestEnd = -1, bestPts = 0, bestLen = 0;
  const bestWith = new Array<number>(n).fill(-1); // most points of any feasible trip that includes heap k
  for (let mask = 1; mask < full; mask++) {
    let pts = 0, load = 0;
    for (let j = 0; j < n; j++) if (mask & (1 << j)) { pts += hs[j].score; load += vol[j]; }
    if (load > capacity + EPS) continue;
    for (let j = 0; j < n; j++) {
      const c = cost[mask * n + j];
      if (!(c < Infinity)) continue;
      const total = c + D[j + 1][0];
      if (total <= limit) for (let k = 0; k < n; k++) if (mask & (1 << k)) bestWith[k] = Math.max(bestWith[k], pts);
      if (total <= limit && (pts > bestPts || (pts === bestPts && total < bestLen))) {
        bestMask = mask; bestEnd = j; bestPts = pts; bestLen = total;
      }
      if (c > limit) continue;
      for (let k = 0; k < n; k++) {
        if (mask & (1 << k)) continue;
        const m2 = mask | (1 << k), c2 = c + D[j + 1][k + 1];
        if (c2 < cost[m2 * n + k]) { cost[m2 * n + k] = c2; from[m2 * n + k] = j; }
      }
    }
  }
  const order: number[] = [];
  for (let m = bestMask, j = bestEnd; j >= 0; ) {
    order.unshift(j);
    const p = from[m * n + j];
    m ^= 1 << j;
    j = p;
  }

  // simple rules to compare with: closest heap that still fits, or highest score that still fits
  const greedy = (better: (cur: number, k: number, pick: number) => boolean) => {
    const ord: number[] = [];
    let cur = 0, run = 0, load = 0;
    for (;;) {
      let pick = -1;
      for (let k = 0; k < n; k++)
        if (!ord.includes(k) && run + D[cur][k + 1] + D[k + 1][0] <= limit && load + vol[k] <= capacity + EPS && (pick < 0 || better(cur, k, pick))) pick = k;
      if (pick < 0) return ord;
      run += D[cur][pick + 1];
      load += vol[pick];
      ord.push(pick);
      cur = pick + 1;
    }
  };
  const near = greedy((cur, k, pick) => D[cur][k + 1] < D[cur][pick + 1]);
  const top = greedy((_, k, pick) => hs[k].score > hs[pick].score);

  const make = (ord: number[]): Plan => {
    const seq = [0, ...ord.map((k) => k + 1), 0];
    const line: [number, number][] = [];
    let len = 0;
    for (let i = 1; ord.length && i < seq.length; i++) {
      const t = trees[seq[i - 1]];
      len += D[seq[i - 1]][seq[i]];
      const leg: [number, number][][] = [];
      for (let v = at[seq[i]]; t.prev[v] >= 0; v = t.prev[v]) {
        const e = net.city.edges[t.via[v]];
        leg.unshift(e.v === v ? e.pts : [...e.pts].reverse());
      }
      leg.forEach((l) => line.push(...l));
    }
    return { stops: ord.map((k) => hs[k]), metres: len, points: ord.reduce((a, k) => a + hs[k].score, 0), load: ord.reduce((a, k) => a + vol[k], 0), line };
  };
  const skipped = ranked.flatMap((heap, k): Skip[] => {
    if (k >= n) return [{ heap, reason: "beyond-top", cost: 0 }];
    if (order.includes(k)) return [];
    if (vol[k] > capacity + EPS) return [{ heap, reason: "capacity", cost: 0 }];
    if (bestWith[k] < 0) return [{ heap, reason: "distance", cost: 0 }];
    return [{ heap, reason: "tradeoff", cost: bestPts - bestWith[k] }];
  });
  return { best: make(order), nearest: make(near), priority: make(top), skipped };
}

/** Deterministic sample heaps on real streets, always labelled as demo data in the UI. */
export function demoHeaps(city: City, n = 10): Heap[] {
  let s = city.key === "kanpur" ? 26 : 29;
  const r = () => (s = (s * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 5; i++) r();
  return Array.from({ length: n }, (_, i) => {
    const [lat, lng] = city.nodes[Math.floor(r() * city.nodes.length)];
    return { id: `demo-${i}`, lat, lng, size: (1 + Math.floor(r() * 3)) as 1 | 2 | 3, days: 1 + Math.floor(r() * 8), water: r() < 0.3, demo: true };
  });
}
