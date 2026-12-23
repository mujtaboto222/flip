// The page-turning book (StPageFlip, set up the way OrthoBoard's shared viewer does: stretch size,
// portrait on narrow screens, click-flipping off, 220 ms turns when the reader prefers reduced motion).
// Photos are decrypted only for pages near the open one, never while a page is turning, and their
// blob: URLs are revoked once the reader moves away.
import { PageFlip } from 'page-flip/dist/js/page-flip.module.js';
import { PAGE } from '../shared/layout';
import type { Manifest } from '../shared/publish';
import { caseStarts, pageHtml } from './render';
import { parseEditKey, renderGeometry } from '../shared/edit';

/** Loads photos; onPhoto, when given, gets each one as soon as it is ready, so pages fill in one by one. */
export interface PhotoSource { load(assetIds: string[], onPhoto?: (assetId: string, blob: Blob) => void): Promise<Map<string, Blob>> }

const AHEAD = 6, BEHIND = 2, KEEP = 10;   // about three spreads ahead, so pages are ready before the turn ends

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
  holder.dataset.font = m.design.font ?? 'light';   // book font choice (book.css)

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The library shows one page when the room is under 2 × minWidth. Phones held upright get one page; wider
  // but short windows (a phone on its side) may go down to small pages so a whole spread fits the height.
  const minSize = () => {
    const minWidth = (holder.closest('.reader')?.clientWidth ?? innerWidth) < 616 ? 240 : 120;
    return { minWidth, minHeight: Math.round(minWidth * PAGE.h / PAGE.w) };
  };
  const w = 500, h = Math.round(w * PAGE.h / PAGE.w);
  const book = new PageFlip(holder, {
    width: w, height: h, size: 'stretch', ...minSize(), maxWidth: 2400, maxHeight: Math.round(2400 * PAGE.h / PAGE.w),
    showCover: true, usePortrait: true, maxShadowOpacity: 0.45, mobileScrollSupport: false,
    flippingTime: reduced ? 220 : 900, disableFlipByClick: true, showPageCorners: !reduced,
  });
  book.loadFromHTML(els);
  addEventListener('resize', () => {   // runs before the reader's update()
    const m = minSize();
    Object.assign(book.getSettings(), m);
    // The library also wrote these as inline minimums on the holder when it started; keep them in step.
    holder.style.minWidth = `${m.minWidth}px`; holder.style.minHeight = `${m.minHeight}px`;
  });

  // ----- volume: a hard cover board behind the pages and a block of page edges on each side, as thick as
  // the pages still to read (right) and already read (left), so the book looks like a real, bound book.
  const vol = document.createElement('div');
  vol.className = 'volume';
  vol.style.setProperty('--accent', m.design.accent);   // the board sits beside the holder, so it needs the accent too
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
  const urls = new Map<string, string>();            // assetId|edit → blob: URL
  const keyOf = (img: HTMLImageElement) => `${img.dataset.asset}|${img.dataset.edit ?? ''}`;
  let busy = false, again = false, retries = 0;
  const near = (i: number) => {
    const c = book.getCurrentPageIndex();
    return i >= c - BEHIND && i <= c + AHEAD + 1;
  };
  async function fill() {
    if (busy) { again = true; return; }
    const state = book.getState();
    if (state === 'flipping' || state === 'user_fold') { setTimeout(() => void fill(), 300); return; }
    busy = true;
    try {
      const c = book.getCurrentPageIndex();
      // Revoke photos far from the reader.
      els.forEach((el, i) => {
        if (Math.abs(i - c) <= KEEP) return;
        el.querySelectorAll<HTMLImageElement>('img[data-asset][src]').forEach(img => {
          const k = keyOf(img), url = urls.get(k);
          img.removeAttribute('src');
          if (url && ![...holder.querySelectorAll<HTMLImageElement>('img[data-asset][src]')].some(o => keyOf(o) === k)) { URL.revokeObjectURL(url); urls.delete(k); }
        });
      });
      const order = els.map((_, i) => i).filter(near).sort((a, b) => Math.abs(a - c) - Math.abs(b - c));
      const want = [...new Map(order.flatMap(i => [...els[i]!.querySelectorAll<HTMLImageElement>('img[data-asset]:not([src])')].map(img => [keyOf(img), img] as const))).values()];
      const missing = want.filter(img => !urls.has(keyOf(img)));
      if (missing.length) {
        // Each photo goes onto its page the moment it is decrypted, nearest page first.
        const shown: Promise<void>[] = [];
        const show = (id: string, blob: Blob) => shown.push((async () => {
          for (const img of missing) {
            if (img.dataset.asset !== id || urls.has(keyOf(img))) continue;
            const k = keyOf(img);
            urls.set(k, '');   // claimed: one render per photo and edit
            const out = await renderGeometry(blob, parseEditKey(img.dataset.edit)).catch(() => blob);
            urls.set(k, URL.createObjectURL(out));
            holder.querySelectorAll<HTMLImageElement>('img[data-asset]:not([src])').forEach(o => {
              if (keyOf(o) !== k) return;
              o.closest('.cell, .pg.sheet')?.classList.remove('failed');
              place(o); o.src = urls.get(k)!;
            });
          }
        })());
        const blobs = await photos.load([...new Set(missing.map(img => img.dataset.asset!))], show).catch(() => new Map<string, Blob>());
        for (const [id, blob] of blobs) show(id, blob);   // sources that do not stream
        await Promise.all(shown);
      }
      let failed = false;
      for (const i of order) els[i]!.querySelectorAll<HTMLImageElement>('img[data-asset]:not([src])').forEach(img => {
        const url = urls.get(keyOf(img)), box = img.closest('.cell, .pg.sheet');
        if (!url) { failed = true; if (retries >= 2) box?.classList.add('failed'); return; }
        box?.classList.remove('failed');
        place(img);
        img.src = url;
      });
      // A page that could not load is tried again twice (the spinner stays meanwhile), then marked unavailable.
      if (failed && retries < 2) { retries++; setTimeout(() => void fill(), 2500 * retries); }
      else if (!failed) retries = 0;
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
