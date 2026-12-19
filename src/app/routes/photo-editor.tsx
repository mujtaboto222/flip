// Basic photo editor: turn, mirror, crop, light, contrast and colour. Nothing is re-uploaded: the edit is
// saved with the case (encrypted) and applied wherever the photo is shown, so changes are instant.
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { imageBlob } from '../lib/cases';
import { cleanEdit, editFilter, NO_EDIT, renderGeometry, type EditCrop, type PhotoEdit } from '../../shared/edit';

type Handle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'new';
const FULL: EditCrop = { x: 0, y: 0, w: 1, h: 1 };
const MIN = 0.05;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// A crop drawn on the turned photo, carried along when the photo is turned again.
export const turnCrop = (c: EditCrop, cw: boolean): EditCrop => cw ? { x: 1 - (c.y + c.h), y: c.x, w: c.h, h: c.w } : { x: c.y, y: 1 - (c.x + c.w), w: c.h, h: c.w };

export function PhotoEditor({ uid, assetId, edit, onSave, onClose }: { uid: string; assetId: string; edit?: PhotoEdit; onSave: (e: PhotoEdit | undefined) => void; onClose: () => void }) {
  const [e, setE] = useState<PhotoEdit>(() => ({ ...NO_EDIT, ...edit }));
  const [src, setSrc] = useState<string | null>(null), [failed, setFailed] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null), [straightening, setStraightening] = useState(false);
  const crop = e.crop ?? FULL;
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ h: Handle; x0: number; y0: number; c0: EditCrop } | null>(null);

  useEffect(() => { imageBlob(uid, assetId, 'view').then(setBlob, () => setFailed(true)); }, [uid, assetId]);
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
    drag.current = { h, x0: p.x, y0: p.y, c0: h === 'new' ? { x: p.x, y: p.y, w: 0, h: 0 } : crop };
  };
  const move = (ev: RPointerEvent) => {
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
    const d = drag.current; drag.current = null;
    if (d?.h === 'new' && e.crop && (e.crop.w < MIN || e.crop.h < MIN)) set({ crop: d.c0.w ? d.c0 : undefined });
  };

  const pct = (n: number) => `${n * 100}%`;
  const slider = (k: 'light' | 'contrast' | 'color', label: string) => (
    <label className="pe-slider"><span>{label}<em>{e[k] > 0 ? '+' : ''}{e[k]}</em></span>
      <input type="range" min={-50} max={50} value={e[k]} onChange={ev => set({ [k]: Number(ev.target.value) })} onDoubleClick={() => set({ [k]: 0 })} /></label>
  );
  return (
    <div className="pe" role="dialog" aria-modal="true" aria-label="Edit photo" onPointerDown={ev => { if (ev.target === ev.currentTarget) onClose(); }}>
      <div className="pe-panel">
        <div className="pe-stage">
          {failed ? <p className="error-text">This photo could not be opened.</p> : !src ? <p className="muted">Opening photo…</p> : (
            <div className="pe-box" ref={box} onPointerDown={down('new')} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
              <img src={src} alt="Photo being edited" draggable={false} style={{ filter: editFilter(e) || undefined }} />
              <div className={`pe-crop${straightening ? ' grid' : ''}`} style={{ left: pct(crop.x), top: pct(crop.y), width: pct(crop.w), height: pct(crop.h) }} onPointerDown={down(e.crop ? 'move' : 'new')}>
                {(['nw', 'ne', 'sw', 'se'] as const).map(h => <span key={h} className={`pe-h ${h}`} onPointerDown={down(h)} />)}
              </div>
            </div>
          )}
        </div>
        <div className="pe-tools">
          <div className="row pe-row">
            <button className="btn" onClick={() => turn(false)} title="Turn left">⟲ Turn left</button>
            <button className="btn" onClick={() => turn(true)} title="Turn right">⟳ Turn right</button>
            <button className="btn" onClick={mirror} aria-pressed={e.flip} title="Mirror (for photos taken in a mirror)">⇋ Mirror</button>
            <button className="btn" disabled={!e.crop} onClick={() => set({ crop: undefined })}>Clear crop</button>
          </div>
          <p className="small faint">Drag on the photo to crop; drag the box or its corners to adjust.</p>
          <label className="pe-slider"><span>Straighten<em>{(e.angle ?? 0) > 0 ? '+' : ''}{(e.angle ?? 0).toFixed(1)}°</em></span>
            <input type="range" min={-20} max={20} step={0.5} value={e.angle ?? 0} onChange={ev => set({ angle: Number(ev.target.value) })}
              onPointerDown={() => setStraightening(true)} onPointerUp={() => setStraightening(false)} onDoubleClick={() => set({ angle: 0 })} /></label>
          {slider('light', 'Light')}
          {slider('contrast', 'Contrast')}
          {slider('color', 'Colour')}
          <div className="row pe-row">
            <button className="btn ghost" onClick={() => setE({ ...NO_EDIT })}>Reset all</button>
            <div className="spacer" />
            <button className="btn ghost" onClick={onClose}>Cancel</button>
            <button className="btn primary" onClick={() => onSave(cleanEdit(e))}>Save</button>
          </div>
        </div>
      </div>
    </div>
  );
}
