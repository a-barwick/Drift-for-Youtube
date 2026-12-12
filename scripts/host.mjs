import { createHash } from "node:crypto";
import {
  readFileSync,
  mkdirSync,
  writeFileSync,
  copyFileSync,
  chmodSync,
  rmSync,
  existsSync,
  renameSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const { key } = JSON.parse(readFileSync(join(root, "extension/manifest.json")));
export const id = createHash("sha256")
  .update(Buffer.from(key, "base64"))
  .digest("hex")
  .slice(0, 32)
  .replace(/./g, (x) => String.fromCharCode(97 + parseInt(x, 16)));
const name = "local.drift.youtube";
const manifestPath = (folder) => join(folder, "NativeMessagingHosts", name + ".json");

export function register(folder, path) {
  const manifest = {
    name,
    path,
    type: "stdio",
    description: "Drift video player",
    allowed_origins: ["chrome-extension://" + id + "/"],
  };
  const file = manifestPath(folder);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n", { mode: 0o600 });
  return file;
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const support = join(homedir(), "Library/Application Support");
  const chrome = join(support, "Google/Chrome");
  const binary = join(support, "Drift for YouTube/Drift");
  const file = manifestPath(chrome);
  if (existsSync(file) && JSON.parse(readFileSync(file)).path !== binary)
    throw new Error("An unrelated host is registered under this name.");
  if (process.argv[2] === "install") {
    mkdirSync(dirname(binary), { recursive: true });
    copyFileSync(join(root, "build/Drift"), binary + ".new");
    chmodSync(binary + ".new", 0o755);
    renameSync(binary + ".new", binary);
    console.log(register(chrome, binary));
    console.log("Extension ID", id);
  } else if (process.argv[2] === "remove") {
    rmSync(file, { force: true });
    rmSync(binary, { force: true });
  } else throw new Error("Expected install or remove");
}
