#!/bin/zsh
# Tonpaar – Startskript für einen Bauauftrag
# Aufruf: ./lauf.sh 00   (führt auftrag/bausteine/00-*.md aus)
# Grundlage: Rechercheblatt „Startpaket für Tonpaar“ (01.12.2026);
# Flags geprüft gegen Claude Code Docs (CLI reference, Run Claude Code programmatically) am 03.12.2026.
set -e

# Ein Skript liest ~/.zshrc nicht: Pfade zu claude (nativer Installer), Node 24 (nvm) und Homebrew selbst setzen.
# Ohne nvm-Pfad fände das Skript das alte Node 18 aus /usr/local/bin.
export PATH="$HOME/.local/bin:$HOME/.nvm/versions/node/v24.22.2/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ "$(node -v 2>/dev/null)" != v2[4-9]* && "$(node -v 2>/dev/null)" != v[3-9][0-9]* ]]; then
  echo "Node 24 oder neuer nicht gefunden (gefunden: $(node -v 2>/dev/null || echo keins))." >&2
  exit 1
fi

if [[ -z "$1" ]]; then
  echo "Aufruf: ./lauf.sh 00" >&2
  exit 1
fi

cd ~/Projekte/tonpaar

auftraege=(auftrag/bausteine/$1-*.md(N))
if (( ${#auftraege} != 1 )); then
  echo "Kein eindeutiger Auftrag für Baustein $1 unter auftrag/bausteine/ gefunden." >&2
  exit 1
fi

# Schlüssel nur aus dem Schlüsselbund (Eintrag „tonpaar-claude“), nie aus einer Datei.
export ANTHROPIC_API_KEY="$(security find-generic-password -s tonpaar-claude -w)"
if [[ -z "$ANTHROPIC_API_KEY" ]]; then
  echo "Kein Schlüssel im Schlüsselbund (Eintrag tonpaar-claude)." >&2
  exit 1
fi

mkdir -p laeufe
bericht="laeufe/$1-$(date +%Y%m%d-%H%M).json"

# --bare: liest keine CLAUDE.md und nie die Abo-Anmeldung, nur ANTHROPIC_API_KEY.
# Darum hängt das Skript die Bauregeln per --append-system-prompt-file an.
# --max-budget-usd ist eine Schätzung von Claude Code und kann überschritten werden.
# --settings schaltet die Sandbox nur für diesen Lauf aus (Nutzer, 03.12.2026): sie blockierte
# npm-Registry und xcodebuild. Erlaubt bleiben nur die Befehle unter --allowedTools.
claude --bare -p "$(cat "${auftraege[1]}")" \
  --settings '{"sandbox":{"enabled":false}}' \
  --append-system-prompt-file auftrag/regeln.md \
  --model sonnet \
  --permission-mode acceptEdits \
  --allowedTools "Bash(npm *),Bash(npx cap *),Bash(git *),Bash(xcodebuild *)" \
  --max-turns 60 --max-budget-usd 10 \
  --output-format json > "$bericht"

echo "Bericht: $bericht"
if command -v jq >/dev/null 2>&1; then
  echo "Kosten (Schätzung, USD): $(jq -r '.total_cost_usd' "$bericht")"
fi
