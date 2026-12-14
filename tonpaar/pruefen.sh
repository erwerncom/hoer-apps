#!/bin/zsh
# Automatische Prüfung im iPhone-Simulator mit Screenshots für den Tutor.
# Prüft: Einstieg (frisch), gespeicherter Stand nach Neustart, Dunkelmodus, große Schrift, Englisch.
# Nicht im Simulator prüfbar (bleibt am iPhone): Ton mit Stummschalter, Haptik, Teilen-Blatt.
# Aufruf: ./pruefen.sh                 (Simulator „iPhone 18 Pro“)
#         ./pruefen.sh "iPhone 17e"    (anderer Simulator)
set -e
cd "${0:A:h}"
export PATH="$HOME/.nvm/versions/node/v24.22.2/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
SIM="${1:-iPhone 18 Pro}"
APP=de.tonpaar.app
DD="$HOME/Library/Developer/Xcode/DerivedData/tonpaar-sim"
OUT="pruefung/$(date +%Y%m%d-%H%M)${PRUEF_NAME:+-$PRUEF_NAME}"
mkdir -p "$OUT"

echo "Web-Teil bauen …"
npm run build --silent
npx cap sync ios >/dev/null

echo "App für den Simulator bauen …"
xcodebuild -project ios/App/App.xcodeproj -scheme App -destination "platform=iOS Simulator,name=$SIM" \
  -derivedDataPath "$DD" CODE_SIGNING_ALLOWED=NO build -quiet

echo "Simulator „$SIM“ starten …"
xcrun simctl boot "$SIM" 2>/dev/null || true
xcrun simctl bootstatus "$SIM" -b >/dev/null
xcrun simctl status_bar "$SIM" override --time 9:41 --batteryLevel 100 --cellularBars 4 2>/dev/null || true
xcrun simctl ui "$SIM" appearance light
xcrun simctl ui "$SIM" content_size large

starten() { xcrun simctl terminate "$SIM" $APP 2>/dev/null || true; xcrun simctl launch "$SIM" $APP "$@" >/dev/null; sleep 5; }
bild() { xcrun simctl io "$SIM" screenshot "$OUT/$1.png" >/dev/null 2>&1; echo "  Bild: $1"; }

echo "Prüfungen …"
xcrun simctl uninstall "$SIM" $APP 2>/dev/null || true
# Mit „simctl spawn defaults“ gesetzte Werte überleben das Deinstallieren: für den frischen Start löschen
xcrun simctl spawn "$SIM" defaults delete $APP 2>/dev/null || true
xcrun simctl install "$SIM" "$DD/Build/Products/Debug-iphonesimulator/App.app"
starten -AppleLanguages "(de)" -AppleLocale de_DE
bild 01a-einstieg-nach-5s
sleep 10
bild 01b-einstieg-nach-15s

# Gespeicherter Stand: Einstieg als erledigt in Preferences (UserDefaults) eintragen, neu starten → Startseite erwartet
xcrun simctl terminate "$SIM" $APP 2>/dev/null || true
xcrun simctl spawn "$SIM" defaults write $APP "CapacitorStorage.tonpaar.intro" -string "true"
starten -AppleLanguages "(de)" -AppleLocale de_DE
bild 02-startseite-nach-neustart

xcrun simctl ui "$SIM" appearance dark; sleep 2
bild 03-startseite-dunkel
xcrun simctl ui "$SIM" appearance light

xcrun simctl ui "$SIM" content_size accessibility-extra-extra-extra-large
starten -AppleLanguages "(de)" -AppleLocale de_DE
bild 04-grosse-schrift
xcrun simctl ui "$SIM" content_size large

starten -AppleLanguages "(en)" -AppleLocale en_US
bild 05-englisch

# Protokoll der App (JS-Konsole über Capacitor, Fehler) für den Tutor
xcrun simctl spawn "$SIM" log show --last 3m --style compact --predicate 'process == "App"' > "$OUT/protokoll.txt" 2>/dev/null || true
xcrun simctl status_bar "$SIM" clear 2>/dev/null || true
echo "Fertig: Bilder in $OUT – schreib dem Tutor „fertig“."
