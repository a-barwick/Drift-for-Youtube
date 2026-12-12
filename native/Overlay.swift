import AppKit

final class Overlay: NSView {
    var send: (String) -> Void = { _ in }
    private var controls: [String: NSButton] = [:]
    private let shade = CAGradientLayer()
    private var tracking: NSTrackingArea?
    var beginMove: (ResizeCorner?) -> Void = { _ in }
    var move: (CGPoint) -> Void = { _ in }
    var endMove: (Bool) -> Void = { _ in }
    private var origin: CGPoint?
    private var sliver: Placement.Side?
    private let arrow = NSImageView()
    private var isHovering = false

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        shade.colors = [0.76, 0, 0, 0.62].map { NSColor.black.withAlphaComponent($0).cgColor }
        shade.locations = [0, 0.36, 0.68, 1]
        layer?.addSublayer(shade)
        add("close", "xmark", "Pause and close")
        add("return", "pip.exit", "Return to YouTube")
        add("play", "pause.fill", "Pause")
        add("back", "gobackward.10", "Back 10 seconds")
        add("forward", "goforward.10", "Forward 10 seconds")
        add("mute", "speaker.wave.2.fill", "Mute")
        arrow.contentTintColor = .white
        arrow.imageScaling = .scaleProportionallyUpOrDown
        addSubview(arrow)
        hover(false)
    }

    required init?(coder: NSCoder) { fatalError() }

    private func add(_ name: String, _ symbol: String, _ hint: String) {
        let button = NSButton(title: "", target: self, action: #selector(clicked(_:)))
        button.identifier = NSUserInterfaceItemIdentifier(name)
        button.isBordered = false
        button.imagePosition = .imageOnly
        button.contentTintColor = .white
        button.symbolConfiguration = .init(pointSize: name == "play" ? 21 : 16, weight: .semibold)
        controls[name] = button
        icon(name, symbol, hint)
        addSubview(button)
    }

    private func icon(_ name: String, _ symbol: String, _ label: String) {
        let button = controls[name]
        button?.image = NSImage(systemSymbolName: symbol, accessibilityDescription: label)
        button?.toolTip = label
        button?.setAccessibilityLabel(label)
    }

    @objc private func clicked(_ sender: NSButton) {
        guard let name = sender.identifier?.rawValue else { return }
        send(name)
    }

    func update(paused: Bool, muted: Bool, seekable: Bool) {
        icon("play", paused ? "play.fill" : "pause.fill", paused ? "Play" : "Pause")
        icon("mute", muted ? "speaker.slash.fill" : "speaker.wave.2.fill", muted ? "Unmute" : "Mute")
        controls["back"]?.isEnabled = seekable
        controls["forward"]?.isEnabled = seekable
    }

    override func layout() {
        super.layout()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        shade.frame = bounds
        CATransaction.commit()
        let mid = bounds.midX
        let top = bounds.height - 42
        for (name, x, y) in [
            ("close", 16, top), ("return", bounds.width - 56, top),
            ("mute", 16, 4), ("play", mid - 20, 4),
            ("back", mid - 66, 4), ("forward", mid + 26, 4),
        ] {
            controls[name]?.frame = NSRect(x: x, y: y, width: 40, height: 38)
        }
        arrow.frame = NSRect(x: bounds.midX - 7, y: bounds.midY - 9, width: 14, height: 18)
    }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let tracking { removeTrackingArea(tracking) }
        let area = NSTrackingArea(
            rect: bounds,
            options: [
                .activeAlways, .inVisibleRect,
                .mouseEnteredAndExited, .mouseMoved,
            ], owner: self)
        addTrackingArea(area)
        tracking = area
    }

    func setSliver(_ side: Placement.Side?) {
        guard side != sliver else { return }
        sliver = side
        window?.invalidateCursorRects(for: self)
        if let side {
            arrow.image = NSImage(
                systemSymbolName: side == .left ? "chevron.right" : "chevron.left",
                accessibilityDescription: "Restore video")
        }
        layer?.backgroundColor = side == nil ? nil : NSColor.black.withAlphaComponent(0.6).cgColor
        hover(isHovering)
    }

    func hover(_ show: Bool) {
        isHovering = show
        let hidden = !show || sliver != nil
        shade.isHidden = hidden
        controls.values.forEach { $0.isHidden = hidden }
        arrow.isHidden = sliver == nil
    }

    override func mouseEntered(with event: NSEvent) { hover(true) }
    override func mouseMoved(with event: NSEvent) { if !isHovering { hover(true) } }
    override func mouseExited(with event: NSEvent) { if origin == nil { hover(false) } }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    private func corner(at point: CGPoint) -> ResizeCorner? {
        guard sliver == nil else { return nil }
        return ResizeCorner.allCases.first { $0.hitRect(in: bounds).contains(point) }
    }

    override func resetCursorRects() {
        super.resetCursorRects()
        guard sliver == nil else { return }
        for corner in ResizeCorner.allCases {
            addCursorRect(corner.hitRect(in: bounds), cursor: corner.cursor)
        }
    }

    override func hitTest(_ point: NSPoint) -> NSView? {
        if corner(at: convert(point, from: superview)) != nil { return self }
        let hit = super.hitTest(point)
        return hit === arrow ? self : hit
    }

    override func mouseDown(with event: NSEvent) {
        origin = NSEvent.mouseLocation
        beginMove(corner(at: convert(event.locationInWindow, from: nil)))
    }

    override func mouseDragged(with event: NSEvent) {
        if origin != nil { move(NSEvent.mouseLocation) }
    }

    override func mouseUp(with event: NSEvent) {
        guard let start = origin else { return }
        origin = nil
        let point = NSEvent.mouseLocation
        endMove(hypot(point.x - start.x, point.y - start.y) < 4)
        hover(bounds.contains(convert(event.locationInWindow, from: nil)))
    }
}

extension ResizeCorner {
    fileprivate var cursor: NSCursor {
        if #available(macOS 15, *) {
            let position: NSCursor.FrameResizePosition =
                switch self {
                case .topLeft: .topLeft
                case .topRight: .topRight
                case .bottomLeft: .bottomLeft
                case .bottomRight: .bottomRight
                }
            return .frameResize(position: position, directions: .all)
        }
        let symbol =
            self == .topLeft || self == .bottomRight
            ? "arrow.up.left.and.arrow.down.right"
            : "arrow.up.right.and.arrow.down.left"
        guard let image = NSImage(systemSymbolName: symbol, accessibilityDescription: "Resize") else {
            return .crosshair
        }
        return NSCursor(image: image, hotSpot: CGPoint(x: image.size.width / 2, y: image.size.height / 2))
    }
}
