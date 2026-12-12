import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const script = readFileSync(new URL("../extension/youtube.js", import.meta.url), "utf8");

function setup() {
  class HTMLVideoElement {
    videoWidth = 1280;
    seekable = { length: 1 };
    paused = false;
    closest() {
      return null;
    }
  }
  const video = new HTMLVideoElement();
  const events = {};
  const sent = [];
  let receive,
    exits = 0,
    disconnects = 0;
  const port = {
    onMessage: {
      addListener(fn) {
        receive = fn;
      },
    },
    onDisconnect: { addListener() {} },
    postMessage(msg) {
      sent.push(msg);
    },
    disconnect() {
      disconnects++;
    },
  };
  const document = {
    hidden: false,
    pictureInPictureElement: null,
    querySelector: () => video,
    addEventListener(name, fn) {
      events[name] = fn;
    },
    async exitPictureInPicture() {
      exits++;
      this.pictureInPictureElement = null;
      events.leavepictureinpicture({ target: video });
    },
  };
  const chrome = { runtime: { id: "drift", connect: () => port } };
  runInNewContext(script, {
    chrome,
    document,
    HTMLVideoElement,
    URL,
    console,
    location: { href: "https://www.youtube.com/watch?v=test" },
    window: { addEventListener() {} },
    setInterval() {},
    clearTimeout,
    VideoMirror: class {
      start() {}
      close() {}
      acknowledge() {}
    },
  });
  events.playing({ target: video });
  return {
    enter(target = video) {
      document.pictureInPictureElement = target;
      events.enterpictureinpicture({ target });
    },
    away() {
      document.hidden = true;
      events.visibilitychange();
    },
    message(type, session = 1) {
      receive({ type, session });
    },
    get exits() {
      return exits;
    },
    get disconnects() {
      return disconnects;
    },
    sent,
  };
}

test("Chrome PiP arriving before departure stays available until the native frame is accepted", () => {
  const tab = setup();
  tab.enter();
  tab.away();
  assert.equal(tab.disconnects, 0);
  assert.equal(tab.sent.at(-1).hidden, true);
  tab.message("start");
  assert.equal(tab.exits, 0);
  tab.message("ack");
  assert.equal(tab.exits, 1);
  assert.equal(tab.disconnects, 0);
});

test("Chrome PiP arriving after the native frame is handed off even with a visible source", () => {
  const tab = setup();
  tab.message("start");
  tab.message("ack");
  tab.enter();
  assert.equal(tab.exits, 1);
  assert.equal(tab.disconnects, 0);
});

test("leave manual PiP alone on return, for a different video, or if the helper fails", () => {
  const tab = setup();
  tab.message("start");
  tab.message("ack");
  tab.enter({});
  tab.message("stop");
  tab.enter();
  tab.message("start", 2);
  tab.message("ack", 1);
  tab.message("stop");
  tab.enter();
  assert.equal(tab.exits, 0);
});
