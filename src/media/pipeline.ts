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

/** Original without metadata. JPEG and PNG are kept bit-for-bit in their image data; others are re-encoded. */
async function original(input: Uint8Array, bitmap: ImageBitmap): Promise<Variant> {
  const kind = sniff(input), w = bitmap.width, h = bitmap.height;
  try {
    if (kind === 'jpeg') return { bytes: withOrientation(stripJpeg(input), jpegOrientation(input)), mime: 'image/jpeg', w, h };
    if (kind === 'png') return { bytes: stripPng(input), mime: 'image/png', w, h };
  } catch { /* damaged container: fall through to a clean re-encode */ }
  return encode(bitmap, Math.max(w, h), PIPELINE.originalQuality);
}

export async function processImage(blob: Blob): Promise<Processed> {
  if (blob.size > PIPELINE.maxInputBytes) throw new ImageError('This photo is larger than 60 MB.');
  const input = new Uint8Array(await blob.arrayBuffer());
  const kind = sniff(input);
  if (kind === 'unknown') throw new ImageError('This file is not a supported image. Use JPEG, PNG, WebP or HEIC.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(new Blob([input as BlobPart]), { imageOrientation: 'from-image' });
  } catch {
    throw new ImageError(kind === 'heic'
      ? 'This browser cannot open HEIC photos. Export them as JPEG, or use Safari.'
      : 'This image could not be opened. It may be damaged.');
  }
  try {
    if (bitmap.width * bitmap.height > PIPELINE.maxPixels) throw new ImageError('This photo has too many pixels (over 100 megapixels).');
    const [thumb, view, orig] = [
      await encode(bitmap, PIPELINE.thumbEdge, PIPELINE.thumbQuality),
      await encode(bitmap, PIPELINE.viewEdge, PIPELINE.viewQuality),
      await original(input, bitmap),
    ];
    if (orig.bytes.length > PIPELINE.caps.original) throw new ImageError('This photo is larger than 40 MB after processing.');
    if (view.bytes.length > PIPELINE.caps.view || thumb.bytes.length > PIPELINE.caps.thumb) throw new ImageError('This image could not be reduced enough.');
    return { thumb, view, original: orig, inputBytes: input.length };
  } finally {
    bitmap.close();
  }
}
