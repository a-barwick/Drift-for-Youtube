import CoreGraphics
import Foundation

// The video always has its full size. The window is clipped to the visible
// slice when stashed so it can't spill onto a neighboring display.
struct Placement {
    enum Side { case left, right }
    static let minWidth: CGFloat = 256
    static let handle: CGFloat = 26

    var frame: CGRect
    var area: CGRect
    var side: Side?

    var visible: CGRect { frame.intersection(area) }
    var expanded: CGRect {
        var rect = frame
        let padding: CGFloat = side == nil ? 0 : min(16, max(0, (area.width - rect.width) / 2))
        rect.origin.x = min(max(rect.minX, area.minX + padding), area.maxX - rect.width - padding)
        rect.origin.y = min(max(rect.minY, area.minY), area.maxY - rect.height)
        return rect
    }

    mutating func move(to origin: CGPoint) {
        frame.origin.x = min(area.maxX - Self.handle, max(area.minX + Self.handle - frame.width, origin.x))
        frame.origin.y = min(area.maxY - frame.height, max(area.minY, origin.y))
    }

    mutating func settle(click: Bool = false) {
        if side != nil {
            // An inward pull on the sliver restores the entire video. A
            // vertical drag just repositions it along the same edge.
            if click || visible.width >= Self.handle + 8 {
                frame = expanded
                self.side = nil
                return
            }
        } else {
            let threshold = min(64, frame.width * 0.18)
            if frame.minX <= area.minX - threshold { side = .left }
            if frame.maxX >= area.maxX + threshold { side = .right }
        }
        switch side {
        case .left: frame.origin.x = area.minX + Self.handle - frame.width
        case .right: frame.origin.x = area.maxX - Self.handle
        case nil: frame = expanded
        }
    }

    static func scrollOffset(x: CGFloat, y: CGFloat, natural: Bool) -> CGPoint {
        // AppKit reports scroll coordinates. Follow the fingers even when
        // the user has turned natural scrolling off in System Settings.
        let sign: CGFloat = natural ? 1 : -1
        return CGPoint(x: sign * x, y: -sign * y)
    }
}
