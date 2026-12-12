import AppKit

private final class FloatPanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
    var onScroll: (NSEvent) -> Void = { _ in }

    // Receive gestures even over buttons, without a global event monitor.
    override func sendEvent(_ event: NSEvent) {
        if event.type == .scrollWheel && event.hasPreciseScrollingDeltas {
            if event.momentumPhase.isEmpty { onScroll(event) }
            return
        }
        super.sendEvent(event)
    }
}

final class PlayerPanel: NSObject {
    let video = VideoSurface(frame: .zero)
    private let root = NSView(frame: .zero)
    private let overlay = Overlay(frame: .zero)
    private let panel = FloatPanel(
        contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel],
        backing: .buffered, defer: false)
    private let frameKey = "local.drift.youtube.frame"
    private var placement = Placement(frame: .zero, area: .zero)
    private var drag: (point: CGPoint, frame: CGRect, corner: ResizeCorner?)?
    private var scrollEnd: Timer?
    private var animation: Timer?
    var onControl: (String) -> Void = { _ in }
    var isVisible: Bool { panel.isVisible }
    var isOnScreen: Bool { panel.isOnActiveSpace && panel.occlusionState.contains(.visible) }

    override init() {
        super.init()
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.hidesOnDeactivate = false
        panel.level = .floating
        panel.collectionBehavior = [
            .canJoinAllSpaces, .canJoinAllApplications,
            .fullScreenAuxiliary, .ignoresCycle,
        ]
        panel.isReleasedWhenClosed = false
        panel.acceptsMouseMovedEvents = true
        panel.contentView = root
        root.wantsLayer = true
        root.layer?.cornerRadius = 13
        root.layer?.cornerCurve = .continuous
        root.layer?.masksToBounds = true
        root.addSubview(video)
        root.addSubview(overlay)
        overlay.send = { [weak self] in self?.onControl($0) }
        overlay.beginMove = { [weak self] corner in
            guard let self else { return }
            self.cancelMotion()
            self.drag = (NSEvent.mouseLocation, self.placement.frame, corner)
        }
        overlay.move = { [weak self] in self?.mouseMove($0) }
        overlay.endMove = { [weak self] click in self?.finish(click: click) }
        panel.onScroll = { [weak self] in self?.scroll($0) }
    }

    private func apply(_ position: Placement) {
        let visible = position.visible
        guard !visible.isEmpty else { return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        panel.setFrame(visible, display: false)
        video.frame = position.frame.offsetBy(dx: -visible.minX, dy: -visible.minY)
        overlay.frame = root.bounds
        let handle: Placement.Side? =
            visible.width < 150
            ? (visible.minX == position.area.minX ? .left : .right) : nil
        overlay.setSliver(handle)
        let left: CACornerMask = [.layerMinXMinYCorner, .layerMinXMaxYCorner]
        let right: CACornerMask = [.layerMaxXMinYCorner, .layerMaxXMaxYCorner]
        root.layer?.maskedCorners = handle == .left ? right : (handle == .right ? left : left.union(right))
        root.layoutSubtreeIfNeeded()
        CATransaction.commit()
    }

    private func mouseMove(_ point: CGPoint) {
        guard let (start, frame, corner) = drag else { return }
        let delta = CGPoint(x: point.x - start.x, y: point.y - start.y)
        if let corner {
            placement.frame = corner.resize(frame, by: delta, in: placement.area)
        } else {
            if let screen = NSScreen.screens.first(where: { $0.frame.contains(point) }) {
                placement.area = screen.visibleFrame
            }
            placement.move(to: CGPoint(x: frame.minX + delta.x, y: frame.minY + delta.y))
        }
        apply(placement)
    }

    private func scroll(_ event: NSEvent) {
        guard drag == nil, !event.phase.contains(.mayBegin) else { return }
        let delta = Placement.scrollOffset(
            x: event.scrollingDeltaX, y: event.scrollingDeltaY,
            natural: event.isDirectionInvertedFromDevice)
        if delta != .zero {
            cancelMotion()
            let origin = placement.frame.origin
            placement.move(to: CGPoint(x: origin.x + delta.x, y: origin.y + delta.y))
            apply(placement)
            // Some devices omit the final phase, especially once the panel
            // has moved outside the stationary pointer.
            scrollEnd = Timer.scheduledTimer(withTimeInterval: 0.18, repeats: false) { [weak self] _ in
                self?.finish()
            }
        }
        if scrollEnd != nil && !event.phase.intersection([.ended, .cancelled]).isEmpty { finish() }
    }

    private func cancelMotion() {
        scrollEnd?.invalidate()
        scrollEnd = nil
        animation?.invalidate()
        animation = nil
        drag = nil
    }

    private func finish(click: Bool = false) {
        cancelMotion()
        let start = placement.frame.minX
        placement.settle(click: click)
        remember()
        let distance = placement.frame.minX - start
        guard abs(distance) > 1, !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else {
            apply(placement)
            return
        }
        let began = CACurrentMediaTime()
        animation = Timer.scheduledTimer(withTimeInterval: 1.0 / 90, repeats: true) { [weak self] timer in
            guard let self else {
                timer.invalidate()
                return
            }
            let t = min(1, (CACurrentMediaTime() - began) / 0.18)
            var position = self.placement
            position.frame.origin.x = start + distance * (1 - pow(1 - t, 3))
            if t < 1 { position.side = nil }
            self.apply(position)
            if t >= 1 {
                timer.invalidate()
                self.animation = nil
            }
        }
    }

    func show(aspect: CGFloat) {
        guard !panel.isVisible else { return }
        let stored = UserDefaults.standard.string(forKey: frameKey).map(NSRectFromString)
        guard
            let screen = NSScreen.screens.first(where: {
                $0.frame.contains(stored?.origin ?? NSEvent.mouseLocation)
            })
                ?? NSScreen.main
        else { return }
        let area = screen.visibleFrame
        let ratio = max(0.55, min(2.5, aspect))
        let width = min(area.width, area.height * ratio, max(Placement.minWidth, stored?.width ?? 400))
        let height = width / ratio
        let x = min(area.maxX - width, max(area.minX, stored?.minX ?? area.maxX - width - 24))
        let y = min(area.maxY - height, max(area.minY, stored?.minY ?? area.minY + 24))
        placement = Placement(frame: CGRect(x: x, y: y, width: width, height: height), area: area)
        apply(placement)
        overlay.hover(panel.frame.contains(NSEvent.mouseLocation))
        panel.orderFrontRegardless()
    }

    func update(_ message: [String: Any]) {
        overlay.update(
            paused: message["paused"] as? Bool ?? false,
            muted: message["muted"] as? Bool ?? false,
            seekable: message["seekable"] as? Bool ?? false)
    }

    func hide() {
        cancelMotion()
        remember()
        panel.orderOut(nil)
        video.clear()
    }

    private func remember() {
        guard panel.isVisible else { return }
        UserDefaults.standard.set(NSStringFromRect(placement.expanded), forKey: frameKey)
    }
}
