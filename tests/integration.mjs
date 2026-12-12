import { chromium } from "playwright-core";
import {
  appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync, spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
import manifest from "../scripts/host.json" with { type: "json" };

if (process.env.ALLOW_FOREGROUND_TESTS !== "1") {
  console.error(
    "Skipped. This suite activates Chrome windows and can switch Spaces. Run only on an idle test desktop with ALLOW_FOREGROUND_TESTS=1.",
  );
  process.exit(2);
}

const dir = mkdtempSync(join(tmpdir(), "drift-"));
const ext = join(dir, "extension");
const profile = join(dir, "profile");
const host = join(dir, "host");
let browser;
try {
  cpSync("extension", ext, { recursive: true });
  // Instrument the disposable copy only.
  appendFileSync(
    join(ext, "worker.js"),
    `
    let frames = 0;
    const receive = handleNativeMessage;
    handleNativeMessage = message => {
      if (message.decoded && message.visible) frames++;
      receive(message);
    };
    globalThis.inspect = () => ({activeId, failed, frames, showing:showing?.id, source:follow.source,
      players:[...players.values()].map(({id,paused,hidden})=>({id,paused,hidden}))});
    globalThis.control = action => receive({type:"control",action,session});
  `,
  );
  symlinkSync(resolve("build/Drift"), join(dir, "Drift"));
  writeFileSync(host, '#!/bin/bash\nexec "${0%/*}/Drift" --diagnostic\n', {
    mode: 0o755,
  });
  const hosts = join(profile, "NativeMessagingHosts");
  mkdirSync(hosts, { recursive: true });
  writeFileSync(join(hosts, manifest.name + ".json"), JSON.stringify({ ...manifest, path: host }));
  const file = join(dir, "clip.mp4");
  if (!process.env.LIVE_YOUTUBE) {
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=640x360:rate=30",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=523",
      "-t",
      "40",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-c:a",
      "aac",
      "-movflags",
      "faststart",
      file,
    ]);
  }
  browser = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    headless: false,
    ignoreDefaultArgs: [
      "--disable-extensions",
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
    ],
    args: [
      "--mute-audio",
      "--autoplay-policy=no-user-gesture-required",
      "--load-extension=" + ext,
      "--disable-extensions-except=" + ext,
    ],
  });
  const worker =
    browser.serviceWorkers()[0] || (await browser.waitForEvent("serviceworker", { timeout: 5000 }));
  assert.equal(new URL(worker.url()).hostname, new URL(manifest.allowed_origins[0]).hostname);
  worker.on("console", (msg) => console.log("worker", msg.text()));
  const read = () => worker.evaluate(() => inspect());
  async function until(fn, label) {
    for (let i = 0; i < 80; i++) {
      const state = await read();
      if (fn(state)) {
        console.log("PASS", label);
        return state;
      }
      await sleep(100);
    }
    throw new Error(label + " timed out " + JSON.stringify(await read()));
  }
  const page = browser.pages()[0];
  if (process.env.SWITCH_APP) {
    execFileSync("swiftc", ["tests/SwitchApp.swift", "-o", join(dir, "SwitchApp")]);
  }
  page.on("pageerror", (e) => console.log("page", String(e)));
  if (process.env.LIVE_YOUTUBE) {
    await page.goto("https://www.youtube.com/watch?v=aqz-KE-bpKQ", {
      waitUntil: "domcontentloaded",
      timeout: 25000,
    });
    await page.bringToFront();
    await sleep(4500);
    console.log(
      await page.evaluate(() => ({
        title: document.title,
        video: !!document.querySelector("#movie_player video.html5-main-video"),
        error: document.querySelector(".ytp-error")?.innerText?.slice(0, 140),
      })),
    );
    await page.evaluate(async () => {
      const video = document.querySelector("#movie_player video.html5-main-video");
      if (video?.paused) await video.play();
    });
    await until((s) => s.source && !s.showing, "YouTube watch page playback");
    const other = await browser.newPage();
    await other.bringToFront();
    await until((s) => s.frames > 45 && s.showing, "YouTube video decoded");
    const before = await read();
    await sleep(3500);
    const after = await read();
    assert.ok(after.frames > before.frames + 20);
    console.log("Live frames over 3.5s", after.frames - before.frames);
    await page.bringToFront();
    await until((s) => !s.showing, "YouTube return");
  } else {
    const data = readFileSync(file);
    await browser.route("**/*", (route) => {
      if (route.request().url().endsWith("clip.mp4")) {
        const start = Number(
          route
            .request()
            .headers()
            .range?.match(/bytes=(\d+)/)?.[1] || 0,
        );
        return route.fulfill({
          status: 206,
          headers: {
            "accept-ranges": "bytes",
            "content-range": `bytes ${start}-${data.length - 1}/${data.length}`,
          },
          body: data.subarray(start),
          contentType: "video/mp4",
        });
      }
      return route.fulfill({
        contentType: "text/html",
        body: '<div id="movie_player"><video class="html5-main-video" src="/clip.mp4"></video></div>',
      });
    });
    await page.goto("https://www.youtube.com/watch?v=test");
    await page.bringToFront();
    await page.evaluate(() => document.querySelector("video").play());
    await until((s) => s.source && !s.showing, "foreground playback");
    const separate = await worker.evaluate(
      async () => (await chrome.windows.create({ focused: true, url: "about:blank" })).id,
    );
    const initial = await until((s) => s.showing && s.frames > 5, "separate Chrome window");
    await worker.evaluate((id) => chrome.windows.remove(id), separate);
    await page.bringToFront();
    await until((s) => !s.showing, "return from separate window");
    if (process.env.SWITCH_APP) {
      const app = spawn(join(dir, "SwitchApp"));
      const full = new Promise((resolve) =>
        app.stdout.once("data", (bytes) => resolve(bytes.toString().trim())),
      );
      const exit = new Promise((resolve) => app.on("exit", resolve));
      await until(
        (s) => s.showing && s.frames > initial.frames + 8,
        "other app, source partially visible",
      );
      assert.equal(await Promise.race([full, exit]), "FULLSCREEN");
      const count = (await read()).frames;
      await sleep(2000);
      assert.ok((await read()).frames > count + 15, "video visible on full-screen Space");
      console.log("PASS visible and decoding on another app's full-screen Space");
      await exit;
      await page.bringToFront();
      await until((s) => !s.showing, "return from app");
    }
    const count = (await read()).frames;
    const other = await browser.newPage();
    await other.bringToFront();
    await until((s) => s.frames > count + 10 && s.showing, "switch tab and decode in native window");
    const control = (action) => worker.evaluate((a) => control(a), action);
    const media = () =>
      page.evaluate(() => {
        const v = document.querySelector("video");
        return { muted: v.muted, paused: v.paused, time: v.currentTime };
      });
    await control("mute");
    await control("play");
    await sleep(300);
    const paused = await media();
    assert.ok(paused.muted && paused.paused);
    await control("forward");
    await sleep(300);
    assert.ok(Math.abs((await media()).time - paused.time - 10) < 0.1);
    await control("back");
    await sleep(300);
    assert.ok(Math.abs((await media()).time - paused.time) < 0.1);
    await control("return");
    await until((s) => s.source === s.activeId && !s.showing, "return to tab");
    assert.ok((await media()).paused);
    await page.evaluate(() => document.querySelector("video").play());
    await sleep(300);
    await other.bringToFront();
    await until((s) => s.showing, "second departure");
    await control("close");
    await until((s) => !s.showing && s.players[0].paused, "pause and close");
    await page.evaluate(() => document.querySelector("video").play());
    await sleep(500);
    assert.ok(!(await read()).showing);
    await page.bringToFront();
    await page.evaluate(() => {
      history.pushState({}, "", "/shorts/example");
      document.dispatchEvent(new Event("yt-navigate-finish"));
    });
    await until((s) => !s.players.length, "exclude Shorts on same-document navigation");
    console.log("PASS playback controls and dismissal");
  }
} finally {
  await browser?.close();
  rmSync(dir, { recursive: true, force: true });
}
