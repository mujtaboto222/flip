// Zoom in and out of the whole book (− 100% +), for the public viewer and "Preview flipbook".
// The book is re-sized (not scaled), so text and photos stay sharp; when it is larger than the window
// the reader drags it around inside the stage (no scroll bars; touch pans by itself). Keys: + and − (or Ctrl/⌘ + wheel over the book), 0 to reset.
const STEPS = [0.6, 0.75, 0.9, 1, 1.25, 1.5, 1.75, 2, 2.5] as const;

export function bookZoom(nav: HTMLElement, stage: HTMLElement, apply: (z: number) => void): () => void {
  let i = STEPS.indexOf(1);
  const box = document.createElement('span');
  box.className = 'bz';
  box.innerHTML = `<button type="button" class="bz-out" aria-label="Zoom out">−</button><button type="button" class="bz-pct" aria-label="100%, reset zoom" title="Reset zoom">100%</button><button type="button" class="bz-in" aria-label="Zoom in">+</button>`;
  nav.append(box);
  const pct = box.querySelector<HTMLButtonElement>('.bz-pct')!, out = box.querySelector<HTMLButtonElement>('.bz-out')!, inn = box.querySelector<HTMLButtonElement>('.bz-in')!;
  const set = (k: number) => {
    i = Math.max(0, Math.min(STEPS.length - 1, k));
    const z = STEPS[i]!;
    pct.textContent = `${Math.round(z * 100)}%`;
    pct.setAttribute('aria-label', `${pct.textContent}, reset zoom`);
    out.disabled = i === 0; inn.disabled = i === STEPS.length - 1;
    // Keep looking at the same spot while the book grows or shrinks around it.
    const { scrollLeft: l, scrollTop: t, clientWidth: w, clientHeight: h, scrollWidth: sw, scrollHeight: sh } = stage;
    const cx = (l + w / 2) / sw, cy = (t + h / 2) / sh;
    stage.classList.toggle('zoomed', z > 1);
    apply(z);
    stage.scrollTo(cx * stage.scrollWidth - w / 2, cy * stage.scrollHeight - h / 2);
  };
  out.addEventListener('click', () => set(i - 1));
  inn.addEventListener('click', () => set(i + 1));
  pct.addEventListener('click', () => set(STEPS.indexOf(1)));
  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.closest('input, textarea, select')) return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); set(i + 1); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); set(i - 1); }
    else if (e.key === '0') set(STEPS.indexOf(1));
  };
  const onWheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); set(i + (e.deltaY < 0 ? 1 : -1)); };
  // Drag to move around a zoomed book. The book itself leaves drags alone meanwhile (curl.ts).
  let from: { id: number; x: number; y: number; left: number; top: number } | null = null, panned = false;
  const onDown = (e: PointerEvent) => {
    panned = false;
    if (e.pointerType === 'touch' || e.button !== 0 || !stage.classList.contains('zoomed')) return;
    from = { id: e.pointerId, x: e.clientX, y: e.clientY, left: stage.scrollLeft, top: stage.scrollTop };
  };
  const onMove = (e: PointerEvent) => {
    if (!from || e.pointerId !== from.id) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    if (!panned) {
      if (Math.hypot(dx, dy) < 5) return;
      panned = true;
      stage.setPointerCapture(e.pointerId);
      stage.classList.add('panning');
    }
    stage.scrollTo(from.left - dx, from.top - dy);
  };
  const onUp = () => { from = null; stage.classList.remove('panning'); };
  // The click that ends a drag must not open a photo or a link.
  const onClick = (e: MouseEvent) => { if (panned) { panned = false; e.preventDefault(); e.stopPropagation(); } };
  const noDrag = (e: Event) => { if (stage.classList.contains('zoomed')) e.preventDefault(); };
  stage.addEventListener('pointerdown', onDown, true);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onUp);
  stage.addEventListener('click', onClick, true);
  stage.addEventListener('dragstart', noDrag);
  addEventListener('keydown', onKey);
  stage.addEventListener('wheel', onWheel, { passive: false });
  set(i);
  return () => { removeEventListener('keydown', onKey); stage.removeEventListener('wheel', onWheel); box.remove(); };   // the drag listeners go with the stage
}
