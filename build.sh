#!/bin/zsh
# Builds Zentaker.app into build/. Needs Node (for the page) and the Xcode command line tools.
#   ./build.sh                development build with the launch options for screenshots and tests (--js, --selftest, …)
#   ./build.sh --native-only  same, without rebuilding the page
#   ./build.sh --release      build for publishing into build/release/, without those options, always compiled afresh.
#                             Signing with a Developer ID and notarising are separate steps, see scripts/release.sh.
set -euo pipefail
cd "${0:A:h}"
MODE="${1:-}"
OUT=build
[[ "$MODE" == "--release" ]] && OUT=build/release
APP=$OUT/Zentaker.app

if [[ "$MODE" != "--native-only" ]]; then
  (cd web && { [[ -d node_modules ]] || npm ci; } && npx vite build >/dev/null)
fi

mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp mac/Info.plist "$APP/Contents/Info.plist"
rm -rf "$APP/Contents/Resources/web"
cp -R web/dist "$APP/Contents/Resources/web"
# Licences and notices of everything not written for this app. Old ones go first, so no stale file stays behind.
rm -f "$APP/Contents/Resources/"THIRD_PARTY_*.txt(N)
cp THIRD_PARTY_*.txt "$APP/Contents/Resources/"
# One folder per language the garden speaks, so macOS offers it under Language & Region, Apps.
# Each also holds the name and the Erinnerungen request in that language (mac/lproj).
for l in de en fr es it ja; do mkdir -p "$APP/Contents/Resources/$l.lproj"; cp mac/lproj/$l.lproj/InfoPlist.strings "$APP/Contents/Resources/$l.lproj/"; done
[[ -f mac/AppIcon.icns ]] && cp mac/AppIcon.icns "$APP/Contents/Resources/AppIcon.icns"

BIN="$APP/Contents/MacOS/Zentaker"
if [[ "$MODE" == "--release" ]]; then
  swiftc -O -swift-version 5 -target arm64-apple-macos14.0 mac/main.swift -o "$BIN"
  # Ad-hoc only, so the build runs here; scripts/release.sh signs it with the Developer ID.
  codesign --force -s - --identifier de.julianjankowski.zentaker "$APP" >/dev/null
# The binary (and its signature) only changes with the Swift source or Info.plist, which the signature covers,
# so the Erinnerungen permission survives page updates.
elif [[ ! -f "$BIN" || mac/main.swift -nt "$BIN" || mac/Info.plist -nt "$BIN" ]]; then
  swiftc -O -swift-version 5 -D DEV -target arm64-apple-macos14.0 mac/main.swift -o "$BIN"
  # Ad-hoc signature with the bundle id. A new signature means macOS asks once more for Erinnerungen,
  # so it is only renewed with the binary; page updates leave it (and the permission) alone.
  codesign --force -s - --identifier de.julianjankowski.zentaker "$APP" >/dev/null
fi
echo "Gebaut: $PWD/$APP"
