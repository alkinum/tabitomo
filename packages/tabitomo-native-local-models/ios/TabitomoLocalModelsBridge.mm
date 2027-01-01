#import "TabitomoLocalModelsBridge.h"

#import <ImageIO/ImageIO.h>
#import <UIKit/UIKit.h>

#include "PpOcr.h"
#include <os/proc.h>
#include <sherpa-onnx/c-api/c-api.h>

#include <algorithm>
#include <cstdint>
#include <fstream>
#include <limits>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <vector>

namespace {

NSString *const kLocalModelsErrorDomain = @"io.alkinum.tabitomo.local-models";

void SetError(NSError **error, NSInteger code, NSString *message) {
  if (error == nullptr) return;
  *error = [NSError errorWithDomain:kLocalModelsErrorDomain
                               code:code
                           userInfo:@{NSLocalizedDescriptionKey: message}];
}

NSString *StringFromException(const std::exception &exception) {
  return [NSString stringWithUTF8String:exception.what()] ?: @"Native model inference failed.";
}

std::string StdString(NSString *value) {
  return value.UTF8String == nullptr ? std::string() : std::string(value.UTF8String);
}

bool FileExists(const std::string &path) {
  return [[NSFileManager defaultManager] fileExistsAtPath:[NSString stringWithUTF8String:path.c_str()]];
}

std::string JoinPath(const std::string &root, const std::string &name) {
  if (root.empty()) return name;
  return root.back() == '/' ? root + name : root + "/" + name;
}

std::string RequiredFile(const std::string &root, const std::string &name) {
  const std::string path = JoinPath(root, name);
  if (!FileExists(path)) {
    throw std::runtime_error("The verified model pack is missing " + name + ". Download the model again.");
  }
  return path;
}

struct AsrOptions {
  std::string modelId;
  std::string root;
  std::string language;
  std::string task;
  bool useITN = true;

  bool whisper() const { return modelId == "whisper-base"; }
  bool sameModel(const AsrOptions &other) const { return modelId == other.modelId && root == other.root; }
  bool operator==(const AsrOptions &) const = default;
};

struct AsrRecognizerHandle {
  AsrOptions options;
  const SherpaOnnxOfflineRecognizer *recognizer = nullptr;

  ~AsrRecognizerHandle() {
    if (recognizer != nullptr) SherpaOnnxDestroyOfflineRecognizer(recognizer);
  }
};

std::mutex gAsrMutex;
std::unique_ptr<AsrRecognizerHandle> gAsrRecognizer;

// A Whisper token is a run of bytes, and one Chinese, Japanese or Korean
// character often takes two tokens. sherpa-onnx 1.13.4 removes invalid UTF-8
// from each token before joining them, which deletes those characters (fixed
// upstream in 2.0). Give it a vocabulary with every byte stored as the
// character of the same number, and put the bytes back together afterwards.
NSString *WriteWideTokens(const std::string &path) {
  std::ifstream input(path);
  NSMutableString *output = [NSMutableString string];
  std::string line;
  while (std::getline(input, line)) {
    const size_t space = line.rfind(' ');
    if (space == std::string::npos) continue;
    NSData *bytes = [[NSData alloc] initWithBase64EncodedString:@(line.substr(0, space).c_str()) options:0];
    if (bytes == nil) {
      // The official file has one empty entry, written as "=".
      [output appendFormat:@"%s\n", line.c_str()];
      continue;
    }
    NSString *wide = [[NSString alloc] initWithData:bytes encoding:NSISOLatin1StringEncoding];
    [output appendFormat:@"%@%s\n",
        [[wide dataUsingEncoding:NSUTF8StringEncoding] base64EncodedStringWithOptions:0], line.c_str() + space];
  }
  NSString *target = [NSTemporaryDirectory() stringByAppendingPathComponent:
      [NSString stringWithFormat:@"tabitomo-tokens-%@.txt", NSUUID.UUID.UUIDString]];
  if (output.length == 0 || ![output writeToFile:target atomically:YES encoding:NSUTF8StringEncoding error:nil]) {
    throw std::runtime_error("Could not prepare the Whisper vocabulary.");
  }
  return target;
}

NSString *TextFromWideBytes(const char *wide) {
  NSData *bytes = [@(wide) dataUsingEncoding:NSISOLatin1StringEncoding allowLossyConversion:YES];
  NSString *text = nil;
  // A recording that reaches the token limit can end inside a character.
  [NSString stringEncodingForData:bytes
                  encodingOptions:@{
                    NSStringEncodingDetectionSuggestedEncodingsKey: @[@(NSUTF8StringEncoding)],
                    NSStringEncodingDetectionUseOnlySuggestedEncodingsKey: @YES,
                    NSStringEncodingDetectionAllowLossyKey: @YES,
                    NSStringEncodingDetectionLossySubstitutionKey: @"",
                  }
                  convertedString:&text
              usedLossyConversion:nil];
  return text ?: @"";
}

/// `config` keeps pointers to `options`, so `options` has to outlive it.
void SetWhisperOptions(SherpaOnnxOfflineRecognizerConfig &config, const AsrOptions &options) {
  config.model_config.whisper.language = options.language == "auto" ? "" : options.language.c_str();
  config.model_config.whisper.task = options.task == "translate" ? "translate" : "transcribe";
}

std::unique_ptr<AsrRecognizerHandle> CreateAsrRecognizer(const AsrOptions &options) {
  SherpaOnnxOfflineRecognizerConfig config{};
  config.feat_config.sample_rate = 16000;
  config.feat_config.feature_dim = 80;
  config.model_config.num_threads = 2;
  config.model_config.provider = "cpu";
  config.model_config.debug = 0;
  config.decoding_method = "greedy_search";
  config.max_active_paths = 4;

  std::string tokens;
  std::string encoder;
  std::string decoder;
  std::string model;
  NSString *temporaryTokens = nil;

  if (options.whisper()) {
    encoder = RequiredFile(options.root, "base-encoder.int8.onnx");
    decoder = RequiredFile(options.root, "base-decoder.int8.onnx");
    temporaryTokens = WriteWideTokens(RequiredFile(options.root, "base-tokens.txt"));
    tokens = StdString(temporaryTokens);
    config.model_config.whisper.encoder = encoder.c_str();
    config.model_config.whisper.decoder = decoder.c_str();
    SetWhisperOptions(config, options);
  } else if (options.modelId == "sensevoice-small") {
    model = RequiredFile(options.root, "model.int8.onnx");
    tokens = RequiredFile(options.root, "tokens.txt");
    config.model_config.sense_voice.model = model.c_str();
    config.model_config.sense_voice.language = options.language.empty() ? "auto" : options.language.c_str();
    config.model_config.sense_voice.use_itn = options.useITN ? 1 : 0;
  } else {
    throw std::runtime_error("Unsupported offline speech model: " + options.modelId + ".");
  }

  config.model_config.tokens = tokens.c_str();
  const SherpaOnnxOfflineRecognizer *recognizer = SherpaOnnxCreateOfflineRecognizer(&config);
  if (temporaryTokens != nil) [NSFileManager.defaultManager removeItemAtPath:temporaryTokens error:nil];
  if (recognizer == nullptr) {
    throw std::runtime_error("sherpa-onnx could not load the verified model files.");
  }
  return std::unique_ptr<AsrRecognizerHandle>(new AsrRecognizerHandle{options, recognizer});
}

/// Call with gAsrMutex held.
AsrRecognizerHandle &GetAsrRecognizer(const AsrOptions &options) {
  if (gAsrRecognizer != nullptr && gAsrRecognizer->options == options) return *gAsrRecognizer;
  if (gAsrRecognizer != nullptr && gAsrRecognizer->options.sameModel(options) && options.whisper()) {
    // Whisper takes the language and task for each recording. Keep the model loaded.
    SherpaOnnxOfflineRecognizerConfig config{};
    SetWhisperOptions(config, options);
    SherpaOnnxOfflineRecognizerSetConfig(gAsrRecognizer->recognizer, &config);
    gAsrRecognizer->options = options;
    return *gAsrRecognizer;
  }
  // Release the old model first. Two of them can exceed the memory limit.
  gAsrRecognizer.reset();
  gAsrRecognizer = CreateAsrRecognizer(options);
  return *gAsrRecognizer;
}

NSString *DecodeSamples(const AsrRecognizerHandle &handle, int32_t sampleRate, const float *samples, size_t count) {
  const SherpaOnnxOfflineRecognizer *recognizer = handle.recognizer;
  const SherpaOnnxOfflineStream *stream = SherpaOnnxCreateOfflineStream(recognizer);
  if (stream == nullptr) throw std::runtime_error("sherpa-onnx could not create a recognition stream.");
  SherpaOnnxAcceptWaveformOffline(stream, sampleRate, samples, static_cast<int32_t>(count));
  SherpaOnnxDecodeOfflineStream(recognizer, stream);
  const SherpaOnnxOfflineRecognizerResult *result = SherpaOnnxGetOfflineStreamResult(stream);
  NSString *text = @"";
  if (result != nullptr && result->text != nullptr) {
    text = handle.options.whisper() ? TextFromWideBytes(result->text) : @(result->text) ?: @"";
  }
  if (result != nullptr) SherpaOnnxDestroyOfflineRecognizerResult(result);
  SherpaOnnxDestroyOfflineStream(stream);
  return text;
}

// Whisper reads one 30-second window and ignores the rest. Cut longer
// recordings at the quietest moment near the end of each window.
size_t NextWhisperCut(const float *samples, size_t start, size_t total, size_t sampleRate) {
  const size_t window = sampleRate * 28;
  if (total - start <= window) return total;
  const size_t frame = sampleRate / 10;
  size_t cut = start + window;
  float quietest = std::numeric_limits<float>::max();
  for (size_t at = start + sampleRate * 20; at + frame <= start + window; at += frame) {
    float energy = 0;
    for (size_t index = at; index < at + frame; ++index) energy += samples[index] * samples[index];
    if (energy < quietest) {
      quietest = energy;
      cut = at + frame / 2;
    }
  }
  return cut;
}

// Chinese, Japanese, Thai and similar scripts are written without spaces.
bool UsesWordSpaces(unichar character) {
  return character < 0x0E00 || (character >= 0xAC00 && character <= 0xD7AF);
}

void AppendTranscript(NSMutableString *transcript, NSString *part) {
  NSString *text = [part stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
  if (text.length == 0) return;
  if (transcript.length > 0 && UsesWordSpaces([transcript characterAtIndex:transcript.length - 1])
      && UsesWordSpaces([text characterAtIndex:0])) {
    [transcript appendString:@" "];
  }
  [transcript appendString:text];
}

/// Decodes at the size PP-OCR uses, with the camera orientation applied. A full
/// 48-megapixel photo would take 190 MB.
tabitomo::OcrImage LoadOcrImage(NSString *path) {
  CGImageSourceRef source = CGImageSourceCreateWithURL((__bridge CFURLRef)[NSURL fileURLWithPath:path], nullptr);
  if (source == nullptr) throw std::runtime_error("Could not load the image for PP-OCR.");
  NSDictionary *options = @{
    (id)kCGImageSourceCreateThumbnailFromImageAlways: @YES,
    (id)kCGImageSourceCreateThumbnailWithTransform: @YES,
    (id)kCGImageSourceShouldCache: @NO,
    (id)kCGImageSourceThumbnailMaxPixelSize: @(tabitomo::kOcrMaxImageSide),
  };
  CGImageRef image = CGImageSourceCreateThumbnailAtIndex(source, 0, (__bridge CFDictionaryRef)options);
  CFRelease(source);
  if (image == nullptr) throw std::runtime_error("Could not decode the image pixels for PP-OCR.");

  tabitomo::OcrImage output;
  output.width = static_cast<int>(CGImageGetWidth(image));
  output.height = static_cast<int>(CGImageGetHeight(image));
  output.rgba.assign(static_cast<size_t>(output.width) * output.height * 4, 255);
  CGColorSpaceRef colorSpace = CGColorSpaceCreateDeviceRGB();
  CGContextRef context = CGBitmapContextCreate(
      output.rgba.data(), output.width, output.height, 8, output.width * 4, colorSpace,
      static_cast<uint32_t>(kCGImageAlphaNoneSkipLast) | static_cast<uint32_t>(kCGBitmapByteOrder32Big));
  CGColorSpaceRelease(colorSpace);
  // Row 0 of a bitmap context is already the top of the image.
  if (context != nullptr) CGContextDrawImage(context, CGRectMake(0, 0, output.width, output.height), image);
  CGImageRelease(image);
  if (context == nullptr) throw std::runtime_error("Could not allocate the PP-OCR image buffer.");
  CGContextRelease(context);
  return output;
}

/// Callers use the pixel size of the file, not the size it was decoded to.
double FileScale(NSString *path, const tabitomo::OcrImage &image) {
  CGImageSourceRef source = CGImageSourceCreateWithURL((__bridge CFURLRef)[NSURL fileURLWithPath:path], nullptr);
  if (source == nullptr) return 1;
  NSDictionary *properties = CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(source, 0, nullptr));
  CFRelease(source);
  const double longest = std::max([properties[(id)kCGImagePropertyPixelWidth] doubleValue],
                                  [properties[(id)kCGImagePropertyPixelHeight] doubleValue]);
  return longest > 0 ? longest / std::max(image.width, image.height) : 1;
}

std::mutex gOcrMutex;
std::string gOcrKey;
std::unique_ptr<tabitomo::PpOcr> gOcr;

/// Call with gOcrMutex held.
const tabitomo::PpOcr &GetOcr(const std::string &root) {
  tabitomo::OcrOptions options;
  // The detector needs about 600 MB for a moment at 1280 pixels and 350 MB at 960.
  // The simulator has no limit and reports 0.
  const size_t available = os_proc_available_memory();
  if (available > 0 && available < 1'000'000'000) options.detectorMaxSide = 960;
  // Lines are shared out one at a time, so the slower cores help and never hold up the faster ones.
  options.recognizerWorkers = static_cast<int>(std::clamp<NSInteger>(NSProcessInfo.processInfo.activeProcessorCount - 2, 1, 4));
  const std::string key = root + "\n" + std::to_string(options.detectorMaxSide);
  if (gOcr == nullptr || gOcrKey != key) {
    gOcr.reset();
    gOcr = std::make_unique<tabitomo::PpOcr>(
        RequiredFile(root, "det.onnx"), RequiredFile(root, "rec.onnx"), RequiredFile(root, "dict.txt"), options);
    gOcrKey = key;
  }
  return *gOcr;
}

}  // namespace

@implementation TabitomoLocalModelsBridge

+ (BOOL)isAvailable {
  return YES;
}

+ (BOOL)validateModel:(NSString *)modelId
             rootPath:(NSString *)rootPath
             language:(NSString *)language
                 task:(NSString *)task
               useITN:(BOOL)useITN
                error:(NSError **)error {
  try {
    if ([modelId isEqualToString:@"ppocr-v6-small"]) {
      std::lock_guard<std::mutex> lock(gOcrMutex);
      (void)GetOcr(StdString(rootPath));
    } else {
      std::lock_guard<std::mutex> lock(gAsrMutex);
      (void)GetAsrRecognizer({StdString(modelId), StdString(rootPath), StdString(language), StdString(task), static_cast<bool>(useITN)});
    }
    return YES;
  } catch (const std::exception &exception) {
    SetError(error, 1, StringFromException(exception));
    return NO;
  }
}

+ (NSString *)transcribeFloat32PCM:(NSData *)pcmData
                        sampleRate:(NSInteger)sampleRate
                           modelId:(NSString *)modelId
                          rootPath:(NSString *)rootPath
                          language:(NSString *)language
                              task:(NSString *)task
                             useITN:(BOOL)useITN
                             error:(NSError **)error {
  try {
    if (pcmData.length == 0 || pcmData.length % sizeof(float) != 0) {
      throw std::runtime_error("The offline speech PCM buffer is empty or invalid.");
    }
    const size_t sampleCount = pcmData.length / sizeof(float);
    if (sampleCount > static_cast<size_t>(std::numeric_limits<int32_t>::max())) {
      throw std::runtime_error("The recording is too long for offline speech recognition.");
    }

    std::lock_guard<std::mutex> lock(gAsrMutex);
    const AsrRecognizerHandle &handle = GetAsrRecognizer(
        {StdString(modelId), StdString(rootPath), StdString(language), StdString(task), static_cast<bool>(useITN)});
    const float *samples = static_cast<const float *>(pcmData.bytes);
    NSMutableString *transcript = [NSMutableString string];
    for (size_t start = 0; start < sampleCount;) {
      const size_t end = handle.options.whisper()
          ? NextWhisperCut(samples, start, sampleCount, static_cast<size_t>(sampleRate)) : sampleCount;
      AppendTranscript(transcript, DecodeSamples(
          handle, static_cast<int32_t>(sampleRate), samples + start, end - start));
      start = end;
    }
    return transcript;
  } catch (const std::exception &exception) {
    SetError(error, 2, StringFromException(exception));
    return nil;
  }
}

+ (NSArray<NSDictionary<NSString *, id> *> *)recognizeTextAtPath:(NSString *)imagePath
                                                         modelId:(NSString *)modelId
                                                         rootPath:(NSString *)rootPath
                                                            error:(NSError **)error {
  try {
    if (![modelId isEqualToString:@"ppocr-v6-small"]) throw std::runtime_error("Unsupported PP-OCR model.");
    const tabitomo::OcrImage image = LoadOcrImage(imagePath);
    const double scale = FileScale(imagePath, image);
    std::lock_guard<std::mutex> lock(gOcrMutex);
    const std::vector<tabitomo::OcrLine> lines = GetOcr(StdString(rootPath)).recognize(image);
    NSMutableArray<NSDictionary<NSString *, id> *> *items = [NSMutableArray arrayWithCapacity:lines.size()];
    for (const tabitomo::OcrLine &line : lines) {
      NSString *text = [NSString stringWithUTF8String:line.text.c_str()];
      if (text.length == 0) continue;
      NSMutableArray<NSNumber *> *location = [NSMutableArray arrayWithCapacity:8];
      for (const tabitomo::OcrPoint &corner : line.box.corners()) {
        [location addObject:@(corner.x * scale)];
        [location addObject:@(corner.y * scale)];
      }
      [items addObject:@{
        @"text": text,
        @"confidence": @(line.confidence),
        @"location": location,
        @"rotate_rect": @[@(line.box.cx * scale), @(line.box.cy * scale), @(line.box.width * scale),
                          @(line.box.height * scale), @(line.box.angle)],
      }];
    }
    return items;
  } catch (const std::exception &exception) {
    SetError(error, 3, StringFromException(exception));
    return nil;
  }
}

+ (void)unloadModel:(NSString *)modelId rootPath:(NSString *)rootPath {
  const std::string root = StdString(rootPath);
  if ([modelId isEqualToString:@"ppocr-v6-small"]) {
    std::lock_guard<std::mutex> lock(gOcrMutex);
    if (gOcrKey.starts_with(root + "\n")) gOcr.reset();
  } else {
    std::lock_guard<std::mutex> lock(gAsrMutex);
    if (gAsrRecognizer != nullptr && gAsrRecognizer->options.root == root) gAsrRecognizer.reset();
  }
}

+ (void)unloadAllModels {
  {
    std::lock_guard<std::mutex> lock(gOcrMutex);
    gOcr.reset();
  }
  std::lock_guard<std::mutex> lock(gAsrMutex);
  gAsrRecognizer.reset();
}

@end
