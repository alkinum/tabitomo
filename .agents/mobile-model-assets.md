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

## Which model reads which language

[localModels.ts](../packages/tabitomo-core/src/localModels.ts) makes the choice for Web and iOS.

- **Photos:** PP-OCR first for Chinese, Cantonese, Japanese and English. Apple Vision first for every other language it supports, with PP-OCR as the backup for Latin letters. PP-OCR v6 has no Hangul, Cyrillic, Arabic, Thai or Indic letters, so Web reports an error for those languages.
- **Speech:** SenseVoice handles Chinese, Cantonese, English, Japanese and Korean. With any other source language, iOS uses Whisper if it is installed and Web explains the limit. A language fixed in Settings wins.
- **"auto" means the source language.** On two-second clips, detection picked the right language for 6 (Whisper) and 7 (SenseVoice) of 24 Japanese clips, and for 18 and 19 of 24 Korean clips.

## Measurements

Measured in January 2027 on an M5 Max Mac with the pinned files. **They compare models with each other. They are not iPhone speeds, and no iPhone figures exist yet.** Use `pnpm ios:model-benchmark` for those.

### OCR accuracy

F1 on 540 photos that were not used to choose settings. Characters count for Chinese, Japanese and Korean, words for other languages. The average leaves out Korean, which PP-OCR v6 cannot read.

| Reader | Size | Average | Japanese | Signs (ja) | Receipts (ja) | Street (zh) | Dense (zh) | French | Spanish | Receipts (en) | Street (en) | Korean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Small, before the rewrite | 31 MB | 64.4 | 58.6 | 71.7 | 91.8 | 62.8 | 81.6 | 44.0 | 45.6 | 79.3 | 44.0 | 29.3 |
| **Small** | **31 MB** | **84.4** | 85.0 | 86.6 | 93.8 | 83.4 | 94.7 | 91.7 | 85.0 | 79.6 | 59.6 | 30.9 |
| Medium | 139 MB | 85.4 | 86.5 | 88.9 | 94.9 | 83.8 | 95.1 | 92.0 | 84.6 | 84.3 | 58.7 | 32.4 |
| Tiny detector, Small recognizer | 23 MB | 82.9 | 83.8 | 84.7 | 93.1 | 79.4 | 91.7 | 91.3 | 84.3 | 81.5 | 56.6 | 29.7 |
| Tiny | 6 MB | 70.3 | 53.8 | 50.7 | 71.3 | 73.6 | 88.3 | 88.1 | 79.7 | 79.0 | 48.1 | 27.7 |
| Apple Vision | 0 | 77.7 | 77.2 | 83.7 | 94.5 | 53.9 | 81.9 | 93.2 | 85.7 | 79.5 | 49.5 | 88.7 |

Small is the best fit. Medium gains one point for 4.5 times the download, about 3.5 times the time and 1.17 GB at its peak, which older iPhones may not allow. Small peaks at 467 MB. Tiny has no kana.

### OCR settings

The defaults in [PpOcr.h](../packages/tabitomo-native-local-models/ios/PpOcr.h) come from a separate set of 540 photos.

- **Speed:** the rewrite took the median from 339 to 187 ms and the slowest tenth from 894 to 289 ms.
- **Detector side 1280:** 960 loses about 5 points on dense signs. 1536 and 1920 add 0.1 to 0.3. The app uses 960 when iOS allows it less than 1 GB.
- **Memory arena off:** the same speed, with a peak of 597 instead of 850 MB over 12 photos and 55 instead of 438 MB afterwards.
- **CPU, not Core ML:** Core ML halved detection (about 62 against 141 ms) but recognition took about 230 instead of 28 ms.

### Speech

Error rate in percent on 24 FLEURS recordings per language: words for English, French and Spanish, characters for the rest. 24 recordings are enough to see large differences only.

| Model | en | zh | ja | ko | fr | es | yue |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Whisper Base, before | 10.9 | 45.6 | 26.9 | 24.1 | 29.9 | 9.9 | 37.8 |
| Whisper Base | 10.9 | 37.9 | 22.8 | 11.7 | 29.7 | 10.3 | 30.1 |
| SenseVoice Small | 6.7 | 9.1 | 7.8 | 9.4 | 98 | 97 | 36.5 |

- Whisper often writes Traditional characters where the reference is Simplified, which counts as an error here.
- sherpa-onnx 1.13.4 drops characters that Whisper splits across tokens. `WriteWideTokens` (iOS) and `wideTokens` (Web) work around it. Version 2 fixes this but has no iOS build.
- With two threads, a 3-second clip took 143 ms with Whisper and 58 ms with SenseVoice. Peak memory was about 785 and 950 MB. The app frees the models in the background and when iOS reports low memory.

## Measure again

- **On an iPhone:** `pnpm ios:install-device`, then `pnpm ios:model-benchmark --device <id>` with the phone connected and unlocked. It reports load time, first run, median and slowest of 10 runs, memory and temperature for all three models and Apple Vision. `--photo` uses your own photo, which is deleted from the app afterwards.
- **OCR accuracy on a Mac:** after `pod install`, the scripts in [scripts/ocr-bench](../scripts/ocr-bench) run the app's own OCR code. `--det` and `--rec` take any PP-OCR model folder holding `inference.onnx`, and for the recognizer `dict.txt`.

```sh
python3 scripts/ocr-bench/prepare.py /tmp/ocr-photos      # CC-OCR and JaWildText, about 1.5 GB
sh scripts/ocr-bench/build.sh /tmp/ocr-bin
/tmp/ocr-bin/bench /tmp/ocr-photos/test.json /tmp/ocr-photos/small.jsonl --det <folder> --rec <folder> --jobs 4 --threads 1 --workers 1
/tmp/ocr-bin/vision /tmp/ocr-photos/test.json /tmp/ocr-photos/vision.jsonl
python3 scripts/ocr-bench/score.py /tmp/ocr-photos/test.json /tmp/ocr-photos/small.jsonl /tmp/ocr-photos/vision.jsonl
```

Leave out `--jobs`, `--threads` and `--workers` when timing. Choose settings on `dev.json` and report `test.json`.

## Verification

- `rtk pnpm test:mobile:model-assets --offline` checks the bundled pins and required runtime files.
- `rtk pnpm test:mobile:model-assets` downloads and verifies all eight files. Budget about 431 MB.
- `rtk env IOS_SMOKE_SCENES=settings-model-pack-install,local-model-runtime-smoke pnpm test:mobile:ios-smoke` exercises native installation, failed replacement, actual downloads and inference in a disposable simulator. To skip the download, set `IOS_SMOKE_MODEL_DIR` to a folder with one subfolder per pack id. The files pass the same checks. Its synthetic audio and deterministic OCR fixture check runtime wiring. Accuracy and speed are covered above.

The optional `models:publish-mobile` utility targets operator-provided mirrors only. It requires an explicit HTTPS origin and a bucket for uploads. Its dry run writes to `output/mirror-manifests`. It neither changes bundled pins nor provisions infrastructure. The normal app and test workflow do not need a Cloudflare account.
