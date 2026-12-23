// Book pages as plain HTML strings (StPageFlip moves and styles page elements itself, so no React here).
// Every value from the manifest is escaped; links are re-checked; photos start empty and are filled
// with decrypted blob: URLs only when their page comes near.
// Positions use container query units: a page is 1000 layout units wide = 100cqw.
import { coverArtUrl, isCoverArt } from '../shared/covers';
import { captionOf } from '../organizer/model';
import type { BookPage } from '../shared/book';
import { LIST_SECTIONS } from '../shared/profile';
import { safeUrl } from '../shared/profile';
import { SECTION_NAMES } from '../shared/portfolio';
import type { Manifest } from '../shared/publish';
import { PAGE, type CaseTextKey, type TextBlock } from '../shared/layout';
import { editFilter, editKey } from '../shared/edit';
import type { FreeBox } from '../shared/free';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const u = (n: number) => `${(n / 10).toFixed(3)}cqw`;            // layout units → page-relative length
const para = (s: string) => esc(s).split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
const TEXT_NAMES = { summary: 'Case overview', diagnosis: 'Diagnosis', treatment: 'Treatment', duration: 'Duration', outcome: 'Outcome' } as const;
const LIST_NAMES = Object.fromEntries(LIST_SECTIONS) as Record<string, string>;

function link(href: string, text: string) {
  return href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : '';
}

function contact(m: Manifest) {
  const p = m.profile;
  const web = safeUrl(p.website), li = safeUrl(p.linkedin);
  const email = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(p.email) ? p.email : '';
  const phone = /^\+?\d{6,15}$/.test(p.phone) ? p.phone : '';
  return [
    email && `<li>${link(`mailto:${email}`, email)}</li>`,
    phone && `<li>${link(`tel:${phone}`, phone)}</li>`,
    web && `<li>${link(web, web.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</li>`,
    li && `<li>${link(li, 'LinkedIn')}</li>`,
  ].filter(Boolean).join('');
}

/** Case text set like a magazine: the overview as a standfirst, a time line, then labelled paragraphs. */
function caseText(c: Manifest['cases'][number] | undefined, fields: CaseTextKey[]) {
  if (!c) return '';
  const has = fields.filter(k => c[k]?.trim());
  const lead = has.includes('summary') ? `<p class="lead">${esc(c.summary)}</p>` : '';
  const meta = has.includes('duration') ? `<p class="meta"><span>Treatment time</span> ${esc(c.duration)}</p>` : '';
  const body = has.filter(k => k !== 'summary' && k !== 'duration').map(k => `<section class="f-${k}"><h3>${TEXT_NAMES[k]}</h3>${para(c[k])}</section>`).join('');
  return `${lead}${meta}${body ? `<div class="body">${body}</div>` : ''}`;
}
function textBlock(t: TextBlock, c: Manifest['cases'][number] | undefined) {
  return `<div class="case-text cols-${t.cols}" style="left:${u(t.x)};top:${u(t.y)};width:${u(t.w)};height:${u(t.h)}">${caseText(c, t.fields)}</div>`;
}

/** A text placed by hand; its inner HTML is also what the free-placement editor shows. Sizes inside are relative to the box. */
export const boxClass = (b: FreeBox) => `fbox k-${b.kind === 'field' ? `field f-${b.field}` : b.kind} c-${b.color === 'accent' || b.color === 'soft' ? b.color : 'ink'} a-${b.align === 'center' || b.align === 'right' ? b.align : 'left'}${b.bold ? ' bold' : ''}`;
export function boxHtml(b: FreeBox, c: Partial<Manifest['cases'][number]> | undefined, caseIndex: number): string {
  if (b.kind === 'title') return `<p class="eyebrow">Case ${caseIndex + 1}</p><h2>${esc(c?.title || 'Untitled case')}</h2>`;
  if (b.kind === 'note') return para(b.text ?? '');
  const text = b.field && c?.[b.field]?.trim() ? c[b.field]! : '';
  if (!text) return '';
  if (b.field === 'summary') return para(text);
  return b.field === 'duration' ? `<p class="meta"><span>Treatment time</span> ${esc(text)}</p>` : `<h3>${TEXT_NAMES[b.field!]}</h3>${para(text)}`;
}
const freeBox = (b: FreeBox, c: Manifest['cases'][number] | undefined, i: number) =>
  `<div class="${esc(boxClass(b))}" style="left:${u(+b.x)};top:${u(+b.y)};width:${u(+b.w)};font-size:${u(+b.size)}">${boxHtml(b, c, i)}</div>`;

export interface RenderContext { m: Manifest; caseStarts: number[]; watermark: string | null }

/** Index of each case's first page, for the contents page and the TOC. */
export const caseStarts = (pages: BookPage[]) => {
  const starts: number[] = [];
  pages.forEach((p, i) => { if ((p.kind === 'case-intro' || p.kind === 'photos') && starts[p.caseIndex] === undefined) starts[p.caseIndex] = i; });
  return starts;
};

const tocItem = (i: number, ctx: RenderContext) => `<li><a href="#" data-goto="${ctx.caseStarts[i] ?? 0}"><span>${esc(ctx.m.cases[i]?.title || 'Untitled case')}</span><span class="pn">${ctx.caseStarts[i] ?? ''}</span></a></li>`;
const CHAPTER_ROWS = 12;
const chapterList = (cases: number[], ctx: RenderContext) =>
  `<ol class="toc">${cases.slice(0, CHAPTER_ROWS).map(i => tocItem(i, ctx)).join('')}${cases.length > CHAPTER_ROWS ? `<li class="more">and ${cases.length - CHAPTER_ROWS} more</li>` : ''}</ol>`;

export function pageHtml(page: BookPage, index: number, ctx: RenderContext): { html: string; hard: boolean } {
  const { m } = ctx;
  const foot = (index > 0 && page.kind !== 'back' && page.kind !== 'blank')
    ? `<footer class="pg-foot"><span>${esc(m.title)}</span><span>${index}</span></footer>` : '';
  if (page.kind === 'cover' || page.kind === 'back') {
    const p = m.profile, f = m.design.front;
    const pic = !f ? '' : 'art' in f ? (isCoverArt(f.art) ? `<img class="cv-art" src="${coverArtUrl(f.art)}" alt="" draggable="false">` : '')
      : m.assets[f.photo.assetId] ? `<img class="cv-art" data-asset="${esc(f.photo.assetId)}" alt="" draggable="false">` : '';
    const inner = page.kind === 'cover'
      ? `${pic}<div class="cv"><p class="eyebrow">${esc(p.title || p.specialty)}</p><h1>${esc(m.title || 'Portfolio')}</h1>${m.subtitle ? `<p class="sub">${esc(m.subtitle)}</p>` : ''}<p class="name">${esc(p.fullName)}</p></div>`
      : `<div class="cv back"><p class="name">${esc(p.fullName)}</p><ul class="contact">${contact(m)}</ul>${ctx.watermark ? `<p class="wm">${esc(ctx.watermark)}</p>` : ''}</div>`;
    return { html: `<div class="pg cover cover-${esc(m.design.cover)}${pic ? ' art' : ''}">${inner}</div>`, hard: true };
  }
  if (page.kind === 'blank') return { html: `<div class="pg"></div>`, hard: false };
  if (page.kind === 'sheet') {
    const img = m.assets[page.assetId] ? `<img data-asset="${esc(page.assetId)}" alt="Page ${page.n}" draggable="false">` : '';
    const wm = ctx.watermark && index === m.pages.length - 1 ? `<p class="wm sheet-wm">${esc(ctx.watermark)}</p>` : '';
    return { html: `<div class="pg sheet">${img}${wm}</div>`, hard: index === 0 || index === m.pages.length - 1 };
  }
  if (page.kind === 'contents') {
    const rows = page.rows ?? m.cases.map((_, i) => ({ case: i }));
    const items = rows.map(r => 'chapter' in r ? `<li class="ch">${esc(r.chapter)}</li>` : tocItem(r.case, ctx)).join('');
    return { html: `<div class="pg text"><h2>Contents${page.part ? ' <span class="cont">(continued)</span>' : ''}</h2><ol class="toc">${items}</ol>${foot}</div>`, hard: false };
  }
  if (page.kind === 'chapter') {
    if (page.show === 'list') return { html: `<div class="pg text">${chapterList(page.cases, ctx)}${foot}</div>`, hard: false };
    const n = page.cases.length;
    return { html: `<div class="pg chapter"><div><p class="eyebrow">${n} case${n === 1 ? '' : 's'}</p><h2>${esc(page.title)}</h2>${page.show === 'both' ? chapterList(page.cases, ctx) : ''}</div></div>`, hard: false };
  }
  if (page.kind === 'section') {
    const s = page.section, title = s.title || SECTION_NAMES[s.kind];
    let body = '';
    const cut = (t: string) => page.chars ? t.slice(page.chars[0], page.chars[1]) : t;
    if (s.kind === 'about') body = para(cut(m.profile.bio));
    else if (s.kind === 'contact') body = `<ul class="contact">${contact(m)}</ul>`;
    else if (s.kind === 'text') body = para(cut(s.body ?? ''));
    else {
      const all = m.profile.lists[s.kind as keyof Manifest['profile']['lists']] ?? [];
      const list = page.items ? all.slice(page.items[0], page.items[1]) : all;
      body = `<ul class="entries">${list.map(e => `<li><strong>${esc(e.title)}</strong>${e.org ? ` <span class="org">${esc(e.org)}</span>` : ''}${e.start || e.end ? ` <span class="when">${esc([e.start, e.end].filter(Boolean).join(' – '))}</span>` : ''}${e.detail ? `<p>${esc(e.detail)}</p>` : ''}</li>`).join('')}</ul>`;
    }
    return { html: `<div class="pg text"><p class="eyebrow">${esc(LIST_NAMES[s.kind] ?? '')}</p><h2>${esc(title)}${page.part ? ' <span class="cont">(continued)</span>' : ''}</h2>${body}${foot}</div>`, hard: false };
  }
  if (page.kind === 'case-intro') {
    const c = m.cases[page.caseIndex];
    const fields = page.fields ?? (Object.keys(TEXT_NAMES) as CaseTextKey[]);
    return { html: `<div class="pg text case-page"><p class="eyebrow">Case ${page.caseIndex + 1}</p><h2>${esc(c?.title || 'Untitled case')}</h2>${caseText(c, fields)}${foot}</div>`, hard: false };
  }
  // Photo page: cells keep the layout engine's geometry exactly.
  const cells = page.cells.map((c, slot) => {
    const box = `left:${u(c.x)};top:${u(c.y)};width:${u(c.w)};height:${u(c.h)}`;
    const name = captionOf(c);
    const crop = c.crop ? ` data-crop="${[c.crop.x, c.crop.y, c.crop.w, c.crop.h].map(n => +n.toFixed(4)).join(',')}"` : '';
    const ek = editKey(c.edit), filter = editFilter(c.edit);
    const edit = ek ? ` data-edit="${esc(ek)}"` : '', style = filter ? ` style="filter:${esc(filter)}"` : '';
    const img = c.assetId && m.assets[c.assetId] ? `<img data-asset="${esc(c.assetId)}"${crop}${edit}${style} alt="${esc(name)}" draggable="false">` : '';
    if (!img) return '';   // an empty Before/After place stays as white space
    const cap = m.design.captions && name ? `<span class="cap">${esc(name)}</span>` : '';
    return `<figure class="cell" data-slot="${c.slot ?? slot}" style="${box}">${img}${cap}</figure>`;
  }).join('');
  if (page.free) {
    const c = m.cases[page.caseIndex];
    return { html: `<div class="pg photos free">${cells}${(page.boxes ?? []).map(b => freeBox(b, c, page.caseIndex)).join('')}${foot}</div>`, hard: false };
  }
  const title = `${esc(page.title)}${page.parts > 1 ? ` <span class="part">${page.part}/${page.parts}</span>` : ''}`;
  const pair = page.pair ? ` data-pair="${page.pair}"` : '';
  // First page of a case: the case title on the left of the top band, the stage name on the right.
  const c = m.cases[page.caseIndex];
  const head = page.heading
    ? (page.pair !== 'after' ? `<div class="case-head" style="left:${u(PAGE.marginX)};top:${u(30)};right:${u(PAGE.marginX + 220)}"><p class="eyebrow">Case ${page.caseIndex + 1}</p><h2>${esc(c?.title || 'Untitled case')}</h2></div>` : '')
      + (page.labels ? '' : `<p class="stage right" style="right:${u(PAGE.marginX)};top:${u(62)}">${title}</p>`)
    : `<p class="stage" style="left:${u(PAGE.marginX)};top:${u(50)}">${title}</p>`;
  const text = page.text ? textBlock(page.text, c) : '';
  const labels = (page.labels ?? []).map(l => `<p class="side" style="left:${u(l.x)};top:${u(l.y)};width:${u(l.w)}">${esc(l.text)}</p>`).join('');
  return { html: `<div class="pg photos"${pair}>${head}${labels}${cells}${text}${foot}</div>`, hard: false };
}
