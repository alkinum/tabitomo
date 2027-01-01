#pragma once

// PP-OCR text detection and recognition on ONNX Runtime. Plain C++ without UIKit,
// so scripts/ocr-bench can measure the code that ships in the app.

#include <array>
#include <cstdint>
#include <memory>
#include <string>
#include <vector>

namespace tabitomo {

/// Upright RGBA pixels. Row 0 is the top of the picture.
struct OcrImage {
  int width = 0;
  int height = 0;
  std::vector<uint8_t> rgba;
};

struct OcrPoint {
  float x = 0;
  float y = 0;
};

/// A rotated rectangle. `angle` is in degrees, clockwise on screen.
struct OcrBox {
  float cx = 0;
  float cy = 0;
  float width = 0;
  float height = 0;
  float angle = 0;
  float score = 0;
  /// Top left, top right, bottom right, bottom left in reading direction.
  std::array<OcrPoint, 4> corners() const;
};

struct OcrLine {
  OcrBox box;
  std::string text;
  float confidence = 0;
};

/// Defaults were chosen with scripts/ocr-bench. See .agents/mobile-model-assets.md.
struct OcrOptions {
  /// Longest side given to the detector. Smaller pictures are not enlarged.
  int detectorMaxSide = 1280;
  float detectorThreshold = 0.2f;
  float detectorBoxThreshold = 0.45f;
  float detectorUnclipRatio = 1.4f;
  int maxLines = 300;
  /// Lines are padded to at least this width before recognition.
  int recognizerMinWidth = 160;
  int recognizerMaxWidth = 3200;
  /// Lines below this mean character confidence are dropped.
  float minConfidence = 0.7f;
  /// Threads for the detector.
  int detectorThreads = 2;
  /// Lines recognized at the same time, each on one thread.
  int recognizerWorkers = 2;
};

struct OcrTimings {
  double detectMs = 0;
  double recognizeMs = 0;
  int lines = 0;
};

/// Decode photos to this longest side. 2560 was no more accurate and used more memory.
constexpr int kOcrMaxImageSide = 1920;

class PpOcr {
 public:
  PpOcr(const std::string &detectorPath, const std::string &recognizerPath,
        const std::string &dictionaryPath, const OcrOptions &options);
  ~PpOcr();
  PpOcr(const PpOcr &) = delete;
  PpOcr &operator=(const PpOcr &) = delete;

  std::vector<OcrLine> recognize(const OcrImage &image, OcrTimings *timings = nullptr) const;

 private:
  struct Impl;
  std::unique_ptr<Impl> impl_;
};

}  // namespace tabitomo
