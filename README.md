# Drift for YouTube

Play a YouTube video in Chrome, then switch tabs, apps, or Mac desktops. Drift puts the video in a small floating window. Go back to the YouTube tab and the window disappears.

You can drag the player halfway off either side of the screen to tuck it away. Click the strip that stays visible to bring it back.

## Install

You'll need **Google Chrome**, **macOS 14.4 or later**, and Apple's Command Line Tools. If you don't have the tools, run `xcode-select --install` and wait for the installer to finish.

1. [Download the source ZIP](https://github.com/a-barwick/chrome-video-pip/archive/refs/heads/main.zip) and unzip it somewhere you can leave it. Chrome loads the extension from that folder.
2. Open Terminal in the unzipped folder and run `bash scripts/install.sh`. This builds the Mac helper from source and registers it with Chrome for your account.
3. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select the `extension` folder inside the download.
4. Refresh any open YouTube tabs. Play a video and switch to another tab to try it.

If the Drift icon shows **!**, hover over it for the error. If you see two players, check whether another extension is opening picture-in-picture too.

## Controls

- Drag the player or slide two fingers on the trackpad while hovering over it. Drag any corner to resize.
- Hover to pause, skip ten seconds, mute, or jump back to YouTube. **×** pauses the video and closes the window.
- Click Drift in Chrome's toolbar to turn it on or off.

Drift works on YouTube watch pages and live streams. It skips Shorts, ads, previews, and protected video. The floating window shows up to 960 × 720 at 60 fps. Captions and live chat stay in the tab.

## Why a Mac helper?

The extension follows playback and sends video frames to the helper through Chrome's Native Messaging API. The helper draws the window across macOS Spaces and handles dragging, resizing, and tucking it offscreen. Chrome starts it when needed. Audio stays in the tab.

Drift runs on `www.youtube.com`. It reads the page URL and player state to find the current video. It doesn't record your screen, save video, or send data to a server. Chrome stores the on/off setting. The helper remembers the window size and position on your Mac.

## Update or remove

**Update** by replacing the source folder at the same path. Run `bash scripts/install.sh` again, click **Reload** for Drift at `chrome://extensions`, and refresh YouTube.

**Uninstall** by removing Drift at `chrome://extensions`, then running `bash scripts/install.sh remove` from the source folder. You can delete the folder afterward.

[Development and tests](CONTRIBUTING.md) · [MIT license](LICENSE)
