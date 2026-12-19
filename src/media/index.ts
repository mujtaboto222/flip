// Process photos in workers when the browser supports it (OffscreenCanvas), else on the page.
// Two workers, one photo each: enough to keep uploads busy, while decoding several 40-megapixel
// photos at once could exhaust memory.
import { ImageError, processImage, type Processed, type Turn } from './pipeline';

export { ImageError, PIPELINE, TURNS, type Processed, type Turn, type Variant } from './pipeline';

const POOL = 2;
type Slot = { worker: Worker | null; busy: boolean };
const slots: Slot[] = Array.from({ length: POOL }, () => ({ worker: null, busy: false }));
const waiting: (() => void)[] = [];
let seq = 0;
const pending = new Map<number, { resolve: (r: Processed) => void; reject: (e: Error) => void }>();

function getWorker(slot: Slot): Worker | null {
  if (typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') return null;
  if (!slot.worker) {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const mine = new Set<number>();
    w.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: Processed; message?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id); mine.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data.result!); else p.reject(new ImageError(e.data.message));
    };
    w.onerror = () => {
      for (const id of mine) { pending.get(id)?.reject(new ImageError('Image processing stopped. Try again.')); pending.delete(id); }
      mine.clear(); w.terminate(); slot.worker = null;
    };
    (w as Worker & { mine?: Set<number> }).mine = mine;
    slot.worker = w;
  }
  return slot.worker;
}

async function take(): Promise<Slot> {
  for (;;) {
    const free = slots.find(s => !s.busy);
    if (free) { free.busy = true; return free; }
    await new Promise<void>(r => waiting.push(r));
  }
}
function release(slot: Slot) { slot.busy = false; waiting.shift()?.(); }

export async function processPhoto(file: Blob, turn: Turn = 0): Promise<Processed> {
  const slot = await take();
  try {
    const w = getWorker(slot);
    if (!w) return await processImage(file, turn);
    const id = ++seq;
    (w as Worker & { mine?: Set<number> }).mine?.add(id);
    return await new Promise<Processed>((resolve, reject) => { pending.set(id, { resolve, reject }); w.postMessage({ id, file, turn }); });
  } finally { release(slot); }
}
