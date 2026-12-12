# Drift for YouTube

Automatic picture-in-picture for Chrome on macOS. Leave a playing YouTube tab, window, app, or Space and Drift floats the video above your other windows. Return to the tab and the panel disappears.

## Install

You'll need Chrome, macOS 14.4 or later, Node.js 20+, and Xcode or its command line tools.

1. From the repository root, build and register the Mac helper.
   ```sh
   npm run build
   node scripts/host.mjs install
   ```
2. Open `chrome://extensions`, enable **Developer mode**, and select **Load unpacked**. Choose the [extension](extension) folder and leave it in place.
3. Refresh any open YouTube tabs. Disable other automatic PiP extensions if they try to open a second player.

To update, repeat the build and install commands, reload Drift in Chrome, and refresh YouTube. To uninstall, remove Drift from Chrome and run `node scripts/host.mjs remove`.

## Controls

- Drag the video to move it, or hover and slide two fingers on the trackpad.
- Drag any corner to resize. Drift remembers the size and position.
- Drag past the left or right edge to stash the player. Click the exposed strip or pull it inward to bring it back.
- Hover to pause, skip ten seconds, mute, or return to the tab. Closing with **×** pauses playback until you resume it.

Click the extension icon to toggle Drift. **ON** means the helper is connected, **PiP** means it's receiving frames, and **OFF** means Drift is disabled. Hover over **!** for the error message.

## How it works

The extension sends H.264 frames from the YouTube player to a local Swift panel through Chrome Native Messaging. Audio and playback stay in the tab. Drift doesn't record the screen or save video. It stores the panel geometry and your on/off setting.

Drift supports watch pages and live streams up to 960 × 720 at 60 fps. It skips Shorts, previews, ads, and protected video. Captions and chat overlays stay in the tab.

## Tests

`npm test` covers tab switching, playback controls, window geometry, and frame timing.

For video tests, install FFmpeg, run `npm ci`, then `npx playwright-core install chromium`. Run `npm run test:cadence` for an offscreen playback benchmark.

The integration suite opens Chrome windows and takes focus. Run it on an idle desktop with `ALLOW_FOREGROUND_TESTS=1 npm run test:integration`. Add `SWITCH_APP=1` to test a full-screen Space or `LIVE_YOUTUBE=1` to use a public YouTube video.
