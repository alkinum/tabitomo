# tabitomo CloudKit contract

Container: `iCloud.com.backrunner.tabitomo`; team: `PB8H83VL3Z`; app: `com.alkinum.tabitomo`.

`development.ckdb` is the canonical schema exported after its initial Development import on 2026-09-24. Production has not been deployed. `TabitomoSettings` has only two application fields: `payload ENCRYPTED STRING` and `updatedAt DOUBLE`. Settings use the private database and default zone; payload has no indexes. Never replace the encrypted field with a plain String.

The stable record ID for the corrected protocol is **`settings-v2`**. Uploaded prerelease build 1 used `settings-v1` and an unconditional whole-settings writer. Both environments had no `TabitomoSettings` type before this change, so there is no production record to migrate. Isolating the record IDs prevents build 1 from overwriting corrected clients. Retire build 1 from TestFlight before enabling Production for the replacement build; it is not a supported synchronization client.

The encrypted JSON envelope remains version 2. Settings contain per-section timestamps; version 1 and legacy local settings can be migrated. Unknown explicit versions and malformed envelopes are preserved, not repaired or overwritten. A deletion marker is `{ "version": 2, "deleted": true, "updatedAt": <milliseconds> }`, with no settings or credentials. The marker pauses other corrected clients when they reconnect; explicitly re-enabling sync can upload a local copy only for the exact deletion change tag and account already observed by this device. The receipt is stored in device-only Keychain storage, so the consent flow also works after an app restart. A later deletion requires a new explicit enable action. Markers must not be physically purged while clients may have offline data.

Each save first merges local and cloud settings, then writes conditionally using the server's record change tag. A conflict causes a fresh read and merge, up to five attempts. No additional application schema fields are needed for change tags. Local writes are independent of pending network requests. Uploads/deletions serialize, and disabling sync invalidates stale completions. A device-only opaque account binding and per-operation expected identity prevent a detected iCloud account switch from silently uploading the previous account's settings. Both the coordinator and native bridge check identity across network boundaries, including deletion. Explicit enable consent is pinned to the account present at that action; enabling while signed out never pre-authorizes a different account that appears later. This does not replace signed-device account-switch acceptance.

Read-only checks:

```sh
rtk pnpm test:mobile:cloudkit-schema
rtk pnpm test:mobile:cloudkit-schema --live
rtk pnpm test:mobile:cloudkit-schema --require-production
```

`--live` exports both environments using the existing `cktool` authentication and checks Development against the canonical file. It prints whether Production is deployed. `--require-production` additionally fails unless Production matches. These commands never import/reset/deploy schemas or access private records. Apple's `validate-schema` endpoint accepts Development, not Production; the Production gate therefore compares a fresh export after deployment.

Before production release, complete signed-device CloudKit QA and use CloudKit Console's schema deployment workflow. Then run the strict Production check and verify the replacement TestFlight build against Production. Passing schema checks or simulated I/O tests is not evidence of actual account, encryption, conflict, offline, or reinstall behavior on devices.
