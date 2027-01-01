import XCTest

/// A fresh simulator with a public test location, without a pre-granted permission.
final class LocationAccess: XCTestCase {
  @MainActor func testFirstLocationRequest() {
    continueAfterFailure = false
    let app = XCUIApplication(bundleIdentifier: "com.alkinum.tabitomo")
    let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    func find(_ label: String) -> XCUIElement {
      let e = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label)).firstMatch
      XCTAssertTrue(e.waitForExistence(timeout: 12), "Missing " + label)
      return e
    }
    func respond(_ english: String, _ chinese: String) {
      find("Use location").tap()
      let choice = system.alerts.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ OR label == %@", english, chinese)).firstMatch
      XCTAssertTrue(choice.waitForExistence(timeout: 12), "Missing system location choice " + english)
      choice.tap()
    }

    // The labels below are English. A new simulator takes the language of the Mac.
    app.launchArguments += ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    app.launch()
    find("Try Kyoto").tap()
    respond("Don", "不允许")
    _ = find("Location unavailable. Check location access or try again.")
    _ = find("Navigate to Kiyomizu-dera")
    find("Mark visited, Kiyomizu-dera").tap()
    _ = find("Navigate to Yasaka Shrine")
    app.terminate()
    app.resetAuthorizationStatus(for: .location)
    app.launch()
    _ = find("Mark not visited, Kiyomizu-dera")
    respond("Allow While", "使用App时允许")
    _ = find("Navigate to Nishiki Market")
    find("Stop using location").tap()
    _ = find("Use location")
    XCTAssertFalse(app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "Navigate to Nishiki Market")).firstMatch.exists)
  }
}
