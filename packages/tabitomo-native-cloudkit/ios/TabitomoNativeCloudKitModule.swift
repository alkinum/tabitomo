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
  private var database: CKDatabase { container.privateCloudDatabase }

  public func definition() -> ModuleDefinition {
    Name("TabitomoNativeCloudKit")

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
      guard self.requireCloudKit(promise) else { return }
      self.withConfirmedAccount(expectedAccount, promise: promise) {
        self.fetchRecord { record, error in
          if let error { self.reject(error, promise: promise); return }
          self.withConfirmedAccount(expectedAccount, promise: promise) {
            self.trace(record == nil ? "load: empty" : "load: record")
            promise.resolve(record.map { self.snapshot($0) })
          }
        }
      }
    }

    AsyncFunction("saveSettingsAsync") { (payload: String, updatedAt: Double, expectedChangeTag: String?, expectedAccount: String, promise: Promise) in
      guard self.requireCloudKit(promise) else { return }
      guard updatedAt.isFinite && updatedAt >= 0 else {
        promise.reject("ERR_CLOUDKIT_INVALID_TIMESTAMP", "Invalid settings timestamp.")
        return
      }
      self.withConfirmedAccount(expectedAccount, promise: promise) {
        self.fetchRecord { existing, error in
          if let error { self.reject(error, promise: promise); return }
          guard existing?.recordChangeTag == expectedChangeTag else {
            self.resolveConflict(existing, promise: promise)
            return
          }
          let record = existing ?? CKRecord(recordType: self.settingsRecordType, recordID: self.settingsRecordID)
          record.encryptedValues["payload"] = payload as NSString
          record["updatedAt"] = NSNumber(value: updatedAt)
          let operation = CKModifyRecordsOperation(recordsToSave: [record], recordIDsToDelete: nil)
          operation.savePolicy = .ifServerRecordUnchanged
          operation.configuration.timeoutIntervalForRequest = 15
          operation.configuration.timeoutIntervalForResource = 30
          var savedRecord: CKRecord?
          var recordSaveError: Error?
          operation.perRecordSaveBlock = { _, result in
            switch result {
            case .success(let saved): savedRecord = saved
            case .failure(let error): recordSaveError = error
            }
          }
          operation.modifyRecordsResultBlock = { result in
            let operationError: Error?
            switch result {
            case .success: operationError = nil
            case .failure(let error): operationError = error
            }
            if let error = recordSaveError ?? operationError {
              let cloudError = self.recordError(error)
              if cloudError?.code == .serverRecordChanged || cloudError?.code == .unknownItem {
                let server = cloudError?.userInfo[CKRecordChangedErrorServerRecordKey] as? CKRecord
                self.resolveConflict(server, promise: promise)
              } else { self.reject(error, promise: promise) }
              return
            }
            guard let savedRecord else {
              promise.reject("ERR_CLOUDKIT_SAVE_FAILED", "iCloud returned no saved settings record.")
              return
            }
            self.withConfirmedAccount(expectedAccount, promise: promise) {
              self.trace("save: confirmed")
              promise.resolve(["status": "saved", "snapshot": self.snapshot(savedRecord)] as [String: Any])
            }
          }
          self.withConfirmedAccount(expectedAccount, promise: promise) {
            self.database.add(operation)
          }
        }
      }
    }
    // Deletion conditionally writes a credential-free encrypted tombstone.
    // Physically removing the record would let offline copies revive it.
  }

  // JS pins the identity for the complete merge. Revalidate inside the native
  // bridge too, before scheduling a read/write and before returning its result.
  private func withConfirmedAccount(_ expected: String, promise: Promise, perform: @escaping () -> Void) {
    container.fetchUserRecordID { recordID, error in
      if let error { self.reject(error, promise: promise); return }
      guard recordID?.recordName == expected else {
        promise.reject("ERR_CLOUDKIT_ACCOUNT_CHANGED", "Your iCloud account changed during sync. Local settings were kept.")
        return
      }
      perform()
    }
  }

  private func fetchRecord(completion: @escaping (CKRecord?, Error?) -> Void) {
    let operation = CKFetchRecordsOperation(recordIDs: [settingsRecordID])
    operation.configuration.timeoutIntervalForRequest = 15
    operation.configuration.timeoutIntervalForResource = 30
    var fetched: CKRecord?
    var fetchError: Error?
    operation.perRecordResultBlock = { _, result in
      switch result {
      case .success(let record): fetched = record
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
        if self.recordError(error)?.code == .unknownItem { completion(nil, nil) }
        else { completion(nil, error) }
      } else { completion(fetched, nil) }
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
       let nested = cloudError.partialErrorsByItemID?[settingsRecordID] {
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
    switch recordError(error)?.code {
    case .networkFailure, .networkUnavailable, .serviceUnavailable, .requestRateLimited, .zoneBusy:
      promise.reject("ERR_CLOUDKIT_RETRYABLE", "iCloud is temporarily unavailable. Local settings were kept.")
    case .notAuthenticated:
      promise.reject("ERR_CLOUDKIT_ACCOUNT", "Sign in to iCloud to sync settings.")
    default:
      // Never expose server descriptions, record payloads or CKError.userInfo.
      promise.reject("ERR_CLOUDKIT_REQUEST_FAILED", "iCloud could not complete the request. Local settings were kept.")
    }
  }

  private func resolveConflict(_ record: CKRecord?, promise: Promise) {
    trace("save: conflict")
    let value: Any
    if let record { value = snapshot(record) } else { value = NSNull() }
    promise.resolve(["status": "conflict", "snapshot": value] as [String: Any])
  }

  private func snapshot(_ record: CKRecord) -> [String: Any] {
    [
      "payload": record.encryptedValues["payload"] as? String ?? record["payload"] as? String ?? "",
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
