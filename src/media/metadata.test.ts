import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fit, jpegOrientation, sniff, stripJpeg, stripPng } from './metadata';

const load = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/${n}`));
const text = (b: Uint8Array) => Buffer.from(b).toString('latin1');

describe('metadata removal', () => {
  it('JPEG: removes EXIF/GPS, XMP, comments and data after the image end', () => {
    const src = load('exif-gps-rot6.jpg');
    expect(jpegOrientation(src)).toBe(6);
    const out = stripJpeg(src);
    expect(text(out)).not.toMatch(/SECRET|Exif|GPS|xmpmeta/);
    expect(out[out.length - 2]).toBe(0xff); expect(out[out.length - 1]).toBe(0xd9);
    expect(jpegOrientation(out)).toBe(1);
    expect(sniff(out)).toBe('jpeg');
  });
  it('JPEG: progressive files keep every scan', () => {
    const src = load('progressive-exif.jpg');
    const out = stripJpeg(src);
    expect(text(out)).not.toMatch(/SECRET|Exif/);
    const scans = (b: Uint8Array) => { let n = 0; for (let i = 0; i + 1 < b.length; i++) if (b[i] === 0xff && b[i + 1] === 0xda) n++; return n; };
    expect(scans(out)).toBe(scans(src));
    expect(scans(out)).toBeGreaterThan(1);
  });
  it('PNG: removes text and eXIf chunks', () => {
    const out = stripPng(load('text-exif.png'));
    expect(text(out)).not.toMatch(/SECRET|eXIf|tEXt|iTXt/);
    expect(text(out)).toContain('IEND');
  });
  it('recognises formats and scales down only', () => {
    expect(sniff(new Uint8Array([0, 0, 0, 0, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]))).toBe('heic');
    expect(fit(4000, 3000, 1600)).toEqual({ w: 1600, h: 1200 });
    expect(fit(800, 600, 1600)).toEqual({ w: 800, h: 600 });
  });
});

describe('withOrientation', () => {
  it('adds back only the orientation tag', async () => {
    const { withOrientation } = await import('./metadata');
    const out = withOrientation(stripJpeg(load('exif-gps-rot6.jpg')), 6);
    expect(jpegOrientation(out)).toBe(6);
    expect(text(out)).not.toMatch(/SECRET|GPS/);
    expect(stripJpeg(out).length).toBe(stripJpeg(load('exif-gps-rot6.jpg')).length);
  });
});
