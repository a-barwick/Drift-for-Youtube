class VideoMirror {
  #stream;
  #reader;
  #encoder;
  #closed = false;
  #pending = 0;
  #sent = 0;

  constructor(video, send, failed) {
    this.video = video;
    this.send = send;
    this.failed = failed;
  }

  async start() {
    try {
      const video = this.video;
      if (video.mediaKeys) throw new Error("Protected video cannot be mirrored");
      this.#stream = video.captureStream();
      this.#stream.getAudioTracks().forEach((track) => track.stop());
      const [track] = this.#stream.getVideoTracks();
      if (!track) throw new Error("No video track");
      this.#reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 3 }).readable.getReader();
      this.#encoder = new VideoEncoder({
        output: (chunk, metadata) => this.#output(chunk, metadata),
        error: (error) => this.#fail(error),
      });
      const scale = Math.min(1, 960 / video.videoWidth, 720 / video.videoHeight);
      const even = (n) => Math.max(2, Math.round((n * scale) / 2) * 2);
      const width = even(video.videoWidth);
      const height = even(video.videoHeight);
      // H.264 level 3.2 fits 960x720 at 60 fps. Keep the source timestamps.
      const framerate = Math.min(60, Math.round(track.getSettings().frameRate || 60));
      this.#encoder.configure({
        codec: "avc1.420020",
        width,
        height,
        avc: { format: "avc" },
        bitrate: framerate > 30 ? 3200000 : 2100000,
        framerate,
        latencyMode: "realtime",
      });
      this.size = { width, height };
      while (!this.#closed) {
        const { done, value: frame } = await this.#reader.read();
        if (done) {
          this.#fail(new Error("Video track ended"));
          break;
        }
        try {
          // Drop raw frames before encoding. Dropping encoded P-frames would
          // corrupt the decoder's reference chain until the next keyframe.
          if (this.#closed || this.#pending >= 6 || this.#encoder.encodeQueueSize >= 4) continue;
          this.#encoder.encode(frame, { keyFrame: this.#sent++ % 60 === 0 });
        } finally {
          frame.close();
        }
      }
    } catch (error) {
      this.#fail(error);
    }
  }

  #output(chunk, metadata) {
    if (this.#closed) return;
    try {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      const config = metadata.decoderConfig?.description;
      this.#pending++;
      this.send({
        type: "frame",
        data: data.toBase64(),
        timestamp: chunk.timestamp,
        ...(config && { ...this.size, config: new Uint8Array(config).toBase64() }),
      });
    } catch (error) {
      this.#fail(error);
    }
  }

  acknowledge() {
    this.#pending = Math.max(0, this.#pending - 1);
  }

  #fail(error) {
    if (this.#closed) return;
    this.close();
    this.failed(error.message);
  }

  close() {
    this.#closed = true;
    this.#reader?.cancel().catch(() => {});
    if (this.#encoder && this.#encoder.state !== "closed") this.#encoder.close();
    this.#stream?.getTracks().forEach((track) => track.stop());
  }
}
