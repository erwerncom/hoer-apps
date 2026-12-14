#!/bin/zsh
# Führt einen oder mehrere Bausteine automatisch nacheinander aus und hält nur bei Fehlern an:
# je Baustein Lauf (lauf.sh), Prüfung von Bericht und Commit, Tests, Simulator-Prüfung mit Screenshots.
# Am Ende kommt die App aufs iPhone (falls angeschlossen). Danach folgen die Gerät-Checks als ein Block.
# Aufruf: ./bausteine.sh 03        oder  ./bausteine.sh 03 04
set -e
cd "${0:A:h}"
export PATH="$HOME/.local/bin:$HOME/.nvm/versions/node/v24.22.2/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if (( $# == 0 )); then echo "Aufruf: ./bausteine.sh 03 [04 …]" >&2; exit 1; fi

halt() { echo ""; echo "⛔ Angehalten bei Baustein $1: $2"; echo "Schreib dem Tutor „angehalten“."; exit 1; }

for nr in "$@"; do
  echo ""; echo "=== Baustein $nr ==="
  ./lauf.sh "$nr" || halt "$nr" "Lauf abgebrochen"
  bericht=$(ls -t laeufe/$nr-*.json | head -1)
  if command -v jq >/dev/null 2>&1; then
    [[ "$(jq -r '.is_error' "$bericht")" == "false" ]] || halt "$nr" "Lauf meldet Fehler ($bericht)"
  fi
  git log --oneline -5 | grep -q "Baustein $nr" || halt "$nr" "kein Commit „Baustein $nr“"
  echo "Tests …"
  npm test --silent >/dev/null 2>&1 || halt "$nr" "Tests schlagen fehl (npm test)"
  echo "Simulator-Prüfung …"
  PRUEF_NAME="baustein-$nr" ./pruefen.sh || halt "$nr" "Simulator-Prüfung fehlgeschlagen"
done

echo ""; echo "=== Aufs iPhone ==="
if ./iphone.sh; then
  echo ""; echo "✅ Fertig: Bausteine $* gebaut, geprüft und auf dem iPhone. Schreib dem Tutor „fertig“."
else
  echo ""; echo "✅ Bausteine $* gebaut und im Simulator geprüft. iPhone nicht erreicht – anstecken und ./iphone.sh, dann „fertig“."
fi
