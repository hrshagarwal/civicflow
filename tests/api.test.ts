import { test, after, before, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { PGlite } from "@electric-sql/pglite";
import { GET, POST } from "../src/app/api/heaps/route";
import { PATCH } from "../src/app/api/heaps/[id]/route";

const db = new PGlite();
const code = randomUUID();
const url = "http://localhost/api/heaps";
const data = {
  clientId: "one",
  city: "kanpur",
  lat: 26.452,
  lng: 80.3068,
  size: 1,
  water: false,
  days: 1,
} as const;
function post(changes: object = {}, ip = "192.0.2.1") {
  return POST(
    new Request(url, {
      method: "POST",
      headers: { "x-forwarded-for": ip },
      body: JSON.stringify({ ...data, ...changes }),
    }),
  );
}
async function list(extra = "") {
  return (await GET(new Request(url + "?city=kanpur" + extra))).json();
}
function patch(id: string, body: object, crew: string | null = code) {
  return PATCH(
    new Request(url + "/" + id, {
      method: "PATCH",
      headers: crew ? { "x-crew-code": crew } : {},
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
}

before(async () => {
  await db.exec(readFileSync("schema.sql", "utf8"));
  // PGlite has one physical session. Lease it for an entire transaction.
  let available = Promise.resolve();
  mock.method(Pool.prototype, "connect", async () => {
    const wait = available;
    let release!: () => void;
    available = new Promise<void>((resolve) => {
      release = resolve;
    });
    await wait;
    return {
      release,
      query: async (sql: string, args?: unknown[]) => {
        try {
          return await db.query(sql, args);
        } catch (e) {
          console.error(e);
          throw e;
        }
      },
    };
  });
});
beforeEach(async () => {
  process.env.DATABASE_URL = "postgres://localhost/test";
  process.env.CREW_CODE = code;
  process.env.ALLOW_LEGACY_CREW_CODE = "true";
  await db.exec("TRUNCATE heap_receipts,heaps,heap_limits");
});
after(async () => {
  mock.restoreAll();
  await db.close();
});

test("merge 29 m, separate 31 m, keep strongest evidence", async () => {
  assert.equal((await post()).status, 201);
  const { heap } = await (
    await post({
      clientId: "two",
      lat: data.lat + 29 / 111320,
      size: 3,
      water: true,
      days: 7,
    })
  ).json();
  assert.deepEqual(
    [heap.size, heap.water, heap.days, heap.reports],
    [3, true, 7, 2],
  );
  assert.equal(
    (await post({ clientId: "three", lat: data.lat + 31 / 111320 })).status,
    201,
  );
  assert.equal((await list()).heaps.length, 2);
});
test("same clientId counts once even after another merge", async () => {
  await post();
  await post({ clientId: "two" });
  await post();
  assert.deepEqual(
    (await list()).heaps.map((h: { reports: number }) => h.reports),
    [2],
  );
});
test("two concurrent requests", async () => {
  const results = await Promise.all([post(), post({ clientId: "two" })]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 201]);
  const { heaps } = await list();
  assert.equal(heaps.length, 1);
  assert.equal(heaps[0].reports, 2);
});
test("reject malformed fields, invalid queries and distant coordinates", async () => {
  for (const bad of [
    { days: -1 },
    { days: 1.5 },
    { water: 1 },
    { size: 4 },
    { name: "x" },
    { clientId: "" },
    { city: "elsewhere" },
    { lat: 26.468 },
    { lng: "80" },
  ])
    assert.equal((await post(bad)).status, 400);
  assert.equal((await list("&since=bad")).error, "invalid_query");
  assert.equal((await list("&city=kanpur")).error, "invalid_query");
  assert.equal(
    (await post({ city: "saharanpur", lat: 29.966, lng: 77.548 })).status,
    201,
  );
  assert.equal((await list()).heaps.length, 0);
  assert.equal((await patch("bad", { size: 2 })).status, 400);
});
test("deny wrong, missing or unconfigured crew code", async () => {
  const { heap } = await (await post()).json();
  for (const c of [null, "wrong"])
    assert.equal((await patch(heap.id, { water: true }, c)).status, 403);
  process.env.CREW_CODE = "short";
  assert.equal((await patch(heap.id, { water: true }, "short")).status, 403);
  delete process.env.CREW_CODE;
  assert.equal((await patch(heap.id, { water: true })).status, 403);
});
test("aging, edits, delta and clearing", async () => {
  await post();
  await db.exec("UPDATE heaps SET first_seen=first_seen-interval '48 hours'");
  const {
    heaps: [h],
    serverTime,
  } = await list();
  assert.equal(h.days, 3);
  for (const bad of [{}, { clear: true }, { proof: "bad" }, { water: "yes" }])
    assert.equal((await patch(h.id, bad)).status, 400);
  const { heap } = await (
    await patch(h.id, { size: 2, days: 0, water: true })
  ).json();
  assert.deepEqual([heap.size, heap.days, heap.water], [2, 0, true]);
  assert.equal(
    (await patch(h.id, { clear: true, proof: "no-photo" })).status,
    200,
  );
  assert.equal((await list()).heaps.length, 0);
  assert.equal((await list("&since=" + serverTime)).heaps[0].cleared, true);
  assert.equal((await post({ clientId: "fresh" })).status, 201);
});
test("POST limit per IP and expiry", async () => {
  for (let i = 0; i < 30; i++) assert.ok((await post()).ok);
  assert.equal((await post()).status, 429);
  assert.equal((await post({}, "192.0.2.2")).status, 200);
  await db.exec("UPDATE heap_limits SET expires=now()");
  assert.equal((await post()).status, 200);
});
test("crew code guessing is rate limited, even for the right code", async () => {
  const { heap } = await (await post()).json();
  for (let i = 0; i < 30; i++) assert.equal((await patch(heap.id, { water: true }, "guess-" + i)).status, 403);
  assert.equal((await patch(heap.id, { water: true })).status, 429);
  assert.equal((await post({ clientId: "two" })).status, 200);
});
test("503 without database", async () => {
  delete process.env.DATABASE_URL;
  for (const r of [
    await GET(new Request(url)),
    await post(),
    await patch("id", {}),
  ]) {
    assert.equal(r.status, 503);
    assert.deepEqual(await r.json(), { error: "not_configured" });
  }
});

test("online replay after lost acknowledgement", async () => {
  const items = new Map<string, string>();
  const storage = {
    get length() {
      return items.size;
    },
    key: (i: number) => [...items.keys()][i],
    getItem: (k: string) => items.get(k),
    setItem: (k: string, v: string) => items.set(k, v),
    removeItem: (k: string) => items.delete(k),
  };
  const browser = Object.assign(new EventTarget(), {
    localStorage: storage,
    navigator: { onLine: false },
  });
  Object.defineProperty(globalThis, "window", {
    value: browser,
    configurable: true,
  });
  const original = globalThis.fetch;
  let attempts = 0;
  globalThis.fetch = async (_, init) => {
    const res = await POST(new Request(url, init));
    if (++attempts === 1) throw new TypeError("response lost");
    return res;
  };
  try {
    const { reportHeap } = await import("../src/lib/sync");
    assert.deepEqual(await reportHeap(data), { queued: true });
    assert.equal(items.size, 1);
    browser.dispatchEvent(new Event("online"));
    for (let i = 0; i < 100 && items.size; i++)
      await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(items.size, 0);
    assert.equal(attempts, 2);
    assert.equal((await list()).heaps[0].reports, 1);
  } finally {
    globalThis.fetch = original;
    Reflect.deleteProperty(globalThis, "window");
  }
});
