import { test } from "node:test";
import assert from "node:assert/strict";
import { Follow } from "../extension/follow.js";

test("only follows a playing foreground tab, including a still-visible window", () => {
  const f = new Follow();
  const players = new Map([[1, { paused: false, hidden: false }]]);
  assert.equal(f.update(players, 2), null);
  assert.equal(f.update(players, 1), null);
  assert.equal(f.update(players, undefined), 1);
  assert.equal(f.update(players, 2), 1);
  assert.equal(f.update(players, 1), null);
  players.get(1).hidden = true;
  assert.equal(f.update(players, 1), 1);
  players.delete(1);
  assert.equal(f.update(players, 1), null);
});

test("pause in panel keeps it visible, pause in tab prevents opening", () => {
  const f = new Follow();
  const players = new Map([[1, { paused: false }]]);
  f.update(players, 1);
  f.update(players, 2);
  players.get(1).paused = true;
  assert.equal(f.update(players, 2), 1);
  assert.equal(f.update(players, 1), null);
  assert.equal(f.update(players, 2), null);
});

test("closing suppresses reopen until the source is foregrounded", () => {
  const f = new Follow();
  const players = new Map([
    [1, { paused: false }],
    [2, { paused: true }],
  ]);
  f.update(players, 1);
  f.update(players, 2);
  f.dismiss();
  assert.equal(f.update(players, undefined), null);
  assert.equal(f.update(players, 2), null);
  f.update(players, 1);
  assert.equal(f.update(players, 2), 1);
  players.get(2).paused = false;
  assert.equal(f.update(players, 2), null);
  assert.equal(f.update(players, 3), 2);
});
