#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077

support="${HOME:?}/Library/Application Support"
folder="$support/Drift for YouTube"
binary="$folder/Drift"
hosts="$support/Google/Chrome/NativeMessagingHosts"
manifest="$hosts/local.drift.youtube.json"

if [[ -L "$folder" || -L "$binary" || -L "$hosts" || -L "$manifest" ]]; then
  echo "Refusing to replace a symlink in the Drift installation." >&2
  exit 1
fi
if [[ -d "$binary" || -d "$manifest" ]]; then
  echo "Expected files at $binary and $manifest. Found a directory." >&2
  exit 1
fi
if [[ -e "$manifest" ]]; then
  registered=$(plutil -extract path raw -o - "$manifest")
  if [[ "$registered" != "$binary" ]]; then
    echo "Another program uses $manifest. Leaving it alone." >&2
    exit 1
  fi
fi

case "${1:-install}" in
  install)
    mkdir -p "$folder" "$hosts"
    stage=$(mktemp -d "$folder/.install.XXXXXXXX")
    trap 'rm -rf "$stage"' EXIT
    bash scripts/build.sh "$stage/Drift"
    plutil -replace path -string "$binary" -o "$stage/host.json" scripts/host.json
    mv "$stage/Drift" "$binary"
    mv "$stage/host.json" "$manifest"
    echo "Installed $binary"
    echo "In chrome://extensions, choose Load unpacked and select $PWD/extension"
    ;;
  remove)
    rm -f "$manifest" "$binary"
    rmdir "$folder" 2>/dev/null || true
    echo "Removed the Drift helper. Remove Drift from chrome://extensions as well."
    ;;
  *)
    echo "Usage: bash scripts/install.sh [install|remove]" >&2
    exit 2
    ;;
esac
