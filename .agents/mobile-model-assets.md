# Mobile recognition models

The shipping source of truth is [apps/mobile/src/offlineModels.json](../apps/mobile/src/offlineModels.json). The historical R2 bucket and its DNS records were removed. The app does not use them. Earlier manifests under `output/model-manifests` are provenance records, not download links.

## Install path

Go to Settings → Offline. Choose the download for a specific pack, or use the Files picker to select all its runtime files together. Use the runtime names in the table if the upstream name differs. The app never accepts an arbitrary URL or folder as a model definition. No models download at startup.

| Pack | Runtime files | Bytes | Source |
| --- | --- | ---: | --- |
| Whisper Base int8 | `base-encoder.int8.onnx`, `base-decoder.int8.onnx`, `base-tokens.txt` | 160609290 | [sherpa-onnx conversion](https://huggingface.co/csukuangfj/sherpa-onnx-whisper-base) |
| SenseVoice Small int8 | `model.int8.onnx`, `tokens.txt` | 239549735 | [sherpa-onnx conversion](https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17) |
| PP-OCRv6 Small | `det.onnx`, `rec.onnx`, `dict.txt` | 31114837 | [detector](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_det_onnx), [recognizer](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx), [matching dictionary](https://huggingface.co/arankays/pp-ocrv6-small-onnx) |

Every file is pinned to a specific upstream revision, byte count and SHA-256 digest. Imported files pass the same checks as downloads. Installation stages files, verifies them, validates the native loader and replaces the previous pack only on success. The iOS digest routine hashes large files incrementally. Use Remove to unload and delete a pack. Binary files never enter encrypted settings or CloudKit. Model and runtime terms are separate. Check upstream licenses and distribution rights when changing artifacts.

The licenses screen includes [Whisper](https://github.com/openai/whisper/blob/main/LICENSE), [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR/blob/main/LICENSE), and the [SenseVoiceSmall weight terms and attribution](https://huggingface.co/FunAudioLLM/SenseVoiceSmall/blob/3199c999659c4c8ebc379e58ac0855ef11a6c676/MODEL_LICENSE.md). The separate FunASR MIT notice applies to code. The generation script verifies the pinned notices before bundling them.

## Verification

- `rtk pnpm test:mobile:model-assets --offline` checks the bundled pins and required runtime files.
- `rtk pnpm test:mobile:model-assets` downloads and verifies all eight files. Budget about 431 MB.
- `rtk env IOS_SMOKE_SCENES=settings-model-pack-install,local-model-runtime-smoke pnpm test:mobile:ios-smoke` exercises native installation, failed replacement, actual downloads and inference in a disposable simulator. Its synthetic audio and deterministic OCR fixture check runtime wiring. Accuracy, speed and memory on representative physical devices need separate evaluation.

The optional `models:publish-mobile` utility targets operator-provided mirrors only. It requires an explicit HTTPS origin and a bucket for uploads. Its dry run writes to `output/mirror-manifests`. It neither changes bundled pins nor provisions infrastructure. The normal app and test workflow do not need a Cloudflare account.
