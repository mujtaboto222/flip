// Process photos in a worker when the browser supports it (OffscreenCanvas), else on the page.
// One worker, one photo at a time: decoding several 40-megapixel photos at once can exhaust memory.
import { ImageError, processImage, type Processed } from './pipeline';

export { ImageError, PIPELINE, type Processed, type Variant } from './pipeline';

let worker: Worker | null = null;
let seq = 0;
let queue: Promise<unknown> = Promise.resolve();
const pending = new Map<number, { resolve: (r: Processed) => void; reject: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') return null;
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: Processed; message?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data.result!); else p.reject(new ImageError(e.data.message));
    };
    worker.onerror = () => {
      for (const p of pending.values()) p.reject(new ImageError('Image processing stopped. Try again.'));
      pending.clear(); worker?.terminate(); worker = null;
    };
  }
  return worker;
}

export function processPhoto(file: Blob): Promise<Processed> {
  const run = () => {
    const w = getWorker();
    if (!w) return processImage(file);
    const id = ++seq;
    return new Promise<Processed>((resolve, reject) => { pending.set(id, { resolve, reject }); w.postMessage({ id, file }); });
  };
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}
