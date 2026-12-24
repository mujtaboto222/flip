// The page-turning book: page elements from the manifest, turned by curl.ts (one page at a time on narrow
// screens, short turns when the reader prefers reduced motion).
// Photos are decrypted only for pages near the open one, never while a page is turning, and their
// blob: URLs are revoked once the reader moves away.
import { PAGE } from '../shared/layout';
import { paperVars } from '../shared/paper';
import type { Manifest } from '../shared/publish';
import { Curl } from './curl';
import { caseStarts, pageHtml } from './render';
import { parseEditKey, renderGeometry } from '../shared/edit';

/** Loads photos; onPhoto, when given, gets each one as soon as it is ready, so pages fill in one by one. */
export interface PhotoSource { load(assetIds: string[], onPhoto?: (assetId: string, blob: Blob) => void): Promise<Map<string, Blob>> }

const AHEAD = 6, BEHIND = 2, KEEP = 10;   // about three spreads ahead, so pages are ready before the turn ends

export function showBook(holder: HTMLElement, m: Manifest, photos: PhotoSource, watermark: string | null) {
  const starts = caseStarts(m.pages);
  const els = m.pages.map((p, i) => {
    const { html } = pageHtml(p, i, { m, caseStarts: starts, watermark });
    const el = document.createElement('div');
    el.className = 'page';
    el.innerHTML = html;
    return el;
  });
  const paper = Object.entries(paperVars(m.design.page, m.design.accent));
  for (const [k, v] of [['--accent', m.design.accent], ...paper] as const) holder.style.setProperty(k, v);
  holder.dataset.font = m.design.font ?? 'light';   // book font choice (book.css)

  let ready = false;   // the book calls back once while it is being made
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Phones held upright get one page; wider but short windows (a phone on its side) may go down to small pages
  // so a whole spread fits the height.
  const minPage = () => (holder.closest('.reader')?.clientWidth ?? innerWidth) < 616 ? 240 : 120;
  const wrap = holder.parentElement!, last = els.length - 1;
  const closed = (i: number) => i === 0 || i >= last;
  // A closed book lies in the middle; it slides aside as it opens.
  const centre = (i: number) => {
    const land = book.getOrientation() === 'landscape';
    wrap.style.translate = land && i === 0 ? '-25%' : land && i >= last && last % 2 ? '25%' : '';
  };
  const book: Curl = new Curl(holder, els, {
    ratio: PAGE.h / PAGE.w, minPage, reduced,
    onStart: i => { centre(i); if (closed(i)) volume(i); },
    onOpen: i => { volume(i); void fill(); onTurn(); },
    onLayout: () => { if (ready) { centre(book.getCurrentPageIndex()); volume(); } },
  });

  // ----- volume: a hard cover board behind the pages and a block of page edges on each side, as thick as
  // the pages still to read (right) and already read (left), so the book looks like a real, bound book.
  const vol = document.createElement('div');
  vol.className = 'volume';
  for (const [k, v] of [['--accent', m.design.accent], ...paper] as const) vol.style.setProperty(k, v);   // the board and page edges sit beside the holder, so they need the colours too
  vol.setAttribute('aria-hidden', 'true');
  vol.innerHTML = '<div class="board"></div><div class="stack l"></div><div class="stack r"></div>';
  holder.before(vol);
  const volume = (c = book.getCurrentPageIndex()) => {
    const n = els.length, land = book.getOrientation() === 'landscape';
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
  ready = true;
  centre(0);
  volume();
  requestAnimationFrame(() => wrap.classList.add('slides'));   // no slide for the first placement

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
    if (book.isTurning()) { setTimeout(() => void fill(), 300); return; }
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
  void fill();

  // ----- navigation -----
  holder.addEventListener('click', e => {
    const go = (e.target as HTMLElement).closest<HTMLElement>('[data-goto]');
    if (go) { e.preventDefault(); book.flip(Number(go.dataset.goto)); }
  });
  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); book.flipNext(); }
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); book.flipPrev(); }
    if (e.key === 'Home') book.flip(0);
    if (e.key === 'End') book.flip(last);
  };
  addEventListener('keydown', onKey);

  let turnCb: ((i: number) => void) | null = null;
  const onTurn = () => turnCb?.(book.getCurrentPageIndex());
  return {
    book, next: () => book.flipNext(), prev: () => book.flipPrev(), goTo: (i: number) => book.flip(i),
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
