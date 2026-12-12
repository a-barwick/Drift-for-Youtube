import AppKit

// A temporary foreground app for verifying macOS focus and full-screen Spaces.
// Exits on its own, even when the browser-side assertion fails.
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let window = NSWindow(
    contentRect: NSRect(x: 80, y: 140, width: 420, height: 160),
    styleMask: [.titled, .resizable, .closable], backing: .buffered, defer: false)
window.title = "Drift · App switch test"
window.collectionBehavior = [.fullScreenPrimary]
window.isReleasedWhenClosed = false
let label = NSTextField(labelWithString: "Testing Picture in Picture in another app…")
label.alignment = .center
label.frame = NSRect(x: 10, y: 70, width: 400, height: 24)
window.contentView?.addSubview(label)
window.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
let center = NotificationCenter.default
center.addObserver(forName: NSWindow.didEnterFullScreenNotification, object: window, queue: .main) { _ in
    print("FULLSCREEN")
    fflush(stdout)
}
DispatchQueue.main.asyncAfter(deadline: .now() + 2) { window.toggleFullScreen(nil) }
DispatchQueue.main.asyncAfter(deadline: .now() + 7) { app.terminate(nil) }
app.run()
