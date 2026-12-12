import { test } from "node:test";
import assert from "node:assert/strict";
import { setImmediate as settle } from "node:timers/promises";

// Exercise the real service worker without starting Chrome or touching macOS.
function event() {
  const listeners = [];
  return {
    addListener(fn) {
      listeners.push(fn);
    },
    emit(value) {
      for (const fn of listeners) fn(value);
    },
  };
}

function port() {
  return {
    onMessage: event(),
    onDisconnect: event(),
    messages: [],
    postMessage(message) {
      this.messages.push(message);
    },
    disconnect() {},
  };
}

for (const scenario of ["manual return", "same window", "focus declined", "minimized"]) {
  test("worker respects user focus on " + scenario, async (t) => {
    const host = port();
    const content = port();
    content.name = "youtube";
    content.sender = { frameId: 0, tab: { id: 7 } };
    const calls = [];
    const win = { id: 4, focused: true, state: "normal", tabs: [{ id: 7, active: true }] };
    const noop = () => {};
    globalThis.chrome = {
      action: { onClicked: event(), setBadgeText: noop, setTitle: noop, setBadgeBackgroundColor: noop },
      storage: { local: { get: async (defaults) => defaults } },
      runtime: { onConnect: event(), connectNative: () => host },
      windows: {
        WINDOW_ID_NONE: -1,
        onFocusChanged: event(),
        onBoundsChanged: event(),
        getAll: async () => [win],
        get: async () => win,
        update: async (id, change) => {
          calls.push(["window", id, change]);
          if (scenario !== "focus declined") Object.assign(win, change);
        },
      },
      tabs: {
        onActivated: event(),
        onAttached: event(),
        get: async () => ({ windowId: 4 }),
        update: async (id, change) => {
          calls.push(["tab", id, change]);
          win.tabs[0].active = true;
        },
      },
    };
    t.after(() => {
      delete globalThis.chrome;
    });
    await import("../extension/worker.js?case=" + encodeURIComponent(scenario));
    chrome.runtime.onConnect.emit(content);
    content.onMessage.emit({ type: "state", paused: false, hidden: false });
    await settle();
    if (scenario === "same window") win.tabs[0].active = false;
    else win.focused = false;
    if (scenario === "minimized") win.state = "minimized";
    chrome.windows.onFocusChanged.emit();
    await settle();
    const { session } = host.messages.find((m) => m.type === "start");
    host.onMessage.emit({ type: "ack", session });
    host.onMessage.emit({ type: "workspace" });
    await settle();
    assert.deepEqual(calls, []);
    if (scenario === "manual return") {
      win.focused = true;
      chrome.windows.onFocusChanged.emit();
    } else {
      host.onMessage.emit({ type: "control", action: "return", session });
    }
    await settle();
    for (let i = 0; i < 3; i++) host.onMessage.emit({ type: "workspace" });
    await settle();
    const expected = scenario === "manual return" ? [] : [["tab", 7, { active: true }]];
    if (scenario === "focus declined") expected.push(["window", 4, { focused: true }]);
    if (scenario === "minimized") expected.push(["window", 4, { focused: true, state: "normal" }]);
    assert.deepEqual(calls, expected);
    assert.deepEqual(
      content.messages.map((m) => m.type),
      ["start", "ack", "stop"],
    );
    assert.equal(host.messages.at(-1).type, "hide");
  });
}
