import XCTest

// Only run in run.sh's disposable simulator with a simulated location.
final class History: XCTestCase {
  private let app = XCUIApplication(bundleIdentifier: "com.alkinum.tabitomo")

  @MainActor func testTravelLog() {
    continueAfterFailure = false
    // The labels below are English. A new simulator takes the language of the Mac.
    app.launchArguments += ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    app.launch()
    func find(_ label: String) -> XCUIElement {
      let element = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label)).firstMatch
      XCTAssertTrue(element.waitForExistence(timeout: 10), "Missing " + label)
      return element
    }
    func tap(_ label: String) { find(label).tap() }
    func button(_ label: String) -> XCUIElement {
      let element = app.buttons.matching(NSPredicate(format: "label == %@", label)).firstMatch
      XCTAssertTrue(element.waitForExistence(timeout: 8), "Missing button " + label)
      return element
    }
    func field(_ label: String) -> XCUIElement {
      let element = app.textFields.matching(NSPredicate(format: "label BEGINSWITH %@", label)).firstMatch
      XCTAssertTrue(element.waitForExistence(timeout: 8), "Missing input " + label)
      return element
    }
    func footprints() {
      button("Travel history").tap()
      let tabs = app.segmentedControls.containing(.button, identifier: "Footprints").firstMatch
      XCTAssertTrue(tabs.waitForExistence(timeout: 8))
      tabs.buttons["Footprints"].tap()
      XCTAssertTrue(tabs.buttons["Footprints"].isSelected)
    }

    tap("Try Kyoto")
    tap("Mark visited, Kiyomizu-dera")
    footprints()
    _ = find("1 footprint")
    tap("Add footprint")
    tap("Pick on map")
    _ = find("Zoom in to choose a precise location.")
    XCTAssertFalse(button("Use this pin").isEnabled)
    tap("Back to footprint")
    let name = field("Place name")
    tap("Use my location")
    let pin = field("Map pin")
    let picked = NSPredicate(format: "value CONTAINS %@", "35.005")
    let located = XCTNSPredicateExpectation(predicate: picked, object: pin)
    XCTAssertEqual(XCTWaiter.wait(for: [located], timeout: 12), .completed, "Expected the simulator location in the draft")
    tap("Pick on map")
    let usePin = button("Use this pin")
    let ready = XCTNSPredicateExpectation(predicate: NSPredicate(format: "enabled == true"), object: usePin)
    XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 8), .completed)
    usePin.tap()
    XCTAssertTrue(picked.evaluate(with: field("Map pin")))
    name.tap()
    for char in "Cafe" { name.typeText(String(char)) }
    XCTAssertEqual(name.value as? String, "Cafe")
    tap("Save footprint")
    _ = find("2 footprints")
    button("Year").tap()
    let year = String(Calendar(identifier: .gregorian).component(.year, from: Date()))
    tap(year)
    button("Month").tap()
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.dateFormat = "MMMM"
    let month = formatter.string(from: Date())
    tap(month)
    _ = find(month + " " + year)
    tap("Travel sync settings")
    _ = find("iCloud for travel")
    XCTAssertTrue(app.switches["Sync trips and footprints"].waitForExistence(timeout: 5))
    XCTAssertFalse(app.buttons["Delete iCloud travel copy"].exists)
    tap("Back")
    XCTAssertEqual(button("Year").value as? String, year)
    XCTAssertEqual(button("Month").value as? String, month)
    tap("Show map · 2 pins")
    tap("Hide map · 2 pins")
    tap("Reset")
    button("Kiyomizu-dera").tap()
    _ = find("Open trip day")
    tap("Delete visit")
    tap("Yes, delete")
    _ = find("1 footprint")
    tap("Close")
    _ = find("Mark visited, Kiyomizu-dera")
    app.terminate()
    app.launch()
    footprints()
    button("Cafe").tap()
    XCTAssertTrue(picked.evaluate(with: field("Map pin")))
    tap("Delete footprint")
    tap("Yes, delete")
    _ = find("0 footprints")
    tap("Close")
    tap("Settings")
    tap("Settings sections")
    tap("Data")
    let toggle = app.switches["Sync trips and footprints"]
    XCTAssertTrue(toggle.waitForExistence(timeout: 8))
    XCTAssertEqual(toggle.value as? String, "0")
    toggle.tap()
    _ = find("Travel sync needs a signed iOS app on a device.")
    XCTAssertEqual(toggle.value as? String, "0")
    tap("Delete iCloud travel copy")
    XCTAssertTrue(app.alerts["Delete iCloud travel copy?"].waitForExistence(timeout: 5))
    app.alerts.buttons["Cancel"].tap()
    tap("Cancel")
    _ = find("Edit Kiyomizu-dera")
    tap("Settings")
    tap("Settings sections")
    tap("Data")
    tap("Delete travel data")
    XCTAssertTrue(app.alerts["Delete travel data?"].waitForExistence(timeout: 6))
    app.alerts.buttons["Delete"].tap()
    _ = find("Trips, footprints and saved conversations deleted.")
    tap("Cancel")
    _ = find("Try Kyoto")
  }
}
