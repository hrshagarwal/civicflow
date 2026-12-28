import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LOAD_M3, WEIGHTS, buildNet, demoHeaps, dijkstra, mergeReport, metres, nearestNode, planShift, rank, type City } from "../src/lib/planner.ts";

const load = (k: string): City => JSON.parse(readFileSync(new URL(`../public/geo/${k}_city.json`, import.meta.url), "utf8"));

for (const key of ["kanpur", "saharanpur"]) {
  const city = load(key), net = buildNet(city), ranked = rank(demoHeaps(city), city);

  test(`${key}: every street is reachable and distances are symmetric`, () => {
    const a = dijkstra(net, 0), last = city.nodes.length - 1;
    assert.ok(a.dist.every(Number.isFinite));
    assert.ok(Math.abs(a.dist[last] - dijkstra(net, last).dist[0]) < 1e-6);
  });

  test(`${key}: plan and skip costs match brute force under distance and capacity`, () => {
    const six = ranked.slice(0, 6);
    const at = [nearestNode(city, city.centre), ...six.map((h) => nearestNode(city, [h.lat, h.lng]))];
    const D = at.map((s) => { const d = dijkstra(net, s).dist; return at.map((t) => d[t]); });
    for (const limit of [2500, 4000, 7000]) for (const cap of [1, 3.3, 6, Infinity]) {
      let pts = 0, len = 0;
      const withK = Array(6).fill(-1);
      const go = (cur: number, used: number, run: number, p: number, load: number) => {
        const tot = run + D[cur][0];
        if (tot <= limit && used) {
          for (let k = 0; k < 6; k++) if (used & (1 << k)) withK[k] = Math.max(withK[k], p);
          if (p > pts || (p === pts && tot < len)) { pts = p; len = tot; }
        }
        for (let k = 0; k < 6; k++) {
          const l = load + LOAD_M3[six[k].size];
          if (!(used & (1 << k)) && l <= cap + 1e-9) go(k + 1, used | (1 << k), run + D[cur][k + 1], p + six[k].score, l);
        }
      };
      go(0, 0, 0, 0, 0);
      const { best, skipped } = planShift(six, net, city.centre, limit, cap);
      assert.equal(best.points, pts);
      assert.ok(Math.abs(best.metres - len) < 1e-6 && best.load <= cap + 1e-9);
      assert.equal(skipped.length + best.stops.length, 6);
      for (const s of skipped) {
        const w = withK[six.indexOf(s.heap)];
        if (s.reason === "tradeoff") assert.equal(s.cost, pts - w);
        else assert.equal(w, -1);
      }
    }
  });

  test(`${key}: never over the limit, never worse than nearest-first, line is continuous`, () => {
    for (const limit of [0, 2000, 4000, 6000, 10000, 50000]) {
      const { best, nearest, priority } = planShift(ranked, net, city.centre, limit, 6);
      for (const p of [best, nearest, priority]) assert.ok(p.metres <= limit && p.load <= 6 + 1e-9 && best.points >= p.points);
      for (let i = 1; i < best.line.length; i++) assert.ok(metres(best.line[i - 1], best.line[i]) < 1500);
      console.log(key, limit, "planned", best.points, "nearest-first", nearest.points, "priority-first", priority.points);
    }
  });
}

test("standing water raises priority; no heaps gives an empty plan", () => {
  const city = load("kanpur"), h = { id: "a", lat: city.centre[0], lng: city.centre[1], size: 2 as const, days: 2, water: false };
  assert.ok(rank([{ ...h, water: true }], city)[0].score > rank([h], city)[0].score);
  assert.equal(planShift([], buildNet(city), city.centre, 5000).best.stops.length, 0);
});

test("repeat reports merge, far ones do not, demo and real never mix", () => {
  const a = { id: "a", lat: 26.45, lng: 80.3, size: 1 as const, days: 1, water: false };
  const near = mergeReport([a], { ...a, id: "b", lat: 26.4501, size: 3, water: true });
  assert.ok(near.merged && near.heaps.length === 1);
  assert.deepEqual([near.heaps[0].id, near.heaps[0].size, near.heaps[0].water, near.heaps[0].reports], ["a", 3, true, 2]);
  assert.equal(mergeReport([a], { ...a, id: "c", lat: 26.451 }).heaps.length, 2);
  assert.equal(mergeReport([{ ...a, demo: true }], { ...a, id: "d" }).heaps.length, 2);
});

test("weights change the score; heaps past the top 12 are reported as such", () => {
  const city = load("kanpur"), hs = demoHeaps(city, 15);
  assert.notDeepEqual(rank(hs, city, { ...WEIGHTS, size: 100 }).map((h) => h.score), rank(hs, city).map((h) => h.score));
  assert.equal(planShift(rank(hs, city), buildNet(city), city.centre, 6000, 6).skipped.filter((s) => s.reason === "beyond-top").length, 3);
});
