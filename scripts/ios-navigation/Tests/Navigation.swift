import XCTest

final class Navigation: XCTestCase {
  private let app = XCUIApplication(bundleIdentifier: "com.alkinum.tabitomo")

  @MainActor func testNativeNavigation() {
    continueAfterFailure = false
    // The labels below are English. A new simulator takes the language of the Mac.
    app.launchArguments += ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    app.launch()
    func find(_ label: String) -> XCUIElement {
      let e = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label)).firstMatch
      XCTAssertTrue(e.waitForExistence(timeout: 12), "Missing " + label)
      return e
    }
    func tap(_ label: String) { find(label).tap() }
    // Only run in a fresh, disposable simulator.
    tap("Try Kyoto")
    _ = find("Navigate to Kiyomizu-dera")
    tap("Use location")
    _ = find("Navigate to Nishiki Market")
    tap("Make next stop")
    _ = find("Edit Nishiki Market")
    tap("Stop using location")
    tap("Mark visited, Nishiki Market")
    _ = find("Navigate to Kiyomizu-dera")
    tap("Adjust times")
    let departureDate = app.buttons["Departure date"]
    XCTAssertTrue(departureDate.waitForExistence(timeout: 6))
    let firstDate = departureDate.value as? String
    XCTAssertNotNil(firstDate)
    departureDate.tap()
    let nextDay = app.buttons.matching(NSPredicate(format: "label MATCHES %@", "^(Sun|Mon|Tue|Wed|Thu|Fri|Sat), .+")).element(boundBy: 1)
    XCTAssertTrue(nextDay.waitForExistence(timeout: 6))
    let nextDate = nextDay.label
    nextDay.tap()
    XCTAssertEqual(departureDate.value as? String, nextDate)
    tap("Now")
    XCTAssertEqual(departureDate.value as? String, firstDate)
    tap("Update times")
    tap("Adjust times")
    tap("Restore planned departure")
    tap("Update times")
    tap("Mark not visited, Nishiki Market")
    tap("More for Nishiki Market")
    tap("Move down")
    tap("More for Nishiki Market")
    tap("Move down")
    tap("More for Kiyomizu-dera")
    tap("Skip stop")
    _ = find("Navigate to Yasaka Shrine")
    tap("Restore Kiyomizu-dera")
    _ = find("Navigate to Kiyomizu-dera")
    tap("More for Kiyomizu-dera")
    XCTAssertFalse(find("Move up").isEnabled)
    tap("Move down")
    tap("More for Kiyomizu-dera")
    XCTAssertTrue(find("Move up").isEnabled)
    tap("Move up")
    tap("More for Kiyomizu-dera")
    tap("Directions")
    _ = find("From my location")
    tap("Close")
    tap("Travel options to Yasaka Shrine")
    _ = find("Travel options")
    tap("Close")
    tap("More for Kiyomizu-dera")
    tap("Ask guide")
    _ = find("Choose area: Kiyomizu-dera, Kyoto")
    let guide = app.textViews.matching(NSPredicate(format: "label BEGINSWITH %@", "Ask your guide")).firstMatch
    XCTAssertTrue(guide.waitForExistence(timeout: 4))
    let tabs = app.tabBars.firstMatch
    XCTAssertTrue(tabs.buttons["Guide"].isSelected)
    tabs.buttons["Phrases"].tap()
    _ = find("Scene")
    tap("Scene")
    tap("Food & drinks")
    _ = find("Save Ordering a meal")
    tabs.buttons["Translate"].tap()
    _ = find("Set up models")
    tap("Q&A")
    let question = app.textViews.matching(NSPredicate(format: "label BEGINSWITH %@", "Source text")).firstMatch
    XCTAssertTrue(question.waitForExistence(timeout: 5))
    // XCTest picks the empty multiline caret at the very top border on
    // iOS 27. Tap inside the first line and verify focus before typing.
    question.coordinate(withNormalizedOffset: CGVector(dx: 0.12, dy: 0.14)).tap()
    XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 6))
    for char in "Taxi" { question.typeText(String(char)) }
    XCTAssertEqual(question.value as? String, "Taxi")
    tap("Open in Guide")
    XCTAssertTrue(guide.waitForExistence(timeout: 6))
    XCTAssertEqual(guide.value as? String, "Taxi")
    _ = find("Choose area: Kiyomizu-dera, Kyoto")
    tabs.buttons["Plan"].tap()
    tap("Settings")
    _ = find("Save settings")
    tap("Settings sections")
    tap("Offline")
    _ = find("Offline checks")
    tap("Settings sections")
    tap("Image")
    let vision = app.segmentedControls.containing(.button, identifier: "OCR settings").firstMatch
    XCTAssertTrue(vision.waitForExistence(timeout: 6))
    vision.buttons["OCR settings"].tap()
    XCTAssertTrue(vision.buttons["OCR settings"].isSelected)
    _ = find("OCR settings used by VLM")
    tap("Settings sections")
    tap("AI")
    _ = find("General AI")
    tap("Local server")
    XCTAssertTrue(find("Local server").isSelected)
    tap("Cancel")
    tap("Settings")
    XCTAssertTrue(find("Remote").isSelected)
    tap("Cancel")
    tap("Add stop")
    let field = app.textFields.matching(NSPredicate(format: "label BEGINSWITH %@", "Place name")).firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 4))
    field.tap()
    // Check actual text before tapping Save so simulator key delivery and
    // journal persistence failures can be distinguished.
    for char in "Riverside" { field.typeText(String(char)) }
    XCTAssertEqual(field.value as? String, "Riverside")
    tap("Add to day")
    _ = find("Edit Riverside")
    let stop = find("Edit Nishiki Market")
    app.swipeUp()
    let original = stop.frame.minY
    XCTAssertFalse(app.buttons["Settings"].isHittable)
    tabs.buttons["Phrases"].tap()
    tabs.buttons["Plan"].tap()
    XCTAssertTrue(stop.waitForExistence(timeout: 5))
    XCTAssertEqual(stop.frame.minY, original, accuracy: 3)
    tabs.buttons["Plan"].tap()
    XCTAssertTrue(find("Settings").isHittable)
    tap("Mark visited, Kiyomizu-dera")
    _ = find("Navigate to Yasaka Shrine")
    app.terminate()
    app.launch()
    _ = find("Edit Riverside")
    _ = find("Mark not visited, Kiyomizu-dera")
    _ = find("Navigate to Yasaka Shrine")
    _ = find("Use location")
  }
}
