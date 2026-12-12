// WebCodecs timestamps and Core Animation's host clock have different origins.
// Leave just enough presentation lead to absorb uneven IPC delivery. Re-anchor
// after a pause, a seek, or a stall instead of accumulating playback latency.
struct FrameClock {
    private var offset: Int64?
    private var last: Int64?
    private let lead: Int64 = 24_000

    mutating func presentationTime(timestamp: Int64?, now: Int64) -> Int64 {
        let source = timestamp ?? now
        var pts = source &+ (offset ?? (now &- source &+ lead))
        if pts < now - 6_000 || pts > now + 55_000 || pts <= (last ?? .min) {
            pts = now + lead
        } else if pts > now + lead {
            // First-frame decoder/encoder setup sometimes costs an extra refresh.
            pts -= min(1_000, pts - now - lead)
        }
        pts = max(pts, (last ?? .min) + 1)
        offset = pts &- source
        last = pts
        return pts
    }
}
