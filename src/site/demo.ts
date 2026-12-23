// The site's demo book: built with the same page layout and reader as a real published portfolio, but every
// photo is an illustration drawn here and every name and case is invented. No patient content anywhere.
import { emptyCase, type CaseContent, type CasePhoto } from '../shared/cases';
import { composeBook, type BookCase } from '../shared/book';
import { buildManifest, type Manifest } from '../shared/publish';
import { newDraft } from '../shared/portfolio';
import { emptyProfile, type Profile } from '../shared/profile';
import { resolveCase } from '../shared/overrides';
import { LABEL_GROUP } from '../organizer/model';
import type { PhotoSource } from '../viewer/book';

type Kind = 'smile' | 'frontal' | 'occlusal' | 'opg';
type Shot = { kind: Kind; after: boolean; seed: number; gap?: boolean };
const SIZES: Record<Kind, [number, number]> = { smile: [900, 1200], frontal: [1200, 900], occlusal: [1200, 900], opg: [1400, 700] };
const LABELS: Record<Kind, string> = { smile: 'frontal-smile', frontal: 'frontal', occlusal: 'upper-occlusal', opg: 'opg' };

const shots = new Map<string, Shot>();
let n = 0;
function photo(kind: Kind, after: boolean, seed: number, gap = false): CasePhoto {
  const id = `demo${String(++n).padStart(16, '0')}`;
  shots.set(id, { kind, after, seed, gap });
  const [w, h] = SIZES[kind], label = LABELS[kind];
  return { assetId: id, label, group: LABEL_GROUP[label] ?? 'other', sortedBy: 'model', w, h };
}

// Small seeded random numbers, so each illustration looks the same every time.
const rng = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

function tooth(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, angle: number, shade = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, `hsl(42 30% ${97 - shade}%)`); g.addColorStop(1, `hsl(40 28% ${86 - shade}%)`);
  ctx.fillStyle = g; ctx.strokeStyle = 'rgba(120,100,80,.25)'; ctx.lineWidth = Math.max(1, w * 0.03);
  ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, [w * 0.35, w * 0.35, w * 0.45, w * 0.45]); ctx.fill(); ctx.stroke();
  ctx.restore();
}

/** A row of teeth along a gentle curve; before treatment they are crowded and turned. */
function arch(ctx: CanvasRenderingContext2D, cx: number, cy: number, span: number, size: number, upper: boolean, s: Shot) {
  const r = rng(s.seed + (upper ? 1 : 7));
  const widths = [0.55, 0.62, 0.72, 0.8, 1, 1, 0.8, 0.72, 0.62, 0.55];
  const total = widths.reduce((a, b) => a + b, 0);
  let x = cx - span / 2;
  widths.forEach((wf, i) => {
    const w = (span / total) * wf, mid = x + w / 2, t = (mid - cx) / (span / 2);
    const lift = t * t * size * 0.35 * (upper ? -1 : 1);
    const crowd = s.after || s.gap ? 0 : (r() - 0.5) * (i > 1 && i < 8 ? 1 : 0.4);
    const spread = s.gap && !s.after && upper ? (i < 5 ? -1 : 1) * w * (i === 4 || i === 5 ? 0.22 : 0.08) : 0;
    const h = size * (upper ? 1 : 0.85) * (0.75 + wf * 0.3);
    tooth(ctx, mid + spread + crowd * w * 0.35, cy + lift + (upper ? -h / 2 : h / 2) + crowd * size * 0.12, w * 0.96, h, crowd * 0.35 + t * 0.12 * (upper ? 1 : -1), Math.abs(t) * 10);
    x += w;
  });
}

function draw(s: Shot): Promise<Blob> {
  const [W, H] = SIZES[s.kind];
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  if (s.kind === 'smile') {
    const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#dfe7ec'); bg.addColorStop(1, '#c9d4db');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#3b2f2a'; ctx.beginPath(); ctx.ellipse(W / 2, H * 0.36, W * 0.36, H * 0.33, 0, Math.PI, 0); ctx.fill();   // hair
    ctx.fillStyle = '#e8c3a6'; ctx.beginPath(); ctx.ellipse(W / 2, H * 0.5, W * 0.3, H * 0.34, 0, 0, Math.PI * 2); ctx.fill(); // face
    ctx.fillStyle = '#e8c3a6'; ctx.fillRect(W * 0.4, H * 0.8, W * 0.2, H * 0.2);
    ctx.strokeStyle = '#6b4f40'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    for (const ex of [0.39, 0.61]) { ctx.beginPath(); ctx.arc(W * ex, H * 0.43, W * 0.045, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }  // closed eyes
    ctx.beginPath(); ctx.moveTo(W * 0.5, H * 0.47); ctx.quadraticCurveTo(W * 0.47, H * 0.55, W * 0.51, H * 0.56); ctx.stroke();       // nose
    ctx.fillStyle = '#b5555a'; ctx.beginPath(); ctx.ellipse(W / 2, H * 0.67, W * 0.15, H * 0.055, 0, 0, Math.PI * 2); ctx.fill();   // lips
    ctx.fillStyle = '#5a2a2e'; ctx.beginPath(); ctx.ellipse(W / 2, H * 0.67, W * 0.13, H * 0.038, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.ellipse(W / 2, H * 0.67, W * 0.13, H * 0.038, 0, 0, Math.PI * 2); ctx.clip();
    arch(ctx, W / 2, H * 0.675, W * 0.25, H * 0.034, true, s);
    ctx.restore();
  } else if (s.kind === 'frontal' || s.kind === 'occlusal') {
    const bg = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W * 0.7); bg.addColorStop(0, '#7a2f37'); bg.addColorStop(1, '#3a1418');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#d98b8f';
    if (s.kind === 'frontal') {
      ctx.beginPath(); ctx.ellipse(W / 2, H * 0.3, W * 0.46, H * 0.22, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(W / 2, H * 0.72, W * 0.42, H * 0.2, 0, 0, Math.PI * 2); ctx.fill();
      arch(ctx, W / 2, H * 0.5, W * 0.8, H * 0.26, true, s);
      arch(ctx, W / 2, H * 0.5, W * 0.7, H * 0.2, false, s);
    } else {
      ctx.beginPath(); ctx.ellipse(W / 2, H * 0.62, W * 0.36, H * 0.5, 0, Math.PI, 0); ctx.fill();
      const r = rng(s.seed + 3), N = 14;
      for (let i = 0; i < N; i++) {
        const a = Math.PI * (0.06 + 0.88 * (i / (N - 1))), off = s.after ? 0 : (r() - 0.5) * 0.12 * (i > 2 && i < 11 ? 1 : 0.3);
        const x = W / 2 - Math.cos(a) * W * 0.3, y = H * 0.86 - Math.sin(a) * H * 0.62 * (1 + off);
        const size = (i < 2 || i > 11 ? 1.25 : i < 4 || i > 9 ? 0.95 : 0.8) * W * 0.07;
        tooth(ctx, x, y, size, size * 0.9, a - Math.PI / 2 + off * 4, 4);
      }
    }
  } else {
    ctx.fillStyle = '#101214'; ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, W * 0.55); g.addColorStop(0, 'rgba(120,130,140,.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const r = rng(s.seed);
    for (const upper of [true, false]) for (let i = 0; i < 14; i++) {
      const t = (i - 6.5) / 6.5, x = W / 2 + t * W * 0.36, base = H / 2 + (upper ? -1 : 1) * (H * 0.02 + t * t * H * 0.06);
      const gap = s.after ? 0 : (i === 6 || i === 7 ? (i === 6 ? -1 : 1) * W * 0.012 : 0);
      const w = W * (Math.abs(t) > 0.6 ? 0.042 : 0.032), crown = H * 0.12, root = H * (0.16 + r() * 0.03);
      ctx.save(); ctx.translate(x + gap, base); if (upper) ctx.scale(1, -1);
      ctx.fillStyle = 'rgba(225,230,235,.85)'; ctx.beginPath(); ctx.roundRect(-w / 2, 0, w, crown, w * 0.3); ctx.fill();
      ctx.fillStyle = 'rgba(190,198,205,.55)'; ctx.beginPath(); ctx.moveTo(-w * 0.4, crown); ctx.lineTo(0, crown + root); ctx.lineTo(w * 0.4, crown); ctx.fill();
      ctx.restore();
    }
  }
  ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = `600 ${Math.round(W * 0.022)}px system-ui, sans-serif`; ctx.textAlign = 'right';
  ctx.fillText('ILLUSTRATION', W - W * 0.025, H - W * 0.025);
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('draw')), 'image/jpeg', 0.9));
}

function sampleCase(p: Partial<CaseContent>, before: CasePhoto[], after: CasePhoto[]): CaseContent {
  const c = emptyCase();
  return { ...c, ...p, stages: [{ ...c.stages[0]!, photos: before }, { ...c.stages[1]!, photos: after }] };
}

export function demoBook(): { manifest: Manifest; photos: PhotoSource } {
  shots.clear(); n = 0;
  const cases: CaseContent[] = [
    sampleCase({
      title: 'Anterior crowding, non-extraction',
      summary: 'Sample case written for this demonstration. Concern: crowded upper and lower front teeth.',
      diagnosis: 'Class I skeletal pattern with moderate upper and lower anterior crowding (illustrative).',
      treatment: 'Fixed appliances, arch expansion and alignment; retainers after treatment.',
      duration: '18 months', outcome: 'Aligned arches and an even smile line (illustrative).',
    }, [photo('smile', false, 11), photo('frontal', false, 12), photo('occlusal', false, 13)], [photo('smile', true, 11), photo('frontal', true, 12), photo('occlusal', true, 13)]),
    sampleCase({
      title: 'Midline diastema closure',
      summary: 'Sample case written for this demonstration. Concern: a gap between the upper front teeth.',
      diagnosis: 'Upper midline diastema with normal tooth sizes (illustrative).',
      treatment: 'Short course of fixed appliances, then a bonded retainer.',
      duration: '7 months', outcome: 'Gap closed; stable at the review visit (illustrative).',
    }, [photo('frontal', false, 21, true), photo('opg', false, 22)], [photo('frontal', true, 21, true), photo('opg', true, 22)]),
  ];
  const base = newDraft('flexible', 'Orthodontic portfolio');
  const draft = { ...base, design: { ...base.design, cover: 'plain' as const }, subtitle: 'A sample book with invented cases and illustrations' };
  const profile: Profile = {
    ...emptyProfile(), fullName: 'Dr Sam Example', title: 'Orthodontist (sample profile)', specialty: 'Orthodontics',
    bio: 'This is a made-up dentist for the demonstration book. Your own book shows your profile, your cases and your photographs, encrypted on your computer before upload.',
    website: 'https://example.com',
    qualifications: [{ id: 'q1', title: 'Specialist training in orthodontics', org: 'Example University', start: '2014', end: '2017', detail: '' }],
    experience: [{ id: 'e1', title: 'Orthodontist', org: 'Example Dental Clinic', start: '2017', end: '', detail: 'Sample entry.' }],
  };
  const bookCases: BookCase[] = cases.map((c, i) => ({ caseId: `case${i}`, specialty: 'Orthodontics', resolved: resolveCase(c) }));
  const pages = composeBook(draft, bookCases, profile);
  const { body, assetIds } = buildManifest(draft, profile, bookCases, pages);
  const drawn = new Map<string, Promise<Blob>>();
  return {
    manifest: { ...body, pid: 'demo', vid: 'demo', assets: Object.fromEntries(assetIds.map(id => [id, 'illustration'])) },   // no keys: nothing is encrypted
    photos: { load: async ids => {
      const out = new Map<string, Blob>();
      await Promise.all(ids.filter(id => shots.has(id)).map(async id => {
        let p = drawn.get(id);
        if (!p) { p = draw(shots.get(id)!); drawn.set(id, p); p.catch(() => drawn.delete(id)); }
        try { out.set(id, await p); } catch (e) { console.warn('demo illustration', id, e); }
      }));
      return out;
    } },
  };
}
