#!/bin/zsh
# Builds, signs and notarises the app for download outside the Mac App Store.
# NOT TESTED YET: needs a membership in the Apple Developer Program, which does not exist so far.
#
# Once, before the first run:
#   1. In Xcode (Settings, Accounts) or on developer.apple.com create a "Developer ID Application" certificate.
#      `security find-identity -v -p codesigning` then lists it.
#   2. Store the notarisation login in the keychain (app-specific password from appleid.apple.com):
#      xcrun notarytool store-credentials zen-taker --apple-id <Apple-ID> --team-id <Team-ID>
#
# Run:  DEVELOPER_ID="Developer ID Application: Name (TEAMID)" ./scripts/release.sh
# Then check on a second Mac (or a fresh user) that the app opens and asks for Erinnerungen.
set -euo pipefail
cd "${0:A:h}/.."
: "${DEVELOPER_ID:?DEVELOPER_ID fehlt, z. B. \"Developer ID Application: Name (TEAMID)\"}"
PROFILE="${NOTARY_PROFILE:-zen-taker}"

./build.sh --release
APP=build/release/Zentaker.app
ZIP=build/release/Zentaker.zip

# Hardened Runtime (--options runtime) and a secure timestamp are what notarisation demands.
codesign --force --options runtime --timestamp --entitlements mac/release.entitlements -s "$DEVELOPER_ID" "$APP"
codesign --verify --strict --verbose=2 "$APP"

rm -f "$ZIP"
ditto -c -k --keepParent "$APP" "$ZIP"
xcrun notarytool submit "$ZIP" --keychain-profile "$PROFILE" --wait
xcrun stapler staple "$APP"
spctl --assess --type execute --verbose "$APP"

# The zip for download holds the stapled app, so it opens without a network check.
rm -f "$ZIP"
ditto -c -k --keepParent "$APP" "$ZIP"
echo "Fertig zum Hochladen: $PWD/$ZIP"
