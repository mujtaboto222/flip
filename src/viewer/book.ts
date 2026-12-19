// The page-turning book (StPageFlip, set up the way OrthoBoard's shared viewer does: stretch size,
// portrait on narrow screens, click-flipping off, 220 ms turns when the reader prefers reduced motion).
// Photos are decrypted only for pages near the open one, never while a page is turning, and their
// blob: URLs are revoked once the reader moves away.
import { PageFlip } from 'page-flip/dist/js/page-flip.module.js';
import { PAGE } from '../shared/layout';
import type { Manifest } from '../shared/publish';
import { caseStarts, pageHtml } from './render';

export interface PhotoSource { load(assetIds: string[]): Promise<Map<string, Blob>> }

const AHEAD = 3, BEHIND = 2, KEEP = 8;

export function showBook(holder: HTMLElement, m: Manifest, photos: PhotoSource, watermark: string | null) {
  const starts = caseStarts(m.pages);
  const els = m.pages.map((p, i) => {
    const { html, hard } = pageHtml(p, i, { m, caseStarts: starts, watermark });
    const el = document.createElement('div');
    el.className = 'page';
    if (hard) el.dataset.density = 'hard';
    el.innerHTML = html;
    return el;
  });
  holder.style.setProperty('--accent', m.design.accent);

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const w = 500, h = Math.round(w * PAGE.h / PAGE.w);
  const book = new PageFlip(holder, {
    width: w, height: h, size: 'stretch', minWidth: 240, maxWidth: 900, minHeight: Math.round(240 * PAGE.h / PAGE.w), maxHeight: Math.round(900 * PAGE.h / PAGE.w),
    showCover: true, usePortrait: true, maxShadowOpacity: 0.45, mobileScrollSupport: false,
    flippingTime: reduced ? 220 : 900, disableFlipByClick: true, showPageCorners: !reduced,
  });
  book.loadFromHTML(els);

  // ----- volume: a hard cover board behind the pages and a block of page edges on each side, as thick as
  // the pages still to read (right) and already read (left), so the book looks like a real, bound book.
  const vol = document.createElement('div');
  vol.className = 'volume';
  vol.setAttribute('aria-hidden', 'true');
  vol.innerHTML = '<div class="board"></div><div class="stack l"></div><div class="stack r"></div>';
  holder.before(vol);
  const volume = () => {
    const n = els.length, c = book.getCurrentPageIndex(), land = book.getOrientation() === 'landscape';
    const max = holder.clientWidth < 500 ? 9 : 20;
    const depth = (k: number) => k <= 0 ? 0 : Math.min(max, 6 + k * 0.6);
    const coverAlone = land && c === 0, backAlone = land && c >= n - 1;   // closed book: one page shown
    const read = coverAlone ? 0 : c, left = Math.max(0, n - c - (land && !coverAlone ? 2 : 1));
    const st = vol.style;
    st.setProperty('--sl', `${depth(read)}px`);
    st.setProperty('--sr', `${backAlone ? 0 : depth(left)}px`);
    st.setProperty('--from', coverAlone ? '50%' : '0%');
    st.setProperty('--to', backAlone ? '50%' : '0%');
    vol.classList.toggle('closed', coverAlone || backAlone);   // a closed book shows its cover, not the board
  };
  volume();
  book.on('changeOrientation', volume);

  // ----- lazy photo filling -----
  const urls = new Map<string, string>();            // assetId → blob: URL
  let busy = false, again = false;
  const near = (i: number) => {
    const c = book.getCurrentPageIndex();
    return i >= c - BEHIND && i <= c + AHEAD + 1;
  };
  async function fill() {
    if (busy) { again = true; return; }
    const state = book.getState();
    if (state === 'flipping' || state === 'user_fold') return;
    busy = true;
    try {
      const c = book.getCurrentPageIndex();
      // Revoke photos far from the reader.
      els.forEach((el, i) => {
        if (Math.abs(i - c) <= KEEP) return;
        el.querySelectorAll<HTMLImageElement>('img[data-asset][src]').forEach(img => {
          const id = img.dataset.asset!, url = urls.get(id);
          img.removeAttribute('src');
          if (url && !document.querySelector(`img[data-asset="${id}"][src]`)) { URL.revokeObjectURL(url); urls.delete(id); }
        });
      });
      const order = els.map((_, i) => i).filter(near).sort((a, b) => Math.abs(a - c) - Math.abs(b - c));
      const want = [...new Set(order.flatMap(i => [...els[i]!.querySelectorAll<HTMLImageElement>('img[data-asset]:not([src])')].map(img => img.dataset.asset!)))];
      const missing = want.filter(id => !urls.has(id));
      if (missing.length) {
        const blobs = await photos.load(missing);
        for (const [id, blob] of blobs) urls.set(id, URL.createObjectURL(blob));
      }
      for (const i of order) els[i]!.querySelectorAll<HTMLImageElement>('img[data-asset]:not([src])').forEach(img => {
        const url = urls.get(img.dataset.asset!);
        if (!url) { img.closest('.cell')?.classList.add('failed'); return; }
        place(img);
        img.src = url;
      });
    } finally {
      busy = false;
      if (again) { again = false; void fill(); }
    }
  }
  book.on('flip', () => { void fill(); onTurn(); volume(); });   // one 'flip' listener only: off() would remove every listener
  book.on('changeState', e => { if (e.data === 'read') void fill(); });
  void fill();

  // ----- navigation -----
  holder.addEventListener('click', e => {
    const go = (e.target as HTMLElement).closest<HTMLElement>('[data-goto]');
    if (go) { e.preventDefault(); book.flip(Number(go.dataset.goto)); }
  });
  // A press on the outer edge of a page turns it (10% of the page, at most 48 px). Like OrthoBoard, this
  // briefly lets the library's own click-flip handle the press: the library refuses a programmatic
  // backward turn on a portrait page, but turns it fine from a click.
  const settings = (book as unknown as { getSettings(): { disableFlipByClick: boolean } }).getSettings();
  holder.addEventListener('pointerdown', e => {
    const t = e.target as HTMLElement;
    if (t.closest('a, button, input, img, .cap, [data-goto]')) return;
    const pageEl = t.closest<HTMLElement>('.page');
    if (!pageEl) return;
    const r = pageEl.getBoundingClientRect(), edge = Math.min(48, r.width * 0.1), x = e.clientX - r.left;
    if (x < edge || x > r.width - edge) {
      settings.disableFlipByClick = false;
      const restore = () => setTimeout(() => { settings.disableFlipByClick = true; }, 0);
      addEventListener('pointerup', restore, { once: true, capture: true });
    }
  }, true);
  const back = () => book.getOrientation() === 'portrait' ? book.turnToPage(Math.max(0, book.getCurrentPageIndex() - 1)) : book.flipPrev();
  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); book.flipNext(); }
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); back(); }
    if (e.key === 'Home') book.turnToPage(0);
    if (e.key === 'End') book.turnToPage(book.getPageCount() - 1);
  };
  addEventListener('keydown', onKey);

  let turnCb: ((i: number) => void) | null = null;
  const onTurn = () => turnCb?.(book.getCurrentPageIndex());
  return {
    book, next: () => book.flipNext(), prev: back, goTo: (i: number) => book.flip(i),
    onTurn: (cb: (i: number) => void) => { turnCb = cb; cb(book.getCurrentPageIndex()); },
    count: m.pages.length, caseStarts: starts,
    destroy() { removeEventListener('keydown', onKey); book.destroy(); vol.remove(); for (const url of urls.values()) URL.revokeObjectURL(url); urls.clear(); },
    zoomUrl: (assetId: string) => urls.get(assetId),
  };
}

/** Crops are fractions of the photo; the cell already has the cropped aspect ratio. */
export function place(img: HTMLImageElement) {
  const c = img.dataset.crop?.split(',').map(Number);
  if (!c || c.length !== 4 || c.some(n => !Number.isFinite(n)) || c[2]! <= 0 || c[3]! <= 0) return;
  const [x, y, w, h] = c as [number, number, number, number];
  img.classList.add('cropped');
  Object.assign(img.style, { width: `${100 / w}%`, height: `${100 / h}%`, left: `${-x / w * 100}%`, top: `${-y / h * 100}%` });
}
