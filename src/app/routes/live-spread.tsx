// The case pages of the open spread, drawn with the viewer's own styles, where every photo and text can be moved,
// resized and edited right on the page. A case starts from its automatic pages; the first change by hand stores
// them as this case's own pages (CaseOverride.free).
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointer, type ReactNode } from 'react';
import '../../viewer/book.css';
import { boxClass, boxHtml } from '../../viewer/render';
import { paperVars } from '../../shared/paper';
import { shownCopy } from '../../shared/eyes';
import { captionOf } from '../../organizer';
import { PAGE, type CaseTextKey } from '../../shared/layout';
import type { ResolvedCase } from '../../shared/overrides';
import type { PortfolioDraft } from '../../shared/portfolio';
import { FREE, snapMove, swapPlaces, type FreeBox, type FreePage, type Guide, type Rect } from '../../shared/free';
import { Icon } from '../icons';
import { Thumb } from './cases';

export const FIELD_NAMES: Record<CaseTextKey, string> = { summary: 'Case overview', diagnosis: 'Diagnosis', treatment: 'Treatment', duration: 'Duration', outcome: 'Outcome' };
const cq = (n: number) => `${n / 10}cqw`;
const photoById = (c: ResolvedCase) => new Map(c.stages.flatMap(s => s.photos.map(p => [p.masterAssetId, p] as const)));
/** The photo as this book shows it, blurred copy included; the photo itself while its eyes are being checked. */
export const shownId = (d: PortfolioDraft, id: string) => shownCopy(d, id, true) ?? id;

/** The book's own colours: accent, pages and the text on them. */
export const bookColours = (d: PortfolioDraft) => ({ '--accent': d.design.accent, ...paperVars(d.design.page, d.design.accent) }) as CSSProperties;

/** A case page that stands still (the strip of all pages). */
export function CasePageView({ uid, page, resolved, caseIndex, draft }: { uid: string; page: FreePage; resolved: ResolvedCase; caseIndex: number; draft: PortfolioDraft }) {
  const by = photoById(resolved);
  return (
    <div className="book fe-sheet" data-font={draft.design.font} style={bookColours(draft)}><div className="page"><div className="pg photos">
      {page.photos.map(f => { const p = by.get(f.key); return p && (
        <figure key={f.key} className="cell" style={{ left: cq(f.x), top: cq(f.y), width: cq(f.w), height: cq(f.h) }}><Thumb uid={uid} assetId={shownId(draft, p.assetId)} alt="" edit={p.edit} /></figure>); })}
      {page.boxes.map(b => <div key={b.id} className={boxClass(b)} style={{ left: cq(b.x), top: cq(b.y), width: cq(b.w), fontSize: cq(b.size) }} dangerouslySetInnerHTML={{ __html: boxHtml(b, resolved.text, caseIndex) }} />)}
    </div></div></div>
  );
}

/** What stands on one side of the spread: a page of a case (its n-th), or any other page as it is. */
export type Side = { caseId: string; caseIndex: number; resolved: ResolvedCase; n: number; number: number } | { still: ReactNode };
export type Sel = { caseId: string; page: number; kind: 'photo' | 'box'; id: string } | null;
type Picked = NonNullable<Sel>;
type Drag = { sel: Picked; how: 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'e' | 'w'; x: number; y: number; from: Rect; before: FreePage[]; moved: boolean };

export function LiveSpread({ uid, draft, sides, width, pagesOf, sel, setSel, onChange, onText, onEditPhoto, onBlurPhoto }: {
  uid: string; draft: PortfolioDraft; sides: Side[]; width: number; pagesOf: (caseId: string) => FreePage[]; sel: Sel; setSel: (s: Sel) => void;
  onChange: (caseId: string, pages: FreePage[]) => void; onText: (caseId: string, field: CaseTextKey | 'title', value: string) => void; onEditPhoto: (caseId: string, key: string) => void; onBlurPhoto: (caseId: string, key: string) => void;
}) {
  const scale = width / PAGE.w;
  const [temp, setTemp] = useState<{ caseId: string; pages: FreePage[] } | null>(null);   // while dragging
  const [guides, setGuides] = useState<Guide[]>([]), [dragging, setDragging] = useState(false), [typing, setTyping] = useState<string | null>(null), [swapping, setSwapping] = useState(false);
  const drag = useRef<Drag | null>(null), root = useRef<HTMLDivElement>(null), live = useRef<FreePage[]>([]);
  const now = (caseId: string) => temp?.caseId === caseId ? temp.pages : pagesOf(caseId);
  const sideOf = (caseId: string, n: number) => sides.findIndex(s => 'caseId' in s && s.caseId === caseId && s.n === n);
  const sideEl = (i: number) => root.current?.querySelector<HTMLElement>(`[data-side="${i}"]`) ?? null;
  const itemEl = (s: Picked) => sideEl(sideOf(s.caseId, s.page))?.querySelector<HTMLElement>(`[data-id="${s.id}"]`) ?? null;
  const pick = (s: Sel) => { setSel(s); setSwapping(false); if (s?.id !== sel?.id) setTyping(null); };

  const patch = (list: FreePage[], s: Picked, f: (r: Rect) => Partial<Rect>): FreePage[] => list.map((p, i) => i !== s.page ? p
    : s.kind === 'photo' ? { ...p, photos: p.photos.map(x => x.key === s.id ? { ...x, ...f(x) } : x) }
    : { ...p, boxes: p.boxes.map(b => { if (b.id !== s.id) return b; const { h: _h, ...r } = f({ ...b, h: 0 }); return { ...b, ...r }; }) });
  const heightOf = (s: Picked) => (itemEl(s)?.offsetHeight ?? 0) / scale;
  const rectOf = (list: FreePage[], s: Picked): Rect | null => {
    const p = list[s.page];
    if (s.kind === 'photo') { const f = p?.photos.find(x => x.key === s.id); return f ? { x: f.x, y: f.y, w: f.w, h: f.h } : null; }
    const b = p?.boxes.find(x => x.id === s.id);
    return b ? { x: b.x, y: b.y, w: b.w, h: heightOf(s) } : null;
  };

  const down = (e: RPointer, s: Picked, how: Drag['how']) => {
    if (e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    if (swapping && sel?.kind === 'photo' && s.kind === 'photo' && s.caseId === sel.caseId && s.id !== sel.id) { onChange(s.caseId, swapPlaces(pagesOf(s.caseId), sel.id, s.id)); pick(null); return; }
    const from = rectOf(pagesOf(s.caseId), s);
    if (!from) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    pick(s); itemEl(s)?.focus({ preventScroll: true });
    drag.current = { sel: s, how, x: e.clientX, y: e.clientY, from, before: pagesOf(s.caseId), moved: false };
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dx = (e.clientX - d.x) / scale, dy = (e.clientY - d.y) / scale, f = d.from;
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 3) return;
      if (!d.moved) { d.moved = true; setDragging(true); }
      let next: Partial<Rect>;
      if (d.how === 'move') {
        const p = d.before[d.sel.page]!;
        const others: Rect[] = [...p.photos.filter(x => x.key !== d.sel.id), ...p.boxes.filter(b => b.id !== d.sel.id).map(b => ({ x: b.x, y: b.y, w: b.w, h: heightOf({ ...d.sel, kind: 'box', id: b.id }) }))];
        const raw = { ...f, x: f.x + dx, y: f.y + dy };
        const s = e.altKey ? { x: raw.x, y: raw.y, guides: [] } : snapMove(raw, others);
        next = { x: s.x, y: s.y };
        setGuides(s.guides);
      } else if (d.how === 'e' || d.how === 'w') {
        const w = Math.max(FREE.minBox, Math.min(PAGE.w, d.how === 'e' ? f.w + dx : f.w - dx));
        next = { w, x: d.how === 'e' ? f.x : f.x + f.w - w };
      } else {   // photos keep their shape: the opposite corner stays where it is
        const right = d.how === 'ne' || d.how === 'se', low = d.how === 'sw' || d.how === 'se', a = f.w / f.h;
        const grow = Math.max((right ? dx : -dx), (low ? dy : -dy) * a);
        const w = Math.max(FREE.minPhoto * Math.max(1, a), Math.min(PAGE.w, PAGE.h * a, f.w + grow)), h = w / a;
        next = { w, h, x: right ? f.x : f.x + f.w - w, y: low ? f.y : f.y + f.h - h };
      }
      live.current = patch(d.before, d.sel, () => next);
      setTemp({ caseId: d.sel.caseId, pages: live.current });
    };
    const up = () => {
      const d = drag.current;
      drag.current = null; setGuides([]); setDragging(false);
      if (!d?.moved) return;
      let next = live.current;
      // Dropped over the facing page of the same case: it moves to that page.
      const r = rectOf(next, d.sel), other = r && r.x + r.w / 2 > PAGE.w ? d.sel.page + 1 : r && r.x + r.w / 2 < 0 ? d.sel.page - 1 : null;
      if (r && other !== null && sideOf(d.sel.caseId, other) >= 0) {
        const shift = other > d.sel.page ? -PAGE.w : PAGE.w, x = Math.min(PAGE.w - Math.min(r.w, PAGE.w), Math.max(0, r.x + shift));
        const ph = next[d.sel.page]!.photos.find(p => p.key === d.sel.id), bx = next[d.sel.page]!.boxes.find(b => b.id === d.sel.id);
        next = next.map((p, i) => i === d.sel.page ? { photos: p.photos.filter(q => q !== ph), boxes: p.boxes.filter(q => q !== bx) }
          : i === other ? { photos: d.sel.kind === 'photo' && ph ? [...p.photos, { ...ph, x }] : p.photos, boxes: d.sel.kind === 'box' && bx ? [...p.boxes, { ...bx, x }] : p.boxes } : p);
        setSel({ ...d.sel, page: other });
      } else if (r) next = patch(next, d.sel, q => ({ x: Math.min(PAGE.w - Math.min(r.w, 120), Math.max(Math.min(0, 120 - r.w), q.x)), y: Math.min(PAGE.h - 60, Math.max(d.sel.kind === 'box' ? 0 : Math.min(0, 120 - r.h), q.y)) }));   // always enough left to take hold of
      // What was just moved lies on top.
      if (d.how === 'move' && d.sel.kind === 'photo') next = next.map(p => ({ ...p, photos: [...p.photos.filter(x => x.key !== d.sel.id), ...p.photos.filter(x => x.key === d.sel.id)] }));
      onChange(d.sel.caseId, next); setTemp(null);
    };
    const cancel = () => { drag.current = null; setGuides([]); setDragging(false); setTemp(null); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel);
    return () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); };
  });

  // ----- the selected item -----
  const at = sel ? sideOf(sel.caseId, sel.page) : -1, side = at >= 0 ? sides[at] as Extract<Side, { caseId: string }> : null;
  const list = sel && side ? now(sel.caseId) : [], rect = sel && side ? rectOf(list, sel) : null;
  const box = sel?.kind === 'box' && side ? list[sel.page]?.boxes.find(b => b.id === sel.id) : undefined;
  const commit = (next: FreePage[]) => sel && onChange(sel.caseId, next);
  const setBox = (f: (b: FreeBox) => FreeBox) => sel && commit(list.map((p, i) => i === sel.page ? { ...p, boxes: p.boxes.map(b => b.id === sel.id ? f(b) : b) } : p));
  const takeOff = () => {
    if (!sel) return;
    commit(list.map((p, i) => i !== sel.page ? p : sel.kind === 'photo' ? { ...p, photos: p.photos.filter(x => x.key !== sel.id) } : { ...p, boxes: p.boxes.filter(b => b.id !== sel.id) }));
    pick(null);
  };
  const front = () => sel && commit(list.map((p, i) => i !== sel.page ? p : { ...p, photos: [...p.photos.filter(x => x.key !== sel.id), ...p.photos.filter(x => x.key === sel.id)] }));
  // A new, empty text is written at once.
  useEffect(() => { if (box?.kind === 'note' && !box.text && typing !== box.id) setTyping(box.id); }, [box?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!sel || document.querySelector('.pe, .flip-preview')) return;   // another window is open on top
      const el = e.target as HTMLElement;
      if (e.key === 'Escape') { if (typing) setTyping(null); else pick(null); return; }
      if (el.closest('input, textarea, select') || (el !== document.body && !root.current?.contains(el))) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); takeOff(); return; }
      if (e.key === 'Enter' && !el.closest('.ls-tools')) { e.preventDefault(); if (box) setTyping(box.id); else onEditPhoto(sel.caseId, sel.id); return; }
      const step = e.shiftKey ? 20 : 4, dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      if (dx || dy) { e.preventDefault(); commit(patch(list, sel, r => ({ x: r.x + dx, y: Math.max(0, r.y + dy) }))); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });

  const boxName = (b: FreeBox) => b.kind === 'title' ? 'Case title' : b.kind === 'field' ? FIELD_NAMES[b.field!] : 'Text';
  const height = width * PAGE.h / PAGE.w;
  return (
    <div className={`live${dragging ? ' dragging' : ''}${swapping ? ' swapping' : ''}`} ref={root} style={{ ...bookColours(draft), width: width * sides.length, height } as CSSProperties}>
      {sides.map((s, k) => 'still' in s ? <div key={k} className="bk-page" style={{ width }}>{s.still}</div> : (
        <div key={k} className={`bk-page case${at === k ? ' on' : ''}`} data-side={k} style={{ width }}>
          <div className="book fe-sheet" data-font={draft.design.font} style={bookColours(draft)}><div className="page"><div className="pg photos">
            {now(s.caseId)[s.n]?.photos.map(f => { const p = photoById(s.resolved).get(f.key), on = sel?.kind === 'photo' && sel.id === f.key && sel.caseId === s.caseId, me: Picked = { caseId: s.caseId, page: s.n, kind: 'photo', id: f.key }; return p && (
              <figure key={f.key} data-id={f.key} className={`cell fe-item${on ? ' on' : ''}`} tabIndex={0} role="button" aria-pressed={on} aria-label={`${captionOf(p) || 'Case'} photo`}
                style={{ left: cq(f.x), top: cq(f.y), width: cq(f.w), height: cq(f.h) }}
                onPointerDown={e => down(e, me, 'move')} onFocus={() => { if (!drag.current && !swapping) pick(me); }} onDoubleClick={() => onEditPhoto(s.caseId, f.key)}>
                <Thumb uid={uid} assetId={shownId(draft, p.assetId)} alt="" edit={p.edit} size="view" />
                {draft.design.captions && captionOf(p) && <span className="cap">{captionOf(p)}</span>}
              </figure>); })}
            {now(s.caseId)[s.n]?.boxes.map(b => { const on = sel?.kind === 'box' && sel.id === b.id && sel.caseId === s.caseId, me: Picked = { caseId: s.caseId, page: s.n, kind: 'box', id: b.id }, style = { left: cq(b.x), top: cq(b.y), width: cq(b.w), fontSize: cq(b.size) };
              if (on && typing === b.id) return (
                <div key={b.id} data-id={b.id} className={`${boxClass(b)} fe-type`} style={style} onPointerDown={e => e.stopPropagation()}>
                  {b.kind === 'field' && b.field !== 'summary' && <h3>{b.field === 'duration' ? 'Treatment time' : FIELD_NAMES[b.field!]}</h3>}
                  <textarea autoFocus rows={1} aria-label={boxName(b)} placeholder="Write here" maxLength={b.kind === 'title' ? 120 : FREE.text} value={b.kind === 'note' ? b.text ?? '' : s.resolved.text[b.kind === 'title' ? 'title' : b.field!]}
                    ref={el => { if (el) { el.style.height = '0'; el.style.height = `${el.scrollHeight}px`; } }}
                    onFocus={e => e.target.setSelectionRange(9e6, 9e6)} onBlur={() => setTyping(t => t === b.id ? null : t)}
                    onChange={e => b.kind === 'note' ? setBox(x => ({ ...x, text: e.target.value })) : onText(s.caseId, b.kind === 'title' ? 'title' : b.field!, e.target.value)} />
                </div>);
              return (
                <div key={b.id} data-id={b.id} className={`${boxClass(b)} fe-item${on ? ' on' : ''}`} tabIndex={0} role="button" aria-pressed={on} aria-label={boxName(b)} style={style}
                  onPointerDown={e => down(e, me, 'move')} onFocus={() => { if (!drag.current && !swapping) pick(me); }} onDoubleClick={() => setTyping(b.id)}
                  dangerouslySetInnerHTML={{ __html: boxHtml(b, s.resolved.text, s.caseIndex) || '<p class="fe-hint">Empty text</p>' }} />); })}
            <footer className="pg-foot"><span>{draft.title}</span><span>p. {s.number}</span></footer>
          </div></div></div>
          {sel && at === k && !typing && <Handles key={sel.id} sel={sel} rect={rect} height={() => heightOf(sel)} onDown={down} />}
          {at === k && guides.map((g, n) => <i key={n} className={`fe-guide ${g.axis}`} style={g.axis === 'x' ? { left: `${g.at / PAGE.w * 100}%` } : { top: `${g.at / PAGE.h * 100}%` }} />)}
        </div>
      ))}
      {sel && side && rect && !dragging && (() => {
        const half = sel.kind === 'photo' ? 206 : 190, above = rect.y * scale - 54, below = (rect.y + rect.h) * scale + 12;
        const top = above > -14 ? above : below < height - 44 ? below : height - 56, left = Math.max(half, Math.min(width * sides.length - half, (at * PAGE.w + rect.x + rect.w / 2) * scale));
        return (
          <div className="ls-tools" role="toolbar" aria-label="Selected item" style={{ top, left }} onPointerDown={e => { e.stopPropagation(); if (!(e.target as HTMLElement).closest('select')) e.preventDefault(); }}>
            {swapping ? <><span>Click the photo to change places with</span><button onClick={() => setSwapping(false)}>Cancel</button></>
              : sel.kind === 'photo' ? <>
                <button onClick={() => onEditPhoto(sel.caseId, sel.id)}><Icon name="crop" />Edit photo</button>
                <button onClick={() => onBlurPhoto(sel.caseId, sel.id)} title="Blur an area by hand"><Icon name="privacy" />Blur</button>
                <button onClick={() => setSwapping(true)} title="Change places with another photo"><Icon name="swap" />Swap</button>
                <button onClick={front} title="Bring in front of the others"><Icon name="front" />Front</button>
                <button onClick={takeOff} aria-label="Take off the page" title="Take off the page (Delete)"><Icon name="trash" /></button>
              </> : box && <>
                <button onClick={() => setTyping(box.id)}><Icon name="pencil" />Edit</button>
                <button onClick={() => setBox(b => ({ ...b, size: Math.max(FREE.minSize, Math.round(b.size * .9)) }))} aria-label="Smaller text" title="Smaller text">A−</button>
                <button onClick={() => setBox(b => ({ ...b, size: Math.min(FREE.maxSize, Math.ceil(b.size * 1.1)) }))} aria-label="Larger text" title="Larger text">A+</button>
                <button aria-pressed={!!box.bold} onClick={() => setBox(({ bold, ...b }) => bold ? b : { ...b, bold: true })} aria-label="Bold" title="Bold"><b>B</b></button>
                <button onClick={() => setBox(b => ({ ...b, align: b.align === 'left' ? 'center' : b.align === 'center' ? 'right' : 'left' }))} aria-label={`Aligned ${box.align}: change`} title="Left, centre, right"><Icon name={`align-${box.align}`} /></button>
                {([['ink', 'var(--ink-1)', 'Main text colour'], ['soft', 'var(--ink-s)', 'Softer text colour'], ['accent', 'var(--accent-text, var(--accent))', 'Accent colour']] as const).map(([c, hex, name]) => <button key={c} className="ls-dot" aria-label={name} title={name} aria-pressed={box.color === c} onClick={() => setBox(b => ({ ...b, color: c }))}><i style={{ background: hex }} /></button>)}
                <button onClick={takeOff} aria-label="Take off the page" title="Take off the page (Delete)"><Icon name="trash" /></button>
              </>}
          </div>);
      })()}
    </div>
  );
}

/** The selected item's frame and handles, drawn over the page so photos and text stay clean. */
function Handles({ sel, rect, height, onDown }: { sel: Picked; rect: Rect | null; height: () => number; onDown: (e: RPointer, s: Picked, how: Drag['how']) => void }) {
  // A text's height is known only once it is on the page.
  const [h, setH] = useState(rect?.h ?? 0);
  useEffect(() => { if (sel.kind === 'box') { const n = height(); if (Math.abs(n - h) > .5) setH(n); } });
  if (!rect) return null;
  const pct = (n: number, of: number) => `${n / of * 100}%`;
  return (
    <div className="fe-frame" style={{ left: pct(rect.x, PAGE.w), top: pct(rect.y, PAGE.h), width: pct(rect.w, PAGE.w), height: pct(sel.kind === 'box' ? h : rect.h, PAGE.h) }}>
      {(sel.kind === 'photo' ? ['nw', 'ne', 'sw', 'se'] as const : ['w', 'e'] as const).map(k => <i key={k} className={`fe-h ${k}`} onPointerDown={e => onDown(e, sel, k)} />)}
    </div>
  );
}
