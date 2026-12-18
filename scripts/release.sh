#!/bin/zsh
# Builds, signs and notarises the app and a disk image (DMG) for download outside the Mac App Store.
# Afterwards it writes the Sparkle feed (appcast.xml) for the update search into build/release/updates/.
#
# Once, before the first run:
#   1. In Xcode (Settings, Accounts) or on developer.apple.com create a "Developer ID Application" certificate.
#      `security find-identity -v -p codesigning` then lists it.
#   2. Store the notarisation login in the keychain (app-specific password from appleid.apple.com):
#      xcrun notarytool store-credentials zen-taker --apple-id <Apple-ID> --team-id <Team-ID>
#
#   3. Sparkle's signing key: vendor/sparkle/bin/generate_keys once (the private key stays in the keychain,
#      its public half is SUPublicEDKey in mac/Info.plist). Back it up: vendor/sparkle/bin/generate_keys -x <file>
#
# Run:  DEVELOPER_ID="Developer ID Application: Name (TEAMID)" ./scripts/release.sh
# Then check on a second Mac (or a fresh user) that the app opens and asks for Erinnerungen.
set -euo pipefail
cd "${0:A:h}/.."
: "${DEVELOPER_ID:?DEVELOPER_ID fehlt, z. B. \"Developer ID Application: Name (TEAMID)\"}"
PROFILE="${NOTARY_PROFILE:-zen-taker}"

if /usr/libexec/PlistBuddy -c "Print SUPublicEDKey" mac/Info.plist | grep -q SPARKLE_PUBLIC_KEY; then
  echo "SUPublicEDKey in mac/Info.plist fehlt noch (vendor/sparkle/bin/generate_keys)" >&2; exit 1
fi
./build.sh --release
APP=build/release/Zentaker.app
ZIP=build/release/Zentaker.zip

# The build number rises with every commit, so Sparkle can tell a newer build from an older one.
/usr/libexec/PlistBuddy -c "Set :CFBundleVersion $(git rev-list --count HEAD)" "$APP/Contents/Info.plist"

# Hardened Runtime (--options runtime) and a secure timestamp are what notarisation demands.
# Signed from the inside out, without --deep: Sparkle's helpers first, then the framework, then the app.
SIGN=(codesign --force --options runtime --timestamp -s "$DEVELOPER_ID")
FW="$APP/Contents/Frameworks/Sparkle.framework"
$SIGN "$FW/Versions/B/XPCServices/Installer.xpc"
$SIGN --preserve-metadata=entitlements "$FW/Versions/B/XPCServices/Downloader.xpc"
$SIGN "$FW/Versions/B/Autoupdate"
$SIGN "$FW/Versions/B/Updater.app"
$SIGN "$FW"
$SIGN --entitlements mac/release.entitlements "$APP"
codesign --verify --deep --strict --verbose=2 "$APP"

rm -f "$ZIP"
ditto -c -k --keepParent "$APP" "$ZIP"
xcrun notarytool submit "$ZIP" --keychain-profile "$PROFILE" --wait
xcrun stapler staple "$APP"
spctl --assess --type execute --verbose "$APP"

# The download is a disk image with the stapled app and a link to Programme (Applications).
VERSION=$(/usr/libexec/PlistBuddy -c "Print CFBundleShortVersionString" "$APP/Contents/Info.plist")
DMG=build/release/Zentaker-$VERSION.dmg
STAGE=build/release/dmg
rm -rf "$STAGE" "$DMG" "$ZIP"
mkdir -p "$STAGE"
ditto "$APP" "$STAGE/Zentaker.app"
# dmgbuild (vendor/dmgbuild-venv) lays out the window from mac/dmg/settings.py without opening the Finder.
vendor/dmgbuild-venv/bin/dmgbuild -s mac/dmg/settings.py -D app="$STAGE/Zentaker.app" "Zentaker" "$DMG"
rm -rf "$STAGE"
codesign --force --timestamp -s "$DEVELOPER_ID" "$DMG"
xcrun notarytool submit "$DMG" --keychain-profile "$PROFILE" --wait
xcrun stapler staple "$DMG"
spctl --assess --type open --context context:primary-signature --verbose "$DMG"
shasum -a 256 "$DMG"

# The Sparkle feed, from the finished (stapled) DMG: version, size and an EdDSA signature made with the
# private key in the keychain. The DMG goes on the server under download/, appcast.xml next to the page.
UPDATES=build/release/updates
rm -rf "$UPDATES"
mkdir -p "$UPDATES"
cp "$DMG" "$UPDATES/"
vendor/sparkle/bin/generate_appcast --download-url-prefix https://hotlinehawaii.com/zentaker/download/ \
  --link https://hotlinehawaii.com/zentaker/ "$UPDATES"
echo "Fertig zum Hochladen: $PWD/$DMG"
echo "Feed: $PWD/$UPDATES/appcast.xml"
