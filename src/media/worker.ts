/// <reference lib="webworker" />
// Image processing off the main thread, so the builder stays responsive with large photos.
import { ImageError, processImage, type Turn } from './pipeline';

self.onmessage = async (e: MessageEvent<{ id: number; file: Blob; turn?: Turn }>) => {
  const { id, file, turn } = e.data;
  try {
    const r = await processImage(file, turn ?? 0);
    (self as unknown as Worker).postMessage({ id, ok: true, result: r }, [r.thumb.bytes.buffer, r.view.bytes.buffer, r.original.bytes.buffer] as Transferable[]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, ok: false, message: err instanceof ImageError ? err.message : 'This image could not be processed.' });
  }
};
