import ExpoModulesCore
import MapKit
import CoreLocation
#if canImport(FoundationModels)
import FoundationModels
#endif

public final class TabitomoTravelModule: Module {
  private let fixes = OneShotLocation()
  private let progressFixes = OneShotLocation()
  private var reverse: [String: () -> Void] = [:]
  private var searches: [String: MKLocalSearch] = [:]
  private var directions: [String: MKDirections] = [:]
  private var generations: [String: Task<Void, Never>] = [:]

  public func definition() -> ModuleDefinition {
    Name("TabitomoTravel")

    View(TripMapView.self) {
      Events("onStop", "onCenter")
      Prop("itinerary") { (view: TripMapView, json: String) in view.render(json) }
    }

    AsyncFunction("locate") { (id: String, promise: Promise) in
      self.fixes.start(id, promise: promise)
    }.runOnQueue(.main)

    AsyncFunction("progressLocation") { (id: String, promise: Promise) in
      self.progressFixes.start(id, promise: promise, forProgress: true)
    }.runOnQueue(.main)

    AsyncFunction("area") { (id: String, pair: [Double], promise: Promise) in
      guard let center = point(pair) else { promise.resolve(""); return }
      let location = CLLocation(latitude: center.latitude, longitude: center.longitude)
      // Only keep a city or district. A street address is not needed for guide context.
      if #available(iOS 26.0, *) {
        guard let operation = MKReverseGeocodingRequest(location: location) else { promise.resolve(""); return }
        self.reverse[id] = { operation.cancel() }
        operation.getMapItems { items, _ in
          self.reverse.removeValue(forKey: id)
          let address = items?.first?.addressRepresentations
          promise.resolve(address?.cityWithContext ?? address?.cityName ?? "")
        }
      } else {
        let geocoder = CLGeocoder()
        self.reverse[id] = { geocoder.cancelGeocode() }
        geocoder.reverseGeocodeLocation(location) { places, _ in
          self.reverse.removeValue(forKey: id)
          let place = places?.first
          let parts = [place?.subLocality, place?.locality, place?.country].compactMap { $0 }
          promise.resolve(parts.joined(separator: ", "))
        }
      }
    }.runOnQueue(.main)

    AsyncFunction("search") { (id: String, query: String, center: [Double], promise: Promise) in
      let request = MKLocalSearch.Request()
      request.naturalLanguageQuery = query
      request.resultTypes = [.address, .pointOfInterest]
      if let pin = point(center) {
        request.region = MKCoordinateRegion(center: pin, latitudinalMeters: 4500, longitudinalMeters: 4500)
      }
      let search = MKLocalSearch(request: request)
      self.searches[id] = search
      search.start { response, error in
        self.searches.removeValue(forKey: id)
        if let response {
          let places: [[String: Any]] = response.mapItems.prefix(10).compactMap { item in
            guard let name = item.name else { return nil }
            let address: String
            let coordinate: CLLocationCoordinate2D
            if #available(iOS 26.0, *) {
              coordinate = item.location.coordinate
              address = item.address?.fullAddress ?? ""
            } else {
              coordinate = item.placemark.coordinate
              address = item.placemark.title ?? ""
            }
            return ["name": name, "address": address, "coordinate": pinData(coordinate)]
          }
          promise.resolve(places)
        } else if (error as? MKError)?.code == .placemarkNotFound {
          promise.resolve([] as [[String: Any]])
        } else {
          promise.reject("ERR_MAP_SEARCH", "Apple Maps search is unavailable. Try a different place or enter it manually.")
        }
      }
    }.runOnQueue(.main)

    AsyncFunction("route") { (id: String, start: [Double], end: [Double], mode: String, promise: Promise) in
      guard let source = point(start), let target = point(end) else {
        promise.reject("ERR_PIN", "Both stops need a map pin.")
        return
      }
      let request = MKDirections.Request()
      request.source = mapItem(source)
      request.destination = mapItem(target)
      request.requestsAlternateRoutes = false
      switch mode {
      case "walking": request.transportType = .walking
      case "cycling": request.transportType = .cycling
      case "driving": request.transportType = .automobile
      case "transit": request.transportType = .transit
      default: promise.reject("ERR_MODE", "Unsupported transport mode."); return
      }
      let directions = MKDirections(request: request)
      self.directions[id] = directions
      // SDK exposes transit via the ETA service only. Never draw a substitute path.
      if mode == "transit" {
        directions.calculateETA { eta, _ in
          self.directions.removeValue(forKey: id)
          guard let eta, eta.transportType == .transit else {
            promise.reject("ERR_TRANSIT", "Transit estimate unavailable. Check departures in Apple Maps.")
            return
          }
          promise.resolve(["meters": eta.distance, "seconds": eta.expectedTravelTime,
                           "etaOnly": true, "line": []] as [String: Any])
        }
      } else {
        directions.calculate { response, _ in
          self.directions.removeValue(forKey: id)
          guard let route = response?.routes.first, route.transportType == request.transportType else {
            promise.reject("ERR_ROUTE", "No route found. Try another mode of transport.")
            return
          }
          let path = route.polyline
          let points = path.points()
          let strideLength = max(1, (path.pointCount + 1199) / 1200)
          var line = stride(from: 0, to: path.pointCount, by: strideLength).map { pinData(points[$0].coordinate) }
          if path.pointCount > 0, (path.pointCount - 1) % strideLength != 0 {
            line.append(pinData(points[path.pointCount - 1].coordinate))
          }
          let steps = route.steps.map(\.instructions).filter { !$0.isEmpty }
          promise.resolve(["meters": route.distance, "seconds": route.expectedTravelTime,
                           "name": route.name, "steps": Array(steps.prefix(60)), "line": line] as [String: Any])
        }
      }
    }.runOnQueue(.main)

    AsyncFunction("cancel") { (id: String) in
      self.fixes.cancel(id)
      self.progressFixes.cancel(id)
      self.reverse.removeValue(forKey: id)?()
      self.searches.removeValue(forKey: id)?.cancel()
      self.directions.removeValue(forKey: id)?.cancel()
      self.generations.removeValue(forKey: id)?.cancel()
    }.runOnQueue(.main)

    AsyncFunction("modelAvailable") { () -> Bool in
      #if canImport(FoundationModels)
      if #available(iOS 26.0, *), case .available = SystemLanguageModel.default.availability { return true }
      #endif
      return false
    }
    AsyncFunction("generate") { (id: String, system: String, prompt: String, promise: Promise) in
      #if canImport(FoundationModels)
      if #available(iOS 26.0, *), case .available = SystemLanguageModel.default.availability {
        self.generations[id] = Task { @MainActor in
          defer { self.generations.removeValue(forKey: id) }
          do {
            let session = LanguageModelSession(instructions: system)
            let response = try await session.respond(to: prompt)
            try Task.checkCancellation()
            promise.resolve(response.content)
          } catch {
            promise.reject("ERR_MODEL", "The on-device model could not answer in this language or context.")
          }
        }
        return
      }
      #endif
      promise.reject("ERR_NO_MODEL", "Apple Intelligence is not available on this device.")
    }.runOnQueue(.main)

    AsyncFunction("readJournal") { () throws -> String? in
      let url = try journalURL()
      guard FileManager.default.fileExists(atPath: url.path) else { return nil }
      return try String(contentsOf: url, encoding: .utf8)
    }
    AsyncFunction("writeJournal") { (json: String) throws in
      try Data(json.utf8).write(to: journalURL(), options: [.atomic, .completeFileProtection])
    }
    AsyncFunction("removeJournal") { () throws in
      let url = try journalURL()
      if FileManager.default.fileExists(atPath: url.path) { try FileManager.default.removeItem(at: url) }
    }
  }
}

private func journalURL() throws -> URL {
  let manager = FileManager.default
  var folder = try manager.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    .appendingPathComponent("TabitomoJourneys", isDirectory: true)
  try manager.createDirectory(at: folder, withIntermediateDirectories: true)
  var flags = URLResourceValues()
  flags.isExcludedFromBackup = true
  try folder.setResourceValues(flags)
  return folder.appendingPathComponent("journal.json")
}

private func point(_ pair: [Double]) -> CLLocationCoordinate2D? {
  guard pair.count == 2 else { return nil }
  let coordinate = CLLocationCoordinate2D(latitude: pair[0], longitude: pair[1])
  return CLLocationCoordinate2DIsValid(coordinate) ? coordinate : nil
}
private func mapItem(_ pin: CLLocationCoordinate2D) -> MKMapItem {
  if #available(iOS 26.0, *) {
    return MKMapItem(location: CLLocation(latitude: pin.latitude, longitude: pin.longitude), address: nil)
  }
  return MKMapItem(placemark: MKPlacemark(coordinate: pin))
}
private func pinData(_ pin: CLLocationCoordinate2D) -> [String: Double] {
  ["latitude": pin.latitude, "longitude": pin.longitude]
}

private final class OneShotLocation: NSObject, CLLocationManagerDelegate {
  private var manager: CLLocationManager?
  private var pending: (id: String, promise: Promise)?
  private var requested = false

  func start(_ id: String, promise: Promise, forProgress: Bool = false) {
    if let old = pending { cancel(old.id) }
    pending = (id, promise)
    let manager = CLLocationManager()
    self.manager = manager
    manager.desiredAccuracy = forProgress ? kCLLocationAccuracyNearestTenMeters : kCLLocationAccuracyHundredMeters
    manager.delegate = self
    if manager.authorizationStatus == .notDetermined { manager.requestWhenInUseAuthorization() }
    else { locationManagerDidChangeAuthorization(manager) }
  }
  func cancel(_ id: String) {
    if pending?.id == id { finish(nil, "Location request cancelled.") }
  }
  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    guard manager === self.manager else { return }
    switch manager.authorizationStatus {
    case .notDetermined: break
    case .authorizedWhenInUse, .authorizedAlways:
      if !requested { requested = true; manager.requestLocation() }
    default: finish(nil, "Location access is off. Enter an area or allow access in Settings.")
    }
  }
  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard manager === self.manager else { return }
    let location = locations.last { $0.horizontalAccuracy >= 0 && abs($0.timestamp.timeIntervalSinceNow) < 180 }
    finish(location, "Could not get a recent location. Try again or enter an area.")
  }
  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    if manager === self.manager { finish(nil, "Location is unavailable. Enter an area manually.") }
  }
  private func finish(_ location: CLLocation?, _ message: String) {
    let promise = pending?.promise
    pending = nil
    manager?.delegate = nil
    manager?.stopUpdatingLocation()
    manager = nil
    requested = false
    if let location {
      promise?.resolve(["point": pinData(location.coordinate), "accuracy": location.horizontalAccuracy,
                        "timestamp": location.timestamp.timeIntervalSince1970 * 1000] as [String: Any])
    }
    else { promise?.reject("ERR_LOCATION", message) }
  }
}
