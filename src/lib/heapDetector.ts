// Finds garbage heaps in a photo or camera frame, inside the browser: a one-class YOLO model run with ONNX Runtime Web.
// Input: 640x640 RGB, 0..1, letterboxed. Output [1, 5, 8400]: rows cx, cy, w, h, score in input pixels.

export type Box = { x: number; y: number; w: number; h: number; conf: number }; // source-image pixels
export type Source = HTMLImageElement | HTMLVideoElement;

/** Boxes below this are ignored everywhere in the app. */
export const MIN_CONF = 0.25;

const MODEL = "/models/heap.onnx";
const SIDE = 640;
const OVERLAP = 0.5; // two boxes sharing more than this are the same heap

type Ask = (msg: { model?: ArrayBuffer; input?: Float32Array }, move: ArrayBuffer) => Promise<Float32Array>;
let loading: Promise<Ask | null> | null = null;

function startWorker(): Ask {
  const worker = new Worker(new URL("./heap.worker.ts", import.meta.url), { type: "module" });
  const waiting = new Map<number, { resolve: (v: Float32Array) => void; reject: (e: Error) => void }>();
  let next = 0;
  worker.onmessage = ({ data }) => {
    const w = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error) w?.reject(new Error(data.error));
    else w?.resolve(data.output);
  };
  worker.onerror = (e) => {
    waiting.forEach((w) => w.reject(new Error(e.message || "worker failed")));
    waiting.clear();
    loading = null;
  };
  return (msg, move) => new Promise((resolve, reject) => {
    waiting.set(++next, { resolve, reject });
    worker.postMessage({ id: next, ...msg }, [move]);
  });
}

async function load(): Promise<Ask | null> {
  try {
    const res = await fetch(MODEL);
    if (!res.ok) return null;
    const model = await res.arrayBuffer(), ask = startWorker();
    await ask({ model }, model);
    return ask;
  } catch (e) {
    console.warn("Heap model did not load", e);
    return null;
  }
}

/** False if the model is missing or will not start; calling again retries. */
export async function loadHeapModel(): Promise<boolean> {
  const ready = await (loading ??= load());
  if (!ready) loading = null;
  return ready !== null;
}

export const sizeOf = (s: Source) =>
  s instanceof HTMLVideoElement ? { w: s.videoWidth, h: s.videoHeight } : { w: s.naturalWidth, h: s.naturalHeight };

export async function findHeaps(source: Source, minConf = MIN_CONF): Promise<Box[]> {
  const ask = (await loadHeapModel()) && (await loading);
  if (!ask) throw new Error("heap model not available");

  const { w: sw, h: sh } = sizeOf(source);
  const scale = SIDE / Math.max(sw, sh), left = (SIDE - sw * scale) / 2, top = (SIDE - sh * scale) / 2;
  const canvas = Object.assign(document.createElement("canvas"), { width: SIDE, height: SIDE });
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#727272"; // the grey YOLO pads with
  ctx.fillRect(0, 0, SIDE, SIDE);
  ctx.drawImage(source, left, top, sw * scale, sh * scale);
  const rgba = ctx.getImageData(0, 0, SIDE, SIDE).data, plane = SIDE * SIDE;
  const input = new Float32Array(3 * plane);
  for (let ch = 0; ch < 3; ch++) for (let i = 0; i < plane; i++) input[ch * plane + i] = rgba[i * 4 + ch] / 255;

  const values = await ask({ input }, input.buffer), count = values.length / 5;
  const row = (r: number, i: number) => values[r * count + i];
  const clampX = (v: number) => Math.min(sw, Math.max(0, (v - left) / scale));
  const clampY = (v: number) => Math.min(sh, Math.max(0, (v - top) / scale));
  const found: Box[] = [];
  for (let i = 0; i < count; i++) {
    const conf = row(4, i), hw = row(2, i) / 2, hh = row(3, i) / 2;
    if (conf < minConf) continue;
    const x = clampX(row(0, i) - hw), y = clampY(row(1, i) - hh);
    found.push({ x, y, w: clampX(row(0, i) + hw) - x, h: clampY(row(1, i) + hh) - y, conf });
  }
  return dropRepeats(found);
}

/** Non-maximum suppression: keep the surest box, drop those that mostly cover it, repeat. */
function dropRepeats(boxes: Box[]): Box[] {
  const [first, ...rest] = boxes.sort((a, b) => b.conf - a.conf);
  return first ? [first, ...dropRepeats(rest.filter((b) => shared(first, b) <= OVERLAP))] : [];
}

function shared(a: Box, b: Box) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  const both = Math.max(0, w) * Math.max(0, h);
  return both / Math.max(1, a.w * a.h + b.w * b.h - both);
}

/** Small JPEG copy, light enough to keep in localStorage. */
export function thumbnail(source: Source, longest = 320): string | undefined {
  const { w, h } = sizeOf(source), k = Math.min(1, longest / Math.max(w, h));
  const c = Object.assign(document.createElement("canvas"), { width: Math.round(w * k), height: Math.round(h * k) });
  c.getContext("2d")!.drawImage(source, 0, 0, c.width, c.height);
  const url = c.toDataURL("image/jpeg", 0.6);
  return url.startsWith("data:image/jpeg") ? url : undefined;
}
