import { describe, expect, it } from 'vitest';
import { checkManifest, decide, LABEL_GROUP, softmax, sourceRect, toTensor } from './model';

const LABELS = ['frontal-smile', 'frontal-rest', 'profile', 'upper-occlusal', 'lower-occlusal', 'lateral-right', 'lateral-left', 'frontal', 'lateral-ceph', 'opg'];

describe('photo organizer decisions', () => {
  it('softmax is stable and sums to 1', () => {
    const p = softmax([1000, 1000, 999]);
    expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(p[0]).toBeCloseTo(p[1]!);
  });
  it('confident → label and group; unsure → Other', () => {
    const logits = new Array(10).fill(0); logits[9] = 8;
    expect(decide(logits, { labels: LABELS, threshold: 0.6 })).toMatchObject({ label: 'opg', group: 'x-ray' });
    const flat = new Array(10).fill(0); flat[3] = 0.5;
    expect(decide(flat, { labels: LABELS, threshold: 0.6 })).toMatchObject({ label: 'other', group: 'other' });
  });
  it('OPG and cephalogram share the X-ray group; all labels are mapped', () => {
    expect(LABEL_GROUP['opg']).toBe(LABEL_GROUP['lateral-ceph']);
    expect(LABELS.every(l => l in LABEL_GROUP)).toBe(true);
  });
  it('normalises pixels into NCHW order', () => {
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]);
    const t = toTensor(rgba, 2, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]);
    expect(Array.from(t)).toEqual([1, -1, -1, 1, -1, 1, -1, 1, -1, -1, 1, 1]);
  });
  it('center-crop takes the middle square; stretch takes everything', () => {
    expect(sourceRect(400, 300, 'center-crop')).toEqual({ sx: 50, sy: 0, sw: 300, sh: 300 });
    expect(sourceRect(400, 300, 'stretch')).toEqual({ sx: 0, sy: 0, sw: 400, sh: 300 });
  });
  it('refuses a missing or malformed manifest', () => {
    expect(() => checkManifest({})).toThrow(/not installed/);
    expect(() => checkManifest({ file: '../x.onnx', sha256: 'a'.repeat(64) })).toThrow();
  });
});
