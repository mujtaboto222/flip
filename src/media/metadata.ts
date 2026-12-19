// Lossless metadata removal for the "original" variant, so originals keep their exact pixels but
// never carry camera, GPS, date or software data. Pure byte functions, unit-tested in Node.
//
// JPEG: keep only what decoding and colour need (SOI, APP0 JFIF, APP2 ICC profile, APP14 Adobe,
// tables, frame, scan data, EOI). Drop APP1 (EXIF, XMP), APP13 (IPTC/Photoshop), MPF, other APPn,
// COM, and anything after EOI (Motion Photo video, appended extra pictures, vendor trailers).
// PNG: keep critical chunks plus colour chunks; drop text, time and eXIf chunks.

export type ImageKind = 'jpeg' | 'png' | 'webp' | 'heic' | 'unknown';

export function sniff(b: Uint8Array): ImageKind {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (ascii(4, 8) === 'ftyp' && /^(heic|heix|hevc|mif1|msf1|heim|heis)$/.test(ascii(8, 12))) return 'heic';
  return 'unknown';
}

/** EXIF orientation (1–8) of a JPEG, or 1 when absent or unreadable. */
export function jpegOrientation(b: Uint8Array): number {
  let i = 2;
  while (i + 4 <= b.length && b[i] === 0xff) {
    const marker = b[i + 1]!, len = (b[i + 2]! << 8) | b[i + 3]!;
    if (marker === 0xda) break;
    if (marker === 0xe1 && String.fromCharCode(...b.subarray(i + 4, i + 10)) === 'Exif\0\0') {
      const t = i + 10, le = b[t] === 0x49;
      const u16 = (o: number) => le ? b[t + o]! | (b[t + o + 1]! << 8) : (b[t + o]! << 8) | b[t + o + 1]!;
      const u32 = (o: number) => le ? (u16(o) | (u16(o + 2) << 16)) >>> 0 : ((u16(o) << 16) | u16(o + 2)) >>> 0;
      const ifd = u32(4), n = u16(ifd);
      for (let k = 0; k < n; k++) {
        const e = ifd + 2 + k * 12;
        if (t + e + 12 > i + 2 + len) break;
        if (u16(e) === 0x0112) { const v = u16(e + 8); return v >= 1 && v <= 8 ? v : 1; }
      }
      return 1;
    }
    i += 2 + len;
  }
  return 1;
}

function keepSegment(b: Uint8Array, i: number, marker: number): boolean {
  if (marker === 0xfe) return false;                                  // COM
  if (marker < 0xe0 || marker > 0xef) return true;                    // tables, frame headers
  const id = String.fromCharCode(...b.subarray(i + 4, i + 16));
  if (marker === 0xe0) return id.startsWith('JFIF\0');               // not JFXX thumbnails
  if (marker === 0xe2) return id.startsWith('ICC_PROFILE\0');         // not MPF (extra pictures)
  if (marker === 0xee) return id.startsWith('Adobe');                 // colour transform flag
  return false;                                                       // EXIF, XMP, IPTC, maker data
}

export function stripJpeg(b: Uint8Array): Uint8Array {
  if (sniff(b) !== 'jpeg') throw new Error('Not a JPEG');
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) throw new Error('Damaged JPEG');
    const marker = b[i + 1]!;
    if (marker === 0xff) { i++; continue; }                         // fill byte
    if (marker === 0xd9) { parts.push(b.subarray(i, i + 2)); break; }
    if (marker >= 0xd0 && marker <= 0xd7) { parts.push(b.subarray(i, i + 2)); i += 2; continue; }
    if (i + 4 > b.length) throw new Error('Damaged JPEG');
    const len = (b[i + 2]! << 8) | b[i + 3]!;
    const end = i + 2 + len;
    if (end > b.length || len < 2) throw new Error('Damaged JPEG');
    if (marker === 0xda) {
      // Entropy-coded data runs until the next real marker (not FF00 stuffing, not RSTn).
      let j = end;
      while (j + 1 < b.length && !(b[j] === 0xff && b[j + 1] !== 0x00 && !(b[j + 1]! >= 0xd0 && b[j + 1]! <= 0xd7) && b[j + 1] !== 0xff)) j++;
      parts.push(b.subarray(i, j));
      i = j;
      continue;
    }
    if (keepSegment(b, i, marker)) parts.push(b.subarray(i, end));
    i = end;
  }
  return concat(parts);
}

const KEEP_PNG = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'pHYs', 'bKGD']);

export function stripPng(b: Uint8Array): Uint8Array {
  if (sniff(b) !== 'png') throw new Error('Not a PNG');
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= b.length) {
    const len = ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;
    const type = String.fromCharCode(...b.subarray(i + 4, i + 8));
    const end = i + 12 + len;
    if (end > b.length) throw new Error('Damaged PNG');
    if (KEEP_PNG.has(type)) parts.push(b.subarray(i, end));
    i = end;
    if (type === 'IEND') break;
  }
  return concat(parts);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** Long edge scaled down to max, never up. */
export function fit(w: number, h: number, max: number): { w: number; h: number } {
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

/** Put back only the orientation tag (no camera, GPS or date) so a losslessly stripped JPEG still displays upright. */
export function withOrientation(stripped: Uint8Array, orientation: number): Uint8Array {
  if (orientation === 1) return stripped;
  const tiff = [0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0];
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];                  // "Exif\0\0" + big-endian TIFF, one IFD entry
  const len = body.length + 2;
  const app1 = Uint8Array.from([0xff, 0xe1, len >> 8, len & 255, ...body]);
  return concat([stripped.subarray(0, 2), app1, stripped.subarray(2)]);
}
