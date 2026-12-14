---
description: "Eine Änderung an der App umsetzen und fürs Nachziehen in Claude festhalten"
---

Setze die gewünschte Änderung in `app/` um.

1. `CODEKARTE.md` lesen, betroffene Stellen im Code ansehen.
2. Ändern; nur Browser-APIs und `window.claude.use(…)` (läuft auch in Claude), Abgleich-Block nicht anfassen.
3. `./start.command` starten und das Verhalten prüfen.
4. `node runtime/logbuch.mjs neu "<Kurztitel>"` und den Eintrag ausfüllen: Ziel, Orte (Datei · Funktion/Suchanker · was), Umsetzung in Worten, Wortlaut nur für exakte Texte/Formate/Namen, 2–5 Prüfpunkte; Kommentare entfernen.
5. `node runtime/logbuch.mjs pruefen` bis `OK`.
6. Commit mit der Eintrags-ID.
7. Dem Nutzer den Prompt zeigen: `node runtime/logbuch.mjs prompt <id>` (zum Kopieren in einen Claude-Chat).
