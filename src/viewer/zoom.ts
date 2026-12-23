// Click (or tap) a photo in the book to see it larger. Used by the public viewer and "Preview flipbook".
import './zoom.css';

export function attachZoom(holder: HTMLElement, host: HTMLElement): () => void {
  const zoom = document.createElement('div');
  zoom.className = 'zoom'; zoom.hidden = true;
  zoom.setAttribute('role', 'dialog'); zoom.setAttribute('aria-modal', 'true'); zoom.setAttribute('aria-label', 'Photo');
  zoom.innerHTML = `<img class="z-img" alt=""><button class="close" type="button" aria-label="Close">×</button>`;
  host.append(zoom);
  const big = zoom.querySelector<HTMLImageElement>('.z-img')!;
  const close = () => { zoom.hidden = true; big.removeAttribute('src'); };
  const open = (img: HTMLImageElement) => {
    big.src = img.src; big.alt = img.alt; big.style.filter = img.style.filter;
    zoom.hidden = false;
    zoom.querySelector<HTMLElement>('.close')!.focus();
  };

  // A click that did not move (a drag turns the page instead) opens the photo.
  let down: { x: number; y: number } | null = null;
  const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
  const onClick = (e: MouseEvent) => {
    const img = (e.target as HTMLElement).closest<HTMLImageElement>('img[data-asset][src]:not(.cv-art)');
    if (!img || (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6)) return;
    e.stopPropagation();
    open(img);
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !zoom.hidden) { e.stopImmediatePropagation(); close(); } };
  holder.addEventListener('pointerdown', onDown, true);
  holder.addEventListener('click', onClick, true);
  zoom.addEventListener('click', e => { if (e.target !== big) close(); });
  addEventListener('keydown', onKey, true);
  return () => {
    holder.removeEventListener('pointerdown', onDown, true);
    holder.removeEventListener('click', onClick, true);
    removeEventListener('keydown', onKey, true);
    zoom.remove();
  };
}
