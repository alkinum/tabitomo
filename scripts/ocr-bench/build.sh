#!/bin/sh
# Builds the benchmark around the OCR source of the app. Needs "pod install".
set -eu
here=$(cd "$(dirname "$0")" && pwd)
root=$here/../..
out=${1:?usage: build.sh <output folder>}
ort=$root/apps/mobile/ios/Pods/onnxruntime-c/onnxruntime.xcframework/macos-arm64_x86_64
ocr=$root/packages/tabitomo-native-local-models/ios
mkdir -p "$out"
clang++ -std=c++20 -O3 -fobjc-arc -Wall -F"$ort" -I"$ort/onnxruntime.framework/Headers" -I"$ocr" \
  "$here/bench.mm" "$ocr/PpOcr.cpp" -framework onnxruntime -framework Foundation -framework ImageIO \
  -framework CoreGraphics -framework Accelerate -framework CoreML -Wl,-rpath,"$ort" -o "$out/bench"
swiftc -O "$here/vision.swift" -o "$out/vision"
