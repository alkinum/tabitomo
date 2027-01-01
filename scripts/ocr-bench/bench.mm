// Runs the OCR of the iOS app on a folder of photos, on this Mac.
// bench <photos.json> <result.jsonl> --det <model folder> --rec <model folder> [--option value]...
#import <Foundation/Foundation.h>
#import <ImageIO/ImageIO.h>
#import <CoreGraphics/CoreGraphics.h>
#include <mach/mach.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <fstream>
#include <map>
#include <mutex>
#include <thread>

#include "PpOcr.h"

using Clock = std::chrono::steady_clock;
static double Ms(Clock::time_point since) { return std::chrono::duration<double, std::milli>(Clock::now() - since).count(); }

// Same steps as LoadImage in TabitomoLocalModelsBridge.mm.
static tabitomo::OcrImage Load(NSString *path) {
  CGImageSourceRef source = CGImageSourceCreateWithURL((__bridge CFURLRef)[NSURL fileURLWithPath:path], nil);
  if (source == nil) throw std::runtime_error("cannot open the photo");
  NSDictionary *options = @{(id)kCGImageSourceCreateThumbnailFromImageAlways : @YES,
                            (id)kCGImageSourceCreateThumbnailWithTransform : @YES,
                            (id)kCGImageSourceShouldCacheImmediately : @YES,
                            (id)kCGImageSourceThumbnailMaxPixelSize : @(tabitomo::kOcrMaxImageSide)};
  CGImageRef image = CGImageSourceCreateThumbnailAtIndex(source, 0, (__bridge CFDictionaryRef)options);
  CFRelease(source);
  if (image == nil) throw std::runtime_error("cannot decode the photo");
  tabitomo::OcrImage out;
  out.width = static_cast<int>(CGImageGetWidth(image));
  out.height = static_cast<int>(CGImageGetHeight(image));
  out.rgba.resize(static_cast<size_t>(out.width) * out.height * 4);
  CGColorSpaceRef space = CGColorSpaceCreateDeviceRGB();
  CGContextRef context = CGBitmapContextCreate(out.rgba.data(), out.width, out.height, 8, out.width * 4, space,
                                               static_cast<uint32_t>(kCGImageAlphaPremultipliedLast) | kCGBitmapByteOrder32Big);
  CGColorSpaceRelease(space);
  CGContextDrawImage(context, CGRectMake(0, 0, out.width, out.height), image);
  CGContextRelease(context);
  CGImageRelease(image);
  return out;
}

int main(int argc, const char **argv) {
  @autoreleasepool {
    std::map<std::string, std::string> given;
    for (int i = 3; i + 1 < argc; i += 2) given[argv[i] + 2] = argv[i + 1];
    if (argc < 3 || !given.count("det") || !given.count("rec")) {
      fprintf(stderr, "bench <photos.json> <result.jsonl> --det <folder> --rec <folder> [--jobs n] [--threads n] "
                      "[--workers n] [--det-side n] [--thresh x] [--box x] [--unclip x] [--conf x]\n");
      return 1;
    }
    auto number = [&](const char *key, double fallback) { return given.count(key) ? atof(given[key].c_str()) : fallback; };
    tabitomo::OcrOptions options;
    options.detectorMaxSide = static_cast<int>(number("det-side", options.detectorMaxSide));
    options.detectorThreshold = number("thresh", options.detectorThreshold);
    options.detectorBoxThreshold = number("box", options.detectorBoxThreshold);
    options.detectorUnclipRatio = number("unclip", options.detectorUnclipRatio);
    options.minConfidence = number("conf", options.minConfidence);
    options.detectorThreads = static_cast<int>(number("threads", options.detectorThreads));
    options.recognizerWorkers = static_cast<int>(number("workers", options.recognizerWorkers));

    NSData *list = [NSData dataWithContentsOfFile:@(argv[1])];
    NSArray<NSDictionary *> *photos = list ? [NSJSONSerialization JSONObjectWithData:list options:0 error:nil] : nil;
    if (photos == nil) { fprintf(stderr, "cannot read %s\n", argv[1]); return 1; }
    const auto loading = Clock::now();
    const tabitomo::PpOcr ocr(given["det"] + "/inference.onnx", given["rec"] + "/inference.onnx", given["rec"] + "/dict.txt", options);
    const double loadMs = Ms(loading);

    std::ofstream out(argv[2]);
    std::mutex lock;
    std::atomic<NSUInteger> next{0};
    std::atomic<int> failures{0};
    const auto work = [&] {
      for (NSUInteger i = next++; i < photos.count; i = next++) @autoreleasepool {
        NSString *name = photos[i][@"id"];
        try {
          const auto image = Load(photos[i][@"file"]);
          tabitomo::OcrTimings timings;
          const auto started = Clock::now();
          const auto lines = ocr.recognize(image, &timings);
          const double ms = Ms(started);
          NSMutableArray *texts = [NSMutableArray array];
          for (const auto &line : lines) [texts addObject:@(line.text.c_str()) ?: @""];
          NSData *row = [NSJSONSerialization dataWithJSONObject:@{@"id" : name, @"lines" : texts, @"ms" : @(ms),
                                                                  @"detectMs" : @(timings.detectMs), @"recognizeMs" : @(timings.recognizeMs)}
                                                        options:0 error:nil];
          const std::lock_guard<std::mutex> guard(lock);
          out.write(static_cast<const char *>(row.bytes), row.length) << "\n";
        } catch (const std::exception &error) {
          ++failures;
          fprintf(stderr, "%s: %s\n", name.UTF8String, error.what());
        }
      }
    };
    std::vector<std::thread> threads;
    for (int i = 0; i < std::max(1, static_cast<int>(number("jobs", 1))); ++i) threads.emplace_back(work);
    for (auto &thread : threads) thread.join();

    task_vm_info_data_t memory;
    mach_msg_type_number_t count = TASK_VM_INFO_COUNT;
    task_info(mach_task_self(), TASK_VM_INFO, reinterpret_cast<task_info_t>(&memory), &count);
    printf("loaded in %.0f ms, peak memory %lld MB, %d failed\n", loadMs, memory.ledger_phys_footprint_peak >> 20, failures.load());
    return failures > 0;
  }
}
