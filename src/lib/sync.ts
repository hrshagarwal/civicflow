import {
  report,
  type City,
  type ReportInput,
  type HeapPatch,
  type HeapList,
  type HeapResult,
} from "./heap-contract";
export type * from "./heap-contract";

export class SyncError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
async function send<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...options });
  if (!res.ok)
    throw new SyncError(
      res.status,
      (await res.json().catch(() => null))?.error ?? "request_failed",
    );
  return res.json();
}
export function listHeaps(city: City, since?: string) {
  const q = new URLSearchParams({ city });
  if (since !== undefined) q.set("since", since);
  return send<HeapList>("/api/heaps?" + q);
}
export function updateHeap(id: string, changes: HeapPatch, crewCode = "") {
  return send<HeapResult>("/api/heaps/" + encodeURIComponent(id), {
    method: "PATCH",
    headers: { "content-type": "application/json", ...(crewCode ? { "x-crew-code": crewCode } : {}) },
    body: JSON.stringify(changes),
  });
}
const prefix = "civicflow:report:";
function transient(e: unknown) {
  return (
    !(e instanceof SyncError) ||
    e.status >= 500 ||
    [408, 429].includes(e.status)
  );
}
async function post(input: ReportInput) {
  return send<HeapResult>("/api/heaps", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
}
export async function reportHeap(
  input: ReportInput,
): Promise<HeapResult | { queued: true }> {
  const data = report.parse(input);
  const key = prefix + data.clientId;
  try {
    const result = await post(data);
    try {
      window.localStorage.removeItem(key);
    } catch {}
    return result;
  } catch (e) {
    if (!transient(e) || typeof window === "undefined") throw e;
    window.localStorage.setItem(key, JSON.stringify(data));
    return { queued: true };
  }
}
export async function flushReports() {
  if (typeof window === "undefined") return;
  const storage = window.localStorage;
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
  for (const key of keys) {
    if (!key?.startsWith(prefix)) continue;
    const raw = storage.getItem(key);
    if (!raw) continue;
    try {
      const data = report.parse(JSON.parse(raw));
      if (prefix + data.clientId !== key) continue;
      await post(data);
      storage.removeItem(key);
    } catch (e) {
      if ((e instanceof SyncError && transient(e)) || e instanceof TypeError)
        break;
      // Keep malformed or rejected records for inspection.
    }
  }
}
if (typeof window !== "undefined") {
  const retry = () => {
    void flushReports().catch(() => {});
  };
  window.addEventListener("online", retry);
  if (window.navigator.onLine) retry();
}
