// Portfolio drafts. The draft (sections, chosen cases and their overrides, design) is one JSON document
// sealed with the portfolio draft key (PDK), which is wrapped by the master key. Firestore sees the
// owner, type, title, case ids (for reference checks) and flags only.
import { cleanMasked } from './privacy';
import { isHex } from './paper';
import { isCoverArt, type CoverArt, type CoverFront } from './covers';
import type { Functions } from 'firebase/functions';
import { isFont, templateById, type FontChoice } from './templates';
import { httpsCallable } from 'firebase/functions';
import { fromB64url, newContentKey, openJson, sealJson, toB64url, unwrapContent, wrap } from '../crypto';
import { newAssetId } from './assets';
import type { CaseOverride } from './overrides';
import type { EyeCopies, HandBlurs } from './eyes';

export type PortfolioType = 'clinical' | 'professional' | 'flexible';
export const PORTFOLIO_TYPES: { id: PortfolioType; name: string; about: string }[] = [
  { id: 'clinical', name: 'Clinical', about: 'Your cases first: before and after, treatment, outcome. A short profile and contact at the end.' },
  { id: 'professional', name: 'Professional', about: 'Your profile first: qualifications, experience, publications. Optional selected cases.' },
  { id: 'flexible', name: 'Flexible', about: 'Profile and cases together, in the order you choose.' },
];

export type SectionKind = 'about' | 'qualifications' | 'education' | 'experience' | 'certifications' | 'awards' | 'publications' | 'cases' | 'contact' | 'text';
export const SECTION_NAMES: Record<SectionKind, string> = {
  about: 'About', qualifications: 'Qualifications', education: 'Education', experience: 'Experience', certifications: 'Certifications',
  awards: 'Awards', publications: 'Publications', cases: 'Cases', contact: 'Contact', text: 'Text page',
};
export interface Section { id: string; kind: SectionKind; enabled: boolean; title?: string; body?: string }

export type CoverStyle = 'linen' | 'noir' | 'plain';
export interface Design { cover: CoverStyle; accent: string; captions: boolean; layout: 'text' | 'image' | 'even'; font: FontChoice; template?: string; bg?: Backdrop; page?: string; blurEyes?: boolean; together?: false; front?: CoverFront }   // together: false keeps Before and After on two pages even when they fit on one; front: the cover's picture (covers.ts), none = plain type; template: a BookTemplate id; none = each case's own specialty
/** What surrounds the open book: a colour, optionally a photo over it, which can be blurred (px). */
export interface Backdrop { color: string; blur: number; image?: Sheet }
export const BG_COLORS = ['#ffffff', '#f2f4f7', '#e8f0fb', '#e9efe9', '#1d3557', '#1f3b2d', '#2b2b2e', '#0e0e10'] as const;
export const MAX_BLUR = 30;
// First = the brand's text blue (owner, 2026-12-20); new portfolios start with it. Then the brand's red orange.
export const ACCENTS = ['#257de0', '#c93c00', '#1f3b2d', '#1d3557', '#5a2a27', '#3d3d3d', '#7a5c2e'] as const;

export interface PortfolioCase { caseId: string; override: CaseOverride }
/** One page of a book made from a PDF: an encrypted image of the page (sizes in pixels). */
export interface Sheet { assetId: string; w: number; h: number }
export const MAX_SHEETS = 120;
export interface PortfolioDraft {
  v: 1;
  title: string;
  subtitle: string;
  sections: Section[];
  sheets?: Sheet[];          // a book made from a PDF: these pages are the whole book
  cases: PortfolioCase[];
  auto?: { by: 'specialty' | 'newest'; skip?: string[] };   // new cases join by themselves (auto.ts); skip: cases taken out by hand
  design: Design;
  handBlurs?: HandBlurs;    // areas blurred by hand; they come before the automatic blur
  eyeCopies?: EyeCopies;     // blurred copies made for this book (design.blurEyes); 'eyes' was the face mesh alone
}

export const DRAFT_LIMITS = { title: 120, subtitle: 200, sectionTitle: 80, body: 4000, sections: 20, cases: 200 } as const;
const sid = () => newAssetId().slice(0, 10);
const sec = (kind: SectionKind, enabled = true): Section => ({ id: sid(), kind, enabled });

export function defaultSections(type: PortfolioType): Section[] {
  if (type === 'clinical') return [sec('cases'), sec('about'), sec('qualifications', false), sec('contact')];
  if (type === 'professional') return [sec('about'), sec('qualifications'), sec('education'), sec('experience'), sec('certifications', false), sec('awards', false), sec('publications'), sec('cases', false), sec('contact')];
  return [sec('about'), sec('cases'), sec('qualifications'), sec('experience'), sec('contact')];
}

export function newDraft(type: PortfolioType, title: string): PortfolioDraft {
  return { v: 1, title, subtitle: '', sections: defaultSections(type), cases: [], design: { cover: 'plain', accent: ACCENTS[0], captions: true, layout: 'even', font: 'modern' } };
}

const clip = (v: unknown, n: number) => typeof v === 'string' ? v.slice(0, n) : '';
const KINDS = Object.keys(SECTION_NAMES) as SectionKind[];

function cleanSheets(v: unknown): { sheets?: Sheet[] } {
  if (!Array.isArray(v)) return {};
  const sheets = v.filter(s => typeof s?.assetId === 'string' && /^[A-Za-z0-9]{20}$/.test(s.assetId) && s.w > 0 && s.h > 0)
    .slice(0, MAX_SHEETS).map(s => ({ assetId: s.assetId as string, w: Math.round(Number(s.w)), h: Math.round(Number(s.h)) }));
  return sheets.length ? { sheets } : {};
}

function cleanBackdrop(v: unknown): { bg?: Backdrop } {
  const b = v as Partial<Backdrop> | undefined;
  if (!b || typeof b !== 'object') return {};
  const chosen = isHex(b.color) ? b.color.toLowerCase() : null;
  const blur = Math.round(Math.min(MAX_BLUR, Math.max(0, Number(b.blur) || 0)));
  const image = cleanSheets(b.image ? [b.image] : []).sheets?.[0];
  return !chosen && !image ? {} : { bg: { color: chosen ?? '#ffffff', blur, ...(image ? { image } : {}) } };
}
function cleanFront(v: unknown): { front?: CoverFront } {
  const f = v as { art?: unknown; photo?: unknown } | undefined;
  if (isCoverArt(f?.art)) return { front: { art: f.art } };
  const photo = cleanSheets(f?.photo ? [f.photo] : []).sheets?.[0];
  return photo ? { front: { photo } } : {};
}
function cleanAuto(v: PortfolioDraft['auto']): Pick<PortfolioDraft, 'auto'> {
  if (!v || typeof v !== 'object') return {};
  const skip = (Array.isArray(v.skip) ? v.skip : []).filter(x => /^[A-Za-z0-9]{20}$/.test(x)).slice(-1000);
  return { auto: { by: v.by === 'newest' ? 'newest' : 'specialty', ...(skip.length ? { skip } : {}) } };
}
export const MAX_EYES = 500;
function cleanEyes(v: unknown): { eyeCopies?: EyeCopies } {
  if (!v || typeof v !== 'object') return {};
  const eyes = Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k]) => /^[A-Za-z0-9]{20}$/.test(k)).slice(-MAX_EYES)
    .flatMap(([k, e]): [string, Sheet | 0][] => { if (e === 0) return [[k, 0]]; const copy = cleanSheets([e]).sheets?.[0]; return copy ? [[k, copy]] : []; }));
  return Object.keys(eyes).length ? { eyeCopies: eyes } : {};
}
export const MAX_HAND = 1000;   // the editor stops there; nothing is ever dropped quietly
function cleanHand(v: unknown): { handBlurs?: HandBlurs } {
  if (!v || typeof v !== 'object') return {};
  const all = Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k]) => /^[A-Za-z0-9]{20}$/.test(k))
    .flatMap(([k, e]): [string, HandBlurs[string]][] => {
      if (e === 0) return [[k, 0]];
      const copy = cleanSheets([e]).sheets?.[0], masks = cleanMasked({ from: k, masks: (e as { masks?: unknown })?.masks })?.masks;
      return copy ? [[k, { ...copy, masks: masks ?? [] }]] : [];
    }));
  return Object.keys(all).length ? { handBlurs: all } : {};
}
/** Every encrypted image a draft holds beyond its cases: PDF pages, the background photo, blurred copies. */
export const draftAssetIds = (d: PortfolioDraft) => [...(d.sheets ?? []).map(s => s.assetId), ...(d.design.bg?.image ? [d.design.bg.image.assetId] : []), ...(d.design.front && 'photo' in d.design.front ? [d.design.front.photo.assetId] : []), ...[...Object.values(d.eyeCopies ?? {}), ...Object.values(d.handBlurs ?? {})].flatMap(e => e ? [e.assetId] : [])];

export function cleanDraft(d: Partial<PortfolioDraft>, type: PortfolioType): PortfolioDraft {
  const L = DRAFT_LIMITS;
  const sections = (Array.isArray(d.sections) ? d.sections : defaultSections(type)).slice(0, L.sections)
    .filter(s => KINDS.includes(s?.kind))
    .map(s => ({ id: typeof s.id === 'string' && s.id ? s.id : sid(), kind: s.kind, enabled: s.enabled !== false,
      ...(s.title ? { title: clip(s.title, L.sectionTitle) } : {}), ...(s.kind === 'text' ? { body: clip(s.body, L.body) } : {}) }));
  const seen = new Set<string>();
  const cases = (Array.isArray(d.cases) ? d.cases : []).filter(c => typeof c?.caseId === 'string' && /^[A-Za-z0-9]{20}$/.test(c.caseId) && !seen.has(c.caseId) && seen.add(c.caseId))
    .slice(0, L.cases).map(c => ({ caseId: c.caseId, override: c.override && typeof c.override === 'object' ? c.override : {} }));
  const design = d.design ?? ({} as Partial<Design>);
  return {
    v: 1, title: clip(d.title, L.title), subtitle: clip(d.subtitle, L.subtitle), sections, cases, ...cleanSheets(d.sheets), ...cleanAuto(d.auto), ...cleanEyes(d.eyeCopies), ...cleanHand(d.handBlurs),
    design: {
      cover: design.cover === 'noir' ? 'noir' : 'plain',   // white pages (owner, 2026-12-20); the old cream 'linen' cover becomes plain
      accent: (ACCENTS as readonly string[]).includes(design.accent as string) ? design.accent as string : ACCENTS[0],
      captions: design.captions !== false,
      layout: design.layout === 'image' || design.layout === 'text' ? design.layout : 'even',   // Even sizes is the default (owner, 2026-12-20)
      font: isFont(design.font) ? design.font : 'modern',
      ...(templateById(design.template) ? { template: design.template } : {}),
      ...cleanBackdrop(design.bg),
      ...(isHex(design.page) && design.page.toLowerCase() !== '#ffffff' ? { page: design.page.toLowerCase() } : {}),
      ...cleanFront(design.front),
      ...(design.together === false ? { together: false as const } : {}),
      ...(design.blurEyes === true ? { blurEyes: true } : {}),
    },
  };
}

const pdkLabel = (pid: string) => `pdk|${pid}`;
const draftLabel = (pid: string) => `portfolio|${pid}|draft`;

export const sealDraft = async (pdk: CryptoKey, pid: string, d: PortfolioDraft, type: PortfolioType) =>
  toB64url(await sealJson(pdk, cleanDraft(d, type), draftLabel(pid)));

export async function openDraft(rec: { encDraft: string; wrappedPDK: string; type: PortfolioType }, pid: string, masterKey: CryptoKey) {
  const pdk = await unwrapContent(fromB64url(rec.wrappedPDK), masterKey, pdkLabel(pid));
  const draft = cleanDraft(await openJson<PortfolioDraft>(pdk, fromB64url(rec.encDraft), draftLabel(pid)), rec.type);
  return { pdk, draft };
}

/** New portfolio through the createPortfolio Function (plan limit). builtIn: the automatic one every account has. */
export async function createPortfolio(deps: { functions: Functions }, masterKey: CryptoKey, type: PortfolioType, title: string, art?: CoverArt, builtIn = false) {
  const portfolioId = newAssetId();
  const pdk = await newContentKey();
  const wrappedPDK = toB64url(await wrap(pdk, masterKey, pdkLabel(portfolioId)));
  const blank = newDraft(type, title);
  const draft: PortfolioDraft = { ...blank, ...(art ? { design: { ...blank.design, front: { art } } } : {}), ...(builtIn ? { auto: { by: 'specialty' } } : {}) };
  const encDraft = await sealDraft(pdk, portfolioId, draft, type);
  await httpsCallable(deps.functions, 'createPortfolio')({ portfolioId, type, title, encDraft, wrappedPDK, ...(builtIn ? { builtIn } : {}) });
  return { portfolioId, pdk, draft };
}
