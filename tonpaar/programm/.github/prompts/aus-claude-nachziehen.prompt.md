---
description: "Offene Änderungen aus der Claude-Fassung lokal nachziehen"
---

1. `node runtime/logbuch.mjs offen` – Einträge „← aus Claude“.
2. Je Eintrag in `logbuch/aus-claude/<id>.md`: Ziel und Prüfpunkte lesen, Orte/Suchanker in `app/` finden (`CODEKARTE.md`), Änderung so umsetzen, dass sich die App gleich verhält; Wortlaut wörtlich.
3. App starten, Prüfpunkte prüfen.
4. `node runtime/logbuch.mjs uebernommen <id>` (kein neuer lokaler Eintrag dafür); musstest du abweichen, unten `## Anmerkung lokal` ergänzen.
5. `node runtime/logbuch.mjs pruefen`, Commit mit den IDs.
Fehlen Einträge, die in Claude gemacht wurden: den Nutzer bitten, den Prompt aus Claude als Datei in logbuch/aus-claude/ abzulegen (einen ⇅-Abgleich gibt es bei Tonpaar nicht).
