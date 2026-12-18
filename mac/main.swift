// Zen-Garten: a Mac window around the garden. The garden itself is the bundled web build
// (WebGL scene and interface); this side serves it from inside the app, reads "Heute" from
// Apple Erinnerungen through EventKit, ticks reminders off, and keeps the garden's own file.
import AppKit
import EventKit
import ServiceManagement
import Sparkle
import UniformTypeIdentifiers
import WebKit

// MARK: - Options

/// Launch options, mainly for development and screenshots.
/// --sample            sample tasks instead of Erinnerungen (no permission needed)
/// --query "a=b"       extra query for the page
/// --size 1600x900     window content size
/// --snapshot out.png  write a picture of the window after --delay seconds, then quit
/// --js "code"         run JavaScript in the page after load (repeatable, with --js-delay seconds each)
/// --selftest          allows the page to create one test reminder ("Zentaker Test"), for checking the write-back
struct Options {
    var sample = false
    var query = ""
    var size: NSSize? = nil
    var snapshot: String? = nil
    var delay: Double = 6
    var scripts: [(Double, String)] = []
    var selftest = false

    init(_ args: [String]) {
        var i = 1
        var jsDelay = 1.0
        func next() -> String? { i += 1; return i < args.count ? args[i] : nil }
        while i < args.count {
            switch args[i] {
            case "--sample": sample = true
            // Everything below is for development only: a release build (./build.sh --release) leaves it out,
            // so a published app runs no script from its command line, never writes test reminders and has no Web Inspector.
            #if DEV
            case "--selftest": selftest = true
            case "--query": query = next() ?? ""
            case "--size":
                let parts = (next() ?? "").split(separator: "x").compactMap { Double($0) }
                if parts.count == 2 { size = NSSize(width: parts[0], height: parts[1]) }
            case "--snapshot": snapshot = next()
            case "--delay": delay = Double(next() ?? "") ?? delay
            case "--js-delay": jsDelay = Double(next() ?? "") ?? jsDelay
            case "--js": scripts.append((jsDelay, next() ?? ""))
            #endif
            default: break
            }
            i += 1
        }
    }
}

// MARK: - Serving the bundled page

/// Serves files from Resources/web under zen://app/, so module scripts load as they would from a server.
final class BundleScheme: NSObject, WKURLSchemeHandler {
    let root: URL
    init(root: URL) { self.root = root }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        let file = root.appendingPathComponent(String(path.dropFirst())).standardizedFileURL
        guard file.path.hasPrefix(root.standardizedFileURL.path), let data = try? Data(contentsOf: file) else {
            task.didFailWithError(NSError(domain: NSURLErrorDomain, code: NSURLErrorFileDoesNotExist))
            return
        }
        let type = UTType(filenameExtension: file.pathExtension)
        var mime = type?.preferredMIMEType ?? "application/octet-stream"
        if file.pathExtension == "js" { mime = "text/javascript" }
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: [
            "Content-Type": mime, "Content-Length": "\(data.count)", "Cache-Control": "no-store",
        ])!
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

// MARK: - Erinnerungen

final class Reminders {
    let store = EKEventStore()
    let fileURL: URL
    private var cal: Calendar { Calendar.current }
    private let iso: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    init() {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let support = base.appendingPathComponent("Zentaker", isDirectory: true)
        try? FileManager.default.createDirectory(at: support, withIntermediateDirectories: true)
        fileURL = support.appendingPathComponent("garten.json")
        // The app was called "Zen-Garten Eigen" before (bundle id de.julianjankowski.zengarten.eigen). Its garden is copied over
        // once, before the first read, and left where it was, so nothing is lost if the old build is opened again.
        let old = base.appendingPathComponent("Zen-Garten-Eigen", isDirectory: true).appendingPathComponent("garten.json")
        if !FileManager.default.fileExists(atPath: fileURL.path), FileManager.default.fileExists(atPath: old.path) {
            do { try FileManager.default.copyItem(at: old, to: fileURL); NSLog("Zentaker: Garten aus Zen-Garten-Eigen übernommen") }
            catch { NSLog("Zentaker: Garten aus Zen-Garten-Eigen nicht übernommen: \(error.localizedDescription)") }
        }
    }

    enum Access: String { case unknown, granted, denied }

    var access: Access {
        switch EKEventStore.authorizationStatus(for: .reminder) {
        case .fullAccess: return .granted
        case .notDetermined: return .unknown
        default: return .denied
        }
    }

    func requestAccess() async -> Access {
        if access != .unknown { return access }
        do {
            let granted = try await store.requestFullAccessToReminders()
            NSLog("Zen-Garten: Erinnerungen-Zugriff \(granted ? "erteilt" : "abgelehnt")")
        } catch {
            NSLog("Zen-Garten: Zugriff auf Erinnerungen fehlgeschlagen: \(error.localizedDescription)")
        }
        return access
    }

    private func fetch(_ predicate: NSPredicate) async -> [EKReminder] {
        await withCheckedContinuation { c in
            store.fetchReminders(matching: predicate) { c.resume(returning: $0 ?? []) }
        }
    }

    private func dueDate(_ r: EKReminder) -> Date? {
        guard let comps = r.dueDateComponents else { return nil }
        var c = comps
        if c.hour == nil { c.hour = 0; c.minute = 0 }
        return cal.date(from: c)
    }

    private func encode(_ r: EKReminder) -> [String: Any] {
        [
            "id": r.calendarItemIdentifier,
            "title": r.title ?? "",
            "list": r.calendar?.title ?? "",
            "notes": r.notes ?? "",
            "due": dueDate(r).map { iso.string(from: $0) as Any } ?? NSNull(),
            "completed": (r.isCompleted ? (r.completionDate ?? Date()) : nil).map { iso.string(from: $0) as Any } ?? NSNull(),
            "priority": r.priority,
        ]
    }

    /// "Heute" as Erinnerungen shows it: open reminders due today or earlier, and those of them done today.
    func snapshot() async -> [String: Any] {
        let access = self.access
        var out: [String: Any] = ["access": access.rawValue, "store": readStore() ?? NSNull()]
        // A file that is there but cannot be read right now is not the same as no file: the page then writes nothing.
        if storeUnreadable { out["storeUnreadable"] = true }
        guard access == .granted else {
            out["reminders"] = []
            out["history"] = []
            return out
        }
        let start = cal.startOfDay(for: Date())
        let end = cal.date(byAdding: .day, value: 1, to: start)!
        if gardenOnly {
            // Only the garden's own tasks: no open reminders, no lists, no notes. What was ticked off earlier still
            // stands as trees in the grove, so the history comes along with title, list and dates only.
            let past = await fetch(store.predicateForCompletedReminders(
                withCompletionDateStarting: cal.date(byAdding: .day, value: -60, to: start)!, ending: start, calendars: chosenList.map { [$0] }))
            out["reminders"] = []
            out["history"] = past.map { r -> [String: Any] in var e = encode(r); e["notes"] = ""; return e }
            return out
        }
        out["lists"] = store.calendars(for: .reminder).map { c in
            ["id": c.calendarIdentifier, "title": c.title, "color": hex(c.cgColor)] as [String: Any]
        }
        let open: [EKReminder], doneToday: [EKReminder], history: [EKReminder]
        if let list = chosenList {
            // One list from Erinnerungen: everything still open in it, dated or not, and what was finished in it today.
            open = await fetch(store.predicateForIncompleteReminders(withDueDateStarting: nil, ending: nil, calendars: [list]))
            doneToday = await fetch(store.predicateForCompletedReminders(withCompletionDateStarting: start, ending: end, calendars: [list]))
            history = await fetch(store.predicateForCompletedReminders(
                withCompletionDateStarting: cal.date(byAdding: .day, value: -60, to: start)!, ending: start, calendars: [list]))
        } else {
            open = await fetch(store.predicateForIncompleteReminders(withDueDateStarting: nil, ending: end, calendars: nil))
            doneToday = await fetch(store.predicateForCompletedReminders(withCompletionDateStarting: start, ending: end, calendars: nil))
                .filter { r in dueDate(r).map { $0 < end } ?? false }
            history = await fetch(store.predicateForCompletedReminders(
                withCompletionDateStarting: cal.date(byAdding: .day, value: -60, to: start)!, ending: start, calendars: nil))
        }
        out["reminders"] = (open + doneToday).map(encode)
        out["history"] = history.map(encode)
        return out
    }

    /// The list chosen in the settings, if it still exists; nil means "Heute" across all lists.
    var chosenList: EKCalendar? {
        guard let s = readStore() as? [String: Any], let id = (s["settings"] as? [String: Any])?["list"] as? String else { return nil }
        return store.calendar(withIdentifier: id)
    }

    private func hex(_ color: CGColor?) -> String {
        guard let c = color?.converted(to: CGColorSpace(name: CGColorSpace.sRGB)!, intent: .defaultIntent, options: nil)?.components, c.count >= 3 else { return "" }
        return String(format: "#%02x%02x%02x", Int(c[0] * 255), Int(c[1] * 255), Int(c[2] * 255))
    }

    /// A new reminder due today, in the chosen list or the default one. iCloud carries it to the other devices.
    func create(title: String) throws -> String {
        let r = EKReminder(eventStore: store)
        r.title = title
        r.calendar = chosenList ?? store.defaultCalendarForNewReminders()
        r.dueDateComponents = cal.dateComponents([.year, .month, .day], from: Date())
        try store.save(r, commit: true)
        return r.calendarItemIdentifier
    }

    /// The garden keeps its own tasks and Erinnerungen is not used (chosen in the settings or on the welcome page).
    var gardenOnly: Bool {
        guard let store = readStore() as? [String: Any] else { return false }
        return (store["settings"] as? [String: Any])?["source"] as? String == "garden"
    }

    /// Whether to ask for Erinnerungen at start: only once they were chosen, on the welcome page or in the settings,
    /// or for a garden that was used before there was a choice. A new garden asks on the welcome page first.
    var usesReminders: Bool {
        guard let store = readStore() as? [String: Any] else { return false }
        if let source = (store["settings"] as? [String: Any])?["source"] as? String { return source == "reminders" }
        return !((store["trees"] as? [Any]) ?? []).isEmpty || !((store["tasks"] as? [String: Any]) ?? [:]).isEmpty
    }

    /// A new title for a reminder; iCloud carries it to the other devices.
    func rename(id: String, title: String) throws {
        let text = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { throw NSError(domain: "Zen", code: 6, userInfo: [NSLocalizedDescriptionKey: "Ein Titel darf nicht leer sein."]) }
        guard let r = store.calendarItem(withIdentifier: id) as? EKReminder else {
            throw NSError(domain: "Zen", code: 1, userInfo: [NSLocalizedDescriptionKey: "Diese Erinnerung gibt es nicht mehr."])
        }
        r.title = text
        try store.save(r, commit: true)
    }

    /// Removes a reminder from Erinnerungen for good (the page asks first). Its trees stay in the garden.
    func delete(id: String) throws {
        guard let r = store.calendarItem(withIdentifier: id) as? EKReminder else {
            throw NSError(domain: "Zen", code: 1, userInfo: [NSLocalizedDescriptionKey: "Diese Erinnerung gibt es nicht mehr."])
        }
        try store.remove(r, commit: true)
    }

    func setCompleted(id: String, done: Bool) throws {
        guard let r = store.calendarItem(withIdentifier: id) as? EKReminder else {
            throw NSError(domain: "Zen", code: 1, userInfo: [NSLocalizedDescriptionKey: "Diese Erinnerung gibt es nicht mehr."])
        }
        r.isCompleted = done
        try store.save(r, commit: true)
    }

    /// Only with --selftest: one clearly named reminder due today in the default list.
    func createTest(daily: Bool) throws -> String {
        let r = EKReminder(eventStore: store)
        r.title = daily ? "Zentaker Test täglich (darf gelöscht werden)" : "Zentaker Test (darf gelöscht werden)"
        if daily { r.addRecurrenceRule(EKRecurrenceRule(recurrenceWith: .daily, interval: 1, end: EKRecurrenceEnd(occurrenceCount: 3))) }
        r.calendar = store.defaultCalendarForNewReminders()
        r.dueDateComponents = cal.dateComponents([.year, .month, .day], from: Date())
        try store.save(r, commit: true)
        return r.calendarItemIdentifier
    }

    /// Only with --selftest: removes every reminder the self test made, done or open, with its repeats.
    func deleteTests() async throws -> Int {
        let all = await fetch(store.predicateForReminders(in: nil))
        let tests = all.filter { ($0.title ?? "").hasPrefix("Zentaker Test") }
        for r in tests { try store.remove(r, commit: false) }
        try store.commit()
        return tests.count
    }

    func isCompleted(id: String) -> Bool? {
        store.refreshSourcesIfNecessary()
        return (store.calendarItem(withIdentifier: id) as? EKReminder)?.isCompleted
    }

    /// Whether garten.json exists but could not be read (rights, a file iCloud has not brought down yet, I/O).
    var storeUnreadable: Bool {
        FileManager.default.fileExists(atPath: fileURL.path) && (try? Data(contentsOf: fileURL)) == nil
    }

    func readStore() -> Any? {
        guard let data = try? Data(contentsOf: fileURL) else { return nil }
        if let value = try? JSONSerialization.jsonObject(with: data) { return value }
        // Unreadable: keep a copy before the garden starts over, so nothing is lost for good.
        let stamp = Int(Date().timeIntervalSince1970)
        try? FileManager.default.moveItem(at: fileURL, to: fileURL.deletingPathExtension().appendingPathExtension("defekt-\(stamp).json"))
        return nil
    }

    /// Writes the garden. Guards keep a stand-in or a mistake from replacing the real one:
    /// - a file that exists but cannot be read is never overwritten;
    /// - no tree (by key), task state (by id) or own task (by id) that the file holds may vanish, unless the page
    ///   names it in `removes` (a planting undone, an own task deleted, old done tasks tidied away);
    /// - a main part the page could not read (stored in another shape) must come back exactly as it was.
    func writeStore(_ value: [String: Any], removes: [String: Any]) throws {
        if FileManager.default.fileExists(atPath: fileURL.path) {
            guard let old = try? Data(contentsOf: fileURL) else {
                throw NSError(domain: "Zen", code: 4, userInfo: [NSLocalizedDescriptionKey: "Die Gartendatei lässt sich gerade nicht lesen. Nichts wurde überschrieben."])
            }
            if let before = try? JSONSerialization.jsonObject(with: old) as? [String: Any] {
                try Reminders.guardKeys(before: before, after: value, removes: removes)
            } else {
                // A damaged file is only replaced once a copy of it is safe next to it.
                let stamp = Int(Date().timeIntervalSince1970)
                var copy = fileURL.deletingPathExtension().appendingPathExtension("defekt-\(stamp).json")
                var n = 1
                while FileManager.default.fileExists(atPath: copy.path) {
                    n += 1
                    copy = fileURL.deletingPathExtension().appendingPathExtension("defekt-\(stamp)-\(n).json")
                }
                do {
                    try old.write(to: copy, options: .withoutOverwriting)
                } catch {
                    throw NSError(domain: "Zen", code: 4, userInfo: [NSLocalizedDescriptionKey: "Die Gartendatei lässt sich gerade nicht lesen. Nichts wurde überschrieben."])
                }
            }
        }
        let data = try JSONSerialization.data(withJSONObject: value, options: [.prettyPrinted, .sortedKeys])
        try data.write(to: fileURL, options: .atomic)
    }

    static func guardKeys(before: [String: Any], after: [String: Any], removes: [String: Any]) throws {
        let refuse = { (why: String) in NSError(domain: "Zen", code: 5, userInfo: [NSLocalizedDescriptionKey: why]) }
        func keys(_ s: [String: Any], _ field: String, _ id: String) -> Set<String> {
            Set(((s[field] as? [Any]) ?? []).compactMap { ($0 as? [String: Any])?[id] as? String })
        }
        let allowed = { (field: String) in Set((removes[field] as? [Any] ?? []).compactMap { $0 as? String }) }
        let gone: [(String, Set<String>)] = [
            ("trees", keys(before, "trees", "key").subtracting(keys(after, "trees", "key"))),
            ("own", keys(before, "own", "id").subtracting(keys(after, "own", "id"))),
            ("tasks", Set((before["tasks"] as? [String: Any] ?? [:]).keys).subtracting((after["tasks"] as? [String: Any] ?? [:]).keys)),
        ]
        for (field, lost) in gone where !lost.subtracting(allowed(field)).isEmpty {
            throw refuse("Der Garten hätte Einträge verloren. Nichts wurde überschrieben.")
        }
        // A field kept in a shape the page cannot read must come back unchanged.
        let shapes: [(String, (Any) -> Bool)] = [("trees", { $0 is [Any] }), ("own", { $0 is [Any] }), ("tasks", { $0 is [String: Any] }), ("settings", { $0 is [String: Any] })]
        for (field, fits) in shapes {
            guard let old = before[field], !(old is NSNull), !fits(old) else { continue }
            guard let new = after[field], (old as AnyObject).isEqual(new) else {
                throw refuse("Ein Teil der Gartendatei hat eine unbekannte Form. Nichts wurde überschrieben.")
            }
        }
    }
}

// MARK: - Window

/// A thin strip along the top edge that moves the window, since the page fills the title bar.
final class DragStrip: NSView {
    override var mouseDownCanMoveWindow: Bool { true }
    override func mouseDown(with event: NSEvent) { window?.performDrag(with: event) }
    override func mouseUp(with event: NSEvent) {
        if event.clickCount == 2 { window?.performZoom(nil) }
    }
}

/// The garden's window. Pictures for development keep the size they asked for, even on a screen smaller than that.
final class GardenWindow: NSWindow {
    var keepsSize = false
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect {
        keepsSize ? frameRect : super.constrainFrameRect(frameRect, to: screen)
    }
}

final class Controller: NSObject, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    let options: Options
    let reminders = Reminders()
    var window: NSWindow!
    var web: WKWebView!
    var day = Calendar.current.startOfDay(for: Date())
    var loaded = false
    /// Counts the pushes started, so only the newest one reaches the page.
    var pushes = 0
    let bar = MenuBar()

    init(options: Options) { self.options = options }

    func build() {
        let config = WKWebViewConfiguration()
        let root = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true)
        config.setURLSchemeHandler(BundleScheme(root: root), forURLScheme: "zen")
        config.userContentController.add(self, name: "zen")
        // The languages the Mac prefers, before the page's first word: the web view's own guess is not reliable here.
        let languages = json(Locale.preferredLanguages)
        // And the language chosen in the settings, so the first word is already the right one.
        let chosen = ((reminders.readStore() as? [String: Any])?["settings"] as? [String: Any])?["lang"] as? String ?? "system"
        config.userContentController.addUserScript(WKUserScript(source: "window.__zenLanguages = \(languages); window.__zenLang = \(json(chosen)); window.__zenVersion = \(json(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")); window.__zenSystem = \(json(ProcessInfo.processInfo.operatingSystemVersionString))", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        #if DEV
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")
        #endif
        config.mediaTypesRequiringUserActionForPlayback = []

        let size = options.size ?? defaultSize()
        let garden = GardenWindow(contentRect: NSRect(origin: .zero, size: size),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                          backing: .buffered, defer: false)
        garden.keepsSize = options.snapshot != nil || options.sample
        window = garden
        window.title = "Zentaker"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.isMovableByWindowBackground = false
        window.backgroundColor = NSColor(red: 0x24 / 255, green: 0x40 / 255, blue: 0x5a / 255, alpha: 1)
        window.minSize = NSSize(width: 720, height: 480)
        window.delegate = self
        if options.size == nil { window.setFrameAutosaveName("ZentakerWindow") }
        window.center()
        // Windows for development (pictures, sample runs) can go to another screen, out of the way of the work on the main one.
        // Which one: `defaults write de.julianjankowski.zentaker devScreen "<part of its name>"`; unset, they stay where they open.
        if options.snapshot != nil || options.sample {
            if let name = UserDefaults.standard.string(forKey: "devScreen"), !name.isEmpty,
               let screen = NSScreen.screens.first(where: { $0.localizedName.localizedCaseInsensitiveContains(name) }) {
                let f = screen.visibleFrame
                window.setFrameOrigin(NSPoint(x: f.minX, y: f.maxY - window.frame.height))
            }
        }

        web = WKWebView(frame: window.contentView!.bounds, configuration: config)
        web.autoresizingMask = [.width, .height]
        web.navigationDelegate = self
        web.uiDelegate = self
        web.setValue(false, forKey: "drawsBackground")
        #if DEV
        if #available(macOS 13.3, *) { web.isInspectable = true }
        #endif
        window.contentView!.addSubview(web)
        // Leaves the right corner free for the light and sound buttons.
        let bounds = window.contentView!.bounds // after a saved frame was restored
        let strip = DragStrip(frame: NSRect(x: 0, y: bounds.height - 22, width: max(0, bounds.width - 200), height: 22))
        strip.autoresizingMask = [.width, .minYMargin]
        window.contentView!.addSubview(strip, positioned: .above, relativeTo: web)

        var query = options.query
        if options.sample { query = query.isEmpty ? "sample" : "sample&\(query)" }
        web.load(URLRequest(url: URL(string: "zen://app/index.html" + (query.isEmpty ? "" : "?\(query)"))!))
        if options.snapshot != nil {
            // Pictures for development: no clicks, no keys and no focus taken from whoever is at the Mac.
            // Invisible as well: the page still renders and the picture is taken from the web view, but nobody sees a window.
            // `defaults write de.julianjankowski.zentaker devVisible -bool true` shows it again (on the devScreen, if set).
            window.ignoresMouseEvents = true
            if !UserDefaults.standard.bool(forKey: "devVisible") { window.alphaValue = 0 }
            window.orderFrontRegardless()
        } else {
            window.makeKeyAndOrderFront(nil)
        }

        // The menu bar sign appears at once when it was chosen, before the page has spoken.
        if options.snapshot == nil {
            bar.onOpen = { [weak self] in self?.showWindow() }
            let settings = (reminders.readStore() as? [String: Any])?["settings"] as? [String: Any]
            bar.show(settings?["menuBar"] as? Bool ?? false)
        }

        NotificationCenter.default.addObserver(forName: .EKEventStoreChanged, object: reminders.store, queue: .main) { [weak self] _ in
            self?.push()
        }
        NotificationCenter.default.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
            self?.push()
        }
        // After sleep the minutes in the menu bar are counted afresh.
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { [weak self] _ in
            self?.bar.update()
        }
        // A new day brings a new "Heute".
        Timer.scheduledTimer(withTimeInterval: 30, repeats: true) { [weak self] _ in
            guard let self else { return }
            let today = Calendar.current.startOfDay(for: Date())
            if today != self.day { self.day = today; self.push() }
        }
    }

    func defaultSize() -> NSSize {
        let screen = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1440, height: 900)
        return NSSize(width: min(1440, screen.width * 0.86), height: min(900, screen.height * 0.86))
    }

    // MARK: page → Mac

    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let id = body["id"] as? Int, let op = body["op"] as? String else { return }
        let args = body["args"] as? [String: Any] ?? [:]
        Task { @MainActor in
            do {
                switch op {
                case "refresh":
                    // The page asks as soon as its script runs, which can be before the load has finished.
                    self.loaded = true
                    if self.reminders.access == .unknown && self.reminders.usesReminders {
                        // The garden from the file goes to the page first: the system dialog may take longer than the
                        // page waits, and a page without its garden must never be the one that writes it.
                        self.push()
                        _ = await self.reminders.requestAccess()
                    }
                    self.reply(id, true, true)
                    self.push()
                case "requestAccess":
                    let a = await self.reminders.requestAccess()
                    self.reply(id, true, a.rawValue)
                case "complete":
                    try self.reminders.setCompleted(id: args["id"] as? String ?? "", done: args["done"] as? Bool ?? true)
                    self.reply(id, true, true)
                    // A repeating reminder leaves a done copy behind: the page needs the fresh reading to find it.
                    self.push()
                case "delete":
                    try self.reminders.delete(id: args["id"] as? String ?? "")
                    self.reply(id, true, true)
                    self.push()
                case "rename":
                    try self.reminders.rename(id: args["id"] as? String ?? "", title: args["title"] as? String ?? "")
                    self.reply(id, true, true)
                    self.push()
                case "save":
                    guard let next = args["store"] as? [String: Any] else {
                        throw NSError(domain: "Zen", code: 3, userInfo: [NSLocalizedDescriptionKey: "Nichts zu speichern."])
                    }
                    try self.reminders.writeStore(next, removes: args["removes"] as? [String: Any] ?? [:])
                    self.reply(id, true, true)
                case "createTest" where self.options.selftest:
                    let rid = try self.reminders.createTest(daily: args["daily"] as? Bool ?? false)
                    self.reply(id, true, rid)
                    self.push()
                case "deleteTests" where self.options.selftest:
                    let n = try await self.reminders.deleteTests()
                    NSLog("Zen-Garten Selbsttest: \(n) Test-Erinnerungen gelöscht")
                    self.reply(id, true, n)
                    self.push()
                case "checkCompleted" where self.options.selftest:
                    let done = self.reminders.isCompleted(id: args["id"] as? String ?? "")
                    NSLog("Zen-Garten Selbsttest: in Erinnerungen erledigt = \(String(describing: done))")
                    self.reply(id, true, done as Any? ?? NSNull())
                case "create":
                    let title = (args["title"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                    guard !title.isEmpty else { throw NSError(domain: "Zen", code: 2) }
                    let rid = try self.reminders.create(title: title)
                    self.reply(id, true, rid)
                    self.push()
                case "bar":
                    if self.options.snapshot == nil { self.bar.set(args) }
                    self.reply(id, true, true)
                case "loginItem":
                    // Start at login, as a macOS login item; the switch also shows in System Settings, Login Items.
                    let app = SMAppService.mainApp
                    if let on = args["on"] as? Bool {
                        if on { try app.register() } else { try await app.unregister() }
                    }
                    let state: String
                    switch app.status {
                    case .enabled: state = "enabled"
                    case .requiresApproval: state = "approval"
                    default: state = "off"
                    }
                    self.reply(id, true, state)
                case "openLoginItems":
                    SMAppService.openSystemSettingsLoginItems()
                    self.reply(id, true, true)
                #if DEV
                // For trying the menu bar from a script: close the window as the red button does, and open it again as the Dock does.
                case "devClose":
                    self.window.performClose(nil)
                    self.reply(id, true, self.window.isVisible)
                case "devFullScreen":
                    self.window.toggleFullScreen(nil)
                    self.reply(id, true, true)
                case "devState":
                    self.reply(id, true, ["visible": self.window.isVisible, "fullScreen": self.window.styleMask.contains(.fullScreen), "bar": self.bar.isShown])
                case "devReopen":
                    _ = (NSApp.delegate as? AppDelegate)?.applicationShouldHandleReopen(NSApp, hasVisibleWindows: self.window.isVisible)
                    self.reply(id, true, self.window.isVisible)
                #endif
                case "menu":
                    (NSApp.delegate as? AppDelegate)?.buildMenu(args)
                    self.reply(id, true, true)
                case "open":
                    self.openReminders(id: args["id"] as? String)
                    self.reply(id, true, true)
                case "openSettings":
                    NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Reminders")!)
                    self.reply(id, true, true)
                default:
                    self.reply(id, false, "Unbekannte Anfrage.")
                }
            } catch {
                self.reply(id, false, error.localizedDescription)
            }
        }
    }

    func openReminders(id: String?) {
        // Erinnerungen understands links to a single reminder; if that fails, the app opens as it is.
        if let id, let url = URL(string: "x-apple-reminderkit://REMCDReminder/\(id)"), NSWorkspace.shared.open(url) { return }
        if let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.apple.reminders") {
            NSWorkspace.shared.openApplication(at: url, configuration: NSWorkspace.OpenConfiguration())
        }
    }

    // MARK: Mac → page

    /// A command from the menu bar; the page decides whether it applies right now.
    func command(_ name: String) {
        call("window.__zenCommand && window.__zenCommand(\(json(name)))")
    }

    func reply(_ id: Int, _ ok: Bool, _ payload: Any) {
        call("window.__zenReply(\(id), \(ok), \(json(payload)))")
    }

    func push() {
        guard loaded, !options.sample else { return }
        pushes += 1
        let mine = pushes
        Task { @MainActor in
            let snap = await self.reminders.snapshot()
            // A later push has started meanwhile: its newer reading goes to the page, this one is dropped.
            guard mine == self.pushes else { return }
            self.call("window.__zenPush(\(self.json(snap)))")
        }
    }

    func json(_ value: Any) -> String {
        if value is NSNull { return "null" }
        if JSONSerialization.isValidJSONObject(value), let d = try? JSONSerialization.data(withJSONObject: value) {
            return String(data: d, encoding: .utf8)!
        }
        if let d = try? JSONSerialization.data(withJSONObject: [value]), let s = String(data: d, encoding: .utf8) {
            return String(s.dropFirst().dropLast())
        }
        return "null"
    }

    func call(_ js: String) {
        web.evaluateJavaScript(js) { _, error in
            if let error { NSLog("Zen-Garten JS: \(error.localizedDescription)") }
        }
    }

    // MARK: navigation

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loaded = true
        var t = 0.0
        for (delay, js) in options.scripts {
            t += delay
            DispatchQueue.main.asyncAfter(deadline: .now() + t) { [weak self] in self?.call(js + "\n;void 0") }
        }
        if let out = options.snapshot {
            DispatchQueue.main.asyncAfter(deadline: .now() + t + options.delay) { [weak self] in self?.snap(to: out) }
        }
    }

    /// Links in the page open in the browser, never inside the garden.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        // A mail link (Fehler melden) goes to the mail app, however the page opened it.
        if let url = action.request.url, url.scheme == "mailto" {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        if let url = action.request.url, url.scheme != "zen", action.navigationType == .linkActivated {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    func snap(to path: String) {
        let config = WKSnapshotConfiguration()
        config.afterScreenUpdates = true
        web.takeSnapshot(with: config) { image, error in
            if let image, let tiff = image.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
               let png = rep.representation(using: .png, properties: [:]) {
                try? png.write(to: URL(fileURLWithPath: path))
            } else {
                NSLog("Zen-Garten snapshot failed: \(String(describing: error))")
            }
            NSApp.terminate(nil)
        }
    }

    /// With the sign in the menu bar, closing only puts the garden away; it rests there until it is opened again.
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        guard bar.isShown, options.snapshot == nil else { return true }
        // In full screen the window first leaves it, otherwise an empty space would stay behind; it is put away after.
        if sender.styleMask.contains(.fullScreen) {
            awayAfterFullScreen = true
            sender.toggleFullScreen(nil)
            return false
        }
        putAway()
        return false
    }

    var awayAfterFullScreen = false
    func windowDidFailToExitFullScreen(_ window: NSWindow) { awayAfterFullScreen = false }
    func windowDidExitFullScreen(_ notification: Notification) {
        guard awayAfterFullScreen else { return }
        awayAfterFullScreen = false
        putAway()
    }

    func putAway() {
        call("window.__zenCommand?.('away')")
        window.orderOut(nil)
    }

    func showWindow() {
        let wasAway = !window.isVisible
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        if wasAway { call("window.__zenCommand?.('back')") }
    }

    func windowWillClose(_ notification: Notification) { NSApp.terminate(nil) }
}

// MARK: - Menu bar

/// The small sign at the top of the Mac: a seedling, the minutes left while a focus runs, and a short menu.
/// The page tells it what to show; the minutes it counts itself from the end, so it stays right while the page rests.
final class MenuBar: NSObject, NSMenuDelegate {
    private var item: NSStatusItem?
    private var state: [String: Any] = [:]
    private var tick: Timer?
    var onOpen: () -> Void = {}
    var isShown: Bool { item != nil }

    func show(_ yes: Bool) {
        if yes, item == nil {
            let i = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
            i.button?.image = MenuBar.seedling
            i.button?.imagePosition = .imageLeading
            let menu = NSMenu()
            menu.delegate = self
            menu.autoenablesItems = false
            i.menu = menu
            item = i
            update()
        } else if !yes, let i = item {
            NSStatusBar.system.removeStatusItem(i)
            item = nil
            tick?.invalidate()
            tick = nil
        }
    }

    func set(_ s: [String: Any]) {
        state = s
        show(s["on"] as? Bool ?? false)
        update()
    }

    private func word(_ key: String, _ fallback: String) -> String {
        (state["words"] as? [String: Any])?[key] as? String ?? fallback
    }

    /// Seconds left of a running focus, or nil once it is over.
    private func secondsLeft() -> Double? {
        guard state["state"] as? String == "running", let end = (state["endMs"] as? NSNumber)?.doubleValue else { return nil }
        let s = end / 1000 - Date().timeIntervalSince1970
        return s > 0 ? s : nil
    }

    /// Minutes rounded up, so the last 40 seconds still read "1 min".
    private func minutes(_ seconds: Double) -> String {
        String(format: word("minutes", "%d min"), Int((seconds / 60).rounded(.up)))
    }

    /// What stands next to the seedling: the minutes while a focus runs, a word while it rests, otherwise nothing.
    private func barText() -> String {
        switch state["state"] as? String {
        case "running": return secondsLeft().map(minutes) ?? ""
        case "paused": return word("rests", "ruht")
        default: return ""
        }
    }

    private func focusText() -> String? {
        guard let title = state["title"] as? String, !title.isEmpty else { return nil }
        let how: String
        switch state["state"] as? String {
        case "running": how = secondsLeft().map(minutes) ?? word("grown", "gewachsen")
        case "paused":
            let left = (state["leftSeconds"] as? NSNumber)?.doubleValue ?? 0
            how = left > 0 ? "\(word("rests", "ruht")), \(minutes(left))" : word("rests", "ruht")
        case "grown": how = word("grown", "gewachsen")
        default: return nil
        }
        return "\(title) · \(how)"
    }

    func update() {
        tick?.invalidate()
        tick = nil
        guard let i = item else { return }
        let text = barText()
        i.button?.title = text.isEmpty ? "" : " " + text
        #if DEV
        NSLog("Zentaker Menüleiste: „\(text)“, Menü: \(focusText() ?? "-") / \(state["today"] as? String ?? "-")")
        #endif
        // Wakes only when the rounded minute changes, never every second.
        if let s = secondsLeft() {
            let rest = s.truncatingRemainder(dividingBy: 60)
            let t = Timer(timeInterval: rest + 0.05, repeats: false) { [weak self] _ in self?.update() }
            t.tolerance = 0.5
            RunLoop.main.add(t, forMode: .common)
            tick = t
        }
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        if let focus = focusText() {
            menu.addItem(withTitle: focus, action: nil, keyEquivalent: "").isEnabled = false
        }
        if let today = state["today"] as? String {
            menu.addItem(withTitle: today, action: nil, keyEquivalent: "").isEnabled = false
        }
        if menu.numberOfItems > 0 { menu.addItem(.separator()) }
        let open = menu.addItem(withTitle: word("open", "Zentaker öffnen"), action: #selector(openGarden), keyEquivalent: "")
        open.target = self
        menu.addItem(withTitle: word("quit", "Zentaker beenden"), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "")
    }

    @objc private func openGarden() { onOpen() }

    /// A seedling with two leaves over a line of ground, as a template so macOS tints it for light and dark.
    static let seedling: NSImage = {
        let image = NSImage(size: NSSize(width: 16, height: 16), flipped: false) { _ in
            NSColor.black.set()
            let ground = NSBezierPath()
            ground.move(to: NSPoint(x: 3.5, y: 1.8))
            ground.line(to: NSPoint(x: 12.5, y: 1.8))
            ground.lineWidth = 1.3
            ground.lineCapStyle = .round
            ground.stroke()
            let stem = NSBezierPath()
            stem.move(to: NSPoint(x: 8, y: 2))
            stem.curve(to: NSPoint(x: 8.2, y: 9.5), controlPoint1: NSPoint(x: 8, y: 5), controlPoint2: NSPoint(x: 7.7, y: 7.5))
            stem.lineWidth = 1.3
            stem.lineCapStyle = .round
            stem.stroke()
            let left = NSBezierPath()
            left.move(to: NSPoint(x: 7.9, y: 8))
            left.curve(to: NSPoint(x: 1.8, y: 11.2), controlPoint1: NSPoint(x: 6, y: 6.6), controlPoint2: NSPoint(x: 2.4, y: 7.6))
            left.curve(to: NSPoint(x: 7.9, y: 8), controlPoint1: NSPoint(x: 3.6, y: 13), controlPoint2: NSPoint(x: 7, y: 11.6))
            left.fill()
            let right = NSBezierPath()
            right.move(to: NSPoint(x: 8.3, y: 9.6))
            right.curve(to: NSPoint(x: 14.6, y: 14.4), controlPoint1: NSPoint(x: 9, y: 13.4), controlPoint2: NSPoint(x: 12, y: 14.8))
            right.curve(to: NSPoint(x: 8.3, y: 9.6), controlPoint1: NSPoint(x: 14.6, y: 11), controlPoint2: NSPoint(x: 11.4, y: 8.8))
            right.fill()
            return true
        }
        image.isTemplate = true
        return image
    }()
}

// MARK: - App

final class AppDelegate: NSObject, NSApplicationDelegate {
    var controller: Controller!
    #if !DEV
    /// Sparkle's update search (feed and key in Info.plist). It asks on the second start whether to look
    /// for updates by itself, and never installs without asking. The development build has none.
    let updater = SPUStandardUpdaterController(startingUpdater: true, updaterDelegate: nil, userDriverDelegate: nil)
    #endif

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()
        let options = Options(CommandLine.arguments)
        if options.snapshot != nil { NSApp.setActivationPolicy(.accessory) }
        controller = Controller(options: options)
        controller.build()
        if options.snapshot == nil { NSApp.activate(ignoringOtherApps: true) }
    }

    /// macOS also asks this when the window is only put away; with the sign in the menu bar the app stays.
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { !controller.bar.isShown }

    /// A click on the Dock icon, or opening the app again from Finder or Spotlight, brings a put-away garden back.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !controller.window.isVisible { controller.showWindow() }
        return true
    }

    /// The menu bar, in the page's language once it has spoken; German until then.
    func buildMenu(_ labels: [String: Any] = [:]) {
        func l(_ key: String, _ fallback: String) -> String { labels[key] as? String ?? fallback }
        let worlds = labels["worlds"] as? [String] ?? ["See", "Meer", "Berg"]
        let main = NSMenu()

        let appItem = NSMenuItem()
        main.addItem(appItem)
        let app = NSMenu()
        // The garden's own "About" window (maker and licences), the same as in the settings.
        add(app, l("about", "Über Zentaker"), "about", "")
        // Sparkle checks the feed and shows its own window. Greyed out in the development build.
        let updates = app.addItem(withTitle: l("updates", "Nach Updates suchen …"), action: nil, keyEquivalent: "")
        #if !DEV
        updates.target = updater
        updates.action = #selector(SPUStandardUpdaterController.checkForUpdates(_:))
        #else
        updates.isEnabled = false
        #endif
        app.addItem(.separator())
        add(app, l("settings", "Einstellungen …"), "settings", ",")
        app.addItem(.separator())
        app.addItem(withTitle: l("hide", "Zentaker ausblenden"), action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: l("hideOthers", "Andere ausblenden"), action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h").keyEquivalentModifierMask = [.command, .option]
        app.addItem(withTitle: l("showAll", "Alle einblenden"), action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: l("quit", "Zentaker beenden"), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = app

        // Typing a task needs the usual editing keys; without this menu they would do nothing.
        let editItem = NSMenuItem()
        main.addItem(editItem)
        let edit = NSMenu(title: l("edit", "Bearbeiten"))
        edit.addItem(withTitle: l("undo", "Widerrufen"), action: Selector(("undo:")), keyEquivalent: "z")
        edit.addItem(withTitle: l("redo", "Wiederholen"), action: Selector(("redo:")), keyEquivalent: "Z")
        edit.addItem(.separator())
        edit.addItem(withTitle: l("cut", "Ausschneiden"), action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: l("copy", "Kopieren"), action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: l("paste", "Einsetzen"), action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: l("selectAll", "Alles auswählen"), action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = edit

        let viewItem = NSMenuItem()
        main.addItem(viewItem)
        let view = NSMenu(title: l("view", "Darstellung"))
        view.addItem(withTitle: l("reload", "Aktualisieren"), action: #selector(reload), keyEquivalent: "r").target = self
        let full = view.addItem(withTitle: l("fullScreen", "Vollbild"), action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        full.keyEquivalentModifierMask = [.command, .control]
        viewItem.submenu = view

        let gardenItem = NSMenuItem()
        main.addItem(gardenItem)
        let garden = NSMenu(title: l("garden", "Welt"))
        add(garden, l("newTask", "Neue Aufgabe"), "newTask", "n")
        garden.addItem(.separator())
        add(garden, l("sound", "Klang an/aus"), "sound", "k")
        add(garden, l("light", "Licht wechseln"), "light", "l")
        garden.addItem(.separator())
        for (i, name) in worlds.prefix(9).enumerated() { add(garden, name, "world:\(i + 1)", "\(i + 1)") }
        garden.addItem(.separator())
        add(garden, l("today", "Zurück zu heute"), "today", String(Character(UnicodeScalar(NSDownArrowFunctionKey)!)))
        gardenItem.submenu = garden

        let windowItem = NSMenuItem()
        main.addItem(windowItem)
        let win = NSMenu(title: l("window", "Fenster"))
        win.addItem(withTitle: l("minimize", "Im Dock ablegen"), action: #selector(NSWindow.miniaturize(_:)), keyEquivalent: "m")
        win.addItem(withTitle: l("zoom", "Zoomen"), action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        win.addItem(withTitle: l("close", "Schließen"), action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        windowItem.submenu = win
        NSApp.windowsMenu = win

        let helpItem = NSMenuItem()
        main.addItem(helpItem)
        let help = NSMenu(title: l("help", "Hilfe"))
        add(help, l("keys", "Tastenkürzel"), "keys", "")
        add(help, l("bug", "Fehler melden …"), "bug", "")
        helpItem.submenu = help
        NSApp.helpMenu = help

        NSApp.mainMenu = main
    }

    private func add(_ menu: NSMenu, _ title: String, _ name: String, _ key: String) {
        let item = menu.addItem(withTitle: title, action: #selector(command(_:)), keyEquivalent: key)
        item.target = self
        item.representedObject = name
    }

    @objc func command(_ sender: NSMenuItem) {
        guard let name = sender.representedObject as? String, let controller else { return }
        // "About" and the shortcuts are windows of the garden: with the garden put away in the menu bar,
        // it comes back first, and the window opens once the page has woken up.
        if (name == "about" || name == "keys" || name == "settings"), !controller.window.isVisible {
            controller.showWindow()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { controller.command(name) }
            return
        }
        controller.command(name)
    }

    @objc func reload() { controller.push() }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
// Picture runs never show up in the Dock or take the focus, not even for a moment at launch.
app.setActivationPolicy(CommandLine.arguments.contains("--snapshot") ? .accessory : .regular)
app.run()
