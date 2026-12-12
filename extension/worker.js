import { Follow } from "./follow.js";

const players = new Map();
const follow = new Follow();
let host, showing, activeId, watchdog;
let session = 0;
let focusRequest = 0;
let enabled = false;
let failed = false;
let streaming = false;

function status(message = "") {
  const badge = !enabled ? "OFF" : streaming ? "PiP" : host ? "ON" : "";
  const title = streaming ? "Drift is mirroring video" : host ? "Drift helper connected" : "Drift";
  chrome.action.setBadgeText({ text: message ? "!" : badge });
  chrome.action.setBadgeBackgroundColor({ color: message ? "#B63431" : host ? "#087A68" : "#475569" });
  chrome.action.setTitle({
    title: message || (enabled ? title + " · Click to disable" : "Turn on Drift"),
  });
}

function hide(disconnectedPort) {
  clearTimeout(watchdog);
  if (!showing) return;
  if (showing.port !== disconnectedPort) showing.port.postMessage({ type: "stop" });
  host?.postMessage({ type: "hide" });
  showing = null;
  streaming = false;
  status();
}

function fail(message) {
  follow.dismiss();
  hide();
  failed = true;
  status(message);
  console.warn("Drift:", message);
}

async function returnToTab(id) {
  const tab = await chrome.tabs.get(id);
  if (showing?.id !== id) return;
  await chrome.tabs.update(id, { active: true });
  if (tab.windowId !== chrome.windows.WINDOW_ID_NONE) {
    const win = await chrome.windows.get(tab.windowId);
    if (!win.focused || win.state === "minimized") {
      await chrome.windows.update(tab.windowId, {
        focused: true,
        ...(win.state === "minimized" && { state: "normal" }),
      });
    }
  }
  // macOS may keep another Space in front. Never retry focus.
  if (showing?.id === id) {
    follow.dismiss();
    hide();
  }
  refresh();
}

function connect() {
  const connection = chrome.runtime.connectNative("local.drift.youtube");
  host = connection;
  status();
  connection.onDisconnect.addListener(() => {
    const reason = chrome.runtime.lastError?.message;
    if (host !== connection) return;
    host = null;
    fail(reason || "Drift helper disconnected");
  });
  connection.onMessage.addListener((message) => {
    if (connection === host) handleNativeMessage(message);
  });
}

function handleNativeMessage(message) {
  if (message.type === "workspace") return refresh();
  if (!showing || message.session !== session) return;
  if (message.type === "ack") {
    clearTimeout(watchdog);
    if (!streaming) {
      streaming = true;
      status();
    }
    showing.port.postMessage({ type: "ack", session });
  } else if (message.type === "error") {
    fail("Drift could not decode the video");
  } else if (message.type === "control") {
    if (message.action === "return") {
      returnToTab(showing.id).catch(() => refresh());
    } else {
      showing.port.postMessage(message);
      if (message.action === "close") {
        follow.dismiss();
        hide();
      }
    }
  }
}

function reconcile() {
  const id = follow.update(players, activeId);
  const target = enabled && !failed ? players.get(id) : null;
  if (showing && showing !== target) hide();
  const source = players.get(follow.source);
  if (enabled && !failed && (target || (source && !source.paused))) {
    if (!host) connect();
  } else if (host) {
    host.disconnect();
    host = null;
    status();
  }
  if (!target) return;
  if (!showing) {
    showing = target;
    session++;
    host.postMessage({ type: "start", session });
    target.port.postMessage({ type: "start", session });
    watchdog = setTimeout(() => fail("Drift received no video frames"), 8000);
  }
  const { paused, muted, seekable } = target;
  host.postMessage({ type: "state", session, paused, muted, seekable });
}

async function refresh() {
  const request = ++focusRequest;
  const windows = await chrome.windows.getAll({ populate: true, windowTypes: ["normal", "popup"] });
  if (request !== focusRequest) return;
  activeId = windows.find((w) => w.focused && w.state !== "minimized")?.tabs.find((t) => t.active)?.id;
  if (failed && players.has(activeId) && !players.get(activeId).hidden) {
    failed = false;
    status();
  }
  reconcile();
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "youtube" || port.sender.frameId !== 0 || !port.sender.tab) return;
  const id = port.sender.tab.id;
  const player = { port, id, paused: true };
  const previous = players.get(id);
  if (previous && previous === showing) hide();
  players.set(id, player);
  port.onMessage.addListener((message) => {
    if (players.get(id) !== player) return;
    if (message.type === "state") {
      const { paused, muted, hidden, seekable } = message;
      Object.assign(player, { paused, muted, hidden, seekable });
      refresh();
    } else if (showing === player && message.session === session) {
      if (message.type === "frame") host.postMessage(message);
      else if (message.type === "error") fail(message.message);
    }
  });
  port.onDisconnect.addListener(() => {
    if (players.get(id) !== player) return;
    if (showing === player) hide(port);
    players.delete(id);
    reconcile();
  });
});

chrome.windows.onFocusChanged.addListener(refresh);
chrome.tabs.onActivated.addListener(refresh);
chrome.tabs.onAttached.addListener(refresh);
chrome.windows.onBoundsChanged.addListener(refresh);
chrome.action.onClicked.addListener(() => {
  enabled = !enabled;
  failed = false;
  chrome.storage.local.set({ enabled });
  status();
  refresh();
});
chrome.storage.local.get({ enabled: true }).then((settings) => {
  enabled = settings.enabled;
  status();
  refresh();
});
