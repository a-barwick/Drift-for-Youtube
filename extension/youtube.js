(() => {
  let video, port, mirror, watchId, previousState;
  let suspended = false;
  let retry;
  let nativeReady = false;
  let exitingPiP = false;

  // Chrome can open its own PiP either before or after our first frame.
  // Keep it as a fallback until the Mac helper has accepted the video.
  async function handOffPiP() {
    if (!nativeReady || exitingPiP || !video || document.pictureInPictureElement !== video) return;
    exitingPiP = true;
    try {
      await document.exitPictureInPicture();
    } catch (error) {
      // Chrome may already have closed the window on a quick return.
      if (document.pictureInPictureElement === video)
        console.warn("Drift: Chrome PiP stayed open", error);
    } finally {
      exitingPiP = false;
    }
  }

  function stop() {
    nativeReady = false;
    mirror?.close();
    mirror = null;
  }

  function reset() {
    stop();
    port?.disconnect();
    port = video = previousState = null;
    clearTimeout(retry);
  }

  function control({ type, session, action }) {
    if (type === "stop") return stop();
    if (type === "ack") {
      if (!mirror || session !== mirror.session) return;
      mirror.acknowledge();
      if (!nativeReady) {
        nativeReady = true;
        handOffPiP();
      }
      return;
    }
    if (type === "start") {
      stop();
      const current = port;
      mirror = new VideoMirror(
        video,
        (frame) => current.postMessage({ ...frame, session }),
        (message) => current.postMessage({ type: "error", session, message }),
      );
      mirror.session = session;
      mirror.start();
      return;
    }
    if (type !== "control") return;
    if (action === "close") {
      stop();
      video.pause();
    } else if (action === "play") {
      if (video.paused) video.play().catch(() => update(true));
      else video.pause();
    } else if (action === "mute") {
      if (video.volume === 0) {
        video.volume = 0.25;
        video.muted = false;
      } else {
        video.muted = !video.muted;
      }
    } else if (action === "back" || action === "forward") {
      const ranges = video.seekable;
      if (!ranges.length) return;
      const target = video.currentTime + (action === "back" ? -10 : 10);
      video.currentTime = Math.max(ranges.start(0), Math.min(target, ranges.end(ranges.length - 1)));
    }
    update(true);
  }

  function update(force = false) {
    if (!chrome.runtime?.id || suspended) return reset();
    const url = new URL(location.href);
    const id =
      url.pathname === "/watch"
        ? url.searchParams.get("v")
        : url.pathname.match(/^\/live\/([^/]+)/)?.[1];
    const candidate = id && document.querySelector("#movie_player video.html5-main-video");
    if (video !== candidate || id !== watchId) {
      reset();
      watchId = id;
    }
    if (
      !candidate ||
      candidate.ended ||
      candidate.mediaKeys ||
      candidate.closest(".ad-showing, .ad-interrupting")
    )
      return reset();
    if (!port) {
      if (candidate.paused || !candidate.videoWidth) return;
      video = candidate;
      const connection = chrome.runtime.connect({ name: "youtube" });
      port = connection;
      connection.onMessage.addListener(control);
      connection.onDisconnect.addListener(() => {
        if (port !== connection) return;
        reset();
        retry = setTimeout(update, 1000);
      });
    }
    const state = {
      type: "state",
      paused: video.paused,
      muted: video.muted || video.volume === 0,
      hidden: document.hidden,
      seekable: !!video.seekable.length,
    };
    const signature = JSON.stringify(state);
    if (force || signature !== previousState) port.postMessage(state);
    previousState = signature;
  }

  for (const event of [
    "playing",
    "pause",
    "ended",
    "loadeddata",
    "volumechange",
    "enterpictureinpicture",
    "leavepictureinpicture",
    "progress",
  ]) {
    document.addEventListener(
      event,
      (e) => {
        if (e.target instanceof HTMLVideoElement) update();
        if (event === "enterpictureinpicture" && e.target === video) handOffPiP();
      },
      true,
    );
  }
  document.addEventListener("visibilitychange", () => update());
  document.addEventListener("yt-navigate-start", reset);
  document.addEventListener("yt-navigate-finish", () => update());
  window.addEventListener("pagehide", () => {
    suspended = true;
    reset();
  });
  window.addEventListener("pageshow", () => {
    suspended = false;
    update();
  });
  // YouTube can swap players without firing a playback event.
  setInterval(update, 1500);
})();
