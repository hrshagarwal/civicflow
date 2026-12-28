// Runs the heap model off the main thread, one photo at a time, so the page and camera stay smooth.

import * as ort from "onnxruntime-web";

type Msg = { id: number; model?: ArrayBuffer; input?: Float32Array };
ort.env.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ort.env.versions.web}/dist/`;

let session: ort.InferenceSession;
let turn: Promise<void> = Promise.resolve();

async function handle({ id, model, input }: Msg) {
  try {
    if (model) {
      session = await ort.InferenceSession.create(new Uint8Array(model));
      return postMessage({ id });
    }
    const out = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", input!, [1, 3, 640, 640]) });
    postMessage({ id, output: out[session.outputNames[0]].data });
  } catch (e) {
    postMessage({ id, error: String(e) });
  }
}
onmessage = (e: MessageEvent<Msg>) => { turn = turn.then(() => handle(e.data)); };
