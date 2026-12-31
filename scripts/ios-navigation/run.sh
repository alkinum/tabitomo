#!/bin/bash
# Use the same unsigned Release app as the screenshot suite. Generate a standalone
# XCTest runner in a temporary directory to keep Expo's iOS project untouched.
set -euo pipefail

if [[ -z "${IOS_SMOKE_DERIVED_DATA_PATH:-}" ]]; then
  echo "Set IOS_SMOKE_DERIVED_DATA_PATH to the build folder used by test:mobile:ios-smoke." >&2
  exit 1
fi
app="$IOS_SMOKE_DERIVED_DATA_PATH/Build/Products/Release-iphonesimulator/tabitomo.app"
[[ -d "$app" ]] || { echo "Missing Release simulator app. Run test:mobile:ios-smoke first." >&2; exit 1; }
command -v xcodegen >/dev/null || { echo "The optional navigation suite needs XcodeGen." >&2; exit 1; }
project="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d -t tabitomo-navigation)"
device=""
cleanup() {
  if [[ -n "$device" ]]; then
    xcrun simctl shutdown "$device" >/dev/null 2>&1 || true
    xcrun simctl delete "$device"
  fi
  rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

cp -R "$project/project.yml" "$project/Tests" "$work/"
# xcodebuild looks up destinations in the default device set. Never select a
# pre-existing simulator: this test creates and reorders an itinerary.
device="$(xcrun simctl create "tabitomo navigation $$" com.apple.CoreSimulator.SimDeviceType.iPhone-16)"
xcrun simctl bootstatus "$device" -b >/dev/null
xcrun simctl install "$device" "$app"
cd "$work"
xcodegen generate
# Keep the default navigation suite independent of network and regional coverage.
suite=Navigation
if [[ "${IOS_NAVIGATION_HISTORY:-0}" == 1 ]]; then suite=History; fi
if [[ "${IOS_NAVIGATION_LOCATION_PROMPT:-0}" == 1 ]]; then
  suite=LocationAccess
else
  xcrun simctl privacy "$device" grant location com.alkinum.tabitomo
fi
if [[ "$suite" == Navigation && "${IOS_NAVIGATION_LIVE_MAPS:-0}" == 1 ]]; then
  suite=LiveMap
  xcrun simctl location "$device" set '39.9087,116.3975'
else
  # A public sample stop on this disposable device. No provider requests.
  xcrun simctl location "$device" set '35.00503,135.76614'
fi
if ! xcodebuild test -quiet -scheme TravelNavigation -only-testing:"TravelNavigation/$suite" \
  -destination "platform=iOS Simulator,id=$device" -derivedDataPath "$work/Derived" \
  -resultBundlePath "$work/Test.xcresult" -parallel-testing-enabled NO; then
  xcrun xcresulttool get test-results summary --path "$work/Test.xcresult" || true
  if [[ -n "${TABITOMO_REVIEW_DIR:-}" ]]; then
    mkdir -p "$TABITOMO_REVIEW_DIR"
    xcrun simctl io "$device" screenshot "$TABITOMO_REVIEW_DIR/$suite-failure.png" || true
    xcrun xcresulttool export attachments --path "$work/Test.xcresult" --output-path "$TABITOMO_REVIEW_DIR/$suite-attachments" || true
  fi
  exit 1
fi
xcrun xcresulttool get test-results summary --path "$work/Test.xcresult" | python3 -c '
import json, sys
result = json.load(sys.stdin)
if not result.get("passedTests"):
    raise SystemExit("Expected at least one passing test")
'
echo "Travel $suite passed in the iPhone simulator."
