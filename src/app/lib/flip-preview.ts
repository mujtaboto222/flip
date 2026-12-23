// "Preview flipbook": the real page-turning viewer, opened over the builder with the current draft, before
// anything is published. Photos are decrypted on this device from the owner's own copies; nothing is uploaded.
import { showBook, type PhotoSource } from '../../viewer/book';
import '../../viewer/book.css';
import { attachZoom } from '../../viewer/zoom';
import { bookZoom } from '../../viewer/book-zoom';
import { applyBackdrop } from '../../viewer/background';
import type { Manifest, ManifestBody } from '../../shared/publish';
import { imageBlob } from './cases';

export function openFlipPreview(uid: string, body: ManifestBody, assetIds: string[], watermark: string | null): () => void {
  // The viewer only needs to know which photos exist; their keys stay with the owner here.
  const m: Manifest = { ...body, pid: 'preview', vid: 'preview', assets: Object.fromEntries(assetIds.map(id => [id, 'local'])) };
  const root = document.createElement('div');
  root.className = 'flip-preview';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Flipbook preview');
  root.innerHTML = `
    <div class="fp-bar"><span class="fp-t"></span><span class="fp-note">Preview · not published</span><span class="fp-sp"></span>
      <button type="button" class="fp-close">Close preview</button></div>
    <div class="fp-stage"><div class="book-wrap"><div class="book"></div></div></div>
    <div class="fp-nav"><button type="button" class="fp-prev" aria-label="Previous page">‹</button><span class="fp-count"></span><button type="button" class="fp-next" aria-label="Next page">›</button></div>`;
  root.querySelector('.fp-t')!.textContent = m.title || 'Untitled portfolio';
  document.body.append(root);
  document.body.style.overflow = 'hidden';

  const stage = root.querySelector<HTMLElement>('.fp-stage')!, wrap = root.querySelector<HTMLElement>('.book-wrap')!, holder = root.querySelector<HTMLElement>('.book')!;
  let zoom = 1;
  const fit = () => {
    const availH = stage.clientHeight - 40, availW = root.clientWidth - 64;
    wrap.style.width = `${Math.round(Math.min(availW, Math.floor(availH * 0.75) * 2) * zoom)}px`;
  };
  fit();
  const photos: PhotoSource = {
    async load(ids) {
      const out = new Map<string, Blob>();
      await Promise.all(ids.map(async id => {
        const blob = await imageBlob(uid, id, 'view').catch(() => null);
        if (blob) out.set(id, blob);
      }));
      return out;
    },
  };
  const b = showBook(holder, m, photos, watermark);
  const dropBackdrop = applyBackdrop(root, m.design.bg, id => imageBlob(uid, id, 'view'));
  const detachZoom = attachZoom(holder, root);
  const detachBookZoom = bookZoom(root.querySelector<HTMLElement>('.fp-nav')!, stage, z => { zoom = z; fit(); b.book.update(); });
  const onResize = () => { fit(); b.book.update(); };
  addEventListener('resize', onResize);
  const count = root.querySelector('.fp-count')!;
  b.onTurn(i => { const last = b.count - 1; count.textContent = i === 0 ? 'Cover' : i >= last ? 'Back cover' : `${i} / ${last - 1}`; });
  root.querySelector('.fp-prev')!.addEventListener('click', () => b.prev());
  root.querySelector('.fp-next')!.addEventListener('click', () => b.next());

  const close = () => {
    removeEventListener('resize', onResize);
    removeEventListener('keydown', onEsc);
    detachZoom(); detachBookZoom(); dropBackdrop();
    b.destroy();
    root.remove();
    document.body.style.overflow = '';
  };
  const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  addEventListener('keydown', onEsc);
  root.querySelector('.fp-close')!.addEventListener('click', close);
  (root.querySelector('.fp-close') as HTMLButtonElement).focus();
  return close;
}
