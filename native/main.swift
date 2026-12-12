import AppKit

// Chrome owns the process. Its stdin/stdout are reserved for length-prefixed
// JSON. A closed pipe ends the helper, with no daemon or login item.
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let panel = PlayerPanel()
var session: Int?
let diagnostic = CommandLine.arguments.contains("--diagnostic")

func send(_ fields: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: fields) else { return }
    var size = UInt32(data.count).littleEndian
    var packet = Data(bytes: &size, count: 4)
    packet.append(data)
    do { try FileHandle.standardOutput.write(contentsOf: packet) } catch { app.terminate(nil) }
}

panel.onControl = { action in
    guard let session else { return }
    send(["type": "control", "action": action, "session": session])
}

func handle(_ message: [String: Any]) {
    let type = message["type"] as? String
    if type == "hide" || type == "start" {
        if session != nil { panel.hide() }
        session = type == "start" ? message["session"] as? Int : nil
        return
    }
    guard let id = session, message["session"] as? Int == id else { return }
    switch type {
    case "state": panel.update(message)
    case "frame":
        if !panel.isVisible, let w = message["width"] as? Int, let h = message["height"] as? Int, h > 0 {
            panel.show(aspect: CGFloat(w) / CGFloat(h))
        }
        guard panel.video.render(message) else {
            send(["type": "error", "session": id])
            return
        }
        var reply: [String: Any] = ["type": "ack", "session": id]
        if diagnostic {
            reply["decoded"] = panel.video.hasImage
            reply["visible"] = panel.isVisible && panel.isOnScreen
        }
        send(reply)
    default: break
    }
}

let center = NSWorkspace.shared.notificationCenter
for name in [NSWorkspace.activeSpaceDidChangeNotification, NSWorkspace.didActivateApplicationNotification] {
    center.addObserver(forName: name, object: nil, queue: .main) { _ in
        send(["type": "workspace"])
    }
}

func readExactly(_ count: Int) throws -> Data? {
    var data = Data()
    while data.count < count {
        guard let chunk = try FileHandle.standardInput.read(upToCount: count - data.count),
            !chunk.isEmpty
        else { return nil }
        data.append(chunk)
    }
    return data
}

DispatchQueue.global(qos: .userInteractive).async {
    do {
        while let header = try readExactly(4) {
            let size = Int(header.withUnsafeBytes { $0.loadUnaligned(as: UInt32.self) }.littleEndian)
            guard size > 0, size <= 4 * 1024 * 1024, let data = try readExactly(size),
                let message = try JSONSerialization.jsonObject(with: data) as? [String: Any]
            else { break }
            DispatchQueue.main.async { handle(message) }
        }
    } catch { /* Chrome closed the pipe or sent a malformed message. */  }
    DispatchQueue.main.async {
        panel.hide()
        app.terminate(nil)
    }
}
app.run()
