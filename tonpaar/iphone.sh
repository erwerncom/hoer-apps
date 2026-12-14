#!/bin/zsh
# Baut Tonpaar fürs iPhone und installiert es (ohne Xcode-Debugger, der bei iOS 27.2.1 hängt).
# Vorher: Web-Teil bauen und in die iOS-Hülle übernehmen (npm run build, cap sync).
# Aufruf: ./iphone.sh            (Gerät „S20“)
#         ./iphone.sh <Gerät>    (anderer Gerätename)
set -e
cd "${0:A:h}"
# Ein Skript liest ~/.zshrc nicht: Node 24 (nvm) und Homebrew selbst setzen.
export PATH="$HOME/.nvm/versions/node/v24.22.2/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
DD="$HOME/Library/Developer/Xcode/DerivedData/tonpaar-iphone"
echo "Web-Teil bauen …"
npm run build --silent
npx cap sync ios
echo "App bauen …"
xcodebuild -project ios/App/App.xcodeproj -scheme App -destination 'generic/platform=iOS' \
  -allowProvisioningUpdates -derivedDataPath "$DD" build -quiet
echo "Installiere …"
xcrun devicectl device install app --device "${1:-S20}" "$DD/Build/Products/Debug-iphoneos/App.app"
echo "Fertig: Tonpaar ist auf dem iPhone."
