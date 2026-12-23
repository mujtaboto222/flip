// Zoom in and out of the whole book (− 100% +), for the public viewer and "Preview flipbook".
// The book is re-sized (not scaled), so text and photos stay sharp; when it is larger than the window
// the stage scrolls. Keys: + and − (or Ctrl/⌘ + wheel over the book), 0 to reset.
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
    stage.classList.toggle('zoomed', z > 1);
    apply(z);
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
  addEventListener('keydown', onKey);
  stage.addEventListener('wheel', onWheel, { passive: false });
  set(i);
  return () => { removeEventListener('keydown', onKey); stage.removeEventListener('wheel', onWheel); box.remove(); };
}
