// ============================================================
// SHARED FLIP BOOK - the same pages as the in-app case book, packed into one file and shown anywhere.
//   packBook(book, password?) -> Blob      book = { v: 2, title, w, h, css, font, pages: [{ cls, html }], starts }
//   isPacked(bytes) / isLocked(bytes)      unpackBook(bytes, password?) -> book
//   showBook(root, book)                   builds the page-turning book inside root (needs window.St.PageFlip)
// The passphrase never leaves the device: AES-GCM with a key made from it (PBKDF2).
// ============================================================
import { bindFlipbookEdges } from './flipbook-edges.js';

const MAGIC = new TextEncoder().encode('SPB2');
const encoder = new TextEncoder(), decoder = new TextDecoder();

async function keyFor(password, salt, use) {
  const base = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, [use]);
}

export async function packBook(book, password = '') {
  const data = encoder.encode(JSON.stringify(book));
  if (!password) return new Blob([MAGIC, new Uint8Array([0]), data], { type: 'application/octet-stream' });
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(password, salt, 'encrypt'), data);
  return new Blob([MAGIC, new Uint8Array([1]), salt, iv, sealed], { type: 'application/octet-stream' });
}

export const isPacked = bytes => bytes.length > 5 && MAGIC.every((value, i) => bytes[i] === value);
export const isLocked = bytes => bytes[4] === 1;

export async function unpackBook(bytes, password = '') {
  let data = bytes.subarray(5);
  if (isLocked(bytes)) {
    try {
      const key = await keyFor(password, bytes.subarray(5, 21), 'decrypt');
      data = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(21, 33) }, key, bytes.subarray(33)));
    } catch { throw new Error('Wrong passphrase. Try again.'); }
  }
  const book = JSON.parse(decoder.decode(data));
  if (book?.v !== 2 || !Array.isArray(book.pages)) throw new Error('This is not a Orthoboard flip book.');
  return book;
}

// Pages are laid out at the book's own size (w × h) and scaled to the space on screen, so they look exactly as made
const EXTRA_CSS = `
  .sb-wrap { min-height: 100dvh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 8px 8px; box-sizing: border-box; }
  .sb-wrap .cbk { padding: 0; width: 100%; }   /* whole book + buttons fit the screen height */
  .sb-wrap .cbk-stage { min-height: 0; overflow: hidden; border-radius: 14px; }   /* the turning page stays inside the book */
  html, body { overflow-x: hidden; }
  .sb-wrap .cbk .page { position: relative; }
  .sb-wrap .cbk .pg { box-sizing: border-box; inset: auto; left: 0; top: 0; width: var(--pw); height: var(--ph); transform: scale(var(--k, 1)); transform-origin: 0 0; }
  .sb-wrap .cbk .open { display: none; }
  .sb-wrap .cbk .photos img, .sb-wrap .cbk .photos svg { filter: none !important; transform: none !important; }   /* shared copy: photos shown clearly */
  .sb-view { width: 100%; max-width: calc((100dvh - 70px) * var(--pw-n) / var(--ph-n) * 2); overflow: hidden; border-radius: 14px; display: flex; justify-content: center; touch-action: none; }   /* zoom happens inside the book's box */
  .sb-view .cbk { transform-origin: 0 0; }
  .sb-wrap.zoomed .sb-view { cursor: grab; }
  .sb-zoom { margin-left: 18px; display: flex; align-items: center; gap: 6px; }
  .sb-zoom button { width: 34px; height: 34px; font-size: 17px; }
  .sb-zoom span { min-width: 42px; text-align: center; }
  .sb-nav { display: flex; align-items: center; gap: 14px; color: #6b7280; font: 13px system-ui, sans-serif; }
  .sb-nav button { width: 42px; height: 42px; border-radius: 12px; border: 1px solid #d6d3d1; background: #fff; font-size: 19px; cursor: pointer; }
  .sb-nav button:disabled { opacity: .35; cursor: default; }`;

export function showBook(root, book) {
  if (book.font && !document.querySelector('link[data-sb-font]')) {
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: book.font });
    link.dataset.sbFont = '';
    document.head.append(link);
  }
  document.head.append(Object.assign(document.createElement('style'), { textContent: book.css + EXTRA_CSS }));
  document.title = book.title + ' · Flip Book';
  root.innerHTML = `<div class="sb-wrap" style="--pw:${book.w}px;--ph:${book.h}px;--pw-n:${book.w};--ph-n:${book.h}"><div class="sb-view"><section class="cbk"><div class="cbk-stage"></div></section></div>
    <nav class="sb-nav"><button type="button" aria-label="Previous page">‹</button><span aria-live="polite"></span><button type="button" aria-label="Next page">›</button><span class="sb-zoom"><button type="button" aria-label="Zoom out">−</button><span>100%</span><button type="button" aria-label="Zoom in">+</button></span></nav></div>`;
  const wrap = root.firstChild, stage = wrap.querySelector('.cbk-stage'), [prev, next, zoomOut, zoomIn] = wrap.querySelectorAll('.sb-nav button'), label = wrap.querySelector('.sb-nav span'), zoomLabel = wrap.querySelector('.sb-zoom span');
  const holder = document.createElement('div');
  stage.append(holder);
  const pages = book.pages.map((spec, n) => {
    const page = document.createElement('div');
    page.className = 'page ' + spec.cls + (n % 2 ? ' pl' : ' pr');
    page.innerHTML = '<div class="pg">' + spec.html + '</div>';
    holder.append(page);
    return page;
  });
  const starts = book.starts || [];
  const caseAt = p => { let i = -1; while (i + 1 < starts.length && starts[i + 1] <= p) i++; return i; };
  // Biggest size that fits the screen height; narrow screens (phones) show one page at a time
  const k = 2;   // the real size limit comes from the screen height (CSS max-width on .cbk)
  const flip = new window.St.PageFlip(holder, {
    width: book.w, height: book.h, size: 'stretch', minWidth: book.w * 0.55, maxWidth: book.w * k, minHeight: book.h * 0.55, maxHeight: book.h * k,
    showCover: true, usePortrait: true, maxShadowOpacity: 0.45, mobileScrollSupport: false, disableFlipByClick: true,
    flippingTime: matchMedia('(prefers-reduced-motion: reduce)').matches ? 220 : 900,
  });
  flip.loadFromHTML(pages);
  bindFlipbookEdges(holder, flip);
  const fit = () => {   // scale the page contents to the page size on screen
    const width = pages.map(page => page.offsetWidth).find(w => w > 0) || book.w;
    wrap.style.setProperty('--k', width / book.w);
  };
  const status = () => {
    const p = flip.getCurrentPageIndex(), last = pages.length - 1;
    label.textContent = p === 0 ? 'Cover' : p >= last ? 'Back cover' : p < 3 ? 'Contents' : caseAt(p) >= 0 ? 'Case ' + (caseAt(p) + 1) + ' of ' + starts.length : 'Page ' + p;
    prev.disabled = p === 0;
    next.disabled = p >= last;
    fit();
  };
  // page-flip can't animate a backward turn in one-page (phone) mode, so step back without the animation there
  const back = () => { if (flip.getOrientation() !== 'portrait') return flip.flipPrev(); flip.turnToPrevPage(); status(); };
  prev.onclick = back;
  next.onclick = () => flip.flipNext();
  flip.on('flip', status);
  flip.on('update', fit);
  flip.on('changeOrientation', status);
  addEventListener('resize', () => setTimeout(fit, 60));
  addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') back();
    if (event.key === 'ArrowRight') flip.flipNext();
  });
  holder.addEventListener('click', event => {   // contents page: jump to a case
    const link = event.target.closest('[data-case]');
    if (!link) return;
    event.preventDefault();
    const target = starts[+link.dataset.case];
    if (target != null) flip.flip(target);
  });

  // Zoom: + / − buttons, mouse wheel, or pinch. While zoomed, dragging moves the view instead of turning pages.
  const view = wrap.querySelector('.cbk'), box = wrap.querySelector('.sb-view');
  let z = 1, tx = 0, ty = 0;
  const apply = () => {
    if (z <= 1.01) { z = 1; tx = ty = 0; }
    tx = Math.min(0, Math.max(view.offsetWidth * (1 - z), tx));   // keep the book covering its box
    ty = Math.min(0, Math.max(view.offsetHeight * (1 - z), ty));
    view.style.transform = z === 1 ? '' : `translate(${tx}px,${ty}px) scale(${z})`;
    wrap.classList.toggle('zoomed', z > 1);
    zoomLabel.textContent = Math.round(z * 100) + '%';
    zoomOut.disabled = z === 1;
    zoomIn.disabled = z >= 4;
  };
  const zoomAt = (nz, cx, cy) => {   // zoom keeping the point under the cursor/fingers still
    const r = view.getBoundingClientRect(), left = r.left - tx, top = r.top - ty;
    const x = (cx - left - tx) / z, y = (cy - top - ty) / z;
    z = Math.min(4, Math.max(1, nz));
    tx = cx - left - x * z;
    ty = cy - top - y * z;
    apply();
  };
  const centre = nz => { const r = box.getBoundingClientRect(); zoomAt(nz, r.left + r.width / 2, r.top + r.height / 2); };
  zoomIn.onclick = () => centre(z * 1.4);
  zoomOut.onclick = () => centre(z / 1.4);
  box.addEventListener('wheel', event => { event.preventDefault(); zoomAt(z * Math.exp(-event.deltaY * 0.002), event.clientX, event.clientY); }, { passive: false });
  let drag = null, pinch = null;
  box.addEventListener('mousedown', event => {
    if (z === 1) return;
    event.stopPropagation();   // don't start a page turn
    drag = { x: event.clientX - tx, y: event.clientY - ty };
  }, true);
  addEventListener('mousemove', event => { if (drag) { tx = event.clientX - drag.x; ty = event.clientY - drag.y; apply(); } });
  addEventListener('mouseup', () => { drag = null; });
  const gap = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  box.addEventListener('touchstart', event => {
    const t = event.touches;
    if (t.length === 2) pinch = { d: gap(t), z };
    else if (z > 1) drag = { x: t[0].clientX - tx, y: t[0].clientY - ty };
    if (t.length === 2 || z > 1) event.stopPropagation();
  }, { capture: true, passive: true });
  box.addEventListener('touchmove', event => {
    const t = event.touches;
    if (pinch && t.length === 2) zoomAt(pinch.z * gap(t) / pinch.d, (t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2);
    else if (drag && t.length === 1) { tx = t[0].clientX - drag.x; ty = t[0].clientY - drag.y; apply(); }
    else return;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true, passive: false });
  box.addEventListener('touchend', event => { if (event.touches.length < 2) pinch = null; if (!event.touches.length) drag = null; }, true);
  addEventListener('resize', apply);

  status();
  apply();
  requestAnimationFrame(fit);
}
