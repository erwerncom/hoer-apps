# Anleitung für Coding-Agenten – Tonpaar (lokal)

Dieses Repository ist die lokale Fassung der Claude-App **Tonpaar**. Die App liegt in `app/` und läuft mit der Laufzeit in
`runtime/`, die die Dienste von claude.ai ersetzt (Datenbank als SQLite, Claude-Aufrufe über die Anthropic-API). Kein
Build-Schritt, keine Pakete: Node.js ≥ 22.13 genügt.

## Zuerst lesen

- `CODEKARTE.md` – Dateien, Funktionen, Datenbank-Pfade und Claude-Aufrufe mit Zeilennummern (neu erzeugen: `node runtime/logbuch.mjs codekarte`).
- `PARITAET.md` – was lokal anders ist als in Claude.
- `README.md` – Start, Schlüssel, Befehle für Menschen.

## Aufbau

| Ort | Inhalt | ändern? |
|---|---|---|
| `app/` | die App (derselbe Code wie in Claude) | ja – mit Logbuch-Eintrag |
| `runtime/` | lokaler Server, Ersatz für `window.claude`, Logbuch- und Prüfwerkzeuge | nein |
| `logbuch/` | Änderungen als Prompts: `lokal/` (für Claude), `aus-claude/` (für hier) | über `runtime/logbuch.mjs` |
| `inhalte/` | Inhalte als Dateien, die die App beim Start einspielt | ja |
| `local-export.json` | Name, Quelle, Modelle, Werkzeuge, Schlüssel, Zwilling | nur auf Wunsch |

## Starten und prüfen

- `./start.command` startet Server und Fenster (`--port N`, `--seed-neu` setzt die Daten zurück). Ohne Fenster:
  `node --disable-warning=ExperimentalWarning runtime/server.mjs`, dann `http://localhost:<port>/`.
- `node runtime/logbuch.mjs pruefen` – Syntax aller Skripte in `app/`, Logbuch-Einträge vollständig, keine Schlüssel.
- `node runtime/inhalte-pruefen.mjs` – Dateien in `inhalte/`.
- **Verbrauch:** Jeder Claude-Aufruf schreibt in die Server-Konsole `🪙 <n> gew. Tokens · <Datei:Zeile Funktion> (<Stufe>) · Summe <n>`
  (Gewichte 1 / 0,1 / 2 / 5); so findest du teure Stellen. Eigene Skripte, die die API direkt rufen, geben je Aufruf dieselbe
  Zeile aus (aus `usage`). Nie abschalten.

## Laufzeit: was die App benutzen darf

Die App spricht alle Dienste über `const x = await window.claude.use("<name>")` an (`null` = nicht verfügbar):
`db` (Dokumente: `db.doc("a/b").get()/set()/update()/delete()/onSnapshot()`, `db.collection("a").where().orderBy().limit().get()/onSnapshot()`,
Dokument höchstens 256 KiB, gerade Segmentzahl = Dokument, ungerade = Sammlung), `sample` (Claude: `await sample(text, {onText, modelTier})`,
`sample.json(…)`), `user`, `artifact`, `assets`, `downloads`, `room`. Fähigkeiten dieser App: keine.
`comments`, `files`, `mcp` gibt es lokal nicht. Lokal gehen alle Claude-Aufrufe an das neueste Opus.

## Zwilling: diese App gibt es auch in Claude

> **Für Tonpaar gilt:** kein Abgleich-Baustein in `app/index.html` (Regel 4 entfällt), keine Datenbank, kein `seed/`, keine Inhalte,
> kein Daten-Abgleich, beim Gleichstand nur Code. Lokale Einträge bleiben `offen`, bis der Nutzer sagt, dass Claude sie umgesetzt hat
> (dann `node runtime/logbuch.mjs uebernommen <id>`); einen offenen Eintrag zur selben Änderung ergänzt du, statt einen neuen anzulegen.

Die App lebt gleichwertig hier und als Artefakt in Claude (https://claude.ai/artifact/6taGhXC1f5bG3pstQaEter). Beide Fassungen sollen sich **nicht unterscheiden**.
Es gibt keinen führenden Modus: Jede Änderung, die eine Seite bekommt, wird als **Prompt** im Logbuch festgehalten, und die
andere Seite setzt sie danach selbst um. Der Prompt beschreibt die Änderung so, dass **möglichst wenig Code** übertragen wird.

### Regeln für jede Code-Änderung an `app/`

1. Vorher `CODEKARTE.md` lesen (Dateien, Funktionen, Sammlungen mit Zeilennummern) und die betroffene Stelle im Code ansehen.
2. Nur `app/` ändern (dazu `inhalte/`, `werkzeuge/`). `runtime/` nie, außer der Nutzer verlangt es ausdrücklich; das gibt es in
   Claude nicht und gehört dann in `PARITAET.md`.
3. Code muss in **beiden** Fassungen laufen: nur Browser-APIs und `window.claude.use(…)` (Abschnitt Laufzeit), keine Aufrufe von
   `/__le/…`, kein Node im Browser, Bibliotheken nur von cdnjs.cloudflare.com, cdn.jsdelivr.net, unpkg.com, cdn.tailwindcss.com,
   code.jquery.com, Schriften von Google Fonts. Die Dateistruktur von `app/` bleibt (eine Seite bleibt eine Seite).
4. Den Block `<script data-local-export="abgleich">` und die Zeile `<!-- local-export: … -->` nie anfassen. Einzige Ausnahme:
   die Konfigurationszeile `window.LE_ABGLEICH = {…};` am Anfang des Blocks, wenn ein Datenbereich dazukommt oder sich ändert.
5. **Logbuch-Pflicht:** Zu jeder Änderung an `app/` gehört ein Eintrag. Reihenfolge: **erst den Code ändern, dann den Eintrag anlegen.**
   - `node runtime/logbuch.mjs neu "Kurztitel"` legt `logbuch/lokal/<id>.md` an; die geänderten Dateien sind unter „Orte“ aus
     git vorbelegt, die Platzhalter in spitzen Klammern ersetzt du durch einen eindeutigen Suchanker (Funktionsname, Element-ID,
     kennzeichnender Text) und das, was dort geschieht.
   - Ausfüllen und alle HTML-Kommentare entfernen:
     **Ziel** (was ändert sich für den Nutzer, 1–3 Sätze) · **Orte** (je Stelle: Datei · Funktion oder eindeutiger Suchanker ·
     was dort passiert) · **Umsetzung** (Schritte in Worten, kein Code) · **Wortlaut** (nur, was exakt gleich sein muss:
     Prompt-Texte an Claude, Datenformate, Feld- und Sammlungsnamen, Konstanten; sonst „–“) · **Prüfpunkte** (2–5 beobachtbare
     Prüfungen).
   - Höchstens 60 Zeilen Code im ganzen Eintrag. Lieber Suchanker und genaue Beschreibung als Code.
   - Setzt du dieselbe Änderung fort, bevor sie nach Claude übertragen ist, ergänzt du denselben Eintrag statt einen neuen anzulegen.
   - Einen falschen Eintrag nicht löschen (er käme über den Abgleich zurück), sondern `node runtime/logbuch.mjs verwerfen <id>`.
   - `node runtime/logbuch.mjs pruefen` muss `OK` melden.
6. Committen mit der Eintrags-ID in der Nachricht. Ein Git-Hook lehnt Commits ab, die `app/` ändern, aber keinen vollständigen
   Eintrag unter `logbuch/lokal/` oder `logbuch/aus-claude/` mitbringen.
7. Testen: `node runtime/logbuch.mjs pruefen`; wenn du die App nicht selbst bedienen kannst, nenne dem Nutzer die Prüfpunkte,
   damit er sie mit `./start.command` durchgeht. Nach größeren Änderungen `node runtime/logbuch.mjs codekarte`.

### Änderungen aus Claude nachziehen

Offene Einträge in `logbuch/aus-claude/*.md` (Kopf `status: offen`) beschreiben Änderungen, die in Claude gemacht wurden.
Setze jede in `app/` so um, dass sich die App gleich verhält (Orte und Suchanker zeigen, wo; Wortlaut wörtlich übernehmen),
prüfe die Prüfpunkte und markiere sie mit `node runtime/logbuch.mjs uebernommen <id>`. Dafür **keinen** neuen lokalen Eintrag
anlegen. Weicht der lokale Code so ab, dass du anders umsetzen musst, schreib unten in den Eintrag `## Anmerkung lokal`.
Prompt-Datei: `.github/prompts/aus-claude-nachziehen.prompt.md`. `node runtime/logbuch.mjs offen` zeigt alles Offene.

### Daten-Abgleich (⇅ unten links in der App)

Je Bereich exportiert die App eine Datei (`<slug>-<bereich>-<zeit>-<lokal|claude>.json`, Format `le-abgleich/1`), die andere
Fassung importiert sie; je Dokument gewinnt die neuere Fassung, Löschungen wandern als Löschvermerk mit. „Neuer“ heißt: das
`zeitfeld`, wenn die App es bei jeder Änderung setzt, sonst der Zeitpunkt, zu dem der Abgleich die Änderung bemerkt hat
(er beobachtet die Daten live). Die Uhren beider Geräte sollten stimmen. Eine Sammlung mit 1000 oder mehr Dokumenten gleicht
nicht ab (Bereich aufteilen). Dateien aus einer anderen App werden abgelehnt. Die Sammlung
`le_abgleich` merkt sich den Stand je Bereich (nie von Hand ändern), `le_logbuch` ist das interne Logbuch.

| Bereich | Name | Pfade | Änderungszeit |
|---|---|---|---|
| – | keine Datenbereiche gewählt | | |

Neue Sammlung, die abgeglichen werden soll: Pfad in der Konfigurationszeile ergänzen (oder neuen Bereich mit `id`, `name`,
`pfade`, optional `zeitfeld` – nur ein Feld, das bei **jeder** Änderung neu gesetzt wird, nie die Erstellzeit) und das im
Logbuch-Eintrag unter „Wortlaut“ nennen. `*` steht für jede Dokument-ID einer Ebene.

### Gleichstand

Sind beide Fassungen im Code auseinandergelaufen: `node runtime/logbuch.mjs gleichstand` erzeugt `aus/gleichstand-….zip`;
der Nutzer gibt sie in Claude mit `/local-export gleichstand Tonpaar` weiter, Claude übernimmt `app/` dann 1:1.
Ohne Terminal-Eingabe (als Coding-Agent) brauchst du Angaben, was mitkommt; **frag den Nutzer**, entscheide nicht selbst:
`--daten=alle|keine|<bereich,bereich>` (Programmdaten je Bereich, Liste in `local-export.json` → `daten.bereiche`) und
`--training=ja|nein` (Turniere mit Varianten, Duellen, Bewertungen). Nur Code: `--daten=keine --training=nein`.

**Hinweis:** Die Claude-Fassung hat keinen Abgleich-Baustein (so gewünscht). Daten-Abgleich und den Bereich „Änderungen“ gibt es
nicht; Prompts wandern nur per Kopieren (`node runtime/logbuch.mjs prompt <id>`).

## Inhalte als Dateien

Was die App sonst zur Laufzeit selbst mit Claude erzeugt, kannst du **vor dem Start** (oder während sie läuft) als Dateien
hinzufügen; du bist dabei selbst der Generator. Nach jedem Schreiben `node runtime/inhalte-pruefen.mjs` (oder mit Dateipfad);
erst bei `OK` ist die Datei fertig. Wird eine Datei gelöscht, verschwinden ihre Inhalte, solange sie in der App nicht verändert wurden.

| Ort | wird zu |
|---|---|
| `inhalte/db/<sammlung>/<id>.json` | genau ein Datenbank-Dokument der App (JSON-Objekt, höchstens 256 KiB) |
| `inhalte/db/data/users/me/<…>.json` | Dokument im privaten Bereich des lokalen Nutzers |
| andere Ordner unter `inhalte/` | über `inhalte/adapter.mjs` in Dokumente der App übersetzt (siehe unten) |

## Inhalte dieser App

Tonpaar erzeugt keine Inhalte mit Claude und nutzt keine Datenbank; `inhalte/` bleibt deshalb leer. Wichtig für Änderungen:

- `app/index.html` ist zugleich die **Vorlage für die Bauaufträge 1–6** der iOS-Fassung (Capacitor). Die Abschnitte im Skript heißen
  „Baustein 1: Klang“ bis „Baustein 6: Einstieg zum Mitspielen und Rechtsseiten“, dazu „Adapter: Speicher“ und „Adapter: Haptik“.
  Diese Gliederung beibehalten; neue Funktionen in den passenden Baustein.
- Keine Anfrage an fremde Server, keine Webfonts, keine Daten nach außen (Datenschutzangabe „keine Daten erhoben“).
- Tagesrätsel müssen für alle gleich bleiben: `tagesrunde(schluessel)` nutzt nur `zufall(streuwert('tonpaar:' + schluessel))`;
  die Reihenfolge der Zufallsaufrufe nicht ändern, sonst ändern sich die Rätsel vergangener und künftiger Tage.
- Texte immer in beiden Sprachen in `TEXT.de` und `TEXT.en`; nie gendern, generisches Maskulinum.
- Ziele mindestens 44 pt, lesbar ohne Farbe (Symbole ✓ ✗ ▲ ▼ =), `prefers-reduced-motion` beachten.

## Immer

- Keine API-Schlüssel, Passwörter oder persönlichen Daten in Dateien schreiben; `seed/` enthält eigene Daten.
- Antworte dem Nutzer auf Deutsch.
