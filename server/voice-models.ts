// Whisper models (OpenAI), converted by onnx-community. Fixed to one version, with the fingerprint of every file.
export type VoiceModel = { id: string; label: string; about: string; repo: string; revision: string; files: { name: string; size: number; sha256: string }[] };
export const MODELS: VoiceModel[] = [
 {
  "id": "whisper-small",
  "label": "More accurate",
  "about": "Best for technical words. Recommended.",
  "repo": "onnx-community/whisper-small",
  "revision": "36050c46d777d46dc4b5f43f6d90574fc38f8732",
  "files": [
   {
    "name": "config.json",
    "size": 2227,
    "sha256": "457854d452f17661e197d74aee12b8e74fb75ba30ebfaa7426d0d61ea1e08a18"
   },
   {
    "name": "generation_config.json",
    "size": 3893,
    "sha256": "f538b28220c6a6d6f1af1458d4141cacb4ef4963df3de98a19490440c412ddf0"
   },
   {
    "name": "preprocessor_config.json",
    "size": 339,
    "sha256": "a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d"
   },
   {
    "name": "tokenizer.json",
    "size": 2480466,
    "sha256": "27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566"
   },
   {
    "name": "tokenizer_config.json",
    "size": 282683,
    "sha256": "2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce"
   },
   {
    "name": "onnx/encoder_model_quantized.onnx",
    "size": 92326160,
    "sha256": "a43a83f3c5361cd591cfa7c36f14b43cf7cb22f47a415cc14a8d557be800fa92"
   },
   {
    "name": "onnx/decoder_model_merged_quantized.onnx",
    "size": 156750845,
    "sha256": "ec07c3cbb64172c39791e26ee870a65ac22b458c36722bfe2776b3dbf741e0c9"
   }
  ]
 },
 {
  "id": "whisper-base",
  "label": "Lighter and faster",
  "about": "Smaller, but makes more small mistakes.",
  "repo": "onnx-community/whisper-base",
  "revision": "27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c",
  "files": [
   {
    "name": "config.json",
    "size": 2243,
    "sha256": "f4d0608f7d918166da7edb3e188de5ef1bfe70d9802e785d271fd88111e9cf4b"
   },
   {
    "name": "generation_config.json",
    "size": 3832,
    "sha256": "61070cf8de25b1e9256e8e102ded49d8d24a8369ed36ef84fdf21549e68125a0"
   },
   {
    "name": "preprocessor_config.json",
    "size": 339,
    "sha256": "a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d"
   },
   {
    "name": "tokenizer.json",
    "size": 2480466,
    "sha256": "27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566"
   },
   {
    "name": "tokenizer_config.json",
    "size": 282682,
    "sha256": "2e036e4dbacfdeb7242c7d4ec4149f4a16e86026048f94d1637e3a8ee9c6a573"
   },
   {
    "name": "onnx/encoder_model_quantized.onnx",
    "size": 23201314,
    "sha256": "5862993336bf33acd23736071aae2b32261d3b1b2f37780194460d4ef974dd46"
   },
   {
    "name": "onnx/decoder_model_merged_quantized.onnx",
    "size": 53693315,
    "sha256": "fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b"
   }
  ]
 }
];

// Kokoro (hexgrad, Apache 2.0), converted by onnx-community: the narrator of Suprasuta Audiobook Studio, at the version used there.
const KOKORO = { repo: 'onnx-community/Kokoro-82M-v1.0-ONNX', revision: '1939ad2a8e416c0acfeecc08a694d14ef25f2231' }, small = [{ name: 'config.json', size: 44, sha256: 'df34b4f930b23447cd4dc410fabfb42eb3f24e803e6c3f97d618fb359380a36f' }, { name: 'tokenizer.json', size: 3497, sha256: '77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34' }, { name: 'tokenizer_config.json', size: 113, sha256: 'be1cb066d6ef6b074b3f15e6a6dd21ac88ff3cdaedf325f0aaed686c70f75d20' }];
export const NARRATOR_MODELS: VoiceModel[] = [
  { id: 'kokoro-full', label: 'Studio', about: 'The full voice.', ...KOKORO, files: [...small, { name: 'onnx/model.onnx', size: 325532232, sha256: '8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb' }] },
  { id: 'kokoro-small', label: 'Compact', about: 'Very close to it, and much smaller.', ...KOKORO, files: [...small, { name: 'onnx/model_quantized.onnx', size: 92361116, sha256: 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478' }] },
];
