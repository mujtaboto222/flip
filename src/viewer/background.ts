// What surrounds the open book: the dentist's colour or photo (blurred if they like). Used by the shared viewer
// and "Preview flipbook". The bars switch to light ink over a dark colour, and get a soft plate over a photo.
import type { Backdrop } from '../shared/portfolio';
import './background.css';

const dark = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! < 0.18;
};

/** Paints the backdrop behind `root`'s content. `photo` resolves to the background photo, or null. Returns a remover. */
export function applyBackdrop(root: HTMLElement, bg: Backdrop | undefined, photo: (assetId: string) => Promise<Blob | null>): () => void {
  if (!bg) return () => undefined;
  root.classList.add('has-bg');
  root.style.setProperty('--bg-color', bg.color);
  root.classList.toggle('bg-dark', dark(bg.color));
  const layer = document.createElement('div');
  layer.className = 'backdrop'; layer.setAttribute('aria-hidden', 'true');
  root.prepend(layer);
  let url = '', gone = false;
  if (bg.image) void photo(bg.image.assetId).then(blob => {
    if (!blob || gone) return;
    url = URL.createObjectURL(blob);
    const img = document.createElement('img');
    img.alt = ''; img.src = url;
    img.style.filter = bg.blur ? `blur(${bg.blur}px)` : '';
    layer.append(img);
    root.classList.add('has-photo');
  }).catch(() => undefined);
  return () => { gone = true; if (url) URL.revokeObjectURL(url); layer.remove(); root.classList.remove('has-bg', 'bg-dark', 'has-photo'); };
}
