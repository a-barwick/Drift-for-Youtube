#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
output=${1:-build/Drift}
mkdir -p "$(dirname "$output")"
swiftc -O -target "$(uname -m)-apple-macos14.4" native/*.swift -o "$output"
codesign --force --sign - --identifier local.drift.youtube "$output"
