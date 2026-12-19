/// <reference lib="webworker" />
// Image processing off the main thread, so the builder stays responsive with large photos.
import { ImageError, processImage } from './pipeline';

self.onmessage = async (e: MessageEvent<{ id: number; file: Blob }>) => {
  const { id, file } = e.data;
  try {
    const r = await processImage(file);
    (self as unknown as Worker).postMessage({ id, ok: true, result: r }, [r.thumb.bytes.buffer, r.view.bytes.buffer, r.original.bytes.buffer] as Transferable[]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, ok: false, message: err instanceof ImageError ? err.message : 'This image could not be processed.' });
  }
};
