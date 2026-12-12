import AVFoundation
import AppKit

// Feed the real decoder offscreen. No NSApplication, window or activation.
@main struct RenderTest {
    @MainActor static func main() async throws {
        let surface = VideoSurface(frame: CGRect(x: 0, y: 0, width: 400, height: 225))
        surface.layoutSubtreeIfNeeded()
        var count = 0
        while let line = readLine() {
            let msg = try JSONSerialization.jsonObject(with: Data(line.utf8)) as! [String: Any]
            guard surface.render(msg) else {
                print("Render failed")
                exit(1)
            }
            count += 1
            CATransaction.flush()
        }
        try await Task.sleep(for: .milliseconds(200))
        let renderer = surface.display.sampleBufferRenderer
        guard renderer.status == .rendering, count > 0 else {
            print("Decoder unavailable")
            exit(1)
        }
        print("Native renderer received", count, "frames. Image ready:", surface.hasImage)
        if let stats = await renderer.videoPerformanceMetrics {
            print(
                "AVFoundation total", stats.totalNumberOfFrames, "dropped", stats.numberOfDroppedFrames,
                "corrupt", stats.numberOfCorruptedFrames)
            if stats.numberOfCorruptedFrames != 0 { exit(1) }
        }
    }
}
