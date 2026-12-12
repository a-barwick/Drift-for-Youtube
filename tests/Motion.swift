import AppKit

@main struct MotionTests {
    static func checkResize() {
        let screen = CGRect(x: -1440, y: 40, width: 1440, height: 860)
        for size in [CGSize(width: 400, height: 225), CGSize(width: 300, height: 480)] {
            let frame = CGRect(origin: CGPoint(x: -900, y: 250), size: size)
            for corner in ResizeCorner.allCases {
                let left = corner == .topLeft || corner == .bottomLeft
                let top = corner == .topLeft || corner == .topRight
                let signX: CGFloat = left ? -1 : 1
                let signY: CGFloat = top ? 1 : -1
                let hit = corner.hitRect(in: frame)
                precondition(hit.midX == (left ? frame.minX + 8 : frame.maxX - 8))
                precondition(hit.midY == (top ? frame.maxY - 8 : frame.minY + 8))
                precondition(!hit.contains(CGPoint(x: frame.midX, y: frame.midY)))

                func drag(_ x: CGFloat, _ y: CGFloat) -> CGRect {
                    let delta = CGPoint(x: signX * x, y: signY * y)
                    let result = corner.resize(frame, by: delta, in: screen)
                    precondition(screen.insetBy(dx: -0.001, dy: -0.001).contains(result))
                    precondition(abs(result.width / result.height - size.width / size.height) < 0.001)
                    precondition(abs(left ? result.maxX - frame.maxX : result.minX - frame.minX) < 0.001)
                    precondition(abs(top ? result.minY - frame.minY : result.maxY - frame.maxY) < 0.001)
                    return result
                }

                precondition(drag(0, 0) == frame)
                precondition(drag(40, 0).width > frame.width)
                precondition(drag(0, 40).height > frame.height)
                precondition(abs(drag(size.width / 10, size.height / 10).width - size.width * 1.1) < 0.001)
                precondition(drag(-2000, -2000).width == Placement.minWidth)
                let largest = drag(2000, 2000)
                precondition(!screen.insetBy(dx: 1, dy: 1).contains(largest))
            }
        }
        print("PASS all four resize corners, aspect ratio, anchors, minimum size and screen bounds")
    }

    @MainActor static func checkOverlay() {
        let root = NSView(frame: NSRect(x: 0, y: 0, width: 400, height: 225))
        let overlay = Overlay(frame: root.bounds)
        root.addSubview(overlay)
        overlay.hover(true)
        overlay.layoutSubtreeIfNeeded()
        for corner in ResizeCorner.allCases {
            let rect = corner.hitRect(in: overlay.bounds)
            precondition(root.hitTest(NSPoint(x: rect.midX, y: rect.midY)) === overlay)
            for button in overlay.subviews.compactMap({ $0 as? NSButton }) {
                precondition(!button.frame.intersects(rect))
            }
        }
        let close = overlay.subviews.first { $0.identifier?.rawValue == "close" }!
        precondition(close.frame.width > 0)
        precondition(root.hitTest(CGPoint(x: close.frame.midX, y: close.frame.midY)) === close)
        print("PASS offscreen AppKit corner and control hit tests")
    }

    @MainActor static func main() {
        checkOverlay()
        checkResize()
        let area = CGRect(x: -1600, y: 35, width: 1600, height: 920)
        let home = CGRect(x: -1100, y: 100, width: 400, height: 225)
        for side in [Placement.Side.left, .right] {
            let sign: CGFloat = side == .left ? -1 : 1
            let near = side == .left ? area.minX : area.maxX - home.width
            var state = Placement(frame: home, area: area)
            state.move(to: CGPoint(x: near + sign * 30, y: -400))
            state.settle()
            precondition(state.side == nil && state.frame.minX == near)
            precondition(state.frame.minY == area.minY)
            state.move(to: CGPoint(x: near + sign * 85, y: 100))
            state.settle()
            precondition(state.side == side && state.visible.width == Placement.handle)
            precondition(state.expanded.size == home.size && area.contains(state.expanded))
            precondition(side == .left ? state.visible.minX == area.minX : state.visible.maxX == area.maxX)
            var click = state
            click.settle(click: true)
            precondition(click.side == nil && click.visible == click.frame)
            state.move(to: CGPoint(x: state.frame.minX, y: 1100))
            state.settle()
            precondition(state.side == side && state.visible.maxY == area.maxY)
            state.move(to: CGPoint(x: state.frame.minX - 12 * sign, y: 200))
            state.settle()
            precondition(state.side == nil && state.visible.size == home.size)
            precondition(state.frame.minY == 200)
        }
        precondition(Placement.scrollOffset(x: 6, y: -8, natural: true) == CGPoint(x: 6, y: 8))
        precondition(Placement.scrollOffset(x: -6, y: 8, natural: false) == CGPoint(x: 6, y: 8))
        print("PASS movement, both edges, click and drag recovery, secondary display geometry")

        for step: Int64 in [16_667, 33_367, 41_708] {
            var clock = FrameClock()
            for index in 0..<200 {
                let pts = Int64(index) * step
                let jitter: Int64 = index.isMultiple(of: 2) ? 0 : 12_000
                let scheduled = clock.presentationTime(timestamp: pts, now: 500_000 + pts + jitter)
                precondition(scheduled == 524_000 + pts)
            }
            let resumed = clock.presentationTime(timestamp: 0, now: 20_000_000)
            precondition(resumed == 20_024_000)
            let afterSeek = clock.presentationTime(timestamp: 600_000_000, now: 20_100_000)
            precondition(afterSeek == 20_124_000)
        }
        print("PASS frame spacing under jitter, pause and seek recovery")
    }
}
