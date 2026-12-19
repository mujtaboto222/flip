// Basic, non-destructive photo editing: the encrypted photo never changes; the edit is a few numbers stored
// with the photo in the (encrypted) case and applied wherever the photo is shown. Turning and cropping are
// drawn on a canvas once per shown photo; light, contrast and colour are a CSS filter (works everywhere).

export interface EditCrop { x: number; y: number; w: number; h: number }   // fractions of the turned photo
export interface PhotoEdit {
  turn: 0 | 90 | 180 | 270;   // clockwise
  angle?: number;             // straighten: -20 … 20 degrees, clockwise; the corners are trimmed away
  flip: boolean;              // mirror left↔right (mirror shots), applied before turning
  crop?: EditCrop;
  light: number;              // -50 … 50 (percent)
  contrast: number;
  color: number;              // saturation
}
export const NO_EDIT: PhotoEdit = { turn: 0, flip: false, light: 0, contrast: 0, color: 0 };

const clampN = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

/** Normalise an edit from stored or published data; undefined when it changes nothing. */
export function cleanEdit(e: unknown): PhotoEdit | undefined {
  if (!e || typeof e !== 'object') return undefined;
  const o = e as Record<string, unknown>;
  const turn = ([0, 90, 180, 270] as const).find(t => t === Number(o.turn)) ?? 0;
  let crop: EditCrop | undefined;
  const c = o.crop as Record<string, unknown> | undefined;
  if (c && typeof c === 'object') {
    const x = clampN(c.x, 0, 0.95, 0), y = clampN(c.y, 0, 0.95, 0);
    const w = clampN(c.w, 0.05, 1 - x, 1 - x), h = clampN(c.h, 0.05, 1 - y, 1 - y);
    if (x > 0.001 || y > 0.001 || w < 0.999 || h < 0.999) crop = { x: r4(x), y: r4(y), w: r4(w), h: r4(h) };
  }
  const angle = Math.round(clampN(o.angle, -20, 20, 0) * 10) / 10;
  const out: PhotoEdit = { turn, ...(angle ? { angle } : {}), flip: o.flip === true, ...(crop ? { crop } : {}),
    light: Math.round(clampN(o.light, -50, 50, 0)), contrast: Math.round(clampN(o.contrast, -50, 50, 0)), color: Math.round(clampN(o.color, -50, 50, 0)) };
  return isIdentity(out) ? undefined : out;
}
const r4 = (n: number) => Math.round(n * 1e4) / 1e4;

export const isIdentity = (e: PhotoEdit | undefined) => !e || (!e.turn && !e.angle && !e.flip && !e.crop && !e.light && !e.contrast && !e.color);
export const hasGeometry = (e: PhotoEdit | undefined) => !!e && (!!e.turn || !!e.angle || e.flip || !!e.crop);

/** How much a straightened photo shrinks so no blank corners show (same shape as before). */
export function straightenScale(w: number, h: number, angle = 0): number {
  const a = Math.abs(angle) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return Math.min(w / (w * c + h * s), h / (w * s + h * c));
}

/** Width and height after the edit, for layout. */
export function editedSize(w: number, h: number, e?: PhotoEdit): { w: number; h: number } {
  let [W, H] = e && (e.turn === 90 || e.turn === 270) ? [h, w] : [w, h];
  if (e?.crop) { W *= e.crop.w; H *= e.crop.h; }
  return { w: W, h: H };
}

/** CSS filter for the light/contrast/colour part ('' when none). */
export function editFilter(e?: PhotoEdit): string {
  if (!e || (!e.light && !e.contrast && !e.color)) return '';
  return `brightness(${1 + e.light / 100}) contrast(${1 + e.contrast / 100}) saturate(${1 + e.color / 100})`;
}

/** Compact, attribute-safe form for published pages and cache keys. */
export const editKey = (e?: PhotoEdit) => !e || isIdentity(e) ? '' :
  [e.turn, e.flip ? 1 : 0, e.crop?.x ?? 0, e.crop?.y ?? 0, e.crop?.w ?? 1, e.crop?.h ?? 1, e.light, e.contrast, e.color, e.angle ?? 0].join(',');
export function parseEditKey(s: string | undefined): PhotoEdit | undefined {
  if (!s) return undefined;
  const n = s.split(',').map(Number);
  if ((n.length !== 9 && n.length !== 10) || n.some(x => !Number.isFinite(x))) return undefined;
  return cleanEdit({ turn: n[0], flip: n[1] === 1, crop: { x: n[2], y: n[3], w: n[4], h: n[5] }, light: n[6], contrast: n[7], color: n[8], angle: n[9] ?? 0 });
}

/** Draw the photo turned, mirrored and cropped (geometry only). Returns the same blob when there is none. */
export async function renderGeometry(blob: Blob, e?: PhotoEdit): Promise<Blob> {
  if (!hasGeometry(e)) return blob;
  const bmp = await createImageBitmap(blob);
  try {
    const side = e!.turn === 90 || e!.turn === 270;
    const tw = side ? bmp.height : bmp.width, th = side ? bmp.width : bmp.height;   // turned size
    const k = straightenScale(tw, th, e!.angle), sw = tw * k, sh = th * k;           // straightened, corners trimmed
    const c = e!.crop ?? { x: 0, y: 0, w: 1, h: 1 };
    const cw = Math.max(1, Math.round(sw * c.w)), ch = Math.max(1, Math.round(sh * c.h));
    const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(cw, ch) : Object.assign(document.createElement('canvas'), { width: cw, height: ch });
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(-sw * c.x, -sh * c.y);          // crop window
    ctx.translate(sw / 2, sh / 2);                // turn about the centre
    ctx.rotate((e!.turn + (e!.angle ?? 0)) * Math.PI / 180);
    if (e!.flip) ctx.scale(-1, 1);
    ctx.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
    if ('convertToBlob' in canvas) return await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
    return await new Promise<Blob>((res, rej) => (canvas as HTMLCanvasElement).toBlob(b => b ? res(b) : rej(new Error('encode')), 'image/jpeg', 0.92));
  } finally { bmp.close(); }
}
