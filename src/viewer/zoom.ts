// Click (or tap) a photo in the book to see it full size. On a Before/After pair, the matching photo of
// the other side is shown too, with a slider to compare them. The overlay sits above the book, so dragging
// the slider never turns a page. Used by the public viewer and the owner's "Preview flipbook".
import './zoom.css';

export function attachZoom(holder: HTMLElement, host: HTMLElement): () => void {
  const zoom = document.createElement('div');
  zoom.className = 'zoom'; zoom.hidden = true;
  zoom.setAttribute('role', 'dialog'); zoom.setAttribute('aria-modal', 'true'); zoom.setAttribute('aria-label', 'Photo');
  zoom.innerHTML = `
    <div class="cmp"><img class="z-before" alt=""><img class="z-after" alt="After"><span class="lbl l">Before</span><span class="lbl r">After</span></div>
    <input class="range" type="range" min="0" max="100" value="50" aria-label="Compare before and after">
    <button class="close" type="button" aria-label="Close">×</button>`;
  host.append(zoom);
  const range = zoom.querySelector<HTMLInputElement>('.range')!, cmp = zoom.querySelector<HTMLElement>('.cmp')!;
  const setCut = (v: number) => { range.value = String(v); cmp.style.setProperty('--cut', `${v}%`); };
  const close = () => { zoom.hidden = true; zoom.querySelectorAll('img').forEach(i => i.removeAttribute('src')); };

  const open = (img: HTMLImageElement) => {
    const pg = img.closest<HTMLElement>('.pg')!, side = pg.dataset.pair, slot = img.closest<HTMLElement>('.cell')!.dataset.slot;
    let other: HTMLImageElement | null = null;
    if (side) {
      const pages = [...holder.querySelectorAll<HTMLElement>('.pg')];
      const i = pages.indexOf(pg), mate = pages[side === 'before' ? i + 1 : i - 1];
      if (mate?.dataset.pair === (side === 'before' ? 'after' : 'before')) other = mate.querySelector<HTMLImageElement>(`.cell[data-slot="${slot}"] img[src]`);
    }
    const [before, after] = side === 'after' && other ? [other, img] : [img, other];
    const b = zoom.querySelector<HTMLImageElement>('.z-before')!;
    b.src = before.src; b.alt = before.alt; b.style.filter = before.style.filter;
    cmp.classList.toggle('single', !after);
    if (after) { const a = zoom.querySelector<HTMLImageElement>('.z-after')!; a.src = after.src; a.style.filter = after.style.filter; setCut(50); }
    zoom.hidden = false;
    zoom.querySelector<HTMLElement>(after ? '.range' : '.close')!.focus();
  };

  // A click that did not move (a drag turns the page instead) opens the photo.
  let down: { x: number; y: number } | null = null;
  const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
  const onClick = (e: MouseEvent) => {
    const img = (e.target as HTMLElement).closest<HTMLImageElement>('img[data-asset][src]');
    if (!img || (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6)) return;
    e.stopPropagation();
    open(img);
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !zoom.hidden) { e.stopImmediatePropagation(); close(); } };
  holder.addEventListener('pointerdown', onDown, true);
  holder.addEventListener('click', onClick, true);
  range.addEventListener('input', () => setCut(Number(range.value)));
  zoom.querySelector('.close')!.addEventListener('click', close);
  zoom.addEventListener('click', e => { if (e.target === zoom) close(); });
  addEventListener('keydown', onKey, true);
  return () => {
    holder.removeEventListener('pointerdown', onDown, true);
    holder.removeEventListener('click', onClick, true);
    removeEventListener('keydown', onKey, true);
    zoom.remove();
  };
}
