---
description: "Gleichstand: app/ 1:1 nach Claude übertragen, auf Wunsch mit Daten"
---

1. `node runtime/logbuch.mjs offen` – sind Einträge aus Claude offen, erst nachziehen (sonst gingen sie verloren).
2. Den Nutzer fragen: Sollen Programmdaten (welche Bereiche, siehe `local-export.json` → `daten.bereiche`) und das Training mit nach Claude?
3. `node runtime/logbuch.mjs gleichstand --daten=<alle|keine|id,id> --training=<ja|nein>` (im eigenen Terminal fragt es selbst).
4. Dem Nutzer sagen: die ZIP aus `aus/` in einem Claude-Chat anhängen und `/local-export gleichstand Tonpaar` schreiben.
