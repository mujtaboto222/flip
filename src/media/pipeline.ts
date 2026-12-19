// Image pipeline (runs in a worker, or the page as a fallback): decode with correct rotation,
// make the thumbnail and viewing sizes, and a metadata-free original. Everything happens on the
// device; only the encrypted results are uploaded (task 3.4).
import { fit, jpegOrientation, sniff, stripJpeg, stripPng, withOrientation } from './metadata';

export interface Variant { bytes: Uint8Array; mime: string; w: number; h: number }
export interface Processed { thumb: Variant; view: Variant; original: Variant; inputBytes: number }

const MB = 1024 * 1024;
export const PIPELINE = {
  thumbEdge: 480, thumbQuality: 0.8,
  viewEdge: 1600, viewQuality: 0.85,
  originalQuality: 0.95,          // only when the original must be re-encoded (WebP, HEIC, damaged JPEG)
  maxInputBytes: 60 * MB,
  maxPixels: 100e6,
  // Plaintext caps leave room for the 29-byte encryption envelope under the Storage rule caps.
  caps: { thumb: 512 * 1024 - 64, view: 8 * MB - 64, original: 40 * MB - 64 },
} as const;

export class ImageError extends Error {}

function canvas(w: number, h: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  return Object.assign(document.createElement('canvas'), { width: w, height: h });
}

async function toBlob(c: OffscreenCanvas | HTMLCanvasElement, quality: number): Promise<Blob> {
  if ('convertToBlob' in c) return c.convertToBlob({ type: 'image/jpeg', quality });
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new ImageError('Could not encode the image.')), 'image/jpeg', quality));
}

/** Draw at the target size on white (JPEG has no transparency) and encode as JPEG. */
async function encode(bitmap: ImageBitmap, edge: number, quality: number): Promise<Variant> {
  const { w, h } = fit(bitmap.width, bitmap.height, edge);
  const c = canvas(w, h);
  const ctx = c.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
  if (!ctx) throw new ImageError('This browser cannot process images.');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);
  const bytes = new Uint8Array(await (await toBlob(c, quality)).arrayBuffer());
  return { bytes, mime: 'image/jpeg', w, h };
}

export type Turn = 0 | 90 | 180 | 270;
export const TURNS: readonly Turn[] = [0, 90, 180, 270];

// EXIF orientations without mirroring, by clockwise turn. A JPEG original is turned by rewriting this tag,
// so its image data stays bit-for-bit.
const ORIENT_BY_TURN: Record<Turn, number> = { 0: 1, 90: 6, 180: 3, 270: 8 };
const TURN_BY_ORIENT: Record<number, Turn> = { 1: 0, 6: 90, 3: 180, 8: 270 };

/** Turn a decoded image clockwise by a multiple of 90 degrees. */
async function turned(bitmap: ImageBitmap, turn: Turn): Promise<ImageBitmap> {
  if (!turn) return bitmap;
  const side = turn !== 180;
  const c = canvas(side ? bitmap.height : bitmap.width, side ? bitmap.width : bitmap.height);
  const ctx = c.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
  if (!ctx) throw new ImageError('This browser cannot process images.');
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(turn * Math.PI / 180);
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  const out = await createImageBitmap(c);
  bitmap.close();
  return out;
}

/** Original without metadata. JPEG and PNG are kept bit-for-bit in their image data; others are re-encoded. */
async function original(input: Uint8Array, bitmap: ImageBitmap, turn: Turn): Promise<Variant> {
  const kind = sniff(input), w = bitmap.width, h = bitmap.height;
  try {
    if (kind === 'jpeg') {
      const o = jpegOrientation(input), base = TURN_BY_ORIENT[o];
      if (!turn) return { bytes: withOrientation(stripJpeg(input), o), mime: 'image/jpeg', w, h };
      if (base !== undefined) return { bytes: withOrientation(stripJpeg(input), ORIENT_BY_TURN[((base + turn) % 360) as Turn]), mime: 'image/jpeg', w, h };
    }
    if (kind === 'png' && !turn) return { bytes: stripPng(input), mime: 'image/png', w, h };
  } catch { /* damaged container: fall through to a clean re-encode */ }
  return encode(bitmap, Math.max(w, h), PIPELINE.originalQuality);
}

/** Process a photo, turned clockwise by `turn` degrees on top of its own EXIF rotation. */
export async function processImage(blob: Blob, turn: Turn = 0): Promise<Processed> {
  if (blob.size > PIPELINE.maxInputBytes) throw new ImageError('This photo is larger than 60 MB.');
  const input = new Uint8Array(await blob.arrayBuffer());
  const kind = sniff(input);
  if (kind === 'unknown') throw new ImageError('This file is not a supported image. Use JPEG, PNG, WebP or HEIC.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(new Blob([input as BlobPart]), { imageOrientation: 'from-image' });
    if (bitmap.width * bitmap.height <= PIPELINE.maxPixels) bitmap = await turned(bitmap, turn);
  } catch (e) {
    if (e instanceof ImageError) throw e;
    throw new ImageError(kind === 'heic'
      ? 'This browser cannot open HEIC photos. Export them as JPEG, or use Safari.'
      : 'This image could not be opened. It may be damaged.');
  }
  try {
    if (bitmap.width * bitmap.height > PIPELINE.maxPixels) throw new ImageError('This photo has too many pixels (over 100 megapixels).');
    const [thumb, view, orig] = [
      await encode(bitmap, PIPELINE.thumbEdge, PIPELINE.thumbQuality),
      await encode(bitmap, PIPELINE.viewEdge, PIPELINE.viewQuality),
      await original(input, bitmap, turn),
    ];
    if (orig.bytes.length > PIPELINE.caps.original) throw new ImageError('This photo is larger than 40 MB after processing.');
    if (view.bytes.length > PIPELINE.caps.view || thumb.bytes.length > PIPELINE.caps.thumb) throw new ImageError('This image could not be reduced enough.');
    return { thumb, view, original: orig, inputBytes: input.length };
  } finally {
    bitmap.close();
  }
}
