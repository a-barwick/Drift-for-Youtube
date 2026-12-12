# Working on Drift

Use the [install steps](README.md#install) with a local checkout. For extension changes, reload Drift at `chrome://extensions` and refresh the YouTube tab. For Swift changes, rerun `bash scripts/install.sh` before reloading.

## Tests

Run `npm test` on a Mac with Node.js 22 or later and Apple's Command Line Tools. It checks playback and focus behavior, installs and removes the helper in a temporary home directory, and tests the window controls and frame timing offscreen.

The video tests also need FFmpeg with libx264 and a Playwright browser.

```sh
npm ci
npx playwright-core install chromium
npm run test:cadence
```

The cadence test sends generated 30 and 60 fps clips through the encoder and native renderer. The integration test opens windows and takes focus. Run it on an idle desktop.

```sh
ALLOW_FOREGROUND_TESTS=1 npm run test:integration
```

Add `SWITCH_APP=1` to exercise a full-screen Space, or `LIVE_YOUTUBE=1` to load a public video instead of the generated clip.

## Native Messaging

Chrome uses the public key in [manifest.json](extension/manifest.json) to give unpacked copies of Drift the same ID. The installer fills in the executable path in [host.json](scripts/host.json). If the key changes, the allowed origin must change with it. The installer tests check the two agree.

The installer writes two files under `~/Library/Application Support/`.

- `Drift for YouTube/Drift`
- `Google/Chrome/NativeMessagingHosts/local.drift.youtube.json`

## Reporting problems

Include the Chrome and macOS versions, whether you switched tabs, apps, or Spaces, and any message shown when you hover over Drift's toolbar icon. Leave out private video URLs and browsing history.

For security issues, contact [Austin Barwick](https://github.com/a-barwick) privately using the email on his GitHub profile.
