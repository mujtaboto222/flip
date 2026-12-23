// Book templates (spec section 15): named presets per specialty, all on the one shared layout system.
// A template sets the photo arrangement (which views share rows, their order, Before/After pairing) and
// a starting design (page layout, cover, accent, font). The dentist can still change each design setting.
import { BASE_TEMPLATE, templateFor, type LayoutMode, type Template } from './layout';
import type { CoverStyle, PortfolioDraft } from './portfolio';

export type FontChoice = 'modern' | 'classic' | 'bold';
export const FONTS: [FontChoice, string, string][] = [
  ['modern', 'Modern', 'Geist with semibold headings: clean and clear.'],
  ['classic', 'Classic', 'Serif headings, like a printed journal.'],
  ['bold', 'Bold', 'Geist with heavier headings.'],
];
export const isFont = (x: unknown): x is FontChoice => x === 'modern' || x === 'classic' || x === 'bold';

export interface BookTemplate {
  id: string;
  name: string;
  specialty: string;
  about: string;
  /** Premium templates are for paid plans; the gate is switched on with pricing (left for the end). */
  tier: 'basic' | 'premium';
  arrangement: Template;
  design: { layout: LayoutMode; cover: CoverStyle; accent: string; font: FontChoice };
}

const INTRA_FIRST = ['lateral-right', 'frontal', 'lateral-left', 'upper-occlusal', 'lower-occlusal', 'frontal-smile', 'frontal-rest', 'profile', 'opg', 'lateral-ceph', 'other'];
const XRAY_FIRST = ['opg', 'lateral-ceph', 'frontal', 'lateral-right', 'lateral-left', 'upper-occlusal', 'lower-occlusal', 'frontal-smile', 'frontal-rest', 'profile', 'other'];
const SMILE_FIRST = ['frontal-smile', 'frontal-rest', 'profile', 'frontal', 'lateral-right', 'lateral-left', 'upper-occlusal', 'lower-occlusal', 'opg', 'lateral-ceph', 'other'];
const ARCH_FIRST = ['upper-occlusal', 'lower-occlusal', 'frontal', 'lateral-right', 'lateral-left', 'frontal-smile', 'frontal-rest', 'profile', 'opg', 'lateral-ceph', 'other'];
const ROWS = BASE_TEMPLATE.rows;

const BLUE = '#257de0', NAVY = '#1d3557', GREEN = '#1f3b2d', GREY = '#3d3d3d', WINE = '#5a2a27', BRONZE = '#7a5c2e';

type Spec = [id: string, name: string, about: string, tier: BookTemplate['tier'], arrangement: Partial<Template>, design: BookTemplate['design']];
const set = (specialty: string, specs: Spec[]): BookTemplate[] => specs.map(([id, name, about, tier, arr, design]) => ({
  id, name, specialty, about, tier, design, arrangement: { ...templateFor(specialty), ...arr, id },
}));

export const TEMPLATES: BookTemplate[] = [
  ...set('Orthodontics', [
    ['ortho-records', 'Records grid', 'The standard orthodontic record: faces, the five intra-oral views, then radiographs. Every photo the same size.', 'basic', {}, { layout: 'even', cover: 'plain', accent: BLUE, font: 'modern' }],
    ['ortho-comparison', 'Treatment comparison', 'Intra-oral views lead, Before and After facing each other, with the case story beside the photos.', 'basic', { labelOrder: INTRA_FIRST }, { layout: 'text', cover: 'plain', accent: NAVY, font: 'modern' }],
    ['ortho-smile', 'Smile gallery', 'Larger photos, two to a row, the smile first; the case text follows on its own page.', 'premium', { labelOrder: SMILE_FIRST, maxPerRow: 2 }, { layout: 'image', cover: 'noir', accent: GREY, font: 'classic' }],
  ]),
  ...set('Restorative dentistry', [
    ['resto-pairs', 'Detail pairs', 'Close-up intra-oral views in pairs, Before and After side by side.', 'basic', { labelOrder: INTRA_FIRST }, { layout: 'even', cover: 'plain', accent: BLUE, font: 'modern' }],
    ['resto-story', 'Case story', 'Three photos to a row with the diagnosis and treatment beside them.', 'basic', { maxPerRow: 3, labelOrder: INTRA_FIRST }, { layout: 'text', cover: 'plain', accent: NAVY, font: 'classic' }],
    ['resto-showcase', 'Showcase', 'Large detail photos on dark covers; the text gets its own page.', 'premium', { labelOrder: INTRA_FIRST }, { layout: 'image', cover: 'noir', accent: BRONZE, font: 'classic' }],
  ]),
  ...set('Cosmetic dentistry', [
    ['cosmetic-smile', 'Smile focus', 'The smile leads, large, with Before and After facing each other.', 'basic', { rows: [['frontal-smile'], ['frontal-rest', 'profile'], ...ROWS.slice(1)], soloFirst: true }, { layout: 'image', cover: 'plain', accent: BLUE, font: 'modern' }],
    ['cosmetic-portrait', 'Portrait and smile', 'Face and smile photos together, every photo the same size.', 'basic', { rows: [['profile', 'frontal-smile', 'frontal-rest'], ...ROWS.slice(1)], maxPerRow: 3 }, { layout: 'even', cover: 'plain', accent: WINE, font: 'modern' }],
    ['cosmetic-editorial', 'Editorial', 'A magazine feel: serif headings, dark cover, the story beside the photos.', 'premium', {}, { layout: 'text', cover: 'noir', accent: BRONZE, font: 'classic' }],
  ]),
  ...set('Prosthodontics', [
    ['prostho-sequence', 'Treatment sequence', 'Each stage on its own page in order: preparation, provisional, final restoration.', 'basic', { beforeAfter: false, labelOrder: INTRA_FIRST }, { layout: 'even', cover: 'plain', accent: BLUE, font: 'modern' }],
    ['prostho-comparison', 'Before and after', 'First and final stages on facing pages, with the case text beside them.', 'basic', { labelOrder: INTRA_FIRST }, { layout: 'text', cover: 'plain', accent: NAVY, font: 'modern' }],
    ['prostho-arches', 'Full arches', 'Occlusal views lead, large, for full-arch work.', 'premium', { labelOrder: ARCH_FIRST, rows: [['upper-occlusal', 'lower-occlusal'], ...ROWS.filter(r => r[0] !== 'upper-occlusal')], soloFirst: true }, { layout: 'image', cover: 'noir', accent: GREY, font: 'classic' }],
  ]),
  ...set('Implant dentistry', [
    ['implant-combined', 'Clinical and radiographic', 'Radiographs and clinical photos together on each spread, all one size.', 'basic', {}, { layout: 'even', cover: 'plain', accent: BLUE, font: 'modern' }],
    ['implant-xray', 'Radiograph led', 'The panoramic radiograph across the top, clinical views below, text beside them.', 'basic', { labelOrder: XRAY_FIRST, rows: [['opg'], ['lateral-ceph'], ...ROWS.filter(r => r[0] !== 'opg')], soloFirst: true }, { layout: 'text', cover: 'plain', accent: NAVY, font: 'modern' }],
    ['implant-showcase', 'Showcase', 'Large photos on dark covers; the text follows on its own page.', 'premium', {}, { layout: 'image', cover: 'noir', accent: GREY, font: 'bold' }],
  ]),
  ...set('Endodontics', [
    ['endo-sequence', 'Radiographic sequence', 'Each stage on its own page, radiographs first: pre-operative, working length, obturation, review.', 'basic', { labelOrder: XRAY_FIRST }, { layout: 'even', cover: 'plain', accent: BLUE, font: 'modern' }],
    ['endo-comparison', 'Pre-op and post-op', 'First and last radiographs on facing pages, with the case text beside them.', 'basic', { beforeAfter: true, labelOrder: XRAY_FIRST }, { layout: 'text', cover: 'plain', accent: NAVY, font: 'modern' }],
    ['endo-detail', 'Detail', 'Two large images to a row; the text gets its own page.', 'premium', { labelOrder: XRAY_FIRST }, { layout: 'image', cover: 'noir', accent: GREY, font: 'classic' }],
  ]),
  ...set('Periodontics', [
    ['perio-full', 'Full mouth', 'All intra-oral views in the standard order, every photo the same size.', 'basic', { labelOrder: INTRA_FIRST }, { layout: 'even', cover: 'plain', accent: BLUE, font: 'modern' }],
    ['perio-comparison', 'Treatment comparison', 'Before and After facing each other, with the treatment story beside the photos.', 'basic', { labelOrder: INTRA_FIRST }, { layout: 'text', cover: 'plain', accent: GREEN, font: 'modern' }],
    ['perio-showcase', 'Showcase', 'Large photos on dark covers; the text follows on its own page.', 'premium', { labelOrder: INTRA_FIRST, maxPerRow: 2 }, { layout: 'image', cover: 'noir', accent: GREY, font: 'classic' }],
  ]),
  ...set('Oral and maxillofacial surgery', [
    ['surgery-facial', 'Facial and skeletal', 'Facial photos and radiographs first, then intra-oral views, all one size.', 'basic', {}, { layout: 'even', cover: 'plain', accent: BLUE, font: 'modern' }],
    ['surgery-stages', 'Treatment stages', 'Each stage on its own page in order, with the case text beside the first.', 'basic', { beforeAfter: false }, { layout: 'text', cover: 'plain', accent: NAVY, font: 'modern' }],
    ['surgery-editorial', 'Editorial', 'Large facial photos on dark covers, bold headings.', 'premium', { maxPerRow: 2 }, { layout: 'image', cover: 'noir', accent: GREY, font: 'bold' }],
  ]),
  ...set('Pediatric dentistry', [
    ['pedo-simple', 'Bright and simple', 'Two photos to a row, every photo the same size, bold headings.', 'basic', {}, { layout: 'even', cover: 'plain', accent: BLUE, font: 'bold' }],
    ['pedo-comparison', 'Before and after', 'Before and After facing each other, with the case text beside them.', 'basic', { maxPerRow: 3 }, { layout: 'text', cover: 'plain', accent: GREEN, font: 'modern' }],
    ['pedo-showcase', 'Showcase', 'Large photos; the text follows on its own page.', 'premium', {}, { layout: 'image', cover: 'noir', accent: BRONZE, font: 'classic' }],
  ]),
  ...set('General dentistry', [
    ['general-standard', 'Standard', 'Photos grouped by view, every photo the same size.', 'basic', {}, { layout: 'even', cover: 'plain', accent: BLUE, font: 'modern' }],
    ['general-story', 'Case story', 'The case story beside the photos, like a magazine.', 'basic', { labelOrder: INTRA_FIRST }, { layout: 'text', cover: 'plain', accent: NAVY, font: 'classic' }],
    ['general-showcase', 'Showcase', 'Large photos on dark covers; the text follows on its own page.', 'premium', {}, { layout: 'image', cover: 'noir', accent: GREY, font: 'bold' }],
  ]),
];

const BY_ID = new Map(TEMPLATES.map(t => [t.id, t]));
export const templateById = (id: string | undefined) => (id ? BY_ID.get(id) : undefined);
export const templatesFor = (specialty: string) => TEMPLATES.filter(t => t.specialty === specialty);

/** The arrangement a case is laid out with: the portfolio's template, else the case's own specialty. */
export const arrangementFor = (templateId: string | undefined, caseSpecialty: string): Template =>
  templateById(templateId)?.arrangement ?? templateFor(caseSpecialty);

/** Apply a template to a draft: its arrangement and its starting design (each setting can still be changed). */
export function withTemplate(x: PortfolioDraft, t: BookTemplate | undefined): PortfolioDraft {
  if (!t) { const { template: _t, ...design } = x.design; return { ...x, design }; }
  return { ...x, design: { ...x.design, ...t.design, template: t.id } };
}
