# Profile eye model

`public/models/profile-eye.onnx` finds the one visible eye in a side-profile photo, where the face mesh finds nothing.
It was trained by the owner on 150 of their own profile photos (shrunk to 320 px) with `eye_model_training.ipynb`
(Colab; MobileNetV3-Small with a 5-number head). No photos are kept in this repository.

- Input `image`: 1×3×224×224 float, the upright photo stretched to 224×224, RGB scaled to 0..1, then ImageNet mean/std.
- Output `out`: 1×5 after a sigmoid: eye present (≥ 0.5 = yes), then the box centre x, centre y, width, height as fractions of the photo.
- On 30 photos it never saw: eye found 30/30, box overlap ≥ 50% on 77%, centre off by 3.2% of the photo. Pad the box when blurring.
- To improve it: label more photos (different people, lighting, hijab, tilted heads), run the notebook again, replace the .onnx and update the sha256 in `profile-eye.json`.
