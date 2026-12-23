// Finds eyes with MediaPipe's face mesh, run on this device: the model and runtime are served by the app
// itself and no photo leaves the browser.
import { FaceLandmarker } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import { eyeBand } from '../../shared/eyes';
import { NO_EDIT, renderGeometry, type PhotoEdit } from '../../shared/edit';
import { toSource, type Mask } from '../../shared/privacy';

let landmarker: Promise<FaceLandmarker> | null = null;
const load = () => (landmarker ??= FaceLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
  baseOptions: { modelAssetPath: '/models/face_landmarker.task' }, runningMode: 'IMAGE', numFaces: 4,
  minFaceDetectionConfidence: 0.3, minFacePresenceConfidence: 0.3,
}).catch(e => { landmarker = null; throw e; }));

/** Covers for every face found, in the photo's own coordinates. The photo is turned upright as its edit says first. */
export async function findEyeMasks(photo: Blob, edit?: PhotoEdit): Promise<Mask[]> {
  const model = await load();
  const geo = { turn: edit?.turn ?? 0, flip: edit?.flip ?? false, angle: edit?.angle ?? 0 };
  const upright = await createImageBitmap(await renderGeometry(photo, { ...NO_EDIT, ...geo }));
  const source = await createImageBitmap(photo);
  try {
    return model.detect(upright).faceLandmarks.map(f => ({ ...toSource(eyeBand(f), source.width, source.height, geo), kind: 'pixel' as const }));
  } finally { upright.close(); source.close(); }
}
