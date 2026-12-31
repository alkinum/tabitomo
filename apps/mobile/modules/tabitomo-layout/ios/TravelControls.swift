import ExpoModulesCore
import UIKit

// React owns navigation and draft state. UIKit owns hit testing, VoiceOver,
// selection feedback and the material appropriate to this version of iOS.
final class TravelTabBar: ExpoView, UITabBarDelegate {
  private let bar = UITabBar()
  private let symbols = ["calendar", "safari.fill", "bubble.left.and.bubble.right.fill", "translate"]
  let onTab = EventDispatcher()
  var selection = 0 { didSet { select() } }
  var locked = false { didSet { bar.items?.forEach { $0.isEnabled = !locked } } }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    bar.delegate = self
    bar.tintColor = .systemIndigo
    bar.frame = bounds
    bar.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    addSubview(bar)
  }

  func setLabels(_ labels: [String]) {
    guard labels.count == symbols.count, labels != bar.items?.map({ $0.title ?? "" }) else { return }
    bar.items = labels.enumerated().map { index, title in
      let image = UIImage(systemName: symbols[index]) ?? UIImage(systemName: "character.book.closed.fill")
      let item = UITabBarItem(title: title, image: image, tag: index)
      item.isEnabled = !locked
      return item
    }
    select()
  }

  private func select() {
    guard let items = bar.items, items.indices.contains(selection) else { return }
    if bar.selectedItem !== items[selection] { bar.selectedItem = items[selection] }
  }

  func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
    guard !locked else { select(); return }
    onTab(["index": item.tag])
  }
}

private struct ButtonDefinition: Decodable {
  struct Item: Decodable {
    let id: String
    let title: String
    let symbol: String
    let disabled: Bool?
    let separate: Bool?
    let selected: Bool?
  }
  let title: String
  let symbol: String
  let style: String
  let caption: String?
  let disabled: Bool?
  let items: [Item]?
}

final class TravelButton: ExpoView {
  private let button = UIButton(type: .system)
  private var last = ""
  let onAction = EventDispatcher()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    button.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    button.frame = bounds
    button.addAction(UIAction { [weak self] _ in
      guard let self, self.button.menu == nil else { return }
      self.onAction(["id": "press"])
    }, for: .primaryActionTriggered)
    addSubview(button)
  }

  func configure(_ json: String) {
    guard json != last, let model = try? JSONDecoder().decode(ButtonDefinition.self, from: Data(json.utf8)) else { return }
    last = json
    let prominent = model.style == "primary"
    var config: UIButton.Configuration
    if model.style == "plain" {
      config = .plain()
    } else if #available(iOS 26.0, *) {
      config = prominent ? .prominentGlass() : .glass()
    } else {
      config = prominent ? .filled() : .gray()
    }
    config.cornerStyle = .capsule
    config.contentInsets = .zero
    config.image = UIImage(systemName: model.symbol) ?? UIImage(systemName: "ellipsis")
    if let caption = model.caption {
      config.title = caption
      config.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { base in
        var attributes = base
        attributes.font = UIFontMetrics(forTextStyle: .headline)
          .scaledFont(for: .systemFont(ofSize: 17, weight: .semibold), maximumPointSize: 24)
        return attributes
      }
      config.imagePlacement = .trailing
      config.imagePadding = 6
      config.preferredSymbolConfigurationForImage = .init(pointSize: 13, weight: .semibold)
    } else {
      config.preferredSymbolConfigurationForImage = .init(pointSize: 18, weight: .medium)
    }
    // Prominent glass uses a much lighter tint in dark mode, especially
    // with Increase Contrast. Invert the glyph with the system appearance.
    config.baseForegroundColor = prominent ? .systemBackground : .label
    if prominent {
      config.imageColorTransformer = UIConfigurationColorTransformer { _ in
        UIColor { traits in traits.userInterfaceStyle == .dark ? .black : .white }
      }
    }
    button.tintColor = .systemIndigo
    button.configuration = config
    button.accessibilityLabel = model.title
    button.accessibilityValue = model.items?.first { $0.selected == true }?.title
    button.isEnabled = !(model.disabled ?? false)
    button.showsMenuAsPrimaryAction = model.items != nil
    button.menu = model.items.map { items in
      var groups: [[UIMenuElement]] = [[]]
      for item in items {
        if item.separate == true { groups.append([]) }
        let action = UIAction(title: item.title, image: UIImage(systemName: item.symbol),
                              attributes: item.disabled == true ? .disabled : [],
                              state: item.selected == true ? .on : .off) { [weak self] _ in
          self?.onAction(["id": item.id])
        }
        groups[groups.count - 1].append(action)
      }
      return UIMenu(children: groups.map { UIMenu(options: .displayInline, children: $0) })
    }
  }
}

// Model sources can be individually unavailable. Keep them visible in their
// original positions, including when a profile came from a different device.
final class TravelSegments: ExpoView {
  private let control = UISegmentedControl()
  private var labels: [String] = []
  let onSelect = EventDispatcher()
  var selection = 0 { didSet { update() } }
  var disabled: [Int] = [] { didSet { update() } }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    control.frame = bounds
    control.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    control.addAction(UIAction { [weak self] _ in
      guard let self else { return }
      self.onSelect(["index": self.control.selectedSegmentIndex])
    }, for: .valueChanged)
    addSubview(control)
  }

  func setLabels(_ values: [String]) {
    guard labels != values else { return }
    labels = values
    control.removeAllSegments()
    for (index, label) in values.enumerated() {
      control.insertSegment(withTitle: label, at: index, animated: false)
    }
    update()
  }

  private func update() {
    for index in labels.indices {
      control.setEnabled(!disabled.contains(index), forSegmentAt: index)
    }
    control.selectedSegmentIndex = labels.indices.contains(selection) ? selection : UISegmentedControl.noSegment
  }
}
