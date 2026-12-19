// Sort photos into views (frontal smile, OPG, …) on this device. If the model is missing or fails,
// callers get an error and the Case Builder falls back to manual sorting; nothing is guessed.
import type { Decision } from './model';
export { LABEL_GROUP, LABEL_NAMES, OTHER, type Decision, type Group } from './model';

let worker: Worker | null = null, seq = 0;
const pending = new Map<number, { resolve: (d: Decision) => void; reject: (e: Error) => void }>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: Decision; message?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data.result!); else p.reject(new Error(e.data.message));
    };
    worker.onerror = () => { for (const p of pending.values()) p.reject(new Error('Sorting stopped.')); pending.clear(); worker?.terminate(); worker = null; };
  }
  return worker;
}

/** Classify one photo (use the small 'thumb' variant; the model sees 224×224). */
export function classifyPhoto(image: Blob, modelBase = '/models/'): Promise<Decision> {
  const id = ++seq, w = getWorker();
  return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); w.postMessage({ id, image, base: modelBase }); });
}
