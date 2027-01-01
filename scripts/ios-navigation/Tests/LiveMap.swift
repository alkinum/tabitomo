import XCTest

/// This test needs Apple Maps coverage and a fresh simulator. Use IOS_NAVIGATION_LIVE_MAPS=1.
final class LiveMap: XCTestCase {
  private let app = XCUIApplication(bundleIdentifier: "com.alkinum.tabitomo")

  @MainActor func testNearbyPlaceSurvivesRelaunch() throws {
    continueAfterFailure = false
    // The labels below are English. A new simulator takes the language of the Mac.
    app.launchArguments += ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    app.launch()
    func find(_ label: String) -> XCUIElement {
      let item = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label)).firstMatch
      XCTAssertTrue(item.waitForExistence(timeout: 15), "Missing " + label + "\n" + app.debugDescription)
      return item
    }
    func field(_ label: String) -> XCUIElement {
      let item = app.textFields.matching(NSPredicate(format: "label BEGINSWITH %@", label)).firstMatch
      XCTAssertTrue(item.waitForExistence(timeout: 10), "Missing " + label + "\n" + app.debugDescription)
      return item
    }
    func enter(_ label: String, _ text: String) {
      let item = field(label)
      item.tap()
      // Allow the simulator keyboard to commit each character before searching.
      for char in text { item.typeText(String(char)) }
      XCTAssertEqual((item.value as? String)?.lowercased(), text.lowercased())
    }
    find("New trip").tap()
    enter("Destination", "Beijing")
    find("Create trip").tap()
    _ = find("Add stop")
    app.tabBars.firstMatch.buttons["Guide"].tap()
    _ = find("Find nearby")
    app.swipeUp()
    enter("Search for places", "cafes")
    find("Find").tap()
    // Search dismisses the keyboard and scrolls the results into view.
    // Wait for a stable hit target before sending a tap.
    let toggle = find("Show on map")
    let deadline = Date().addingTimeInterval(8)
    var lastFrame = CGRect.null
    var stable = 0
    while stable < 2 && Date() < deadline {
      let frame = toggle.frame
      stable = toggle.isHittable && frame == lastFrame ? stable + 1 : 0
      lastFrame = frame
      RunLoop.current.run(until: Date().addingTimeInterval(0.15))
    }
    XCTAssertEqual(stable, 2, "Map toggle never settled")
    toggle.tap()
    _ = find("Show list")
    XCTAssertTrue(app.maps.firstMatch.waitForExistence(timeout: 8))
    _ = find("Day 1")
    let first = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "1. ")).firstMatch
    XCTAssertTrue(first.waitForExistence(timeout: 5))
    let name = String(first.label.dropFirst(3))
    XCTAssertFalse(name.isEmpty)
    find("Day 1").tap()
    let original = try XCTUnwrap(field("Map pin").value as? String)
    find("Add to day").tap()
    app.tabBars.firstMatch.buttons["Plan"].tap()
    _ = find("Edit " + name)
    app.terminate()
    app.launch()
    find("Edit " + name).tap()
    let saved = try XCTUnwrap(field("Map pin").value as? String)
    XCTAssertEqual(saved, original)
    let pair = saved.split(separator: ",").compactMap { Double($0.trimmingCharacters(in: .whitespaces)) }
    XCTAssertEqual(pair.count, 2)
    if pair.count == 2 {
      XCTAssertTrue((39.0...41.0).contains(pair[0]) && (115.0...118.0).contains(pair[1]), "Pin should be near Beijing")
    }
    find("Close").tap()
    find("Use location").tap()
    find("Check ETA").tap()
    _ = find("Refresh ETA")
    let estimate = app.staticTexts.matching(NSPredicate(format: "label ENDSWITH %@", " est.")).firstMatch
    XCTAssertTrue(estimate.waitForExistence(timeout: 5), "Expected a walking estimate from MapKit")

    let idea = app.buttons.matching(NSPredicate(format: "label ENDSWITH %@", " nearby")).firstMatch
    XCTAssertTrue(idea.waitForExistence(timeout: 5), "Expected a local time suggestion")
    idea.tap()
    let result = app.descendants(matching: .any).matching(NSPredicate(
      format: "label IN %@", ["Add to day", "No new places within 750 m."])).firstMatch
    XCTAssertTrue(result.waitForExistence(timeout: 15), "The nearby search did not complete")
    if result.label == "Add to day" {
      result.tap()
      let candidate = try XCTUnwrap(field("Place name").value as? String)
      XCTAssertFalse(candidate.isEmpty)
      XCTAssertNotEqual(candidate, name)
      XCTAssertFalse(try XCTUnwrap(field("Map pin").value as? String).isEmpty)
      find("Close").tap()
      _ = find("Edit " + name)
    }
    find("Stop using location").tap()
    find("Navigate to " + name).tap()
    let maps = XCUIApplication(bundleIdentifier: "com.apple.Maps")
    XCTAssertTrue(maps.wait(for: .runningForeground, timeout: 15), "Expected the navigation link to open Apple Maps")
    app.activate()
    _ = find("Edit " + name)
    _ = find("Use location")
  }
}
