// The reader around a book: title bar, page count, turning buttons, zoom, full screen. Used by the shared
// viewer (/p/*) and the site's demo book.
import type { Manifest } from '../shared/publish';
import { showBook, type PhotoSource } from './book';
import { attachZoom } from './zoom';
import { bookZoom } from './book-zoom';

export function renderReader(root: HTMLElement, m: Manifest, photos: PhotoSource, watermark: string | null,
  o: { embedded?: boolean; fullHref?: string; badgeHref?: string; onPages?: (pages: number[], nearEnd: boolean) => void } = {}) {
  const embedded = !!o.embedded;
  root.className = 'reader';
  root.innerHTML = `
    <header class="bar"><span class="t"></span><span class="spacer"></span>
      ${watermark ? `<a class="badge" href="/" target="_blank" rel="noopener noreferrer"></a>` : ''}
      ${m.cases.length > 1 ? '<button class="toc-btn" type="button">Contents</button>' : ''}
      ${embedded ? '<a class="full" target="_blank" rel="noopener noreferrer">Open</a>' : ''}
      <button class="fs" type="button" aria-label="Full screen">Full screen</button></header>
    <div class="stage"><div class="book-wrap"><div class="book"></div></div></div>
    <nav class="nav"><button class="prev" type="button" aria-label="Previous page">‹</button><span class="count" aria-live="polite"></span><button class="next" type="button" aria-label="Next page">›</button></nav>`;
  root.querySelector('.t')!.textContent = m.title;
  if (watermark) root.querySelector('.badge')!.textContent = watermark;
  const full = root.querySelector<HTMLAnchorElement>('.full');
  if (full) full.href = o.fullHref ?? location.pathname;
  if (o.badgeHref) root.querySelector<HTMLAnchorElement>('.badge')?.setAttribute('href', o.badgeHref);

  const stage = root.querySelector<HTMLElement>('.stage')!, wrap = root.querySelector<HTMLElement>('.book-wrap')!, holder = root.querySelector<HTMLElement>('.book')!;
  // Size the book to the window: two 3:4 pages side by side when there is room, one page on phones.
  let zoom = 1;
  const fit = () => {
    // Room is kept around the book for its cover board and page-block edges (book.ts, volume).
    const phone = root.clientWidth < 616;
    const availH = stage.clientHeight - (phone ? 24 : 40), availW = root.clientWidth - (phone ? 24 : 64);
    const spreadW = Math.min(availW, Math.floor(availH * 0.75) * 2);
    // The library sizes the book from its parent's width (size: 'stretch'), so set the parent.
    wrap.style.width = `${Math.round((phone ? Math.min(availW, Math.floor(availH * 0.75)) : spreadW) * zoom)}px`;
  };
  fit();
  const b = showBook(holder, m, photos, watermark);
  addEventListener('resize', () => { fit(); b.book.update(); });
  bookZoom(root.querySelector<HTMLElement>('.nav')!, stage, z => { zoom = z; fit(); b.book.update(); });

  const count = root.querySelector('.count')!;
  b.onTurn(i => {
    const portrait = b.book.getOrientation() === 'portrait';
    // Same numbers as the page footers: the cover is unnumbered, inside pages count from 1.
    const last = b.count - 1;
    o.onPages?.(portrait || i === 0 || i >= last ? [i] : [i, i + 1], i + (portrait ? 1 : 2) >= last);
    count.textContent = i === 0 ? `Cover · ${last} pages` : i >= last ? 'Back cover' : portrait || i + 1 >= last ? `${i} / ${last - 1}` : `${i}–${i + 1} / ${last - 1}`;
  });
  root.querySelector('.prev')!.addEventListener('click', () => b.prev());
  root.querySelector('.next')!.addEventListener('click', () => b.next());
  root.querySelector('.toc-btn')?.addEventListener('click', () => b.goTo(1));
  const fsBtn = root.querySelector<HTMLButtonElement>('.fs')!;
  if (!document.fullscreenEnabled) fsBtn.hidden = true;
  fsBtn.addEventListener('click', () => document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen());

  attachZoom(holder, root);
  return b;
}

