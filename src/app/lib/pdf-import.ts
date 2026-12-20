// Turn a PDF into a flipbook: each page is drawn to an image on this computer (pdf.js, Apache-2.0), then
// encrypted and uploaded like a photo. The PDF itself never leaves the computer.
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { MAX_SHEETS, type Sheet } from '../../shared/portfolio';
import { addPhoto } from './cases';

GlobalWorkerOptions.workerSrc = workerUrl;

export const MAX_PDF_BYTES = 80 * 1024 * 1024;
const EDGE = 2000;   // longest side of each page image before the photo pipeline makes its sizes

export class PdfImportError extends Error {}

export async function pdfToSheets(uid: string, file: File, onProgress: (done: number, total: number) => void): Promise<Sheet[]> {
  if (file.type && file.type !== 'application/pdf') throw new PdfImportError('Choose a PDF file.');
  if (file.size > MAX_PDF_BYTES) throw new PdfImportError('This PDF is larger than 80 MB.');
  const data = new Uint8Array(await file.arrayBuffer());
  const task = getDocument({
    data, enableXfa: false,
    cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdfjs/standard_fonts/', wasmUrl: '/pdfjs/wasm/',
  });
  const doc = await task.promise.catch(() => { throw new PdfImportError('This PDF could not be opened. If it has a password, remove it and try again.'); });
  try {
    const total = doc.numPages;
    if (total > MAX_SHEETS) throw new PdfImportError(`This PDF has ${total} pages. Books made from a PDF can have up to ${MAX_SHEETS}.`);
    const sheets: Sheet[] = [];
    onProgress(0, total);
    for (let n = 1; n <= total; n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: EDGE / Math.max(base.width, base.height) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      const blob = await new Promise<Blob>((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new PdfImportError('A page could not be drawn.')), 'image/jpeg', 0.92));
      canvas.width = canvas.height = 0;   // free the pixels
      page.cleanup();
      const { assetId, photo } = await addPhoto(uid, blob);
      sheets.push({ assetId, w: photo.view.w, h: photo.view.h });
      onProgress(n, total);
    }
    return sheets;
  } finally {
    void task.destroy();
  }
}
