// Master cases. Everything clinical (title, notes, stages, photo order and labels) is one JSON
// document sealed with the case key (CK); the CK is wrapped by the master key. Firestore sees only
// ownerId, specialty, assetIds (for clean-up and publishing checks) and versions.
import type { Functions } from 'firebase/functions';
import { httpsCallable } from 'firebase/functions';
import { fromB64url, newContentKey, openJson, sealJson, toB64url, unwrapContent, wrap } from '../crypto';
import { newAssetId } from './assets';
import type { Group } from '../organizer/model';
import { cleanEdit, type PhotoEdit } from './edit';
import { cleanMasked, type Masked } from './privacy';

export interface CasePhoto {
  assetId: string;
  label: string;          // model label or 'other'
  group: Group;
  sortedBy: 'model' | 'manual' | 'none';
  w: number; h: number;   // of the view size, for layout before decrypting
  edit?: PhotoEdit;       // basic edits (turn, mirror, crop, light), applied when shown
  masked?: Masked;        // assetId is a covered copy of masked.from (privacy covers baked in)
}
export interface Stage { id: string; name: string; photos: CasePhoto[] }
export interface CaseContent {
  v: 1;
  title: string;
  summary: string;        // chief concern / case overview
  diagnosis: string;
  treatment: string;
  duration: string;
  outcome: string;
  notes: string;          // private, never published
  tags: string[];
  stages: Stage[];
}

export const CASE_TEXT_LIMITS = { title: 120, summary: 2000, diagnosis: 2000, treatment: 2000, duration: 120, outcome: 2000, notes: 5000, tag: 40, tags: 20, stageName: 60, stages: 12, photosPerStage: 60 } as const;

export const newStageId = () => newAssetId().slice(0, 10);

export function emptyCase(): CaseContent {
  return {
    v: 1, title: '', summary: '', diagnosis: '', treatment: '', duration: '', outcome: '', notes: '', tags: [],
    stages: [{ id: newStageId(), name: 'Before', photos: [] }, { id: newStageId(), name: 'After', photos: [] }],
  };
}

const clip = (v: unknown, n: number) => typeof v === 'string' ? v.slice(0, n) : '';

/** Normalise decrypted or edited content (also guards against malformed data from older versions). */
export function cleanCase(c: Partial<CaseContent>): CaseContent {
  const L = CASE_TEXT_LIMITS;
  const stages = (Array.isArray(c.stages) ? c.stages : []).slice(0, L.stages).map(s => ({
    id: typeof s?.id === 'string' && s.id ? s.id : newStageId(),
    name: clip(s?.name, L.stageName) || 'Stage',
    photos: (Array.isArray(s?.photos) ? s.photos : []).slice(0, L.photosPerStage)
      .filter(p => typeof p?.assetId === 'string' && /^[A-Za-z0-9]{20}$/.test(p.assetId))
      .map(p => { const edit = cleanEdit(p.edit), masked = cleanMasked(p.masked); return { assetId: p.assetId, label: clip(p.label, 40) || 'other', group: p.group ?? 'other', sortedBy: p.sortedBy ?? 'none', w: Number(p.w) || 1, h: Number(p.h) || 1, ...(edit ? { edit } : {}), ...(masked ? { masked } : {}) }; }),
  }));
  return {
    v: 1, title: clip(c.title, L.title), summary: clip(c.summary, L.summary), diagnosis: clip(c.diagnosis, L.diagnosis),
    treatment: clip(c.treatment, L.treatment), duration: clip(c.duration, L.duration), outcome: clip(c.outcome, L.outcome),
    notes: clip(c.notes, L.notes),
    tags: [...new Set((Array.isArray(c.tags) ? c.tags : []).map(t => clip(t, L.tag).trim()).filter(Boolean))].slice(0, L.tags),
    stages,
  };
}

// Includes uncovered originals of covered photos (kept for the owner; never published).
export const caseAssetIds = (c: CaseContent) => [...new Set(c.stages.flatMap(s => s.photos.flatMap(p => p.masked ? [p.assetId, p.masked.from] : [p.assetId])))];

const ckLabel = (caseId: string) => `ck|${caseId}`;
const contentLabel = (caseId: string) => `case|${caseId}|content`;

export const sealCase = async (ck: CryptoKey, caseId: string, content: CaseContent) =>
  toB64url(await sealJson(ck, cleanCase(content), contentLabel(caseId)));

export async function openCase(rec: { enc: string; wrappedCK: string }, caseId: string, masterKey: CryptoKey) {
  const ck = await unwrapContent(fromB64url(rec.wrappedCK), masterKey, ckLabel(caseId));
  const content = cleanCase(await openJson<CaseContent>(ck, fromB64url(rec.enc), contentLabel(caseId)));
  return { ck, content };
}

/** New case through the createCase Function (plan limit). Returns its id and key. */
export async function createCase(deps: { functions: Functions }, masterKey: CryptoKey, specialty: string, content = emptyCase()) {
  const caseId = newAssetId();
  const ck = await newContentKey();
  const wrappedCK = toB64url(await wrap(ck, masterKey, ckLabel(caseId)));
  const enc = await sealCase(ck, caseId, content);
  await httpsCallable(deps.functions, 'createCase')({ caseId, enc, wrappedCK, specialty });
  return { caseId, ck, content };
}
