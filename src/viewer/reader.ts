// The reader around a book: title bar, page count, turning buttons, zoom, full screen. Used by the shared
// viewer (/p/*) and the site's demo book.
import type { Manifest } from '../shared/publish';
import { showBook, type PhotoSource } from './book';
import { attachZoom } from './zoom';
import { bookZoom } from './book-zoom';
import { applyBackdrop } from './background';

export function renderReader(root: HTMLElement, m: Manifest, photos: PhotoSource, watermark: string | null,
  o: { embedded?: boolean; fullHref?: string; badgeHref?: string; onPages?: (pages: number[], nearEnd: boolean) => void; report?: Report; privacyHref?: string; confidential?: boolean } = {}) {
  const embedded = !!o.embedded;
  root.className = 'reader';
  root.innerHTML = `
    <header class="bar"><span class="t"></span><span class="spacer"></span>
      ${watermark ? `<a class="badge" href="/" target="_blank" rel="noopener noreferrer"></a>` : ''}
      ${m.cases.length > 1 ? '<button class="toc-btn" type="button">Contents</button>' : ''}
      ${embedded ? '<a class="full" target="_blank" rel="noopener noreferrer">Open</a>' : ''}
      <button class="fs" type="button" aria-label="Full screen">Full screen</button>${o.report ? '<button class="rep" type="button" title="Report this portfolio">Report</button>' : ''}${o.privacyHref ? '<a class="priv" target="_blank" rel="noopener noreferrer">Privacy</a>' : ''}</header>
    ${o.confidential ? '<p class="conf" role="note"><span>This book shows patients, shared with you in confidence. Please do not save, copy or pass on their photographs.</span><button type="button" aria-label="Dismiss">×</button></p>' : ''}
    <div class="stage"><div class="book-wrap"><div class="book"></div></div></div>
    <nav class="nav"><button class="prev" type="button" aria-label="Previous page">‹</button><span class="count" aria-live="polite"></span><button class="next" type="button" aria-label="Next page">›</button></nav>`;
  root.querySelector('.t')!.textContent = m.title;
  root.querySelector('.conf button')?.addEventListener('click', () => root.querySelector('.conf')?.remove());
  if (watermark) root.querySelector('.badge')!.textContent = watermark;
  if (o.privacyHref) root.querySelector<HTMLAnchorElement>('.priv')!.href = o.privacyHref;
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
  applyBackdrop(root, m.design.bg, id => photos.load([id]).then(x => x.get(id) ?? null));
  // Once more on the next frame: after a rotation the page's height settles a frame late.
  addEventListener('resize', () => { fit(); b.book.update(); requestAnimationFrame(() => { fit(); b.book.update(); }); });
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
  const rep = root.querySelector<HTMLButtonElement>('.rep');
  if (rep && o.report) rep.addEventListener('click', () => reportForm(root, o.report!));
  return b;
}


const REASONS: [string, string][] = [['patient-privacy', 'It shows a patient who can be identified'], ['no-consent', 'I am the patient and did not agree to this'], ['copyright', 'It uses my work without permission'], ['misleading', 'It is false or misleading'], ['illegal', 'It shows something illegal or harmful that is not clinical (abuse, violence, nudity)'], ['other', 'Something else']];

type Report = (reason: string, detail: string, email: string) => Promise<void>;
/** A reader's report goes to the administrators with the portfolio's address only, never its key. */
function reportForm(root: HTMLElement, send: Report) {
  if (root.querySelector('.report')) return;
  const box = document.createElement('div');
  box.className = 'report'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Report this portfolio');
  box.innerHTML = `<form><h2>Report this portfolio</h2><p>Reports go to the service's administrators. They see the address of this portfolio. They can look inside only if its owner made it public.</p>
    ${REASONS.map(([v, t], i) => `<label><input type="radio" name="r" value="${v}"${i ? '' : ' checked'}> ${t}</label>`).join('')}
    <textarea name="d" rows="3" maxlength="500" placeholder="Anything that helps us check (optional). Do not include the link."></textarea>
    <input name="e" type="email" maxlength="200" autocomplete="email" aria-label="Your email" placeholder="Your email, if you want an answer (optional)">
    <p>We use your email only to answer you, and do not give it to the dentist unless you agree.</p>
    <p class="out" aria-live="polite"></p><div class="row"><button type="button" class="cancel">Cancel</button><button class="send">Send report</button></div></form>`;
  root.append(box);
  const form = box.querySelector('form')!, out = box.querySelector<HTMLElement>('.out')!, btn = box.querySelector<HTMLButtonElement>('.send')!;
  box.querySelector('.cancel')!.addEventListener('click', () => box.remove());
  box.addEventListener('click', e => { if (e.target === box) box.remove(); });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(form);
    btn.disabled = true; out.textContent = 'Sending…';
    try {
      await send(String(fd.get('r')), String(fd.get('d') ?? '').replace(/https?:\/\/\S+/g, '[link removed]'), String(fd.get('e') ?? '').trim());
      form.innerHTML = '<h2>Thank you</h2><p>Your report was sent. We review every report.</p><div class="row"><button type="button" class="cancel">Close</button></div>';
      form.querySelector('.cancel')!.addEventListener('click', () => box.remove());
    } catch (err) {
      btn.disabled = false;
      out.textContent = String((err as { message?: string }).message ?? 'Could not send. Try again.').replace(/\s*\[\d+\]$/, '');
    }
  });
}
