#!/bin/zsh
# Sichert alle Änderungen im Projekt als einen Commit.
# Aufruf: ./sichern.sh "Nachricht"   (ohne Nachricht: „Zwischenstand“)
set -e
cd "${0:A:h}"
git add -A
if git diff --cached --quiet; then
  echo "Nichts zu sichern – alles ist schon committet."
  exit 0
fi
git commit -m "${1:-Zwischenstand}"
echo "Gesichert."
