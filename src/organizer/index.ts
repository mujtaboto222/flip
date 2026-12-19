// Sort photos into views (frontal smile, OPG, …) on this device. If the model is missing or fails,
// callers get an error and the Case Builder falls back to manual sorting; nothing is guessed.
import { pickTurn, type Decision } from './model';
export { GROUP_NAMES, captionOf, LABEL_GROUP, LABEL_NAMES, OTHER, type Decision, type Group } from './model';

let worker: Worker | null = null, seq = 0;
const pending = new Map<number, { resolve: (d: Decision[]) => void; reject: (e: Error) => void }>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: Decision[]; message?: string }>) => {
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
  return run(image, modelBase, [0]).then(d => d[0]!);
}

function run(image: Blob, base: string, turns: number[]): Promise<Decision[]> {
  const id = ++seq, w = getWorker();
  return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); w.postMessage({ id, image, base, turns }); });
}

/**
 * Classify a photo and find the turn (clockwise degrees) that shows it upright: the model was trained on
 * upright photos, so it is most sure of itself on the upright one. A turn is suggested only when it is
 * clearly better than leaving the photo as it is, so correct photos are not turned on a whim.
 */
export async function classifyUpright(image: Blob, modelBase = '/models/'): Promise<{ decision: Decision; turn: 0 | 90 | 180 | 270 }> {
  const turns = [0, 90, 180, 270] as const;
  const d = await run(image, modelBase, [...turns]);
  return pickTurn(d, turns);
}


