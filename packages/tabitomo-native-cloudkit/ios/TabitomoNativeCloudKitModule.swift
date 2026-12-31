import CloudKit
import ExpoModulesCore

public final class TabitomoNativeCloudKitModule: Module {
  // Creating a container during Expo module registration traps in unsigned
  // simulator builds. Only access CloudKit on a signed physical-device runtime.
  private var container: CKContainer { CKContainer(identifier: "iCloud.com.backrunner.tabitomo") }
  private var supportsCloudKit: Bool {
    #if targetEnvironment(simulator)
    return false
    #else
    return true
    #endif
  }
  // Build 1 used an unsafe whole-record writer. Keep that prerelease client
  // isolated from the conditional-write/deletion protocol before first deploy.
  private let settingsRecordID = CKRecord.ID(recordName: "settings-v2")
  private let settingsRecordType = "TabitomoSettings"
  private let journalRecordID = CKRecord.ID(recordName: "journeys-v1")
  private let journalRecordType = "TabitomoJournal"
  private let assetLimit = 32 * 1024 * 1024
  // A terminated upload cannot run its completion handler. Clear only the
  // app's staging directory, once per process, before starting new uploads.
  private static let stagingDirectory: URL = {
    let directory = FileManager.default.temporaryDirectory
      .appendingPathComponent("TabitomoJournalUploads", isDirectory: true)
    try? FileManager.default.removeItem(at: directory)
    return directory
  }()
  private var database: CKDatabase { container.privateCloudDatabase }

  public func definition() -> ModuleDefinition {
    Name("TabitomoNativeCloudKit")
    OnCreate { _ = TabitomoNativeCloudKitModule.stagingDirectory }

    AsyncFunction("getAccountStatusAsync") { (promise: Promise) in
      guard self.supportsCloudKit else { promise.resolve("could-not-determine"); return }
      self.container.accountStatus { status, error in
        if let error { self.reject(error, promise: promise); return }
        self.trace("account: \(self.accountStatusLabel(status))")
        promise.resolve(self.accountStatusLabel(status))
      }
    }

    AsyncFunction("getAccountIdentityAsync") { (promise: Promise) in
      guard self.requireCloudKit(promise) else { return }
      self.container.fetchUserRecordID { recordID, error in
        if let error { self.reject(error, promise: promise); return }
        guard let recordID else {
          promise.reject("ERR_CLOUDKIT_ACCOUNT", "Could not identify the current iCloud account.")
          return
        }
        // Opaque container-scoped ID, stored only in the device's Keychain.
        promise.resolve(recordID.recordName)
      }
    }

    AsyncFunction("loadSettingsAsync") { (expectedAccount: String, promise: Promise) in
      self.load(self.settingsRecordID, account: expectedAccount, promise: promise)
    }

    AsyncFunction("saveSettingsAsync") { (payload: String, updatedAt: Double, expectedChangeTag: String?, expectedAccount: String, promise: Promise) in
      self.save(self.settingsRecordID, payload, updatedAt, expectedChangeTag, expectedAccount, promise)
    }

    // Foreground refresh checks the tag without downloading the whole journal.
    AsyncFunction("journalChangeTagAsync") { (expectedAccount: String, promise: Promise) in
      guard self.requireCloudKit(promise) else { return }
      self.withConfirmedAccount(expectedAccount, promise: promise) {
        self.fetchRecord(self.journalRecordID, readAsset: false) { record, _, error in
          if let error { self.reject(error, promise: promise); return }
          self.withConfirmedAccount(expectedAccount, promise: promise) {
            promise.resolve(record?.recordChangeTag)
          }
        }
      }
    }

    AsyncFunction("loadJournalAsync") { (expectedAccount: String, promise: Promise) in
      self.load(self.journalRecordID, account: expectedAccount, promise: promise)
    }

    AsyncFunction("saveJournalAsync") { (payload: String, updatedAt: Double, expectedChangeTag: String?, expectedAccount: String, promise: Promise) in
      self.save(self.journalRecordID, payload, updatedAt, expectedChangeTag, expectedAccount, promise)
    }
    // Each deletion conditionally replaces the record with a data-free marker.
    // Physically removing the record would let offline copies revive it.
  }

  private func load(_ id: CKRecord.ID, account expectedAccount: String, promise: Promise) {
    guard requireCloudKit(promise) else { return }
    withConfirmedAccount(expectedAccount, promise: promise) {
      self.fetchRecord(id, readAsset: id == self.journalRecordID) { record, contents, error in
        if let error { self.reject(error, promise: promise); return }
        self.withConfirmedAccount(expectedAccount, promise: promise) {
          self.trace(record == nil ? "load: empty" : "load: record")
          promise.resolve(record.map { self.snapshot($0, payload: contents) })
        }
      }
    }
  }

  private func save(_ id: CKRecord.ID, _ payload: String, _ updatedAt: Double,
                    _ expectedChangeTag: String?, _ expectedAccount: String, _ promise: Promise) {
    guard requireCloudKit(promise) else { return }
    let journal = id == journalRecordID
    if journal && payload.utf8.count > assetLimit {
      promise.reject("ERR_CLOUDKIT_SIZE", "The travel file exceeds the sync limit.")
      return
    }
    guard updatedAt.isFinite && updatedAt >= 0 else {
      promise.reject("ERR_CLOUDKIT_INVALID", "Invalid iCloud document or timestamp.")
      return
    }
    withConfirmedAccount(expectedAccount, promise: promise) {
      self.fetchRecord(id, readAsset: false) { existing, _, error in
        if let error { self.reject(error, promise: promise); return }
        self.withConfirmedAccount(expectedAccount, promise: promise) {
          guard existing?.recordChangeTag == expectedChangeTag else {
            self.resolveConflict(journal ? nil : existing, promise: promise)
            return
          }
          let type = journal ? self.journalRecordType : self.settingsRecordType
          let record = existing ?? CKRecord(recordType: type, recordID: id)
          let upload: URL?
          if journal {
            let directory = TabitomoNativeCloudKitModule.stagingDirectory
            let file = directory.appendingPathComponent(UUID().uuidString)
            do {
              try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
              try Data(payload.utf8).write(to: file, options: [.atomic, .completeFileProtection])
              record["contents"] = CKAsset(fileURL: file)
              upload = file
            } catch {
              try? FileManager.default.removeItem(at: file)
              promise.reject("ERR_CLOUDKIT_STAGING", "Could not prepare the protected travel file.")
              return
            }
          } else {
            record.encryptedValues["payload"] = payload as NSString
            upload = nil
          }
          record["updatedAt"] = NSNumber(value: updatedAt)
          let operation = CKModifyRecordsOperation(recordsToSave: [record], recordIDsToDelete: nil)
          operation.savePolicy = .ifServerRecordUnchanged
          operation.configuration.timeoutIntervalForRequest = 15
          operation.configuration.timeoutIntervalForResource = journal ? 90 : 30
          var savedRecord: CKRecord?
          var recordSaveError: Error?
          operation.perRecordSaveBlock = { _, result in
            switch result {
            case .success(let saved): savedRecord = saved
            case .failure(let error): recordSaveError = error
            }
          }
          operation.modifyRecordsResultBlock = { result in
            defer { if let upload { try? FileManager.default.removeItem(at: upload) } }
            let operationError: Error?
            switch result {
            case .success: operationError = nil
            case .failure(let error): operationError = error
            }
            if let error = recordSaveError ?? operationError {
              let cloudError = self.recordError(error)
              if cloudError?.code == .serverRecordChanged || cloudError?.code == .unknownItem {
                // A server conflict does not include a usable CKAsset URL. Refetch.
                let server = cloudError?.userInfo[CKRecordChangedErrorServerRecordKey] as? CKRecord
                self.withConfirmedAccount(expectedAccount, promise: promise) {
                  self.resolveConflict(journal ? nil : server, promise: promise)
                }
              } else { self.reject(error, promise: promise) }
              return
            }
            guard let savedRecord, savedRecord.recordChangeTag != nil else {
              promise.reject("ERR_CLOUDKIT_SAVE_FAILED", "iCloud returned no saved record.")
              return
            }
            self.withConfirmedAccount(expectedAccount, promise: promise) {
              self.trace("save: confirmed")
              let snapshot = self.snapshot(savedRecord, payload: journal ? payload : nil)
              promise.resolve(["status": "saved", "snapshot": snapshot] as [String: Any])
            }
          }
          self.database.add(operation)
        }
      }
    }
  }

  // JS pins the identity for the complete merge. Revalidate inside the native
  // bridge too, before scheduling a read/write and before returning its result.
  private func withConfirmedAccount(_ expected: String, promise: Promise, perform: @escaping () -> Void) {
    container.fetchUserRecordID { recordID, error in
      if let error { self.reject(error, promise: promise); return }
      guard recordID?.recordName == expected else {
        promise.reject("ERR_CLOUDKIT_ACCOUNT_CHANGED", "Your iCloud account changed during sync. Local data was kept.")
        return
      }
      perform()
    }
  }

  // CKAsset URLs are temporary. Read in the callback, and distinguish a
  // missing record from a damaged or incomplete asset. Never treat the latter
  // as permission to create a replacement.
  private func fetchRecord(_ id: CKRecord.ID, readAsset: Bool,
                           completion: @escaping (CKRecord?, String?, Error?) -> Void) {
    let operation = CKFetchRecordsOperation(recordIDs: [id])
    let journal = id == journalRecordID
    if journal && !readAsset { operation.desiredKeys = ["updatedAt"] }
    operation.configuration.timeoutIntervalForRequest = 15
    operation.configuration.timeoutIntervalForResource = readAsset ? 90 : 30
    var fetched: CKRecord?
    var contents: String?
    var fetchError: Error?
    operation.perRecordResultBlock = { _, result in
      switch result {
      case .success(let record):
        guard record.recordType == (journal ? self.journalRecordType : self.settingsRecordType),
              record.recordChangeTag != nil else { fetchError = CocoaError(.fileReadCorruptFile); return }
        if readAsset {
          guard let file = (record["contents"] as? CKAsset)?.fileURL,
                let size = try? file.resourceValues(forKeys: [.fileSizeKey]).fileSize,
                size > 0, size <= self.assetLimit,
                let data = try? Data(contentsOf: file, options: .mappedIfSafe),
                data.count <= self.assetLimit,
                let payload = String(data: data, encoding: .utf8) else {
            fetchError = CocoaError(.fileReadCorruptFile)
            return
          }
          contents = payload
        }
        fetched = record
      case .failure(let error): fetchError = error
      }
    }
    operation.fetchRecordsResultBlock = { result in
      let operationError: Error?
      switch result {
      case .success: operationError = nil
      case .failure(let error): operationError = error
      }
      if let error = fetchError ?? operationError {
        if self.recordError(error)?.code == .unknownItem { completion(nil, nil, nil) }
        else { completion(nil, nil, error) }
      } else if let fetched {
        completion(fetched, contents, nil)
      } else { completion(nil, nil, CocoaError(.fileReadUnknown)) }
    }
    database.add(operation)
  }

  private func requireCloudKit(_ promise: Promise) -> Bool {
    guard supportsCloudKit else {
      promise.reject("ERR_CLOUDKIT_UNAVAILABLE", "iCloud sync requires a signed physical-device build.")
      return false
    }
    return true
  }

  private func recordError(_ error: Error) -> CKError? {
    guard let cloudError = error as? CKError else { return nil }
    if cloudError.code == .partialFailure,
       let nested = cloudError.partialErrorsByItemID?[settingsRecordID] ?? cloudError.partialErrorsByItemID?[journalRecordID] {
      return nested as? CKError
    }
    return cloudError
  }

  // Opt-in diagnostics for signed-device QA. Never log identities, keys,
  // payloads, error descriptions or server userInfo.
  private func trace(_ event: String) {
    if ProcessInfo.processInfo.environment["TABITOMO_CLOUDKIT_DIAGNOSTICS"] == "1" {
      print("[TabitomoCloudKit] \(event)")
    }
  }

  private func reject(_ error: Error, promise: Promise) {
    trace("error code: \(recordError(error)?.code.rawValue ?? -1)")
    if (error as? CocoaError)?.code == .fileReadCorruptFile {
      promise.reject("ERR_CLOUDKIT_CORRUPT", "Could not read the iCloud record.")
      return
    }
    switch recordError(error)?.code {
    case .networkFailure, .networkUnavailable, .serviceUnavailable, .requestRateLimited, .zoneBusy:
      promise.reject("ERR_CLOUDKIT_RETRYABLE", "iCloud is temporarily unavailable. Local data was kept.")
    case .notAuthenticated:
      promise.reject("ERR_CLOUDKIT_ACCOUNT", "Sign in to iCloud to sync.")
    case .quotaExceeded:
      promise.reject("ERR_CLOUDKIT_QUOTA", "There is not enough iCloud storage.")
    case .permissionFailure, .missingEntitlement, .badContainer, .badDatabase:
      promise.reject("ERR_CLOUDKIT_ACCESS", "This app could not access the iCloud database.")
    default:
      // Never expose server descriptions, record payloads or CKError.userInfo.
      promise.reject("ERR_CLOUDKIT_REQUEST_FAILED", "iCloud could not complete the request. Local data was kept.")
    }
  }

  private func resolveConflict(_ record: CKRecord?, promise: Promise) {
    trace("save: conflict")
    let value: Any
    if let record { value = snapshot(record) } else { value = NSNull() }
    promise.resolve(["status": "conflict", "snapshot": value] as [String: Any])
  }

  private func snapshot(_ record: CKRecord, payload: String? = nil) -> [String: Any] {
    [
      "payload": payload ?? (record.encryptedValues["payload"] as? String) ?? (record["payload"] as? String) ?? "",
      "updatedAt": (record["updatedAt"] as? NSNumber)?.doubleValue ?? 0,
      "changeTag": record.recordChangeTag ?? ""
    ]
  }

  private func accountStatusLabel(_ status: CKAccountStatus) -> String {
    switch status {
    case .available: return "available"
    case .noAccount: return "no-account"
    case .restricted: return "restricted"
    case .temporarilyUnavailable: return "temporarily-unavailable"
    case .couldNotDetermine: return "could-not-determine"
    @unknown default: return "could-not-determine"
    }
  }
}
