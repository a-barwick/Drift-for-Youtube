import CoreGraphics

enum ResizeCorner: CaseIterable {
    case topLeft, topRight, bottomLeft, bottomRight

    private var left: Bool { self == .topLeft || self == .bottomLeft }
    private var top: Bool { self == .topLeft || self == .topRight }

    func hitRect(in bounds: CGRect) -> CGRect {
        let size: CGFloat = 16
        return CGRect(
            x: left ? bounds.minX : bounds.maxX - size,
            y: top ? bounds.maxY - size : bounds.minY,
            width: size, height: size)
    }

    func resize(_ frame: CGRect, by delta: CGPoint, in area: CGRect) -> CGRect {
        let anchorX = left ? frame.maxX : frame.minX
        let anchorY = top ? frame.minY : frame.maxY
        let availableWidth = left ? anchorX - area.minX : area.maxX - anchorX
        let availableHeight = top ? area.maxY - anchorY : anchorY - area.minY

        // Project the drag onto the diagonal through the fixed opposite corner.
        let slope = frame.height / frame.width
        let dx = left ? -delta.x : delta.x
        let dy = top ? delta.y : -delta.y
        let change = (dx + slope * dy) / (1 + slope * slope)
        let width = min(
            availableWidth, availableHeight / slope, max(Placement.minWidth, frame.width + change))
        let height = width * slope
        return CGRect(
            x: left ? anchorX - width : anchorX, y: top ? anchorY : anchorY - height,
            width: width, height: height)
    }
}
