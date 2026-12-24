// Basic photo editor: turn, mirror, crop, light, contrast and colour. Nothing is re-uploaded: the edit is
// saved with the case (encrypted) and applied wherever the photo is shown, so changes are instant.
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { imageBlob } from '../lib/cases';
import { cleanEdit, editFilter, NO_EDIT, renderGeometry, type EditCrop, type PhotoEdit } from '../../shared/edit';
import { toSource, toView, type Mask, type Masked } from '../../shared/privacy';

type Handle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'new';
const FULL: EditCrop = { x: 0, y: 0, w: 1, h: 1 };
const MIN = 0.05;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// A crop drawn on the turned photo, carried along when the photo is turned again.
export const turnCrop = (c: EditCrop, cw: boolean): EditCrop => cw ? { x: 1 - (c.y + c.h), y: c.x, w: c.h, h: c.w } : { x: c.y, y: 1 - (c.x + c.w), w: c.h, h: c.w };

type Tool = 'crop' | Mask['kind'];

/**
 * covers: offer privacy covers (case editor only). The editor then opens the uncovered photo (masked.from)
 * and onSave gets the covers too; a book shows only the covered copy, so covers cannot be undone by a viewer.
 * blur: only blurring by hand (a book's Privacy). The window stays open until the blurred copy is saved.
 */
export function PhotoEditor({ uid, assetId, edit, masked, covers, blur, onReset, onSave, onClose }: {
  uid: string; assetId: string; edit?: PhotoEdit; masked?: Masked; covers?: boolean; blur?: boolean; onReset?: (() => void) | undefined;
  onSave: (e: PhotoEdit | undefined, masks: Mask[]) => void | Promise<void>; onClose: () => void;
}) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(false);
  const save = async () => { setBusy(true); setError(false); try { await onSave(cleanEdit(e), masks); } catch { setError(true); } finally { setBusy(false); } };
  const sourceId = covers || blur ? masked?.from ?? assetId : assetId;
  const [masks, setMasks] = useState<Mask[]>(() => covers || blur ? masked?.masks ?? [] : []);
  const [tool, setTool] = useState<Tool>(blur ? 'pixel' : 'crop');
  const [size, setSize] = useState<{ W: number; H: number } | null>(null);
  const [draft, setDraft] = useState<EditCrop | null>(null);
  const [e, setE] = useState<PhotoEdit>(() => ({ ...NO_EDIT, ...edit }));
  const [src, setSrc] = useState<string | null>(null), [failed, setFailed] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null), [straightening, setStraightening] = useState(false);
  const crop = e.crop ?? FULL;
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ h: Handle; x0: number; y0: number; c0: EditCrop } | null>(null);
  const cover = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    imageBlob(uid, sourceId, 'view').then(async b => {
      const bmp = await createImageBitmap(b); setSize({ W: bmp.width, H: bmp.height }); bmp.close(); setBlob(b);
    }).catch(() => setFailed(true));
  }, [uid, sourceId]);
  // The photo turned and mirrored (not cropped: the crop is drawn over it).
  useEffect(() => {
    if (!blob) return;
    let live = true, url = '';
    renderGeometry(blob, { ...NO_EDIT, turn: e.turn, flip: e.flip, angle: e.angle }).then(b => { url = URL.createObjectURL(b); if (live) setSrc(url); else URL.revokeObjectURL(url); }, () => live && setFailed(true));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [blob, e.turn, e.flip, e.angle]);
  useEffect(() => {
    const k = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.stopPropagation(); onClose(); } };
    addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true);
  }, [onClose]);

  const set = (p: Partial<PhotoEdit>) => setE(x => ({ ...x, ...p }));
  const turn = (cw: boolean) => setE(x => ({ ...x, turn: (((x.turn + (cw ? 90 : 270)) % 360) as PhotoEdit['turn']), ...(x.crop ? { crop: turnCrop(x.crop, cw) } : {}) }));
  const mirror = () => setE(x => { const { crop: _c, ...rest } = x; return { ...rest, flip: !x.flip }; });   // the crop starts again

  const at = (ev: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { x: clamp((ev.clientX - r.left) / r.width, 0, 1), y: clamp((ev.clientY - r.top) / r.height, 0, 1) };
  };
  const down = (h: Handle) => (ev: RPointerEvent) => {
    ev.preventDefault(); ev.stopPropagation();
    box.current!.setPointerCapture(ev.pointerId);
    const p = at(ev);
    if (tool !== 'crop' && h === 'new') { cover.current = p; setDraft({ x: p.x, y: p.y, w: 0, h: 0 }); return; }
    drag.current = { h, x0: p.x, y0: p.y, c0: h === 'new' ? { x: p.x, y: p.y, w: 0, h: 0 } : crop };
  };
  const move = (ev: RPointerEvent) => {
    const o = cover.current;
    if (o) { const p = at(ev); setDraft({ x: Math.min(o.x, p.x), y: Math.min(o.y, p.y), w: Math.abs(p.x - o.x), h: Math.abs(p.y - o.y) }); return; }
    const d = drag.current;
    if (!d) return;
    const p = at(ev), dx = p.x - d.x0, dy = p.y - d.y0, c = d.c0;
    let n: EditCrop;
    if (d.h === 'move') n = { ...c, x: clamp(c.x + dx, 0, 1 - c.w), y: clamp(c.y + dy, 0, 1 - c.h) };
    else if (d.h === 'new') n = { x: Math.min(d.x0, p.x), y: Math.min(d.y0, p.y), w: Math.abs(dx), h: Math.abs(dy) };
    else {
      let l = c.x, t = c.y, r = c.x + c.w, b = c.y + c.h;
      if (d.h.includes('w')) l = clamp(l + dx, 0, r - MIN); else r = clamp(r + dx, l + MIN, 1);
      if (d.h.includes('n')) t = clamp(t + dy, 0, b - MIN); else b = clamp(b + dy, t + MIN, 1);
      n = { x: l, y: t, w: r - l, h: b - t };
    }
    set({ crop: n });
  };
  const up = () => {
    if (cover.current) {
      cover.current = null;
      if (draft && size && draft.w > 0.01 && draft.h > 0.01 && tool !== 'crop') setMasks(m => [...m, { ...toSource(draft, size.W, size.H, e), kind: tool }].slice(0, 40));
      setDraft(null); return;
    }
    const d = drag.current; drag.current = null;
    if (d?.h === 'new' && e.crop && (e.crop.w < MIN || e.crop.h < MIN)) set({ crop: d.c0.w ? d.c0 : undefined });
  };

  const pct = (n: number) => `${n * 100}%`;
  const slider = (k: 'light' | 'contrast' | 'color', label: string) => (
    <label className="pe-slider"><span>{label}<em>{e[k] > 0 ? '+' : ''}{e[k]}</em></span>
      <input type="range" min={-50} max={50} value={e[k]} onChange={ev => set({ [k]: Number(ev.target.value) })} onDoubleClick={() => set({ [k]: 0 })} /></label>
  );
  return (
    <div className="pe" role="dialog" aria-modal="true" aria-label={blur ? 'Blur by hand' : 'Edit photo'} onPointerDown={ev => { if (ev.target === ev.currentTarget && !blur) onClose(); }}>
      <div className="pe-panel">
        <div className="pe-stage">
          {failed ? <p className="error-text">This photo could not be opened.</p> : !src ? <p className="muted">Opening photo…</p> : (
            <div className={`pe-box${tool !== 'crop' ? ' covering' : ''}`} ref={box} onPointerDown={down('new')} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
              <img src={src} alt="Photo being edited" draggable={false} style={{ filter: editFilter(e) || undefined }} />
              {size && masks.map((m, i) => { const v = toView(m, size.W, size.H, e); return (
                <div key={i} className={`pe-mask ${m.kind}`} style={{ left: pct(v.x), top: pct(v.y), width: pct(v.w), height: pct(v.h) }}>
                  <button type="button" className="pe-mask-x" title="Remove this cover" aria-label="Remove this cover" onPointerDown={ev => ev.stopPropagation()} onClick={() => setMasks(ms => ms.filter((_, k) => k !== i))}>×</button>
                </div>); })}
              {draft && <div className={`pe-mask ${tool} draft`} style={{ left: pct(draft.x), top: pct(draft.y), width: pct(draft.w), height: pct(draft.h) }} />}
              <div className={`pe-crop${straightening ? ' grid' : ''}${tool !== 'crop' ? ' off' : ''}${blur && !e.crop ? ' whole' : ''}`} style={{ left: pct(crop.x), top: pct(crop.y), width: pct(crop.w), height: pct(crop.h) }} onPointerDown={down(e.crop ? 'move' : 'new')}>
                {(['nw', 'ne', 'sw', 'se'] as const).map(h => <span key={h} className={`pe-h ${h}`} onPointerDown={down(h)} />)}
              </div>
            </div>
          )}
        </div>
        {blur ? <div className="pe-tools">
          <h2 className="h3">Blur by hand</h2>
          <p className="small muted">Drag over the eyes, a face, a name or anything else to hide. Add as many areas as you need; the × on an area removes it.</p>
          <p className="small muted">Only this book changes. Your own photo stays as it is, and readers only ever get the blurred copy.</p>
          {!masks.length && src && <p className="small">Nothing is blurred in this photo.</p>}
          {error && <p className="notice error small" role="alert">The blurred copy could not be saved. Check your connection and try again.</p>}
          <div className="row pe-row">
            {masks.length > 0 && <button className="btn ghost" disabled={busy} onClick={() => setMasks([])}>Remove all</button>}
            {onReset && <button className="btn ghost" disabled={busy} onClick={onReset}>Back to automatic</button>}
            <div className="spacer" />
            <button className="btn ghost" disabled={busy} onClick={onClose}>Cancel</button>
            <button className="btn primary" disabled={busy || !src} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button>
          </div>
        </div> : <div className="pe-tools">
          <div className="row pe-row">
            <button className="btn" onClick={() => turn(false)} title="Turn left">⟲ Turn left</button>
            <button className="btn" onClick={() => turn(true)} title="Turn right">⟳ Turn right</button>
            <button className="btn" onClick={mirror} aria-pressed={e.flip} title="Mirror (for photos taken in a mirror)">⇋ Mirror</button>
            <button className="btn" disabled={!e.crop} onClick={() => set({ crop: undefined })}>Clear crop</button>
          </div>
          {covers && <div className="row pe-row" role="group" aria-label="Drag on the photo to">
            <span className="small">Drag to:</span>
            <button className="btn" aria-pressed={tool === 'crop'} onClick={() => setTool('crop')}>Crop</button>
            <button className="btn" aria-pressed={tool === 'pixel'} onClick={() => setTool('pixel')} title="Cover eyes, faces or names with coarse pixels">▦ Pixelate area</button>
            <button className="btn" aria-pressed={tool === 'bar'} onClick={() => setTool('bar')} title="Cover with a solid black bar">▬ Black bar</button>
            {masks.length > 0 && <button className="btn ghost" onClick={() => setMasks([])}>Remove covers</button>}
          </div>}
          <p className="small faint">{tool === 'crop' ? 'Drag on the photo to crop; drag the box or its corners to adjust.'
            : 'Drag over eyes, faces or names to cover them. Books and PDFs only ever get the covered copy.'}</p>
          <label className="pe-slider"><span>Straighten<em>{(e.angle ?? 0) > 0 ? '+' : ''}{(e.angle ?? 0).toFixed(1)}°</em></span>
            <input type="range" min={-20} max={20} step={0.5} value={e.angle ?? 0} onChange={ev => set({ angle: Number(ev.target.value) })}
              onPointerDown={() => setStraightening(true)} onPointerUp={() => setStraightening(false)} onDoubleClick={() => set({ angle: 0 })} /></label>
          {slider('light', 'Light')}
          {slider('contrast', 'Contrast')}
          {slider('color', 'Colour')}
          <p className="small faint">Advertising rules in many countries forbid retouching a result. Use these only to correct a poor photograph, never to make a result look better.</p>
          <div className="row pe-row">
            <button className="btn ghost" onClick={() => { setE({ ...NO_EDIT }); setMasks([]); }}>Reset all</button>
            <div className="spacer" />
            <button className="btn ghost" onClick={onClose}>Cancel</button>
            <button className="btn primary" onClick={() => onSave(cleanEdit(e), masks)}>Save</button>
          </div>
        </div>}
      </div>
    </div>
  );
}
