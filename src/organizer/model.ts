// Photo Organizer: the user's existing photo-type model (MobileNetV3, 10 orthodontic views), run
// locally with ONNX Runtime Web. No photo leaves the device for sorting and no external AI is used.
// Pure parts (manifest checks, preprocessing, decisions) live here and are unit-tested in Node.

export interface ModelManifest {
  version: string;
  file: string;              // served from /models/
  sha256: string;            // hex; the model is refused if the download does not match
  input: string;             // 'image'
  output: string;            // 'logits'
  size: number;              // 224
  resize: 'stretch' | 'center-crop';
  mean: [number, number, number];
  std: [number, number, number];
  labels: string[];
  threshold: number;         // below this top probability the photo goes to "Other"
}

export type Group = 'extra-oral' | 'intra-oral' | 'x-ray' | 'other';
export const OTHER = 'other';

/** Where each model label goes in a case. OPG and cephalogram share one X-ray group. */
export const LABEL_GROUP: Record<string, Group> = {
  'frontal-smile': 'extra-oral', 'frontal-rest': 'extra-oral', 'profile': 'extra-oral',
  'upper-occlusal': 'intra-oral', 'lower-occlusal': 'intra-oral', 'lateral-right': 'intra-oral',
  'lateral-left': 'intra-oral', 'frontal': 'intra-oral',
  'lateral-ceph': 'x-ray', 'opg': 'x-ray',
};

/** The only photo types the dentist sees. */
export const GROUP_NAMES: Record<string, string> = { 'extra-oral': 'Extra-oral', 'intra-oral': 'Intra-oral', 'x-ray': 'Radiograph' };
/** Caption for a placed photo: its type, never the organizer's detailed view. */
export const captionOf = (c: { label: string; group?: string }) => GROUP_NAMES[c.group ?? LABEL_GROUP[c.label] ?? ''] ?? '';

export const LABEL_NAMES: Record<string, string> = {
  'frontal-smile': 'Frontal smile', 'frontal-rest': 'Frontal at rest', 'profile': 'Profile',
  'upper-occlusal': 'Upper occlusal', 'lower-occlusal': 'Lower occlusal', 'lateral-right': 'Right buccal',
  'lateral-left': 'Left buccal', 'frontal': 'Frontal intra-oral', 'lateral-ceph': 'Cephalogram', 'opg': 'OPG', [OTHER]: 'Other',
};

export function checkManifest(m: unknown): ModelManifest {
  const x = m as Partial<ModelManifest>;
  const ok = x && typeof x.file === 'string' && /^[\w.-]+\.onnx$/.test(x.file)
    && typeof x.sha256 === 'string' && /^[0-9a-f]{64}$/.test(x.sha256)
    && typeof x.input === 'string' && typeof x.output === 'string'
    && Number.isInteger(x.size) && x.size! >= 32 && x.size! <= 1024
    && (x.resize === 'stretch' || x.resize === 'center-crop')
    && Array.isArray(x.mean) && x.mean.length === 3 && Array.isArray(x.std) && x.std.length === 3 && x.std.every(v => v > 0)
    && Array.isArray(x.labels) && x.labels.length >= 2 && x.labels.every(l => typeof l === 'string')
    && typeof x.threshold === 'number' && x.threshold > 0 && x.threshold < 1;
  if (!ok) throw new Error('The Photo Organizer model is not installed or its description is invalid.');
  return x as ModelManifest;
}

/** Source rectangle to draw into the model's square input. */
export function sourceRect(w: number, h: number, mode: ModelManifest['resize']) {
  if (mode === 'stretch') return { sx: 0, sy: 0, sw: w, sh: h };
  const s = Math.min(w, h);
  return { sx: Math.floor((w - s) / 2), sy: Math.floor((h - s) / 2), sw: s, sh: s };
}

/** RGBA pixels (size×size) → NCHW float tensor data with ImageNet-style normalisation. */
export function toTensor(rgba: Uint8ClampedArray, size: number, mean: number[], std: number[]): Float32Array {
  const plane = size * size, out = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    for (let c = 0; c < 3; c++) out[c * plane + i] = (rgba[i * 4 + c]! / 255 - mean[c]!) / std[c]!;
  }
  return out;
}

export function softmax(logits: ArrayLike<number>): number[] {
  let max = -Infinity;
  for (let i = 0; i < logits.length; i++) max = Math.max(max, logits[i]!);
  const e = Array.from(logits, v => Math.exp(v - max));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map(v => v / sum);
}

export interface Decision { label: string; group: Group; confidence: number; top: { label: string; p: number }[] }

/** Top label if confident enough, else Other. Unknown labels also fall to Other. */
export function decide(logits: ArrayLike<number>, m: Pick<ModelManifest, 'labels' | 'threshold'>): Decision {
  const p = softmax(logits);
  const ranked = p.map((v, i) => ({ label: m.labels[i] ?? OTHER, p: v })).sort((a, b) => b.p - a.p);
  const best = ranked[0]!;
  const known = best.label in LABEL_GROUP;
  const label = best.p >= m.threshold && known ? best.label : OTHER;
  return { label, group: label === OTHER ? 'other' : LABEL_GROUP[label]!, confidence: best.p, top: ranked.slice(0, 3) };
}

/** Confidence a turned photo needs, and how much it must beat the photo as it is, to be turned. */
export const TURN_MIN = 0.6, TURN_MARGIN = 0.25;

export function pickTurn<T extends number>(decisions: Decision[], turns: readonly T[]): { decision: Decision; turn: T } {
  let best = 0;
  for (let i = 1; i < decisions.length; i++) if (decisions[i]!.confidence > decisions[best]!.confidence) best = i;
  const asIs = decisions[0]!, d = decisions[best]!;
  const turn = best !== 0 && d.label !== OTHER && d.confidence >= TURN_MIN && d.confidence - asIs.confidence >= TURN_MARGIN;
  return turn ? { decision: d, turn: turns[best]! } : { decision: asIs, turn: turns[0]! };
}
