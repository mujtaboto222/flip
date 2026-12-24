// Owner-only PDF export. Pages are drawn with the viewer's own page HTML and styles, filled with the
// owner's decrypted photos (view size), then handed to the browser's "Save as PDF". Nothing is uploaded:
// the PDF is made on this computer.
import { caseStarts, pageHtml } from '../../viewer/render';
import { place } from '../../viewer/book';
import '../../viewer/book.css';
import { paperVars } from '../../shared/paper';
import type { Manifest, ManifestBody } from '../../shared/publish';
import { editedUrl } from './cases';
import { parseEditKey } from '../../shared/edit';

export async function exportPdf(uid: string, body: ManifestBody, assetIds: string[], onProgress?: (done: number, total: number) => void) {
  const m: Manifest = { ...body, pid: 'local', vid: 'local', assets: Object.fromEntries(assetIds.map(a => [a, 'local'])) };
  const starts = caseStarts(m.pages);
  const holder = document.createElement('div');
  holder.className = 'book print-book';
  for (const [k, v] of Object.entries({ '--accent': m.design.accent, ...paperVars(m.design.page, m.design.accent) })) holder.style.setProperty(k, v);
  holder.dataset.font = m.design.font ?? 'light';
  holder.innerHTML = m.pages.map((p, i) => `<div class="page">${pageHtml(p, i, { m, caseStarts: starts, watermark: null }).html}</div>`).join('');
  holder.querySelectorAll('[data-goto]').forEach(a => a.removeAttribute('href'));
  document.body.append(holder);
  try {
    const imgs = [...holder.querySelectorAll<HTMLImageElement>('img[data-asset]')];
    let done = 0;
    onProgress?.(0, imgs.length);
    for (const img of imgs) {
      img.src = await editedUrl(uid, img.dataset.asset!, 'view', parseEditKey(img.dataset.edit));
      place(img);
      await img.decode().catch(() => undefined);
      onProgress?.(++done, imgs.length);
    }
    await Promise.all([...holder.querySelectorAll<HTMLImageElement>('img.cv-art')].map(i => i.decode().catch(() => undefined)));
    await new Promise<void>(resolve => {
      addEventListener('afterprint', () => resolve(), { once: true });
      print();
      setTimeout(resolve, 120_000);       // some browsers never fire afterprint
    });
  } finally {
    holder.remove();
  }
}
