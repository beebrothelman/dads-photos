Two small models that run on the phone. Both are Apache 2.0 (LICENSE-Apache-2.0).

- `subject.tflite`: what a photo is of, as 1,024 numbers. Two photos of one thing from different sides come out close. MobileNet v1,
  `mobilenet_v1_1.0_224_quant_embedding_extractor.tflite` from github.com/google-coral/test_data (commit 104342d2d348), unchanged.
- `rating.tflite`: how good a photo looks, 1 to 10, learned from people's ratings of 250,000 photos (NIMA). From
  github.com/idealo/image-quality-assessment, Copyright 2018 idealo internet GmbH, `weights_mobilenet_aesthetic_0.07.hdf5`. Changed: made into
  a TensorFlow Lite file with 8-bit weights, and the ten output shares are averaged into one rating.
  Made with TensorFlow 2.22 and `_experimental_disable_per_channel_quantization_for_dense_layers`, without which the app's reader (2.16.1)
  can't open it.
