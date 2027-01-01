import AVFoundation
import ExpoModulesCore
import Speech

private let onSpeechResult = "onSpeechResult"
private let onSpeechError = "onSpeechError"
private let onSpeechState = "onSpeechState"

public final class TabitomoNativeSpeechModule: Module {
  private var audioEngine: AVAudioEngine?
  private var recognitionRequest: SFSpeechAudioBufferRecognitionRequest?
  private var recognitionTask: SFSpeechRecognitionTask?
  private var recognizer: SFSpeechRecognizer?
  private var latestTranscript = ""
  private var isRecording = false
  private var audioSessionActive = false
  private var pendingStops: [Promise] = []
  private var recognitionGeneration = 0
  private var audioObservers: [NSObjectProtocol] = []

  public func definition() -> ModuleDefinition {
    Name("TabitomoNativeSpeech")

    Events(onSpeechResult, onSpeechError, onSpeechState)

    AsyncFunction("isAvailableAsync") { (localeIdentifier: String?) -> Bool in
      let locale = Locale(identifier: localeIdentifier ?? Locale.current.identifier)
      return SFSpeechRecognizer(locale: locale)?.isAvailable ?? false
    }

    AsyncFunction("isOnDeviceAvailableAsync") { (localeIdentifier: String?) -> Bool in
      let locale = Locale(identifier: localeIdentifier ?? Locale.current.identifier)
      guard let speechRecognizer = SFSpeechRecognizer(locale: locale), speechRecognizer.isAvailable else {
        return false
      }

      return speechRecognizer.supportsOnDeviceRecognition
    }

    AsyncFunction("requestAuthorizationAsync") { (promise: Promise) in
      SFSpeechRecognizer.requestAuthorization { status in
        promise.resolve(self.authorizationPayload(status))
      }
    }

    AsyncFunction("startRecognitionAsync") { (localeIdentifier: String?, requiresOnDeviceRecognition: Bool?, promise: Promise) in
      DispatchQueue.main.async {
        self.startRecognition(
          localeIdentifier: localeIdentifier,
          requiresOnDeviceRecognition: requiresOnDeviceRecognition ?? false,
          promise: promise
        )
      }
    }

    AsyncFunction("stopRecognitionAsync") { (promise: Promise) in
      DispatchQueue.main.async { self.finishRecognition(promise) }
    }

    AsyncFunction("cancelRecognitionAsync") { (promise: Promise) in
      DispatchQueue.main.async {
        self.completeRecognition(cancel: true)
        promise.resolve(nil)
      }
    }

    OnAppEntersBackground {
      DispatchQueue.main.async { self.completeRecognition(cancel: true) }
    }

    OnDestroy {
      DispatchQueue.main.async { self.completeRecognition(cancel: true) }
    }
  }

  private func startRecognition(
    localeIdentifier: String?,
    requiresOnDeviceRecognition: Bool,
    promise: Promise
  ) {
    guard !isRecording else {
      promise.resolve(nil)
      return
    }

    guard SFSpeechRecognizer.authorizationStatus() == .authorized else {
      promise.reject("ERR_SPEECH_NOT_AUTHORIZED", "Speech recognition permission has not been granted.")
      return
    }

    recognitionGeneration += 1
    let generation = recognitionGeneration
    AVAudioSession.sharedInstance().requestRecordPermission { granted in
      DispatchQueue.main.async {
        guard self.recognitionGeneration == generation else {
          promise.reject("ERR_SPEECH_CANCELLED", "Speech recognition was cancelled.")
          return
        }
        guard granted else {
          promise.reject("ERR_MICROPHONE_NOT_AUTHORIZED", "Microphone permission has not been granted.")
          return
        }

        self.beginAudioRecognition(
          localeIdentifier: localeIdentifier,
          requiresOnDeviceRecognition: requiresOnDeviceRecognition,
          promise: promise
        )
      }
    }
  }

  private func beginAudioRecognition(
    localeIdentifier: String?,
    requiresOnDeviceRecognition: Bool,
    promise: Promise
  ) {
    let locale = Locale(identifier: localeIdentifier ?? Locale.current.identifier)
    guard let speechRecognizer = SFSpeechRecognizer(locale: locale), speechRecognizer.isAvailable else {
      promise.reject("ERR_SPEECH_UNAVAILABLE", "Speech recognition is not available for the selected locale.")
      return
    }

    if requiresOnDeviceRecognition && !speechRecognizer.supportsOnDeviceRecognition {
      promise.reject("ERR_ON_DEVICE_SPEECH_UNAVAILABLE", "On-device speech recognition is not available for the selected locale.")
      return
    }

    let generation = recognitionGeneration
    speechRecognizer.queue = OperationQueue.main

    let engine = AVAudioEngine()
    let request = SFSpeechAudioBufferRecognitionRequest()
    request.shouldReportPartialResults = true
    request.requiresOnDeviceRecognition = requiresOnDeviceRecognition

    let audioSession = AVAudioSession.sharedInstance()

    do {
      try audioSession.setCategory(.record, mode: .measurement)
      try audioSession.setActive(true)
      audioSessionActive = true

      let inputNode = engine.inputNode
      let format = inputNode.outputFormat(forBus: 0)
      guard format.sampleRate > 0, format.channelCount > 0 else {
        completeRecognition(cancel: true)
        promise.reject("ERR_MICROPHONE_UNAVAILABLE", "No microphone input is available.")
        return
      }
      inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
        request.append(buffer)
      }

      latestTranscript = ""
      recognizer = speechRecognizer
      recognitionRequest = request
      audioEngine = engine

      recognitionTask = speechRecognizer.recognitionTask(with: request) { [weak self] result, error in
        guard let self, self.recognitionGeneration == generation else {
          return
        }

        if let result {
          let text = result.bestTranscription.formattedString
          self.latestTranscript = text
          self.sendEvent(onSpeechResult, [
            "text": text,
            "isFinal": result.isFinal
          ])

          if result.isFinal {
            self.completeRecognition(cancel: false)
            return
          }
        }

        if let error {
          self.endEarly(message: error.localizedDescription)
        }
      }

      engine.prepare()
      try engine.start()
      isRecording = true
      observeAudioInterruptions(of: engine)
      sendEvent(onSpeechState, ["state": "recording"])
      promise.resolve(nil)
    } catch {
      completeRecognition(cancel: true)
      promise.reject("ERR_SPEECH_START_FAILED", error.localizedDescription)
    }
  }

  /// Recognition can stop by itself: a network error, a phone call or a
  /// disconnected headset. Words already heard are the user's, so keep them.
  private func endEarly(message: String) {
    let transcript = latestTranscript
    let heard = !transcript.isEmpty
    if pendingStops.isEmpty {
      if heard {
        sendEvent(onSpeechResult, ["text": transcript, "isFinal": true])
      } else {
        sendEvent(onSpeechError, ["message": message])
      }
    }
    completeRecognition(cancel: true, error: heard ? nil : message, keepTranscript: heard)
  }

  private func observeAudioInterruptions(of engine: AVAudioEngine) {
    let generation = recognitionGeneration
    let interrupted: () -> Void = { [weak self] in
      guard let self, self.recognitionGeneration == generation, self.isRecording, self.pendingStops.isEmpty else { return }
      self.endEarly(message: "Voice recording was interrupted. Try again.")
    }
    let center = NotificationCenter.default
    audioObservers = [
      center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { note in
        let type = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
        if type == AVAudioSession.InterruptionType.began.rawValue { interrupted() }
      },
      // Also posted for harmless changes, so only act once input has stopped.
      center.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak engine] _ in
        if engine?.isRunning != true { interrupted() }
      }
    ]
  }

  private func finishRecognition(_ promise: Promise) {
    guard isRecording, let task = recognitionTask else {
      recognitionGeneration += 1
      promise.resolve(["text": latestTranscript])
      return
    }
    pendingStops.append(promise)
    if pendingStops.count > 1 { return }
    let generation = recognitionGeneration
    endInput()
    task.finish()
    // finish() stops accepting audio. Final recognition still arrives via the
    // task callback, possibly after a network delay. Bound that wait.
    DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in
      guard let self, self.recognitionGeneration == generation else { return }
      self.completeRecognition(cancel: true, error: self.latestTranscript.isEmpty
        ? "No speech detected. Try again." : nil, keepTranscript: true)
    }
  }

  private func endInput() {
    audioObservers.forEach(NotificationCenter.default.removeObserver)
    audioObservers = []
    if let engine = audioEngine {
      engine.stop()
      engine.inputNode.removeTap(onBus: 0)
      audioEngine = nil
      recognitionRequest?.endAudio()
    }
    if audioSessionActive {
      let session = AVAudioSession.sharedInstance()
      try? session.setActive(false, options: .notifyOthersOnDeactivation)
      // A session left in .record mutes read-aloud until the app restarts.
      try? session.setCategory(.playback, mode: .default)
      audioSessionActive = false
    }
  }

  private func completeRecognition(cancel: Bool, error: String? = nil, keepTranscript: Bool = false) {
    recognitionGeneration += 1
    endInput()
    if cancel { recognitionTask?.cancel() }
    recognitionTask = nil
    recognitionRequest = nil
    recognizer = nil
    if cancel && !keepTranscript { latestTranscript = "" }
    if isRecording { sendEvent(onSpeechState, ["state": "idle"]) }
    isRecording = false
    let stops = pendingStops
    pendingStops = []
    for promise in stops {
      if let error {
        promise.reject("ERR_SPEECH_STOP", error)
      } else if cancel && !keepTranscript {
        promise.reject("ERR_SPEECH_CANCELLED", "Speech recognition was cancelled.")
      } else {
        promise.resolve(["text": latestTranscript])
      }
    }
  }

  private func authorizationPayload(_ status: SFSpeechRecognizerAuthorizationStatus) -> [String: Any] {
    let statusString: String

    switch status {
    case .authorized:
      statusString = "authorized"
    case .denied:
      statusString = "denied"
    case .restricted:
      statusString = "restricted"
    case .notDetermined:
      statusString = "notDetermined"
    @unknown default:
      statusString = "unknown"
    }

    return [
      "status": statusString,
      "granted": status == .authorized
    ]
  }
}
