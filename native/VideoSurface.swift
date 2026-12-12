import AVFoundation
import AppKit

final class VideoSurface: NSView {
    let display = AVSampleBufferDisplayLayer()
    private var format: CMVideoFormatDescription?
    private var clock = FrameClock()

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        layer?.backgroundColor = NSColor.black.cgColor
        layer?.addSublayer(display)
        display.videoGravity = .resizeAspect
    }

    required init?(coder: NSCoder) { fatalError() }

    override func layout() {
        super.layout()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        display.frame = bounds
        CATransaction.commit()
    }

    func clear() {
        display.sampleBufferRenderer.flush(removingDisplayedImage: true)
        format = nil
        clock = FrameClock()
    }

    // WebCodecs AVC output is already length-prefixed, so AVFoundation can
    // decode the samples directly using the supplied avcC configuration.
    func render(_ message: [String: Any]) -> Bool {
        if let encoded = message["config"] as? String {
            guard let bytes = Data(base64Encoded: encoded),
                let width = message["width"] as? Int32,
                let height = message["height"] as? Int32,
                (2...960).contains(width), (2...720).contains(height)
            else { return false }
            let extensions =
                [
                    kCMFormatDescriptionExtension_SampleDescriptionExtensionAtoms: ["avcC": bytes]
                ] as CFDictionary
            guard
                CMVideoFormatDescriptionCreate(
                    allocator: nil, codecType: kCMVideoCodecType_H264,
                    width: width, height: height, extensions: extensions,
                    formatDescriptionOut: &format) == noErr
            else { return false }
        }
        guard let format, let base64 = message["data"] as? String,
            let data = Data(base64Encoded: base64), !data.isEmpty
        else { return false }
        var block: CMBlockBuffer?
        guard
            CMBlockBufferCreateWithMemoryBlock(
                allocator: nil, memoryBlock: nil,
                blockLength: data.count, blockAllocator: nil, customBlockSource: nil,
                offsetToData: 0, dataLength: data.count, flags: 0,
                blockBufferOut: &block) == noErr, let block
        else { return false }
        let status = data.withUnsafeBytes { bytes in
            CMBlockBufferReplaceDataBytes(
                with: bytes.baseAddress!, blockBuffer: block,
                offsetIntoDestination: 0, dataLength: bytes.count)
        }
        guard status == noErr else { return false }
        var sample: CMSampleBuffer?
        var size = data.count
        let now = CMClockGetTime(CMClockGetHostTimeClock()).convertScale(1_000_000, method: .default)
        let pts = clock.presentationTime(timestamp: message["timestamp"] as? Int64, now: now.value)
        var timing = CMSampleTimingInfo(
            duration: .invalid,
            presentationTimeStamp: CMTime(value: pts, timescale: 1_000_000), decodeTimeStamp: .invalid)
        guard
            CMSampleBufferCreateReady(
                allocator: nil, dataBuffer: block,
                formatDescription: format, sampleCount: 1, sampleTimingEntryCount: 1,
                sampleTimingArray: &timing, sampleSizeEntryCount: 1, sampleSizeArray: &size,
                sampleBufferOut: &sample) == noErr, let sample
        else { return false }
        let renderer = display.sampleBufferRenderer
        guard renderer.status != .failed else { return false }
        renderer.enqueue(sample)
        return true
    }

    var hasImage: Bool { display.isReadyForDisplay }
}
