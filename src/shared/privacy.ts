// Privacy covers (eyes, faces, names): drawn on this device and baked into a new encrypted copy of the
// photo, so a published book only ever holds the covered copy. The uncovered original stays in the
// owner's case (encrypted) so the covers can be changed or removed later.
import { straightenScale, type PhotoEdit } from './edit';

export interface Mask { x: number; y: number; w: number; h: number; kind: 'pixel' | 'bar' }   // fractions of the uncovered photo
export interface Masked { from: string; masks: Mask[] }

const clamp = (v: unknown, lo: number, hi: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo; };
const r4 = (n: number) => Math.round(n * 1e4) / 1e4;

export function cleanMasked(m: unknown): Masked | undefined {
  const o = m as { from?: unknown; masks?: unknown } | undefined;
  if (!o || typeof o.from !== 'string' || !/^[A-Za-z0-9]{20}$/.test(o.from) || !Array.isArray(o.masks)) return undefined;
  const masks = o.masks.slice(0, 40).map(k => {
    const x = clamp(k?.x, 0, 0.99), y = clamp(k?.y, 0, 0.99);
    return { x: r4(x), y: r4(y), w: r4(clamp(k?.w, 0.005, 1 - x)), h: r4(clamp(k?.h, 0.005, 1 - y)), kind: k?.kind === 'bar' ? 'bar' as const : 'pixel' as const };
  });
  return masks.length ? { from: o.from, masks } : undefined;
}

/**
 * A rectangle drawn on the edited view (turned, mirrored and straightened, not cropped) mapped back to the
 * uncovered photo: the box that holds all four corners, so a straightened cover never leaves an edge out.
 */
export function toSource(r: { x: number; y: number; w: number; h: number }, W: number, H: number, e?: Pick<PhotoEdit, 'turn' | 'flip' | 'angle'>): { x: number; y: number; w: number; h: number } {
  const turn = e?.turn ?? 0, side = turn === 90 || turn === 270;
  const tw = side ? H : W, th = side ? W : H, k = straightenScale(tw, th, e?.angle), sw = tw * k, sh = th * k;
  const t = -((turn + (e?.angle ?? 0)) * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  const pts = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].map(([u, v]) => {
    const X = u! * sw - sw / 2, Y = v! * sh - sh / 2;
    let x = X * c - Y * s; const y = X * s + Y * c;
    if (e?.flip) x = -x;
    return [(x + W / 2) / W, (y + H / 2) / H] as const;
  });
  const xs = pts.map(p => Math.min(1, Math.max(0, p[0]))), ys = pts.map(p => Math.min(1, Math.max(0, p[1])));
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Inverse of toSource for drawing existing covers over the edited view (box of the mapped corners). */
export function toView(r: { x: number; y: number; w: number; h: number }, W: number, H: number, e?: Pick<PhotoEdit, 'turn' | 'flip' | 'angle'>) {
  const turn = e?.turn ?? 0, side = turn === 90 || turn === 270;
  const tw = side ? H : W, th = side ? W : H, k = straightenScale(tw, th, e?.angle), sw = tw * k, sh = th * k;
  const t = ((turn + (e?.angle ?? 0)) * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  const pts = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].map(([u, v]) => {
    let X = u! * W - W / 2; const Y = v! * H - H / 2;
    if (e?.flip) X = -X;
    return [(X * c - Y * s + sw / 2) / sw, (X * s + Y * c + sh / 2) / sh] as const;
  });
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Draw the covers into the photo: coarse pixels (about 10 blocks across a cover) or a solid bar. */
export async function bakeMasks(blob: Blob, masks: Mask[], soft = false): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  try {
    const W = bmp.width, H = bmp.height;
    const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    ctx.drawImage(bmp, 0, 0);
    for (const m of masks) {
      const x = Math.floor(m.x * W), y = Math.floor(m.y * H), w = Math.max(1, Math.ceil(m.w * W)), h = Math.max(1, Math.ceil(m.h * H));
      if (m.kind === 'bar') { ctx.fillStyle = '#111'; ctx.fillRect(x, y, w, h); continue; }
      const block = Math.max(8, Math.round(Math.max(w, h) / 10));
      const sw = Math.max(1, Math.round(w / block)), sh = Math.max(1, Math.round(h / block));
      const small = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(sw, sh) : Object.assign(document.createElement('canvas'), { width: sw, height: sh });
      const sctx = small.getContext('2d') as CanvasRenderingContext2D;
      sctx.drawImage(canvas as CanvasImageSource, x, y, w, h, 0, 0, sw, sh);
      ctx.imageSmoothingEnabled = soft;   // soft: the same few samples, blended into a blur
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(small as CanvasImageSource, 0, 0, sw, sh, x, y, w, h);
      ctx.imageSmoothingEnabled = true;
    }
    if ('convertToBlob' in canvas) return await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
    return await new Promise<Blob>((res, rej) => (canvas as HTMLCanvasElement).toBlob(b => b ? res(b) : rej(new Error('encode')), 'image/jpeg', 0.95));
  } finally { bmp.close(); }
}
