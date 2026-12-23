// Free placement: the pages of one case, large, where every photo and text can be dragged and resized. It starts
// from the automatic pages; the first change stores them as this case's own pages (CaseOverride.free).
// Pages are drawn with the viewer's own styles, so what stands here is what the book shows.
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointer } from 'react';
import '../../viewer/book.css';
import { boxClass, boxHtml } from '../../viewer/render';
import { captionOf } from '../../organizer';
import { aspectOf, CASE_TEXT, PAGE, type CaseTextKey } from '../../shared/layout';
import type { ResolvedCase } from '../../shared/overrides';
import type { PortfolioDraft } from '../../shared/portfolio';
import { boxId, FREE, snapMove, unplaced, type FreeBox, type FreePage, type Guide, type Rect } from '../../shared/free';
import { Thumb } from './cases';

const FIELD_NAMES: Record<CaseTextKey, string> = { summary: 'Case overview', diagnosis: 'Diagnosis', treatment: 'Treatment', duration: 'Duration', outcome: 'Outcome' };
const cq = (n: number) => `${n / 10}cqw`;
type Sel = { page: number; kind: 'photo' | 'box'; id: string } | null;
type Drag = { sel: NonNullable<Sel>; how: 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'e' | 'w'; x: number; y: number; from: Rect; scale: number; before: FreePage[]; moved: boolean };

interface Shown { uid: string; page: FreePage; resolved: ResolvedCase; caseIndex: number; draft: PortfolioDraft }
const photoById = (c: ResolvedCase) => new Map(c.stages.flatMap(s => s.photos.map(p => [p.masterAssetId, p] as const)));
const shownId = (d: PortfolioDraft, id: string) => (d.design.blurEyes && d.eyeCopies?.[id] || null)?.assetId ?? id;

/** A page placed by hand, as the book shows it (used small in the builder's preview). */
export function FreePageView({ uid, page, resolved, caseIndex, draft, size }: Shown & { size?: 'thumb' | 'view' }) {
  const by = photoById(resolved);
  return (
    <div className="book fe-sheet" data-font={draft.design.font}><div className="page"><div className="pg photos">
      {page.photos.map(f => { const p = by.get(f.key); return p && (
        <figure key={f.key} className="cell" style={{ left: cq(f.x), top: cq(f.y), width: cq(f.w), height: cq(f.h) }}>
          <Thumb uid={uid} assetId={shownId(draft, p.assetId)} alt={captionOf(p)} edit={p.edit} size={size} />
          {draft.design.captions && captionOf(p) && <span className="cap">{captionOf(p)}</span>}
        </figure>); })}
      {page.boxes.map(b => <div key={b.id} className={boxClass(b)} style={{ left: cq(b.x), top: cq(b.y), width: cq(b.w), fontSize: cq(b.size) }} dangerouslySetInnerHTML={{ __html: boxHtml(b, resolved.text, caseIndex) }} />)}
    </div></div></div>
  );
}

export function FreeEditor({ uid, start, resolved, caseIndex, draft, stored, onChange, onText, onEditPhoto, onAutomatic, onClose }: {
  uid: string; start: FreePage[]; resolved: ResolvedCase; caseIndex: number; draft: PortfolioDraft; stored: boolean;
  onChange: (pages: FreePage[]) => void; onText: (field: CaseTextKey | 'title', value: string) => void; onEditPhoto: (key: string) => void; onAutomatic: () => void; onClose: () => void;
}) {
  const [pages, setPages] = useState(start), [at, setAt] = useState(0), [sel, setSel] = useState<Sel>(null);
  const [past, setPast] = useState<FreePage[][]>([]), [guides, setGuides] = useState<{ page: number; lines: Guide[] } | null>(null), [dragging, setDragging] = useState(false);
  const drag = useRef<Drag | null>(null), root = useRef<HTMLDivElement>(null), live = useRef(pages);
  live.current = pages;
  const by = useMemo(() => photoById(resolved), [resolved]);
  const tray = unplaced(pages, resolved);
  const open = pages.length === 1 ? [0] : [at, at + 1].filter(i => i < pages.length);

  const typing = useRef<string | null>(null);   // typing in one text is one step to undo
  const commit = (next: FreePage[], before = live.current, typed: string | null = null) => { if (!typed || typing.current !== typed) setPast(h => [...h.slice(-49), before]); typing.current = typed; setPages(next); onChange(next); };
  const undo = () => { typing.current = null; const last = past[past.length - 1]; if (!last) return; setPast(h => h.slice(0, -1)); setPages(last); onChange(last); setSel(null); };
  const patch = (list: FreePage[], s: NonNullable<Sel>, f: (r: Rect) => Partial<Rect>): FreePage[] => list.map((p, i) => i !== s.page ? p
    : s.kind === 'photo' ? { ...p, photos: p.photos.map(x => x.key === s.id ? { ...x, ...f(x) } : x) }
    : { ...p, boxes: p.boxes.map(b => { if (b.id !== s.id) return b; const { h: _h, ...r } = f({ ...b, h: 0 }); return { ...b, ...r }; }) });
  const setBox = (f: Partial<FreeBox>) => sel?.kind === 'box' && commit(pages.map((p, i) => i === sel.page ? { ...p, boxes: p.boxes.map(b => b.id === sel.id ? { ...b, ...f } : b) } : p), pages, f.text === undefined ? null : sel.id);

  // ----- dragging and resizing -----
  const pageEl = (i: number) => root.current?.querySelector<HTMLElement>(`[data-page="${i}"]`) ?? null;
  const heightOf = (page: number, id: string) => { const el = pageEl(page), b = el?.querySelector<HTMLElement>(`[data-id="${id}"]`); return el && b ? b.offsetHeight / (el.clientWidth / PAGE.w) : 0; };
  const rectOf = (list: FreePage[], s: NonNullable<Sel>): Rect | null => {
    const p = list[s.page];
    if (s.kind === 'photo') { const f = p?.photos.find(x => x.key === s.id); return f ? { x: f.x, y: f.y, w: f.w, h: f.h } : null; }
    const b = p?.boxes.find(x => x.id === s.id);
    return b ? { x: b.x, y: b.y, w: b.w, h: heightOf(s.page, b.id) } : null;
  };
  const down = (e: RPointer, s: NonNullable<Sel>, how: Drag['how']) => {
    if (e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    const from = rectOf(pages, s), el = pageEl(s.page);
    if (!from || !el) return;
    setSel(s);
    (document.activeElement as HTMLElement | null)?.blur?.();
    root.current?.querySelector<HTMLElement>(`[data-page="${s.page}"] [data-id="${s.id}"]`)?.focus({ preventScroll: true });
    drag.current = { sel: s, how, x: e.clientX, y: e.clientY, from, scale: el.clientWidth / PAGE.w, before: pages, moved: false };
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dx = (e.clientX - d.x) / d.scale, dy = (e.clientY - d.y) / d.scale, f = d.from;
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 3) return;
      if (!d.moved) { d.moved = true; setDragging(true); }
      let next: Partial<Rect>;
      if (d.how === 'move') {
        const p = d.before[d.sel.page]!;
        const others: Rect[] = [...p.photos.filter(x => x.key !== d.sel.id), ...p.boxes.filter(b => b.id !== d.sel.id).map(b => ({ x: b.x, y: b.y, w: b.w, h: heightOf(d.sel.page, b.id) }))];
        const raw = { ...f, x: f.x + dx, y: f.y + dy };
        const s = e.altKey ? { x: raw.x, y: raw.y, guides: [] } : snapMove(raw, others);
        next = { x: s.x, y: s.y };
        setGuides({ page: d.sel.page, lines: s.guides });
      } else if (d.how === 'e' || d.how === 'w') {
        const w = Math.max(FREE.minBox, Math.min(PAGE.w, d.how === 'e' ? f.w + dx : f.w - dx));
        next = { w, x: d.how === 'e' ? f.x : f.x + f.w - w };
      } else {   // photos keep their shape: the opposite corner stays where it is
        const right = d.how === 'ne' || d.how === 'se', low = d.how === 'sw' || d.how === 'se', a = f.w / f.h;
        const grow = Math.max((right ? dx : -dx), (low ? dy : -dy) * a);
        const w = Math.max(FREE.minPhoto * Math.max(1, a), Math.min(PAGE.w, PAGE.h * a, f.w + grow)), h = w / a;
        next = { w, h, x: right ? f.x : f.x + f.w - w, y: low ? f.y : f.y + f.h - h };
      }
      setPages(patch(d.before, d.sel, () => next));
    };
    const up = () => {
      const d = drag.current;
      drag.current = null; setGuides(null); setDragging(false);
      if (!d?.moved) return;
      let next = live.current;
      // Dropped over the facing page: it moves to that page.
      const r = rectOf(next, d.sel), other = r && r.x + r.w / 2 > PAGE.w ? d.sel.page + 1 : r && r.x + r.w / 2 < 0 ? d.sel.page - 1 : null;
      if (r && other !== null && pageEl(other)) {
        const shift = other > d.sel.page ? -PAGE.w : PAGE.w, x = Math.min(PAGE.w - Math.min(r.w, PAGE.w), Math.max(0, r.x + shift));
        const ph = next[d.sel.page]!.photos.find(p => p.key === d.sel.id), bx = next[d.sel.page]!.boxes.find(b => b.id === d.sel.id);
        next = next.map((p, i) => i === d.sel.page ? { photos: p.photos.filter(q => q !== ph), boxes: p.boxes.filter(q => q !== bx) }
          : i === other ? { photos: d.sel.kind === 'photo' && ph ? [...p.photos, { ...ph, x }] : p.photos, boxes: d.sel.kind === 'box' && bx ? [...p.boxes, { ...bx, x }] : p.boxes } : p);
        setSel({ ...d.sel, page: other });
      }
      commit(next, d.before);
    };
    const cancel = () => { const d = drag.current; drag.current = null; setGuides(null); setDragging(false); if (d) setPages(d.before); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel);
    return () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); };
  });

  // ----- one item at a time -----
  const takeOff = () => {
    if (!sel) return;
    commit(pages.map((p, i) => i !== sel.page ? p : sel.kind === 'photo' ? { ...p, photos: p.photos.filter(x => x.key !== sel.id) } : { ...p, boxes: p.boxes.filter(b => b.id !== sel.id) }));
    setSel(null);
  };
  const front = () => sel?.kind === 'photo' && commit(pages.map((p, i) => i !== sel.page ? p : { ...p, photos: [...p.photos.filter(x => x.key !== sel.id), ...p.photos.filter(x => x.key === sel.id)] }));
  const scalePhoto = (k: number) => sel?.kind === 'photo' && commit(patch(pages, sel, r => {
    const w = Math.max(FREE.minPhoto, Math.min(PAGE.w, r.w * k)), h = w * r.h / r.w; return { w, h, x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2 };
  }));
  const target = sel?.page ?? open[0]!;
  const addPhoto = (key: string) => {
    const p = by.get(key)!, a = aspectOf(p), w = a >= 1 ? 420 : 300;
    commit(pages.map((x, i) => i === target ? { ...x, photos: [...x.photos, { key, x: (PAGE.w - w) / 2, y: (PAGE.h - w / a) / 2, w, h: w / a }] } : x));
    setSel({ page: target, kind: 'photo', id: key });
  };
  const addBox = (b: Partial<FreeBox> & Pick<FreeBox, 'kind'>) => {
    const box: FreeBox = { id: boxId(), x: 70, y: 980, w: 400, size: 28, color: 'ink', align: 'left', ...b };
    commit(pages.map((x, i) => i === target ? { ...x, boxes: [...x.boxes, box] } : x));
    setSel({ page: target, kind: 'box', id: box.id });
  };
  const addPage = () => { if (pages.length < FREE.pages) { commit([...pages, { photos: [], boxes: [] }]); setSel(null); setAt(pages.length - pages.length % 2); } };
  const dropPage = (i: number) => { commit(pages.filter((_, k) => k !== i)); setSel(null); setAt(a => Math.max(0, Math.min(a, pages.length - 2 - (pages.length - 2) % 2))); };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('.pe')) return;   // the photo editor is open on top
      const typing = (e.target as HTMLElement).closest('input, textarea, select');
      if (e.key === 'Escape') { e.preventDefault(); if (sel) setSel(null); else onClose(); return; }
      if (typing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
      if (!sel) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); takeOff(); return; }
      const step = e.shiftKey ? 20 : 4, dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      if (dx || dy) { e.preventDefault(); commit(patch(pages, sel, r => ({ x: r.x + dx, y: Math.max(0, r.y + dy) }))); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; root.current?.focus(); return () => { document.body.style.overflow = o; }; }, []);

  const box = sel?.kind === 'box' ? pages[sel.page]?.boxes.find(b => b.id === sel.id) : undefined;
  const photo = sel?.kind === 'photo' ? by.get(sel.id) : undefined;
  const have = new Set(pages.flatMap(p => p.boxes.map(b => b.kind === 'title' ? 'title' : b.field)));
  const missing = CASE_TEXT.filter(k => resolved.text[k]?.trim() && !have.has(k));
  const boxName = (b: FreeBox) => b.kind === 'title' ? 'Case title' : b.kind === 'field' ? FIELD_NAMES[b.field!] : 'Text';

  return (
    <div className="fe" ref={root} role="dialog" aria-modal="true" aria-label="Free placement" tabIndex={-1}>
      <header className="fe-bar">
        <strong>{resolved.text.title || 'Untitled case'}</strong><span className="small muted">Free placement</span>
        <div className="spacer" />
        {pages.length > 2 && <div className="row small"><button className="btn ghost" disabled={at === 0} onClick={() => { setAt(at - 2); setSel(null); }} aria-label="Earlier pages">‹</button><span>Pages {at + 1}{at + 2 <= pages.length ? ` and ${at + 2}` : ''} of {pages.length}</span><button className="btn ghost" disabled={at + 2 >= pages.length} onClick={() => { setAt(at + 2); setSel(null); }} aria-label="Later pages">›</button></div>}
        <button className="btn" disabled={!past.length} onClick={undo}>Undo</button>
        {(stored || past.length > 0) && <button className="btn" onClick={onAutomatic} title="Forget the free placement of this case and let the book arrange it again">Back to automatic</button>}
        <button className="btn primary" onClick={onClose}>Done</button>
      </header>
      <div className="fe-main">
        <div className={`fe-stage${dragging ? ' dragging' : ''}`} style={{ '--accent': draft.design.accent } as React.CSSProperties} onPointerDown={() => setSel(null)}>
          <div className={`fe-spread n${open.length}`}>
            {open.map(i => (
              <div key={i} className={`fe-page${sel?.page === i ? ' on' : ''}`} data-page={i}>
                <div className="book fe-sheet" data-font={draft.design.font}><div className="page"><div className="pg photos">
                  {pages[i]!.photos.map(f => { const p = by.get(f.key), on = sel?.kind === 'photo' && sel.id === f.key; return p && (
                    <figure key={f.key} data-id={f.key} className={`cell fe-item${on ? ' on' : ''}`} tabIndex={0} role="button" aria-pressed={on} aria-label={`${captionOf(p) || 'Case'} photo`}
                      style={{ left: cq(f.x), top: cq(f.y), width: cq(f.w), height: cq(f.h) }}
                      onPointerDown={e => down(e, { page: i, kind: 'photo', id: f.key }, 'move')} onFocus={() => { if (!drag.current) setSel({ page: i, kind: 'photo', id: f.key }); }} onDoubleClick={() => onEditPhoto(f.key)}>
                      <Thumb uid={uid} assetId={shownId(draft, p.assetId)} alt="" edit={p.edit} size="view" />
                      {draft.design.captions && captionOf(p) && <span className="cap">{captionOf(p)}</span>}
                    </figure>); })}
                  {pages[i]!.boxes.map(b => { const on = sel?.kind === 'box' && sel.id === b.id; return (
                    <div key={b.id} data-id={b.id} className={`${boxClass(b)} fe-item${on ? ' on' : ''}`} tabIndex={0} role="button" aria-pressed={on} aria-label={boxName(b)}
                      style={{ left: cq(b.x), top: cq(b.y), width: cq(b.w), fontSize: cq(b.size) }}
                      onPointerDown={e => down(e, { page: i, kind: 'box', id: b.id }, 'move')} onFocus={() => { if (!drag.current) setSel({ page: i, kind: 'box', id: b.id }); }}
                      dangerouslySetInnerHTML={{ __html: boxHtml(b, resolved.text, caseIndex) || '<p class="fe-hint">Empty text</p>' }} />); })}
                </div></div></div>
                {sel?.page === i && <Handles key={sel.id} sel={sel} rect={rectOf(pages, sel)} height={() => heightOf(i, sel.id)} onDown={down} />}
                {guides?.page === i && guides.lines.map((g, k) => <i key={k} className={`fe-guide ${g.axis}`} style={g.axis === 'x' ? { left: `${g.at / PAGE.w * 100}%` } : { top: `${g.at / PAGE.h * 100}%` }} />)}
              </div>
            ))}
          </div>
        </div>
        <aside className="fe-side stack" aria-label="Selected item">
          {box ? <>
            <h2 className="h3">{boxName(box)}</h2>
            {box.kind === 'note' ? <textarea key={box.id} className="input" rows={4} maxLength={FREE.text} aria-label="Text" autoFocus={!box.text} placeholder="Write your text" value={box.text} onChange={e => setBox({ text: e.target.value })} />
              : box.kind === 'title' ? <input className="input" aria-label="Case title" value={resolved.text.title} onChange={e => onText('title', e.target.value)} />
              : <textarea className="input" rows={5} aria-label={boxName(box)} value={resolved.text[box.field!]} onChange={e => onText(box.field!, e.target.value)} />}
            {box.kind !== 'note' && <p className="small faint">Changes here apply to this portfolio only.</p>}
            <div className="row"><span className="small fe-l">Size</span><button className="btn" aria-label="Smaller text" onClick={() => setBox({ size: Math.max(FREE.minSize, Math.round(box.size * .9)) })}>A−</button><button className="btn" aria-label="Larger text" onClick={() => setBox({ size: Math.min(FREE.maxSize, Math.ceil(box.size * 1.1)) })}>A+</button><button className="btn" aria-pressed={!!box.bold} onClick={() => { const { bold, ...rest } = box; commit(pages.map((p, i) => i === sel!.page ? { ...p, boxes: p.boxes.map(b => b.id === box.id ? bold ? rest : { ...rest, bold: true } : b) } : p)); }}><b>Bold</b></button></div>
            <div className="row"><span className="small fe-l">Align</span>{(['left', 'center', 'right'] as const).map(a => <button key={a} className="btn" aria-pressed={box.align === a} onClick={() => setBox({ align: a })}>{a === 'left' ? 'Left' : a === 'center' ? 'Centre' : 'Right'}</button>)}</div>
            <div className="row"><span className="small fe-l">Colour</span>{([['ink', '#1c1b19', 'Black'], ['soft', '#57534e', 'Grey'], ['accent', draft.design.accent, 'Accent']] as const).map(([c, hex, name]) => <button key={c} className={`swatch${box.color === c ? ' on' : ''}`} style={{ background: hex }} aria-label={name} aria-pressed={box.color === c} onClick={() => setBox({ color: c })} />)}</div>
            <div><button className="btn" onClick={takeOff}>Take off the page</button></div>
          </> : photo ? <>
            <h2 className="h3">{captionOf(photo) || 'Photo'}</h2>
            <div className="row"><button className="btn" onClick={() => scalePhoto(1 / 1.1)}>Smaller</button><button className="btn" onClick={() => scalePhoto(1.1)}>Larger</button></div>
            <div className="row"><button className="btn" onClick={() => onEditPhoto(sel!.id)}>Crop and adjust</button><button className="btn" onClick={front}>Bring to front</button></div>
            <div><button className="btn" onClick={takeOff}>Take off the page</button></div>
          </> : <p className="small muted">Drag any photo or text to move it, also onto the facing page. Drag a corner to resize a photo, or a side to make a text wider. Items snap to each other and to the page margins; hold Alt to place them freely.</p>}
          <hr />
          <div className="stack" style={{ '--gap': '8px' } as React.CSSProperties}>
            <button className="btn block" onClick={() => addBox({ kind: 'note', text: '' })}>Add text</button>
            {!have.has('title') && <button className="btn block" onClick={() => addBox({ kind: 'title', y: 30, w: 620, size: 36 })}>Add the case title</button>}
            {missing.map(k => <button key={k} className="btn block" onClick={() => addBox({ kind: 'field', field: k, size: k === 'summary' ? 30 : 23, color: k === 'summary' ? 'ink' : 'soft' })}>Add {FIELD_NAMES[k].toLowerCase()}</button>)}
          </div>
          {tray.length > 0 && <div><p className="small"><strong>Not on a page ({tray.length})</strong></p><p className="small faint">Click a photo to put it on the page.</p>
            <div className="mini-grid" style={{ marginTop: 8 }}>{tray.map(p => <button key={p.masterAssetId} className="mini" onClick={() => addPhoto(p.masterAssetId)} aria-label={`Place ${captionOf(p) || 'photo'}`}><Thumb uid={uid} assetId={shownId(draft, p.assetId)} alt="" edit={p.edit} /></button>)}</div></div>}
          <div className="row" style={{ flexWrap: 'wrap' }}><button className="btn ghost" onClick={addPage}>Add a page</button>{pages.length > 1 && <button className="btn ghost" onClick={() => dropPage(target)}>Remove page {target + 1}</button>}</div>
        </aside>
      </div>
    </div>
  );
}

/** The selected item's frame and handles, drawn over the page so photos and text stay clean. */
function Handles({ sel, rect, height, onDown }: { sel: NonNullable<Sel>; rect: Rect | null; height: () => number; onDown: (e: RPointer, s: NonNullable<Sel>, how: Drag['how']) => void }) {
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
