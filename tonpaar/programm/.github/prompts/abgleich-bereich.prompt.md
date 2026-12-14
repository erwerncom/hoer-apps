---
description: "Einen Datenbereich für den Abgleich anlegen oder ändern"
---

Ein Datenbereich fasst Sammlungen zusammen, die gemeinsam zwischen lokal und Claude abgeglichen werden.
1. In `CODEKARTE.md` (Abschnitt Datenbank) die Pfade finden.
2. In `app/index.html` nur die Zeile `window.LE_ABGLEICH = {…};` ändern: Bereich `{"id":"…","name":"…","pfade":["sammlung","sammlung/*/unter"],"zeitfeld":"…"}`; `*` = jede Dokument-ID, `zeitfeld` nur, wenn die Dokumente ein Feld mit der Änderungszeit haben.
3. Logbuch-Eintrag mit der neuen Zeile unter „Wortlaut“, damit Claude sie übernimmt.
4. `pruefen`, Commit.
