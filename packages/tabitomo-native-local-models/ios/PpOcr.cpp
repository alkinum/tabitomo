#include "PpOcr.h"

#include <Accelerate/Accelerate.h>
#include <pthread/qos.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <exception>
#include <fstream>
#include <limits>
#include <mutex>
#include <numeric>
#include <stdexcept>
#include <thread>

#include "onnxruntime_cxx_api.h"

namespace tabitomo {
namespace {

constexpr int kLineHeight = 48;
constexpr float kPi = 3.14159265358979f;

double Milliseconds(std::chrono::steady_clock::time_point since) {
  return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - since).count();
}

Ort::Env &Environment() {
  static Ort::Env environment(ORT_LOGGING_LEVEL_ERROR, "tabitomo-ocr");
  return environment;
}

/// vImage averages all source pixels. Point sampling drops thin strokes of small text.
OcrImage Resize(const OcrImage &image, int width, int height) {
  OcrImage output;
  output.width = width;
  output.height = height;
  output.rgba.resize(static_cast<size_t>(width) * height * 4);
  vImage_Buffer source{const_cast<uint8_t *>(image.rgba.data()), static_cast<vImagePixelCount>(image.height),
                       static_cast<vImagePixelCount>(image.width), static_cast<size_t>(image.width) * 4};
  vImage_Buffer target{output.rgba.data(), static_cast<vImagePixelCount>(height),
                       static_cast<vImagePixelCount>(width), static_cast<size_t>(width) * 4};
  if (vImageScale_ARGB8888(&source, &target, nullptr, kvImageNoFlags) != kvImageNoError) {
    throw std::runtime_error("Could not resize the image for PP-OCR.");
  }
  return output;
}

float Cross(const OcrPoint &o, const OcrPoint &a, const OcrPoint &b) {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

std::vector<OcrPoint> ConvexHull(std::vector<OcrPoint> points) {
  std::sort(points.begin(), points.end(), [](const OcrPoint &a, const OcrPoint &b) {
    return a.x < b.x || (a.x == b.x && a.y < b.y);
  });
  if (points.size() < 3) return points;
  std::vector<OcrPoint> hull(points.size() * 2);
  size_t size = 0;
  for (const OcrPoint &point : points) {
    while (size >= 2 && Cross(hull[size - 2], hull[size - 1], point) <= 0) --size;
    hull[size++] = point;
  }
  const size_t lower = size + 1;
  for (size_t index = points.size() - 1; index-- > 0;) {
    while (size >= lower && Cross(hull[size - 2], hull[size - 1], points[index]) <= 0) --size;
    hull[size++] = points[index];
  }
  hull.resize(size - 1);
  return hull;
}

/// The smallest rectangle around the points, with the angle folded to -45°…45°.
OcrBox MinimumBox(const std::vector<OcrPoint> &points) {
  const std::vector<OcrPoint> hull = ConvexHull(points);
  OcrBox best;
  float bestArea = std::numeric_limits<float>::max();
  for (size_t index = 0; index < hull.size(); ++index) {
    const OcrPoint &a = hull[index];
    const OcrPoint &b = hull[(index + 1) % hull.size()];
    const float length = std::hypot(b.x - a.x, b.y - a.y);
    if (length < 1e-3f) continue;
    const float ux = (b.x - a.x) / length, uy = (b.y - a.y) / length;
    float minU = std::numeric_limits<float>::max(), maxU = -minU, minV = minU, maxV = -minU;
    for (const OcrPoint &point : hull) {
      const float u = point.x * ux + point.y * uy;
      const float v = -point.x * uy + point.y * ux;
      minU = std::min(minU, u); maxU = std::max(maxU, u);
      minV = std::min(minV, v); maxV = std::max(maxV, v);
    }
    const float area = (maxU - minU) * (maxV - minV);
    if (area >= bestArea) continue;
    bestArea = area;
    const float u = (minU + maxU) / 2, v = (minV + maxV) / 2;
    best.cx = u * ux - v * uy;
    best.cy = u * uy + v * ux;
    best.width = maxU - minU;
    best.height = maxV - minV;
    best.angle = std::atan2(uy, ux) * 180 / kPi;
  }
  while (best.angle > 45) { best.angle -= 90; std::swap(best.width, best.height); }
  while (best.angle <= -45) { best.angle += 90; std::swap(best.width, best.height); }
  return best;
}

std::vector<OcrBox> FindBoxes(const float *scores, int mapWidth, int mapHeight, float scaleX, float scaleY,
                              const OcrOptions &options) {
  std::vector<uint8_t> visited(static_cast<size_t>(mapWidth) * mapHeight, 0);
  std::vector<OcrBox> boxes;
  std::vector<int> region;
  std::vector<OcrPoint> edge;
  for (int start = 0; start < mapWidth * mapHeight; ++start) {
    if (visited[start] || scores[start] < options.detectorThreshold) continue;
    region.assign(1, start);
    edge.clear();
    visited[start] = 1;
    double sum = 0;
    for (size_t cursor = 0; cursor < region.size(); ++cursor) {
      const int index = region[cursor];
      const int x = index % mapWidth, y = index / mapWidth;
      sum += scores[index];
      bool inside = true;
      for (int dy = -1; dy <= 1; ++dy) {
        for (int dx = -1; dx <= 1; ++dx) {
          const int nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= mapWidth || ny >= mapHeight) { inside = false; continue; }
          const int next = ny * mapWidth + nx;
          if (scores[next] < options.detectorThreshold) { inside = false; continue; }
          if (visited[next]) continue;
          visited[next] = 1;
          region.push_back(next);
        }
      }
      if (inside) continue;
      // Pixel corners, in image coordinates, so that a one-pixel stroke has an area.
      for (const auto &corner : {std::array<int, 2>{0, 0}, {1, 0}, {0, 1}, {1, 1}}) {
        edge.push_back({(x + corner[0]) * scaleX, (y + corner[1]) * scaleY});
      }
    }
    const float score = static_cast<float>(sum / region.size());
    if (region.size() < 6 || score < options.detectorBoxThreshold) continue;
    OcrBox box = MinimumBox(edge);
    if (box.width < 2 || box.height < 2) continue;
    // The detector marks the core of a line. Grow it back to the full glyphs.
    const float grow = box.width * box.height * options.detectorUnclipRatio / (2 * (box.width + box.height));
    box.width += 2 * grow;
    box.height += 2 * grow;
    box.score = score;
    boxes.push_back(box);
  }
  return boxes;
}

/// Groups lines into rows, then reads each row from left to right. Columns of
/// vertical text are read from right to left. A pairwise "same row" comparison is
/// not a valid ordering for std::sort.
std::vector<OcrBox> InReadingOrder(std::vector<OcrBox> boxes) {
  const auto vertical = [](const OcrBox &box) { return box.height > box.width * 1.5f; };
  std::stable_sort(boxes.begin(), boxes.end(), [](const OcrBox &a, const OcrBox &b) { return a.cy < b.cy; });
  std::vector<OcrBox> ordered;
  ordered.reserve(boxes.size());
  std::vector<uint8_t> used(boxes.size(), 0);
  for (size_t first = 0; first < boxes.size(); ++first) {
    if (used[first]) continue;
    std::vector<OcrBox> row;
    for (size_t index = first; index < boxes.size(); ++index) {
      if (used[index] || vertical(boxes[index]) != vertical(boxes[first])) continue;
      const float reach = std::min(boxes[index].height, boxes[first].height) * 0.5f;
      if (std::abs(boxes[index].cy - boxes[first].cy) > reach) continue;
      used[index] = 1;
      row.push_back(boxes[index]);
    }
    const bool columns = vertical(row.front());
    std::stable_sort(row.begin(), row.end(), [columns](const OcrBox &a, const OcrBox &b) {
      return columns ? a.cx > b.cx : a.cx < b.cx;
    });
    ordered.insert(ordered.end(), row.begin(), row.end());
  }
  return ordered;
}

/// Half-size copies of the picture. Large text is sampled from a smaller copy,
/// which avoids aliasing when a tall line is reduced to 48 pixels.
struct Pyramid {
  const OcrImage *base;
  std::vector<OcrImage> smaller;

  explicit Pyramid(const OcrImage &image, float largestLine) : base(&image) {
    const OcrImage *current = &image;
    for (float height = largestLine; height > kLineHeight * 2 && std::min(current->width, current->height) > 64; height /= 2) {
      smaller.push_back(Resize(*current, current->width / 2, current->height / 2));
      current = &smaller.back();
    }
  }
  Pyramid(const Pyramid &) = delete;

  const OcrImage &level(float lineHeight) const {
    const OcrImage *image = base;
    for (size_t index = 0; index < smaller.size() && lineHeight > kLineHeight * 2; ++index, lineHeight /= 2) {
      image = &smaller[index];
    }
    return *image;
  }
};

struct LineShape {
  bool vertical;
  int contentWidth;
  int inputWidth;
};

LineShape ShapeOf(const OcrBox &box, const OcrOptions &options) {
  const bool vertical = box.height >= box.width * 1.5f;
  const float length = vertical ? box.height : box.width;
  const float thickness = std::max(1.0f, vertical ? box.width : box.height);
  const int natural = std::max(8, static_cast<int>(std::ceil(kLineHeight * length / thickness)));
  const int content = std::min(options.recognizerMaxWidth, natural);
  // The network reduces the width by eight.
  const int input = std::max(options.recognizerMinWidth, (content + 7) / 8 * 8);
  return {vertical, content, input};
}

void SampleLine(const Pyramid &pyramid, const OcrImage &original, const OcrBox &box, const LineShape &shape, float *output) {
  const float thickness = shape.vertical ? box.width : box.height;
  const OcrImage &image = pyramid.level(thickness);
  const float scaleX = static_cast<float>(image.width) / original.width;
  const float scaleY = static_cast<float>(image.height) / original.height;
  const float radians = box.angle * kPi / 180;
  const float cosine = std::cos(radians), sine = std::sin(radians);
  const size_t plane = static_cast<size_t>(kLineHeight) * shape.inputWidth;
  std::fill(output, output + plane * 3, 0.0f);
  const float stepU = 1.0f / shape.contentWidth, stepV = 1.0f / kLineHeight;
  for (int y = 0; y < kLineHeight; ++y) {
    const float v = (y + 0.5f) * stepV - 0.5f;
    for (int x = 0; x < shape.contentWidth; ++x) {
      const float u = (x + 0.5f) * stepU - 0.5f;
      // A vertical line is turned a quarter counterclockwise, as in training.
      const float across = (shape.vertical ? -v : u) * box.width;
      const float down = (shape.vertical ? u : v) * box.height;
      const float sourceX = std::clamp((box.cx + across * cosine - down * sine) * scaleX - 0.5f, 0.0f, image.width - 1.0f);
      const float sourceY = std::clamp((box.cy + across * sine + down * cosine) * scaleY - 0.5f, 0.0f, image.height - 1.0f);
      const int x0 = static_cast<int>(sourceX), y0 = static_cast<int>(sourceY);
      const int x1 = std::min(x0 + 1, image.width - 1), y1 = std::min(y0 + 1, image.height - 1);
      const float fx = sourceX - x0, fy = sourceY - y0;
      const uint8_t *top = image.rgba.data() + static_cast<size_t>(y0) * image.width * 4;
      const uint8_t *bottom = image.rgba.data() + static_cast<size_t>(y1) * image.width * 4;
      float *pixel = output + static_cast<size_t>(y) * shape.inputWidth + x;
      for (int channel = 0; channel < 3; ++channel) {
        // The models were trained on blue, green, red.
        const int from = 2 - channel;
        const float above = top[x0 * 4 + from] * (1 - fx) + top[x1 * 4 + from] * fx;
        const float below = bottom[x0 * 4 + from] * (1 - fx) + bottom[x1 * 4 + from] * fx;
        pixel[plane * channel] = (above * (1 - fy) + below * fy) / 127.5f - 1.0f;
      }
    }
  }
}

}  // namespace

std::array<OcrPoint, 4> OcrBox::corners() const {
  const float radians = angle * kPi / 180;
  const float ux = std::cos(radians) * width / 2, uy = std::sin(radians) * width / 2;
  const float vx = -std::sin(radians) * height / 2, vy = std::cos(radians) * height / 2;
  return {{{cx - ux - vx, cy - uy - vy}, {cx + ux - vx, cy + uy - vy},
           {cx + ux + vx, cy + uy + vy}, {cx - ux + vx, cy - uy + vy}}};
}

struct PpOcr::Impl {
  OcrOptions options;
  Ort::Session detector;
  Ort::Session recognizer;
  std::string detectorInput, detectorOutput, recognizerInput, recognizerOutput;
  std::vector<std::string> characters;

  static Ort::SessionOptions Threads(int count) {
    Ort::SessionOptions session;
    session.SetIntraOpNumThreads(std::max(1, count));
    session.SetInterOpNumThreads(1);
    session.SetGraphOptimizationLevel(GraphOptimizationLevel::ORT_ENABLE_ALL);
    // Every photo and line has its own size. The arena and the pattern cache keep
    // a block for each size: 438 MB after twelve photos, against 55 MB without.
    session.DisableCpuMemArena();
    session.DisableMemPattern();
    return session;
  }

  Impl(const std::string &detectorPath, const std::string &recognizerPath, const std::string &dictionaryPath,
       const OcrOptions &value)
      : options(value),
        detector(Environment(), detectorPath.c_str(), Threads(value.detectorThreads)),
        recognizer(Environment(), recognizerPath.c_str(), Threads(1)) {
    Ort::AllocatorWithDefaultOptions allocator;
    detectorInput = detector.GetInputNameAllocated(0, allocator).get();
    detectorOutput = detector.GetOutputNameAllocated(0, allocator).get();
    recognizerInput = recognizer.GetInputNameAllocated(0, allocator).get();
    recognizerOutput = recognizer.GetOutputNameAllocated(0, allocator).get();
    std::ifstream dictionary(dictionaryPath);
    if (!dictionary.is_open()) throw std::runtime_error("Could not open the PP-OCR character dictionary.");
    std::string line;
    while (std::getline(dictionary, line)) {
      if (!line.empty() && line.back() == '\r') line.pop_back();
      characters.push_back(line);
    }
    if (characters.empty()) throw std::runtime_error("The PP-OCR character dictionary is empty.");
  }

  std::vector<OcrBox> detect(const OcrImage &image) {
    const float scale = std::min(1.0f, static_cast<float>(options.detectorMaxSide) / std::max(image.width, image.height));
    const int width = std::max(32, static_cast<int>(std::round(image.width * scale / 32)) * 32);
    const int height = std::max(32, static_cast<int>(std::round(image.height * scale / 32)) * 32);
    const OcrImage resized = Resize(image, width, height);
    const size_t plane = static_cast<size_t>(width) * height;
    std::vector<float> input(plane * 3);
    constexpr float mean[] = {0.485f, 0.456f, 0.406f};
    constexpr float deviation[] = {0.229f, 0.224f, 0.225f};
    for (int channel = 0; channel < 3; ++channel) {
      const uint8_t *source = resized.rgba.data() + (2 - channel);
      float *target = input.data() + plane * channel;
      const float factor = 1 / (255 * deviation[channel]), offset = mean[channel] / deviation[channel];
      for (size_t index = 0; index < plane; ++index) target[index] = source[index * 4] * factor - offset;
    }
    const std::array<int64_t, 4> shape{1, 3, height, width};
    const Ort::MemoryInfo memory = Ort::MemoryInfo::CreateCpu(OrtArenaAllocator, OrtMemTypeDefault);
    Ort::Value tensor = Ort::Value::CreateTensor<float>(memory, input.data(), input.size(), shape.data(), shape.size());
    const char *inputs[] = {detectorInput.c_str()};
    const char *outputs[] = {detectorOutput.c_str()};
    const auto result = detector.Run(Ort::RunOptions{nullptr}, inputs, &tensor, 1, outputs, 1);
    const auto map = result[0].GetTensorTypeAndShapeInfo().GetShape();
    if (map.size() < 3) throw std::runtime_error("PP-OCR detector returned an unsupported output shape.");
    const int mapHeight = static_cast<int>(map[map.size() - 2]), mapWidth = static_cast<int>(map[map.size() - 1]);
    std::vector<OcrBox> boxes = FindBoxes(result[0].GetTensorData<float>(), mapWidth, mapHeight,
                                          static_cast<float>(image.width) / mapWidth,
                                          static_cast<float>(image.height) / mapHeight, options);
    if (boxes.size() > static_cast<size_t>(options.maxLines)) {
      std::nth_element(boxes.begin(), boxes.begin() + options.maxLines, boxes.end(),
                       [](const OcrBox &a, const OcrBox &b) { return a.width * a.height > b.width * b.height; });
      boxes.resize(options.maxLines);
    }
    return InReadingOrder(std::move(boxes));
  }

  void decode(const float *values, int steps, int classes, OcrLine &line) const {
    int previous = 0, count = 0;
    double sum = 0;
    for (int step = 0; step < steps; ++step) {
      float confidence = 0;
      vDSP_Length index = 0;
      vDSP_maxvi(values + static_cast<size_t>(step) * classes, 1, &confidence, &index, static_cast<vDSP_Length>(classes));
      const int best = static_cast<int>(index);
      if (best != 0 && best != previous) {
        line.text += best <= static_cast<int>(characters.size()) ? characters[best - 1] : " ";
        sum += confidence;
        ++count;
      }
      previous = best;
    }
    line.confidence = count == 0 ? 0 : static_cast<float>(sum / count);
  }

  void read(const Pyramid &pyramid, const OcrImage &image, OcrLine &line) {
    const LineShape shape = ShapeOf(line.box, options);
    std::vector<float> input(static_cast<size_t>(3) * kLineHeight * shape.inputWidth);
    SampleLine(pyramid, image, line.box, shape, input.data());
    const std::array<int64_t, 4> dimensions{1, 3, kLineHeight, shape.inputWidth};
    const Ort::MemoryInfo memory = Ort::MemoryInfo::CreateCpu(OrtArenaAllocator, OrtMemTypeDefault);
    Ort::Value tensor = Ort::Value::CreateTensor<float>(memory, input.data(), input.size(), dimensions.data(), dimensions.size());
    const char *inputs[] = {recognizerInput.c_str()};
    const char *outputs[] = {recognizerOutput.c_str()};
    const auto result = recognizer.Run(Ort::RunOptions{nullptr}, inputs, &tensor, 1, outputs, 1);
    const auto output = result[0].GetTensorTypeAndShapeInfo().GetShape();
    if (output.size() != 3) throw std::runtime_error("PP-OCR recognizer returned an unsupported output shape.");
    decode(result[0].GetTensorData<float>(), static_cast<int>(output[1]), static_cast<int>(output[2]), line);
  }
};

PpOcr::PpOcr(const std::string &detectorPath, const std::string &recognizerPath,
             const std::string &dictionaryPath, const OcrOptions &options)
    : impl_(std::make_unique<Impl>(detectorPath, recognizerPath, dictionaryPath, options)) {}
PpOcr::~PpOcr() = default;

std::vector<OcrLine> PpOcr::recognize(const OcrImage &image, OcrTimings *timings) const {
  auto started = std::chrono::steady_clock::now();
  const std::vector<OcrBox> boxes = impl_->detect(image);
  if (timings != nullptr) timings->detectMs = Milliseconds(started);

  started = std::chrono::steady_clock::now();
  std::vector<OcrLine> lines(boxes.size());
  float largest = 0;
  for (size_t index = 0; index < boxes.size(); ++index) {
    lines[index].box = boxes[index];
    largest = std::max(largest, std::min(boxes[index].width, boxes[index].height));
  }
  const Pyramid pyramid(image, largest);

  // Longest lines first, so that no worker is left with a long line at the end.
  std::vector<size_t> order(lines.size());
  std::iota(order.begin(), order.end(), 0);
  std::sort(order.begin(), order.end(), [&](size_t a, size_t b) {
    return ShapeOf(boxes[a], impl_->options).inputWidth > ShapeOf(boxes[b], impl_->options).inputWidth;
  });
  std::atomic<size_t> next{0};
  std::mutex failureMutex;
  std::exception_ptr failure;
  const auto work = [&] {
    try {
      for (size_t index = next++; index < order.size(); index = next++) impl_->read(pyramid, image, lines[order[index]]);
    } catch (...) {
      const std::lock_guard<std::mutex> lock(failureMutex);
      if (!failure) failure = std::current_exception();
      next = order.size();
    }
  };
  std::vector<std::thread> helpers;
  const size_t workers = std::min<size_t>(std::max(1, impl_->options.recognizerWorkers), order.size());
  for (size_t index = 1; index < workers; ++index) {
    helpers.emplace_back([&work] {
      // A new thread does not inherit the priority of the person waiting.
      pthread_set_qos_class_self_np(QOS_CLASS_USER_INITIATED, 0);
      work();
    });
  }
  work();
  for (std::thread &helper : helpers) helper.join();
  if (failure) std::rethrow_exception(failure);

  const float minimum = impl_->options.minConfidence;
  lines.erase(std::remove_if(lines.begin(), lines.end(), [minimum](const OcrLine &line) {
    return line.text.empty() || line.confidence < minimum;
  }), lines.end());
  if (timings != nullptr) {
    timings->recognizeMs = Milliseconds(started);
    timings->lines = static_cast<int>(boxes.size());
  }
  return lines;
}

}  // namespace tabitomo
