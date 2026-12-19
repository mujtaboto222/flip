/// <reference lib="webworker" />
// Runs the Photo Organizer model off the main thread. Model and runtime are self-hosted (CSP 'self').
import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { checkManifest, decide, sourceRect, toTensor, type ModelManifest } from './model';

ort.env.wasm.wasmPaths = { wasm: wasmUrl };
ort.env.wasm.numThreads = 1;            // threads need cross-origin isolation, which the builder does not use

const loaded = new Map<string, Promise<{ session: ort.InferenceSession; m: ModelManifest }>>();

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');

function load(base: string) {
  let ready = loaded.get(base);
  if (ready) return ready;
  ready = (async () => {
    // Hosting answers unknown paths with the app page, so anything but JSON means "not installed".
    const res = await fetch(`${base}photo-type.json`, { cache: 'no-cache' });
    const body = res.ok && (res.headers.get('content-type') ?? '').includes('json') ? await res.json().catch(() => null) : null;
    const m = checkManifest(body);
    const bytes = await (await fetch(base + m.file)).arrayBuffer();
    if (hex(await crypto.subtle.digest('SHA-256', bytes)) !== m.sha256) throw new Error('The Photo Organizer model file is damaged or does not match its description.');
    const session = await ort.InferenceSession.create(new Uint8Array(bytes), { executionProviders: ['wasm'] });
    return { session, m };
  })();
  loaded.set(base, ready);
  ready.catch(() => loaded.delete(base));
  return ready;
}

/** Classify the image as if turned clockwise by each of `turns` degrees. */
async function classify(image: Blob, base: string, turns: number[]) {
  const { session, m } = await load(base);
  const bmp = await createImageBitmap(image, { imageOrientation: 'from-image' });
  try {
    const out = [];
    for (const turn of turns) out.push(await one(session, m, bmp, turn));
    return out;
  } finally {
    bmp.close();
  }
}

async function one(session: ort.InferenceSession, m: ModelManifest, bmp: ImageBitmap, turn: number) {
  {
    // Turn first (the input is the small thumbnail, so this is cheap), then crop and scale as usual.
    const side = turn === 90 || turn === 270;
    const t = new OffscreenCanvas(side ? bmp.height : bmp.width, side ? bmp.width : bmp.height), tc = t.getContext('2d')!;
    tc.translate(t.width / 2, t.height / 2); tc.rotate(turn * Math.PI / 180); tc.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
    const c = new OffscreenCanvas(m.size, m.size), ctx = c.getContext('2d')!;
    const r = sourceRect(t.width, t.height, m.resize);
    ctx.drawImage(t, r.sx, r.sy, r.sw, r.sh, 0, 0, m.size, m.size);
    const data = toTensor(ctx.getImageData(0, 0, m.size, m.size).data, m.size, m.mean, m.std);
    const out = await session.run({ [m.input]: new ort.Tensor('float32', data, [1, 3, m.size, m.size]) });
    return decide(out[m.output]!.data as Float32Array, m);
  }
}

self.onmessage = async (e: MessageEvent<{ id: number; image: Blob; base: string; turns?: number[] }>) => {
  const { id, image, base, turns } = e.data;
  try { (self as unknown as Worker).postMessage({ id, ok: true, result: await classify(image, base, turns ?? [0]) }); }
  catch (err) { (self as unknown as Worker).postMessage({ id, ok: false, message: err instanceof Error ? err.message : 'Sorting failed.' }); }
};
