import ExpoModulesCore
import MapKit

private struct RoutePoint: Decodable, Equatable {
  let latitude: Double
  let longitude: Double
  var coordinate: CLLocationCoordinate2D { .init(latitude: latitude, longitude: longitude) }
}
private struct TripOverlay: Decodable {
  struct Pin: Decodable, Equatable {
    let index: Int
    let name: String
    let visited: Bool?
    let label: String?
    let coordinate: RoutePoint
  }
  let pins: [Pin]
  let lines: [[RoutePoint]]
  let center: RoutePoint?
  let overview: Bool?
}
private final class StopPin: MKPointAnnotation {
  var index = 0
  var visited = false
  var spokenLabel: String?
}

final class TripMapView: ExpoView, MKMapViewDelegate {
  let onStop = EventDispatcher()
  let onCenter = EventDispatcher()
  private var picking = false
  private let map = MKMapView()
  private var last = ""
  private var pins: [TripOverlay.Pin] = []
  /// What the map showed after it was last fitted to the day.
  private var fitted: MKMapRect?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    map.delegate = self
    map.showsCompass = true
    map.isPitchEnabled = false
    map.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    map.frame = bounds
    addSubview(map)
  }

  func render(_ value: String) {
    guard value != last, let data = try? JSONDecoder().decode(TripOverlay.self, from: Data(value.utf8)) else { return }
    last = value
    // Route lines arrive one leg at a time. Keep the pins, and keep the part of
    // the map the person moved to, unless the places themselves changed.
    let samePlaces = data.pins.map(\.coordinate) == pins.map(\.coordinate)
    let samePins = data.pins == pins
    let moved = fitted.map { !isClose($0, map.visibleMapRect) } ?? false
    pins = data.pins
    if !samePins { map.removeAnnotations(map.annotations) }
    map.removeOverlays(map.overlays)
    picking = false
    if data.overview == true {
      DispatchQueue.main.async { [weak self] in
        guard let self, value == self.last else { return }
        self.map.setVisibleMapRect(.world, animated: false)
        self.picking = true
        self.reportCenter()
      }
      return
    }
    if let target = data.center?.coordinate, CLLocationCoordinate2DIsValid(target) {
      DispatchQueue.main.async { [weak self] in
        guard let self, value == self.last else { return }
        self.map.setRegion(MKCoordinateRegion(center: target, latitudinalMeters: 1200,
          longitudinalMeters: 1200), animated: false)
        self.picking = true
        self.reportCenter()
      }
      return
    }
    var rect = MKMapRect.null
    for pin in data.pins where CLLocationCoordinate2DIsValid(pin.coordinate.coordinate) {
      let annotation = StopPin()
      annotation.coordinate = pin.coordinate.coordinate
      annotation.title = pin.name
      annotation.index = pin.index
      annotation.visited = pin.visited ?? false
      annotation.spokenLabel = pin.label
      if !samePins { map.addAnnotation(annotation) }
      let p = MKMapPoint(annotation.coordinate)
      rect = rect.union(MKMapRect(x: p.x, y: p.y, width: 1, height: 1))
    }
    for line in data.lines {
      let points = line.map(\.coordinate).filter { CLLocationCoordinate2DIsValid($0) }
      guard points.count > 1 else { continue }
      let overlay = MKPolyline(coordinates: points, count: points.count)
      map.addOverlay(overlay)
      rect = rect.union(overlay.boundingMapRect)
    }
    guard !rect.isNull, !(samePlaces && moved) else { return }
    let extent = rect
    DispatchQueue.main.async { [weak self] in
      guard let self, value == self.last else { return }
      if extent.width < 200 && extent.height < 200 {
        self.map.setRegion(MKCoordinateRegion(center: MKMapPoint(x: extent.midX, y: extent.midY).coordinate,
          latitudinalMeters: 900, longitudinalMeters: 900), animated: false)
      } else {
        self.map.setVisibleMapRect(extent, edgePadding: UIEdgeInsets(top: 64, left: 56, bottom: 44, right: 56), animated: false)
      }
      self.fitted = self.map.visibleMapRect
    }
  }

  private func isClose(_ a: MKMapRect, _ b: MKMapRect) -> Bool {
    let tolerance = max(a.width, a.height) * 0.02
    return abs(a.midX - b.midX) < tolerance && abs(a.midY - b.midY) < tolerance && abs(a.width - b.width) < tolerance
  }

  private func reportCenter() {
    guard picking else { return }
    let coordinate = map.centerCoordinate
    let span = map.region.span
    guard CLLocationCoordinate2DIsValid(coordinate), span.latitudeDelta > 0, span.longitudeDelta > 0,
          max(span.latitudeDelta, span.longitudeDelta) <= 0.3 else {
      onCenter(["ready": false])
      return
    }
    onCenter(["ready": true, "latitude": coordinate.latitude, "longitude": coordinate.longitude])
  }

  func mapView(_ mapView: MKMapView, regionWillChangeAnimated animated: Bool) {
    if picking { onCenter(["ready": false]) }
  }

  func mapView(_ mapView: MKMapView, regionDidChangeAnimated animated: Bool) {
    reportCenter()
  }

  func mapView(_ mapView: MKMapView, viewFor annotation: MKAnnotation) -> MKAnnotationView? {
    guard let pin = annotation as? StopPin else { return nil }
    let view = mapView.dequeueReusableAnnotationView(withIdentifier: "StopPin") as? MKMarkerAnnotationView
      ?? MKMarkerAnnotationView(annotation: pin, reuseIdentifier: "StopPin")
    view.annotation = pin
    view.accessibilityLabel = pin.spokenLabel ?? pin.title
    view.glyphText = pin.visited ? "✓" : String(pin.index + 1)
    view.displayPriority = .required
    view.canShowCallout = true
    view.markerTintColor = pin.visited ? .systemGray : UIColor(red: 0.32, green: 0.31, blue: 0.87, alpha: 1)
    return view
  }

  func mapView(_ mapView: MKMapView, didSelect view: MKAnnotationView) {
    guard let pin = view.annotation as? StopPin else { return }
    onStop(["index": pin.index])
    // A pin that stays selected does not report a second tap.
    mapView.deselectAnnotation(pin, animated: false)
  }

  func mapView(_ mapView: MKMapView, rendererFor overlay: MKOverlay) -> MKOverlayRenderer {
    guard let line = overlay as? MKPolyline else { return MKOverlayRenderer(overlay: overlay) }
    let renderer = MKPolylineRenderer(polyline: line)
    renderer.strokeColor = UIColor(red: 0.32, green: 0.31, blue: 0.87, alpha: 0.9)
    renderer.lineWidth = 5
    renderer.lineCap = .round
    renderer.lineJoin = .round
    return renderer
  }
}
