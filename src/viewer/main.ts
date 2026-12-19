// Public viewer entry (/p/<slug>#k=<secret>). No sign-in, no React, no third-party scripts.
// The fragment is read once and removed from the address bar, so it is not copied into screenshots of
// the URL, analytics or error reports. The fragment is never sent over HTTP; keys never leave this page.
import { initializeApp } from 'firebase/app';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { deriveShareKeys } from '../crypto';
import { FIREBASE_PROJECTS, type FirebaseEnv } from '../shared/firebase-projects';
import { BRAND } from '../shared/config';
import { startAppCheck } from '../shared/app-check';
import { openManifest, openPhoto, photoKey, type Manifest } from '../shared/publish';
import { showBook, type PhotoSource } from './book';
import './book.css';
import './viewer.css';

const fragment = new URLSearchParams(location.hash.slice(1));
const linkSecret = fragment.get('k');
if (location.hash) history.replaceState(null, '', location.pathname + location.search);

const env = import.meta.env;
const target = (env.VITE_FIREBASE_ENV || 'dev') as FirebaseEnv;
const app = initializeApp(FIREBASE_PROJECTS[target]);
startAppCheck(app, target);
const functions = getFunctions(app, 'europe-west1');
if (env.VITE_USE_EMULATORS === 'true') connectFunctionsEmulator(functions, '127.0.0.1', 5001);

const root = document.getElementById('viewer')!;
const embedded = (() => { try { return window.top !== window.self; } catch { return true; } })();
if (embedded) document.documentElement.classList.add('embedded');
const slug = location.pathname.match(/^\/p\/([a-z0-9-]{3,40})\/?$/)?.[1] ?? '';

type Opened = { pid: string; vid: string; mode: string; wrappedVK: string; manifestUrl: string; watermark: boolean; publicSecret?: string };
type First = { mode: string; needsPassword?: boolean; pwSalt?: string } & Partial<Opened>;

function message(title: string, detail = '') {
  root.className = 'state';
  root.innerHTML = '';
  const box = document.createElement('div'); box.className = 'msg';
  const h = document.createElement('h1'); h.textContent = title; box.append(h);
  if (detail) { const p = document.createElement('p'); p.textContent = detail; box.append(p); }
  root.append(box);
}

const fnError = (e: unknown) => {
  const c = (e as { code?: string }).code ?? '';
  const msg = String((e as { message?: string }).message ?? '').replace(/\s*\[\d+\]$/, '');
  return { code: c.replace('functions/', ''), msg };
};

async function retry<T>(f: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await f(); } catch (e) { if (i + 1 >= tries) throw e; await new Promise(r => setTimeout(r, 400 * 2 ** i)); }
  }
}

async function fetchBytes(url: string) {
  const r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

function photoSource(m: Manifest, psk: CryptoKey, proof: string | undefined): PhotoSource {
  const call = httpsCallable<unknown, { urls: Record<string, string> }>(functions, 'photoUrls');
  return {
    async load(ids) {
      const out = new Map<string, Blob>();
      for (let i = 0; i < ids.length; i += 24) {
        const batch = ids.slice(i, i + 24);
        const { data } = await call({ slug, proof, versionId: m.vid, assetIds: batch });
        // At most 4 downloads at a time.
        const queue = [...batch];
        await Promise.all(Array.from({ length: 4 }, async () => {
          for (let id = queue.shift(); id; id = queue.shift()) {
            const url = data.urls[id];
            if (!url) continue;
            try {
              const sealed = await retry(() => fetchBytes(url));
              const plain = await openPhoto(await photoKey(m, psk, id), id, sealed);
              out.set(id, new Blob([plain as BlobPart], { type: 'image/jpeg' }));
            } catch { /* this photo shows as unavailable; the rest still load */ }
          }
        }));
      }
      return out;
    },
  };
}

function askPassword(error = ''): Promise<string> {
  root.className = 'state';
  root.innerHTML = `<form class="msg pw"><h1>This portfolio is protected</h1><p>Enter the password you were given.</p>
    <input type="password" autocomplete="off" required aria-label="Password"><p class="err" role="alert"></p><button type="submit">Open</button></form>`;
  const form = root.querySelector('form')!, input = form.querySelector('input')!;
  form.querySelector('.err')!.textContent = error;
  input.focus();
  return new Promise(resolve => form.addEventListener('submit', e => {
    e.preventDefault();
    form.querySelector('button')!.disabled = true;
    form.querySelector('button')!.textContent = 'Opening…';
    resolve(input.value);
  }, { once: true }));
}

async function start() {
  if (!slug) return message('This portfolio link is incomplete.');
  if (!globalThis.crypto?.subtle) return message('This portfolio cannot be opened here.', 'Encrypted portfolios need a secure (https) page. Open the link directly instead.');
  message('Opening portfolio…');
  const open = httpsCallable<unknown, First>(functions, 'openPortfolio');
  let first: First;
  try { first = (await open({ slug, embedded })).data; } catch (e) {
    const { code, msg } = fnError(e);
    if (embedded && code === 'permission-denied') return message('This portfolio cannot be shown here.', 'Open it directly from its link instead.');
    return message(code === 'not-found' ? 'This portfolio is not available.' : 'This portfolio could not be opened.', code === 'not-found' ? 'The link may have been withdrawn by its owner.' : msg);
  }

  let opened: Opened, keys: Awaited<ReturnType<typeof deriveShareKeys>>;
  if (first.mode === 'public' && first.publicSecret) {
    keys = await deriveShareKeys(first.publicSecret);
    opened = first as Opened;
  } else {
    if (!linkSecret) return message('This portfolio link is incomplete.', 'Ask the sender for the full link.');
    let error = '';
    for (;;) {
      try {
        const password = first.needsPassword ? await askPassword(error) : undefined;
        if (first.needsPassword) message('Opening portfolio…');
        keys = await deriveShareKeys(linkSecret, password !== undefined ? { value: password, salt: first.pwSalt! } : undefined);
        opened = (await open({ slug, proof: keys.accessProof, embedded })).data as Opened;
        break;
      } catch (e) {
        const { code, msg } = fnError(e);
        if (first.needsPassword && (code === 'permission-denied' || msg === 'Empty password')) { error = 'That password did not work.'; continue; }
        if (code === 'resource-exhausted') return message('Too many attempts.', 'Try again in 15 minutes.');
        return message('This portfolio could not be opened.', code === 'permission-denied' ? 'The link is incomplete or has been replaced by a newer one.' : msg);
      }
    }
  }

  let m: Manifest;
  try {
    m = await openManifest(await retry(() => fetchBytes(opened.manifestUrl)), opened.wrappedVK, keys.psk, opened.pid, opened.vid);
  } catch {
    return message('This portfolio could not be opened.', 'Reload the page to try again.');
  }
  document.title = m.title || 'Portfolio';
  render(m, photoSource(m, keys.psk, opened.mode === 'public' ? undefined : keys.accessProof), opened.watermark ? BRAND.watermark : null);
}

function render(m: Manifest, photos: PhotoSource, watermark: string | null) {
  root.className = 'reader';
  root.innerHTML = `
    <header class="bar"><span class="t"></span><span class="spacer"></span>
      ${watermark ? `<a class="badge" href="/" target="_blank" rel="noopener noreferrer"></a>` : ''}
      ${m.cases.length > 1 ? '<button class="toc-btn" type="button">Contents</button>' : ''}
      ${embedded ? '<a class="full" target="_blank" rel="noopener noreferrer">Open</a>' : ''}
      <button class="fs" type="button" aria-label="Full screen">Full screen</button></header>
    <div class="stage"><div class="book-wrap"><div class="book"></div></div></div>
    <nav class="nav"><button class="prev" type="button" aria-label="Previous page">‹</button><span class="count" aria-live="polite"></span><button class="next" type="button" aria-label="Next page">›</button></nav>
    <div class="zoom" hidden role="dialog" aria-label="Photo">
      <div class="cmp"><img class="z-before" alt=""><img class="z-after" alt="After"><span class="lbl l">Before</span><span class="lbl r">After</span></div>
      <input class="range" type="range" min="0" max="100" value="50" aria-label="Compare before and after">
      <button class="close" type="button" aria-label="Close">×</button></div>`;
  root.querySelector('.t')!.textContent = m.title;
  if (watermark) root.querySelector('.badge')!.textContent = watermark;
  const full = root.querySelector<HTMLAnchorElement>('.full');
  if (full) full.href = location.pathname + (linkSecret ? `#k=${linkSecret}` : '');

  const stage = root.querySelector<HTMLElement>('.stage')!, wrap = root.querySelector<HTMLElement>('.book-wrap')!, holder = root.querySelector<HTMLElement>('.book')!;
  // Size the book to the window: two 3:4 pages side by side when there is room, one page on phones.
  const fit = () => {
    // Room is kept around the book for its cover board and page-block edges (book.ts, volume).
    const phone = root.clientWidth < 616;
    const availH = stage.clientHeight - (phone ? 24 : 40), availW = root.clientWidth - (phone ? 24 : 64);
    const spreadW = Math.min(availW, Math.floor(availH * 0.75) * 2);
    // The library sizes the book from its parent's width (size: 'stretch'), so set the parent.
    wrap.style.width = `${phone ? Math.min(availW, Math.floor(availH * 0.75)) : spreadW}px`;
  };
  fit();
  const b = showBook(holder, m, photos, watermark);
  addEventListener('resize', () => { fit(); b.book.update(); });

  const count = root.querySelector('.count')!;
  b.onTurn(i => {
    const portrait = b.book.getOrientation() === 'portrait';
    // Same numbers as the page footers: the cover is unnumbered, inside pages count from 1.
    const last = b.count - 1;
    count.textContent = i === 0 ? `Cover · ${last} pages` : i >= last ? 'Back cover' : portrait || i + 1 >= last ? `${i} / ${last - 1}` : `${i}–${i + 1} / ${last - 1}`;
  });
  root.querySelector('.prev')!.addEventListener('click', () => b.prev());
  root.querySelector('.next')!.addEventListener('click', () => b.next());
  root.querySelector('.toc-btn')?.addEventListener('click', () => b.goTo(1));
  const fsBtn = root.querySelector<HTMLButtonElement>('.fs')!;
  if (!document.fullscreenEnabled) fsBtn.hidden = true;
  fsBtn.addEventListener('click', () => document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen());

  // Double-click (or double-tap) a photo to see it larger. On a Before/After pair, the matching photo of
  // the other side is shown too, with a slider to compare them. The overlay sits above the book, so
  // dragging the slider never turns a page.
  const zoom = root.querySelector<HTMLElement>('.zoom')!;
  const close = () => { zoom.hidden = true; zoom.querySelectorAll('img').forEach(i => i.removeAttribute('src')); };
  holder.addEventListener('dblclick', e => {
    const img = (e.target as HTMLElement).closest<HTMLImageElement>('img[data-asset][src]');
    if (!img) return;
    const pg = img.closest<HTMLElement>('.pg')!, side = pg.dataset.pair, slot = img.closest<HTMLElement>('.cell')!.dataset.slot;
    let other: HTMLImageElement | null = null;
    if (side) {
      const pages = [...holder.querySelectorAll<HTMLElement>('.pg')];
      const i = pages.indexOf(pg), mate = pages[side === 'before' ? i + 1 : i - 1];
      if (mate?.dataset.pair === (side === 'before' ? 'after' : 'before')) other = mate.querySelector<HTMLImageElement>(`.cell[data-slot="${slot}"] img[src]`);
    }
    const [before, after] = side === 'after' && other ? [other, img] : [img, other];
    zoom.querySelector<HTMLImageElement>('.z-before')!.src = before.src;
    zoom.querySelector<HTMLImageElement>('.z-before')!.alt = before.alt;
    const cmp = zoom.querySelector<HTMLElement>('.cmp')!;
    cmp.classList.toggle('single', !after);
    if (after) { zoom.querySelector<HTMLImageElement>('.z-after')!.src = after.src; setCut(50); }
    zoom.hidden = false;
    zoom.querySelector<HTMLElement>(after ? '.range' : '.close')!.focus();
  });
  const range = zoom.querySelector<HTMLInputElement>('.range')!;
  const setCut = (v: number) => { range.value = String(v); zoom.querySelector<HTMLElement>('.cmp')!.style.setProperty('--cut', `${v}%`); };
  range.addEventListener('input', () => setCut(Number(range.value)));
  zoom.querySelector('.close')!.addEventListener('click', close);
  zoom.addEventListener('click', e => { if (e.target === zoom) close(); });
  addEventListener('keydown', (e: KeyboardEvent) => { if (e.key === 'Escape' && !zoom.hidden) close(); });
}

void start();
