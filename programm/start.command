#!/bin/bash
# 📦 Startet „Tonpaar“ lokal. macOS: Doppelklick. Terminal: ./start.command
cd "$(dirname "$0")" || exit 1
NODE="$(command -v node)"
[ -z "$NODE" ] && for p in /opt/homebrew/bin/node /usr/local/bin/node "$HOME/.volta/bin/node"; do [ -x "$p" ] && NODE="$p" && break; done
if [ -z "$NODE" ]; then
  echo "Node.js fehlt. Einmal installieren: https://nodejs.org (LTS-Version) oder im Terminal: brew install node"
  [ -t 0 ] && read -r -p "Enter zum Schließen"; exit 1
fi
if ! "$NODE" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)'; then
  echo "Node.js $("$NODE" -v) ist zu alt; nötig ist 22.13 oder neuer (brew upgrade node)."
  [ -t 0 ] && read -r -p "Enter zum Schließen"; exit 1
fi
# Logbuch-Erinnerung beim Commit (Git-Hook aus .githooks/) aktivieren, falls noch nicht geschehen
xcode-select -p >/dev/null 2>&1 && [ -d .git ] && [ -d .githooks ] && [ "$(git config core.hooksPath 2>/dev/null)" != ".githooks" ] && git config core.hooksPath .githooks 2>/dev/null
# App-eigene Vorbereitung (z. B. große Dateien beim ersten Start herunterladen); ein Fehler hier stoppt den Start
if [ -f werkzeuge/vorbereiten.mjs ]; then
  if ! "$NODE" werkzeuge/vorbereiten.mjs; then
    echo "Die Vorbereitung ist fehlgeschlagen (Meldung oben)."; [ -t 0 ] && read -r -p "Enter zum Schließen"; exit 1
  fi
fi
exec "$NODE" --disable-warning=ExperimentalWarning runtime/server.mjs --oeffnen "$@"
