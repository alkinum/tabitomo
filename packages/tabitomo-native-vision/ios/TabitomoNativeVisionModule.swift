import ExpoModulesCore
import ImageIO
import UIKit
import Vision

public final class TabitomoNativeVisionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TabitomoNativeVision")

    AsyncFunction("isAvailableAsync") { () -> Bool in
      return true
    }

    AsyncFunction("canReadLanguageAsync") { (language: String) -> Bool in
      return !Self.visionLanguages(for: language, request: Self.makeRequest()).isEmpty
    }

    AsyncFunction("recognizeTextAsync") { (imageUri: String, language: String, promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        self.recognizeText(imageUri: imageUri, language: language, promise: promise)
      }
    }
  }

  private static func makeRequest() -> VNRecognizeTextRequest {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    return request
  }

  /// Ask this iOS version which languages it reads. Newer versions read more.
  private static func visionLanguages(for language: String, request: VNRecognizeTextRequest) -> [String] {
    let wanted = language == "zh" ? "zh-Hans" : language
    let supported = (try? request.supportedRecognitionLanguages()) ?? []
    // Signs in Hong Kong use traditional characters, so yue-Hant goes first.
    return supported.filter { $0 == wanted || $0.hasPrefix(wanted + "-") }.sorted(by: >)
  }

  private func recognizeText(imageUri: String, language: String, promise: Promise) {
    guard let image = loadImage(imageUri: imageUri), let cgImage = image.cgImage else {
      promise.reject("ERR_IMAGE_LOAD_FAILED", "Could not load the image for native OCR.")
      return
    }

    let orientation = CGImagePropertyOrientation(image.imageOrientation)
    // Vision reports boxes in the upright image, not in the stored pixels.
    let sideways = [.left, .leftMirrored, .right, .rightMirrored].contains(orientation)
    let width = Double(sideways ? cgImage.height : cgImage.width)
    let height = Double(sideways ? cgImage.width : cgImage.height)

    let request = Self.makeRequest()
    let recognitionLanguages = Self.visionLanguages(for: language, request: request)
    // Vision reads only English when it has neither a language nor detection.
    if recognitionLanguages.isEmpty {
      request.automaticallyDetectsLanguage = true
    } else {
      request.recognitionLanguages = recognitionLanguages
    }

    let handler = VNImageRequestHandler(cgImage: cgImage, orientation: orientation, options: [:])

    do {
      try handler.perform([request])
    } catch {
      if !recognitionLanguages.isEmpty {
        request.recognitionLanguages = []
        request.automaticallyDetectsLanguage = true
        do {
          try handler.perform([request])
        } catch {
          promise.reject("ERR_TEXT_RECOGNITION_FAILED", error.localizedDescription)
          return
        }
      } else {
        promise.reject("ERR_TEXT_RECOGNITION_FAILED", error.localizedDescription)
        return
      }
    }

    let items = (request.results ?? []).compactMap { observation -> [String: Any]? in
      guard let candidate = observation.topCandidates(1).first else {
        return nil
      }

      let text = candidate.string.trimmingCharacters(in: .whitespacesAndNewlines)
      guard !text.isEmpty else {
        return nil
      }

      // Corners follow the reading direction, so a tilted line keeps its angle.
      let corners = [observation.topLeft, observation.topRight, observation.bottomRight, observation.bottomLeft]
        .map { (x: Double($0.x) * width, y: Double(1 - $0.y) * height) }
      let location = corners.flatMap { [$0.x, $0.y] }
      var boxWidth = hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y)
      var boxHeight = hypot(corners[3].x - corners[0].x, corners[3].y - corners[0].y)
      var angle = atan2(corners[1].y - corners[0].y, corners[1].x - corners[0].x) * 180 / .pi
      // Vertical text is a tall upright box, as in PP-OCR results.
      while angle > 45 { angle -= 90; swap(&boxWidth, &boxHeight) }
      while angle <= -45 { angle += 90; swap(&boxWidth, &boxHeight) }
      let rotateRect = [
        corners.reduce(0) { $0 + $1.x } / 4,
        corners.reduce(0) { $0 + $1.y } / 4,
        boxWidth,
        boxHeight,
        angle
      ]

      return [
        "text": text,
        "location": location,
        "rotate_rect": rotateRect
      ]
    }

    promise.resolve(items)
  }

  private func loadImage(imageUri: String) -> UIImage? {
    guard let url = URL(string: imageUri) else {
      return UIImage(contentsOfFile: imageUri)
    }

    if url.isFileURL {
      return UIImage(contentsOfFile: url.path)
    }

    guard let data = try? Data(contentsOf: url) else {
      return nil
    }
    return UIImage(data: data)
  }
}

private extension CGImagePropertyOrientation {
  init(_ orientation: UIImage.Orientation) {
    switch orientation {
    case .up:
      self = .up
    case .upMirrored:
      self = .upMirrored
    case .down:
      self = .down
    case .downMirrored:
      self = .downMirrored
    case .left:
      self = .left
    case .leftMirrored:
      self = .leftMirrored
    case .right:
      self = .right
    case .rightMirrored:
      self = .rightMirrored
    @unknown default:
      self = .up
    }
  }
}
