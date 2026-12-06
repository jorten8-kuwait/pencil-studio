# On-device model assets

Vendored unmodified Google assets for local inference. See [Apache-2.0](../vendor/LICENSE) and the upstream model cards. No user data or API keys are used.

| Asset | Source | SHA-256 |
|---|---|---|
| Face Landmarker float16 v1 | [Bundle](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task), [Face Mesh model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MediaPipe%20Face%20Mesh%20V2.pdf), [task model index](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker#models), [bundle card and license](https://huggingface.co/litert-community/MediaPipe-FaceLandmarker) | 64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff |
| Selfie multiclass segmenter float32 v1 | [Model](https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite), [model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Multiclass%20Segmentation.pdf) | c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0 |
| MediaPipe Tasks Vision 0.10.21 | [npm package](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.21), declared Apache-2.0 | Runtime and WASM files under vendor/ |
