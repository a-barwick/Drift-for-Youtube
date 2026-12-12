import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("the helper accepts only the ID derived from the extension public key", () => {
  const { key } = JSON.parse(readFileSync("extension/manifest.json"));
  const digest = createHash("sha256").update(Buffer.from(key, "base64")).digest("hex");
  const id = digest.slice(0, 32).replace(/./g, (n) => "abcdefghijklmnop"[parseInt(n, 16)]);
  const host = JSON.parse(readFileSync("scripts/host.json"));
  assert.deepEqual(host.allowed_origins, ["chrome-extension://" + id + "/"]);
});

test("install, upgrade and remove in an isolated home", (t) => {
  const home = mkdtempSync(join(tmpdir(), 'Drift "test" '));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const support = join(home, "Library/Application Support");
  const binary = join(support, "Drift for YouTube/Drift");
  const file = join(support, "Google/Chrome/NativeMessagingHosts/local.drift.youtube.json");
  const run = (...args) => execFileSync("bash", ["scripts/install.sh", ...args], {
    env: { ...process.env, HOME: home }, stdio: "pipe",
  });

  run();
  const registration = readFileSync(file, "utf8");
  const template = JSON.parse(readFileSync("scripts/host.json"));
  assert.deepEqual(JSON.parse(registration), { ...template, path: binary });
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(statSync(binary).mode & 0o777, 0o700);
  execFileSync("codesign", ["--verify", "--strict", binary]);

  writeFileSync(file, JSON.stringify({ path: "/some/other/host" }));
  for (const action of ["install", "remove"]) {
    assert.throws(() => run(action), /Another program/);
    assert.equal(JSON.parse(readFileSync(file)).path, "/some/other/host");
    assert.ok(existsSync(binary));
  }
  unlinkSync(file);
  symlinkSync(binary, file);
  assert.throws(() => run("remove"), /symlink/);
  unlinkSync(file);
  writeFileSync(file, registration);
  run("install");
  assert.deepEqual(JSON.parse(readFileSync(file)), JSON.parse(registration));
  run("remove");
  run("remove");
  assert.ok(!existsSync(binary) && !existsSync(file));
});
