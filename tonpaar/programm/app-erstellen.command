#!/bin/bash
# 📦 Legt „Tonpaar.app“ in ~/Programme (~/Applications) an: Start per Dock/Launchpad ohne Terminalfenster.
# Die App startet den lokalen Server und beendet ihn wieder, wenn ihr Fenster zu ist.
cd "$(dirname "$0")" || exit 1
DIR="$(pwd)"
ZIEL="$HOME/Applications/Tonpaar.app"
LOG="$HOME/Library/Logs/LocalExport-tonpaar.log"
mkdir -p "$ZIEL/Contents/MacOS" "$ZIEL/Contents/Resources" "$HOME/Library/Logs"
cat > "$ZIEL/Contents/MacOS/start" <<EOF
#!/bin/bash
cd "$DIR" && exec ./start.command --auto-ende >> "$LOG" 2>&1
EOF
chmod +x "$ZIEL/Contents/MacOS/start" "$DIR/start.command"
cat > "$ZIEL/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Tonpaar</string><key>CFBundleDisplayName</key><string>Tonpaar</string>
<key>CFBundleIdentifier</key><string>local.export.tonpaar</string><key>CFBundleVersion</key><string>1</string>
<key>CFBundlePackageType</key><string>APPL</string><key>CFBundleExecutable</key><string>start</string>
<key>LSMinimumSystemVersion</key><string>12.0</string><key>LSUIElement</key><true/>
</dict></plist>
EOF
xattr -dr com.apple.quarantine "$DIR" "$ZIEL" 2>/dev/null
echo "Fertig: $ZIEL"
echo "Der Ordner „$DIR“ muss an seinem Platz bleiben; verschiebst du ihn, dieses Skript noch einmal ausführen."
[ -t 0 ] && read -r -p "Enter zum Schließen"
