import AVFoundation
import CryptoKit
import ExpoModulesCore
import UIKit

public final class TabitomoNativeLocalModelsModule: Module {
  private var memoryWarning: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("TabitomoNativeLocalModels")

    // A loaded model takes up to 900 MB. iOS ends large apps in the background
    // first, and loading again takes less than a second.
    OnCreate {
      self.memoryWarning = NotificationCenter.default.addObserver(
        forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: nil
      ) { _ in Self.unloadAllModels() }
    }

    OnAppEntersBackground {
      Self.unloadAllModels()
    }

    OnDestroy {
      if let memoryWarning = self.memoryWarning {
        NotificationCenter.default.removeObserver(memoryWarning)
      }
    }

    AsyncFunction("isAvailableAsync") { () -> Bool in
      TabitomoLocalModelsBridge.isAvailable()
    }

    // Keep hundreds of MB of model weights out of the JS heap. The caller only
    // receives the digest, and compares it with the catalog bundled in the app.
    AsyncFunction("fileDigestAsync") { (fileUri: String, promise: Promise) in
      DispatchQueue.global(qos: .utility).async {
        do {
          let url = URL(fileURLWithPath: try self.filePath(fileUri)).resolvingSymlinksInPath()
          let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("tabitomo-model-pack-downloads", isDirectory: true).resolvingSymlinksInPath()
          guard url.path.hasPrefix(cache.path + "/") else { throw LocalModelError.invalidPath }
          let handle = try FileHandle(forReadingFrom: url)
          defer { try? handle.close() }
          var hash = SHA256()
          while let chunk = try autoreleasepool(invoking: { try handle.read(upToCount: 1 << 20) }), !chunk.isEmpty {
            hash.update(data: chunk)
          }
          promise.resolve(hash.finalize().map { String(format: "%02x", $0) }.joined())
        } catch {
          promise.reject("ERR_MODEL_INTEGRITY", "Could not verify model data. Retry the installation.")
        }
      }
    }

    AsyncFunction("validateModelPackAsync") {
      (modelId: String, modelRootUri: String, options: [String: Any], promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        do {
          let speech = SpeechOptions(options)
          try TabitomoLocalModelsBridge.validateModel(
            modelId,
            rootPath: try self.filePath(modelRootUri),
            language: speech.language,
            task: speech.task,
            useITN: speech.useITN
          )
          promise.resolve([
            "modelId": modelId,
            "runtime": modelId == "ppocr-v6-small" ? "onnxruntime-mobile" : "sherpa-onnx-ios",
            "valid": true,
          ])
        } catch {
          promise.reject("ERR_LOCAL_MODEL_VALIDATION", error.localizedDescription)
        }
      }
    }

    AsyncFunction("transcribeAudioAsync") {
      (audioUri: String, modelId: String, modelRootUri: String, options: [String: Any], promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        let startedAt = Date()
        do {
          let audioPath = try self.filePath(audioUri)
          let rootPath = try self.filePath(modelRootUri)
          let pcm = try self.loadMonoFloat32PCM(path: audioPath, sampleRate: 16_000)
          let speech = SpeechOptions(options)
          let text = try TabitomoLocalModelsBridge.transcribeFloat32PCM(
            pcm,
            sampleRate: 16_000,
            modelId: modelId,
            rootPath: rootPath,
            language: speech.language,
            task: speech.task,
            useITN: speech.useITN
          )
          promise.resolve([
            "text": text,
            "runtime": "sherpa-onnx-ios",
            "modelId": modelId,
            "durationMs": Int(Date().timeIntervalSince(startedAt) * 1000),
          ])
        } catch {
          promise.reject("ERR_LOCAL_ASR", error.localizedDescription)
        }
      }
    }

    AsyncFunction("recognizeTextAsync") { (imageUri: String, modelId: String, modelRootUri: String, promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        let startedAt = Date()
        do {
          let imagePath = try self.filePath(imageUri)
          let rootPath = try self.filePath(modelRootUri)
          let items = try TabitomoLocalModelsBridge.recognizeText(
            atPath: imagePath,
            modelId: modelId,
            rootPath: rootPath
          )
          promise.resolve([
            "items": items,
            "runtime": "onnxruntime-mobile",
            "modelId": modelId,
            "durationMs": Int(Date().timeIntervalSince(startedAt) * 1000),
          ])
        } catch {
          promise.reject("ERR_LOCAL_OCR", error.localizedDescription)
        }
      }
    }

    // For benchmarks on a real iPhone. Xcode shows the same footprint figure.
    AsyncFunction("deviceLoadAsync") { () -> [String: Int] in
      var info = task_vm_info_data_t()
      var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
      let status = withUnsafeMutablePointer(to: &info) {
        $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
          task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
        }
      }
      let megabyte = 1_048_576
      return [
        "usedMB": status == KERN_SUCCESS ? Int(info.phys_footprint) / megabyte : 0,
        "peakMB": status == KERN_SUCCESS ? Int(info.ledger_phys_footprint_peak) / megabyte : 0,
        "availableMB": Int(os_proc_available_memory()) / megabyte,
        "thermalState": ProcessInfo.processInfo.thermalState.rawValue,
      ]
    }

    AsyncFunction("unloadModelAsync") { (modelId: String, modelRootUri: String) in
      if let rootPath = try? self.filePath(modelRootUri) {
        TabitomoLocalModelsBridge.unloadModel(modelId, rootPath: rootPath)
      }
    }
  }

  private static func unloadAllModels() {
    DispatchQueue.global(qos: .utility).async { TabitomoLocalModelsBridge.unloadAllModels() }
  }

  private func filePath(_ value: String) throws -> String {
    if let url = URL(string: value), url.isFileURL {
      return url.path
    }
    guard !value.isEmpty else {
      throw LocalModelError.invalidPath
    }
    return value
  }

  private func loadMonoFloat32PCM(path: String, sampleRate: Double) throws -> Data {
    let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
    let sourceFormat = file.processingFormat
    guard let targetFormat = AVAudioFormat(
      commonFormat: .pcmFormatFloat32,
      sampleRate: sampleRate,
      channels: 1,
      interleaved: false
    ), let converter = AVAudioConverter(from: sourceFormat, to: targetFormat) else {
      throw LocalModelError.audioConversionFailed
    }

    let sourceCapacity = AVAudioFrameCount(max(1, file.length))
    guard let sourceBuffer = AVAudioPCMBuffer(pcmFormat: sourceFormat, frameCapacity: sourceCapacity) else {
      throw LocalModelError.audioConversionFailed
    }
    try file.read(into: sourceBuffer)

    let ratio = sampleRate / sourceFormat.sampleRate
    let targetCapacity = AVAudioFrameCount(ceil(Double(sourceBuffer.frameLength) * ratio)) + 1024
    guard let targetBuffer = AVAudioPCMBuffer(pcmFormat: targetFormat, frameCapacity: targetCapacity) else {
      throw LocalModelError.audioConversionFailed
    }

    var supplied = false
    var conversionError: NSError?
    let status = converter.convert(to: targetBuffer, error: &conversionError) { _, inputStatus in
      if supplied {
        inputStatus.pointee = .endOfStream
        return nil
      }
      supplied = true
      inputStatus.pointee = .haveData
      return sourceBuffer
    }
    if status == .error {
      throw conversionError ?? LocalModelError.audioConversionFailed
    }
    guard let channel = targetBuffer.floatChannelData?[0], targetBuffer.frameLength > 0 else {
      throw LocalModelError.emptyAudio
    }
    return Data(bytes: channel, count: Int(targetBuffer.frameLength) * MemoryLayout<Float>.size)
  }
}

private struct SpeechOptions {
  let language: String
  let task: String
  let useITN: Bool

  init(_ options: [String: Any]) {
    language = options["language"] as? String ?? "auto"
    task = options["task"] as? String ?? "transcribe"
    useITN = options["useInverseTextNormalization"] as? Bool ?? true
  }
}

private enum LocalModelError: LocalizedError {
  case invalidPath
  case audioConversionFailed
  case emptyAudio
  case inferenceFailed(String)

  var errorDescription: String? {
    switch self {
    case .invalidPath:
      return "The local model or media file path is invalid."
    case .audioConversionFailed:
      return "The recording could not be converted for offline speech recognition."
    case .emptyAudio:
      return "The recording does not contain audio samples."
    case .inferenceFailed(let message):
      return message
    }
  }
}
