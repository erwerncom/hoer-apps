---
applyTo: "app/**"
---

Code in `app/` läuft auch als Artefakt in Claude: nur Browser-APIs und `window.claude.use(…)`, keine `/__le/…`-Aufrufe, Struktur der Dateien beibehalten, den Abgleich-Block nicht ändern. Jede Änderung hier braucht einen Eintrag unter `logbuch/lokal/` (`node runtime/logbuch.mjs neu "Kurztitel"`), beschrieben mit möglichst wenig Code; danach `node runtime/logbuch.mjs pruefen`.
