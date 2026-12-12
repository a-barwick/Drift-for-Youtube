#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build
swiftc -O -target "$(uname -m)-apple-macos14.4" native/*.swift -o build/Drift
codesign --force --sign - --identifier local.drift.youtube build/Drift
