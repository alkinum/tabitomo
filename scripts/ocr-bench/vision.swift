// Reads the same photos with Apple Vision: vision <photos.json> <result.jsonl>
import Foundation
import ImageIO
import Vision

let arguments = CommandLine.arguments
let photos = try JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: arguments[1]))) as! [[String: Any]]
let languages = ["zh": "zh-Hans", "zh-Hant": "zh-Hant", "ja": "ja-JP", "ko": "ko-KR", "fr": "fr-FR", "es": "es-ES", "en": "en-US"]
var rows: [Data] = []
for photo in photos {
  try autoreleasepool {
    let language = photo["lang"] as! String
    guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: photo["file"] as! String) as CFURL, nil),
          let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
            kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 1920,
          ] as CFDictionary) else { fatalError("Cannot open \(photo["id"]!)") }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    request.recognitionLanguages = [languages[language] ?? language]
    let start = Date()
    try VNImageRequestHandler(cgImage: image).perform([request])
    let ms = Date().timeIntervalSince(start) * 1000
    let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    rows.append(try JSONSerialization.data(withJSONObject: ["id": photo["id"]!, "lines": lines, "ms": ms]))
  }
}
try Data(rows.joined(separator: [10])).write(to: URL(fileURLWithPath: arguments[2]))
