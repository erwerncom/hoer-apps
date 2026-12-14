#!/bin/bash
# 🔑 Hinterlegt den Anthropic-API-Schlüssel im macOS-Schlüsselbund – gilt für alle mit Local Export exportierten Apps ohne eigenen Schlüssel.
read -r -s -p "Anthropic-API-Schlüssel (sk-ant-…) für alle Exporte: " K; echo
if [ "$(uname)" = "Darwin" ]; then
  security add-generic-password -U -s LocalExport -a anthropic -l "Local Export – Anthropic API" -w "$K" && echo "Gespeichert im Schlüsselbund (Konto anthropic)."
else
  mkdir -p "$HOME/.config/local-export" && umask 077 && printf '%s' "$K" > "$HOME/.config/local-export/anthropic-key" && echo "Gespeichert in ~/.config/local-export/anthropic-key"
fi
[ -t 0 ] && read -r -p "Enter zum Schließen"
