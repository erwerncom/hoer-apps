# Copilot – Tonpaar (lokale Fassung einer Claude-App)

Ausführlich: `AGENTS.md`. Vor Code-Änderungen `CODEKARTE.md` lesen.

- Die App liegt in `app/` und muss unverändert auch in Claude laufen: nur Browser-APIs und `window.claude.use("db"|"sample"|…)`,
  keine `/__le/…`-Aufrufe, kein Node im Browser, Bibliotheken nur von cdnjs/jsdelivr/unpkg. `runtime/` nicht ändern.
- Kein Build, keine Pakete. Start: `./start.command`. Prüfen: `node runtime/logbuch.mjs pruefen`.
- **Jede Änderung an `app/` braucht einen Logbuch-Eintrag**: `node runtime/logbuch.mjs neu "Kurztitel"`, dann Ziel, Orte
  (Datei · Funktion/Suchanker), Umsetzung in Worten, Wortlaut (nur exakte Texte/Formate), Prüfpunkte ausfüllen, Kommentare
  entfernen, `pruefen`. Möglichst wenig Code im Eintrag (höchstens 60 Zeilen). Ein Git-Hook prüft das beim Commit.
- Offene Änderungen aus Claude stehen in `logbuch/aus-claude/`; nach dem Umsetzen `node runtime/logbuch.mjs uebernommen <id>`.
- Den Block `<script data-local-export="abgleich">` und `<!-- local-export: … -->` nie ändern (außer der Konfigurationszeile).
- Keine Schlüssel oder persönlichen Daten in Dateien. Antworte auf Deutsch.
