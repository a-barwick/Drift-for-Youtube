// Headless shell only. No extension installation, audio playback or macOS windows.
import { chromium } from "playwright-core";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const folder = mkdtempSync(join(tmpdir(), "drift-cadence-"));
const render = join(folder, "render");
execFileSync("swiftc", [
  "-O",
  "-target",
  process.arch === "arm64" ? "arm64-apple-macos14.4" : "x86_64-apple-macos14.4",
  "native/FrameClock.swift",
  "native/VideoSurface.swift",
  "tests/Render.swift",
  "-o",
  render,
]);
const browser = await chromium.launch({ headless: true, args: ["--mute-audio"] });
try {
  for (const rate of [30, 60]) {
    const path = join(folder, "video.mp4");
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-y",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=1280x720:rate=" + rate,
      "-t",
      "6",
      "-c:v",
      "libx264",
      "-threads",
      "3",
      "-preset",
      "ultrafast",
      "-movflags",
      "faststart",
      path,
    ]);
    for (const source of process.argv.length > 2 ? process.argv.slice(2) : ["extension/capture.js"]) {
      const page = await browser.newPage();
      await page.route("**/*", (route) =>
        route.request().url().endsWith(".mp4")
          ? route.fulfill({ path, contentType: "video/mp4" })
          : route.fulfill({ body: '<video muted src="/video.mp4"></video>', contentType: "text/html" }),
      );
      await page.goto("https://localhost/");
      await page.addScriptTag({ path: source });
      const decoder = spawn(render, [], { stdio: ["pipe", "inherit", "inherit"] });
      const finished = new Promise((resolve) => decoder.once("exit", resolve));
      await page.exposeFunction("sendFrame", (packet) => {
        decoder.stdin.write(JSON.stringify(packet) + "\n");
      });
      const result = await page.evaluate(async () => {
        const v = document.querySelector("video");
        const arrival = [],
          raw = [];
        const encode = VideoEncoder.prototype.encode;
        VideoEncoder.prototype.encode = function (frame, opts) {
          raw.push(frame.timestamp);
          return encode.call(this, frame, opts);
        };
        const stream = v.captureStream.bind(v);
        let settings;
        v.captureStream = () => {
          const s = stream();
          settings = s.getVideoTracks()[0].getSettings().frameRate;
          return s;
        };
        let error;
        const mirror = new VideoMirror(
          v,
          (packet) => {
            arrival.push(performance.now());
            sendFrame(packet).then(() => mirror.acknowledge());
          },
          (message) => {
            error = message;
          },
        );
        await v.play();
        mirror.start();
        await new Promise((resolve) => setTimeout(resolve, 4200));
        mirror.close();
        if (error) throw Error(error);
        const times = arrival.slice(5);
        if (times.length < 2) throw Error("No output frames");
        const gaps = times
          .slice(1)
          .map((t, i) => t - times[i])
          .sort((a, b) => a - b);
        return {
          trackFPS: settings,
          encoded: raw.length,
          outputFPS: +(((times.length - 1) * 1000) / (times.at(-1) - times[0])).toFixed(1),
          gapP95ms: Math.round(gaps[Math.floor(0.95 * gaps.length)]),
        };
      });
      console.log({ rate, source, ...result });
      decoder.stdin.end();
      if ((await finished) !== 0) throw Error("Native rendering failed");
      await page.close();
      if (process.argv.length === 2 && result.outputFPS < rate * 0.93) {
        throw Error("Encoder fell below 93% of source frame rate");
      }
    }
  }
} finally {
  await browser.close();
  rmSync(folder, { recursive: true, force: true });
}
