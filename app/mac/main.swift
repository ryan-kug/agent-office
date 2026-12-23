// The office as a Mac app: the same page in a window of its own, with a badge in
// the Dock, a list in the menu bar, and reminders that open the chat.
import AppKit
import UserNotifications
import WebKit

struct Person: Decodable, Equatable {
  let id: String
  let title: String
  let ask: String
  let link: String
}

struct Reminder: Decodable {
  let title: String
  let text: String
  let link: String
}

struct News: Decodable {
  let waiting: [Person]
  let reminders: [Reminder]
}

// mac-app.mjs writes these into the app.
let info = Bundle.main.infoDictionary ?? [:]
let address = URL(string: info["OfficeAddress"] as? String ?? "http://localhost:5199")!
let startCommand = info["OfficeStartCommand"] as? [String] ?? []

let missingPage = """
  <!doctype html><meta name="color-scheme" content="dark light">
  <style>
    body { display: grid; place-content: center; gap: 16px; height: 90vh;
           text-align: center; font: 16px/1.5 -apple-system }
    a { justify-self: center; padding: 8px 18px; border-radius: 8px;
        background: #3d7fc6; color: #fff; text-decoration: none }
  </style>
  <p><b>The office is closed.</b><br>It shows up here as soon as it opens.</p>
  <a href="agent-office:start">Open the office, now and at login</a>
  """

final class Office: NSObject, NSApplicationDelegate, NSMenuDelegate, WKNavigationDelegate,
  WKUIDelegate, UNUserNotificationCenterDelegate
{
  var window: NSWindow!
  var webView: WKWebView!
  let statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
  var waiting: [Person] = []
  var showsOffice = false
  var canNotify = false

  func applicationDidFinishLaunching(_ notification: Notification) {
    NSApp.mainMenu = makeMainMenu()
    makeWindow()
    makeStatusItem()
    let center = UNUserNotificationCenter.current()
    center.delegate = self
    center.requestAuthorization(options: [.alert, .sound]) { _, _ in }
    webView.load(URLRequest(url: address))
    look()
    Timer.scheduledTimer(withTimeInterval: 3, repeats: true) { [weak self] _ in self?.look() }
  }

  // MARK: The window

  func makeWindow() {
    let configuration = WKWebViewConfiguration()
    // The bell may ring before the first click.
    configuration.mediaTypesRequiringUserActionForPlayback = []
    webView = WKWebView(frame: .zero, configuration: configuration)
    webView.navigationDelegate = self
    webView.uiDelegate = self
    window = NSWindow(
      contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820),
      styleMask: [.titled, .closable, .miniaturizable, .resizable],
      backing: .buffered, defer: false)
    window.title = "Agent Office"
    window.contentView = webView
    window.contentMinSize = NSSize(width: 480, height: 480)
    window.isReleasedWhenClosed = false
    window.center()
    window.setFrameAutosaveName("office")
    showWindow()
  }

  @objc func showWindow() {
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
  }

  @objc func reload() {
    webView.load(URLRequest(url: address))
  }

  /// Closing the window keeps the badge and the reminders. The Dock brings it back.
  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
    showWindow()
    return true
  }

  // MARK: Pages and links

  func isOffice(_ url: URL) -> Bool {
    url.host == address.host && url.port == address.port
  }

  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    guard let url = action.request.url else { return decisionHandler(.cancel) }
    if url.absoluteString == "agent-office:start" {
      startOffice()
      return decisionHandler(.cancel)
    }
    if isOffice(url) || url.scheme == "about" { return decisionHandler(.allow) }
    decisionHandler(.cancel)
    open(url)
  }

  func webView(
    _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
    for action: WKNavigationAction, windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    if let url = action.request.url { open(url) }
    return nil
  }

  /// Chats open in Claude or Codex, and tickets in the browser.
  func open(_ url: URL) {
    guard ["claude", "codex", "https"].contains(url.scheme) else { return }
    NSWorkspace.shared.open(url)
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    showsOffice = webView.url.map(isOffice) ?? false
  }

  func webView(
    _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
    withError error: Error
  ) {
    showsOffice = false
    webView.loadHTMLString(missingPage, baseURL: nil)
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    reload()
  }

  func startOffice() {
    guard let command = startCommand.first else { return }
    let process = Process()
    process.executableURL = URL(fileURLWithPath: command)
    process.arguments = Array(startCommand.dropFirst())
    try? process.run()
  }

  // MARK: Who waits

  /// Asks the office who waits. The header tells it that this app shows reminders.
  func look() {
    var request = URLRequest(url: address.appendingPathComponent("waiting"))
    request.timeoutInterval = 5
    request.cachePolicy = .reloadIgnoringLocalCacheData
    if canNotify { request.setValue("1", forHTTPHeaderField: "X-Agent-Office-App") }
    URLSession.shared.dataTask(with: request) { data, _, _ in
      let news = data.flatMap { try? JSONDecoder().decode(News.self, from: $0) }
      DispatchQueue.main.async { self.receive(news) }
    }.resume()
    UNUserNotificationCenter.current().getNotificationSettings { settings in
      let isAllowed = settings.authorizationStatus == .authorized
      DispatchQueue.main.async { self.canNotify = isAllowed }
    }
  }

  func receive(_ news: News?) {
    if news != nil && !showsOffice && !webView.isLoading { reload() }
    show(news?.waiting ?? [])
    for reminder in news?.reminders ?? [] { remind(reminder) }
  }

  func show(_ people: [Person]) {
    guard people != waiting else { return }
    waiting = people
    let count = people.isEmpty ? "" : String(people.count)
    NSApp.dockTile.badgeLabel = people.isEmpty ? nil : count
    statusItem.button?.title = count
  }

  func remind(_ reminder: Reminder) {
    let content = UNMutableNotificationContent()
    content.title = reminder.title
    content.body = reminder.text
    content.sound = .default
    content.userInfo = ["link": reminder.link]
    UNUserNotificationCenter.current().add(
      UNNotificationRequest(identifier: reminder.link, content: content, trigger: nil))
  }

  func userNotificationCenter(
    _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    completionHandler([.banner, .sound])
  }

  func userNotificationCenter(
    _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void
  ) {
    let link = response.notification.request.content.userInfo["link"] as? String
    DispatchQueue.main.async {
      if let url = link.flatMap(URL.init(string:)) { self.open(url) }
      completionHandler()
    }
  }

  // MARK: Menus

  func makeStatusItem() {
    statusItem.button?.image = NSImage(
      systemSymbolName: "pawprint.fill", accessibilityDescription: "Agent Office")
    statusItem.button?.imagePosition = .imageLeading
    let menu = NSMenu()
    menu.delegate = self
    statusItem.menu = menu
  }

  func menuNeedsUpdate(_ menu: NSMenu) {
    menu.removeAllItems()
    let heading = waiting.isEmpty ? "Nobody is waiting on you" : "Waiting on you"
    menu.addItem(withTitle: heading, action: nil, keyEquivalent: "")
    for person in waiting {
      let item = NSMenuItem(
        title: shorten(person.title, to: 60), action: #selector(openChat), keyEquivalent: "")
      item.target = self
      item.representedObject = person.link
      item.toolTip = person.ask
      if #available(macOS 14.4, *) { item.subtitle = shorten(person.ask, to: 80) }
      menu.addItem(item)
    }
    menu.addItem(.separator())
    let office = menu.addItem(
      withTitle: "Show the Office", action: #selector(showWindow), keyEquivalent: "")
    office.target = self
    menu.addItem(
      withTitle: "Quit Agent Office", action: #selector(NSApplication.terminate), keyEquivalent: "")
  }

  @objc func openChat(_ item: NSMenuItem) {
    if let url = (item.representedObject as? String).flatMap(URL.init(string:)) { open(url) }
  }

  func shorten(_ text: String, to limit: Int) -> String {
    text.count <= limit ? text : text.prefix(limit).trimmingCharacters(in: .whitespaces) + "…"
  }

  func makeMainMenu() -> NSMenu {
    let main = NSMenu()
    func add(_ title: String, _ items: [NSMenuItem]) {
      let menu = NSMenu(title: title)
      items.forEach(menu.addItem)
      let holder = NSMenuItem()
      holder.submenu = menu
      main.addItem(holder)
    }
    func item(_ title: String, _ action: Selector, _ key: String = "") -> NSMenuItem {
      NSMenuItem(title: title, action: action, keyEquivalent: key)
    }
    let reloadItem = item("Reload", #selector(reload), "r")
    reloadItem.target = self
    let fullScreen = item("Enter Full Screen", #selector(NSWindow.toggleFullScreen), "f")
    fullScreen.keyEquivalentModifierMask = [.command, .control]
    let showItem = item("Agent Office", #selector(showWindow), "0")
    showItem.target = self
    add(
      "Agent Office",
      [
        item("About Agent Office", #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
        .separator(),
        item("Hide Agent Office", #selector(NSApplication.hide), "h"),
        item("Quit Agent Office", #selector(NSApplication.terminate), "q"),
      ])
    // Without these, copy and paste do not work in the page.
    add(
      "Edit",
      [
        item("Undo", Selector(("undo:")), "z"),
        item("Redo", Selector(("redo:")), "Z"),
        .separator(),
        item("Cut", #selector(NSText.cut), "x"),
        item("Copy", #selector(NSText.copy), "c"),
        item("Paste", #selector(NSText.paste), "v"),
        item("Select All", #selector(NSText.selectAll), "a"),
      ])
    add("View", [reloadItem, fullScreen])
    add(
      "Window",
      [
        item("Close", #selector(NSWindow.performClose), "w"),
        item("Minimize", #selector(NSWindow.performMiniaturize), "m"),
        showItem,
      ])
    return main
  }
}

let office = Office()
NSApplication.shared.setActivationPolicy(.regular)
NSApplication.shared.delegate = office
NSApplication.shared.run()
