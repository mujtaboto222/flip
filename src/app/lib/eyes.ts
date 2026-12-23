// Finds eyes on this device with two models served by the app, so no photo leaves the browser: MediaPipe's
// face mesh, and the owner's own eye finder for side profiles, where the mesh is unreliable.
import { FaceLandmarker } from '@mediapipe/tasks-vision';
import * as ort from 'onnxruntime-web/wasm';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import { boxAround, eyeBand } from '../../shared/eyes';
import { NO_EDIT, renderGeometry, type PhotoEdit } from '../../shared/edit';
import { toSource, type Mask } from '../../shared/privacy';
import { toTensor } from '../../organizer/model';

let landmarker: Promise<FaceLandmarker> | null = null;
const load = () => (landmarker ??= FaceLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
  baseOptions: { modelAssetPath: '/models/face_landmarker.task' }, runningMode: 'IMAGE', numFaces: 4,
  minFaceDetectionConfidence: 0.3, minFacePresenceConfidence: 0.3,
}).catch(e => { landmarker = null; throw e; }));

// The profile eye finder: one 224x224 photo (squeezed, not cropped) in; eye present, centre x, y, width, height out.
let profileModel: Promise<ort.InferenceSession> | null = null;
function loadProfile() {
  ort.env.wasm.wasmPaths = { wasm: ortWasm };
  ort.env.wasm.numThreads = 1;
  return (profileModel ??= ort.InferenceSession.create('/models/profile-eye.onnx', { executionProviders: ['wasm'] })
    .catch(e => { profileModel = null; throw e; }));
}

async function profileEye(upright: ImageBitmap) {
  const session = await loadProfile(), S = 224;
  const ctx = new OffscreenCanvas(S, S).getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(upright, 0, 0, S, S);
  const data = toTensor(ctx.getImageData(0, 0, S, S).data, S, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]);
  const out = (await session.run({ image: new ort.Tensor('float32', data, [1, 3, S, S]) })).out!.data as Float32Array;
  return out[0]! >= 0.5 ? boxAround(out[1]!, out[2]!, out[3]!, out[4]!) : null;
}

/**
 * Covers for every eye found, in the photo's own coordinates. The photo is turned upright as its edit says first.
 * profile: a photo sorted as Profile, where the profile model looks as well. It is not used elsewhere: on
 * other views it reports an eye with confidence in the wrong place.
 */
export async function findEyeMasks(photo: Blob, edit?: PhotoEdit, { profile = false } = {}): Promise<Mask[]> {
  const model = await load();
  const geo = { turn: edit?.turn ?? 0, flip: edit?.flip ?? false, angle: edit?.angle ?? 0 };
  const upright = await createImageBitmap(await renderGeometry(photo, { ...NO_EDIT, ...geo }));
  const source = await createImageBitmap(photo);
  try {
    const boxes = model.detect(upright).faceLandmarks.map(eyeBand);
    if (profile) { const eye = await profileEye(upright); if (eye) boxes.push(eye); }
    return boxes.map(b => ({ ...toSource(b, source.width, source.height, geo), kind: 'pixel' as const }));
  } finally { upright.close(); source.close(); }
}
