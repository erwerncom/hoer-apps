# Tonpaar – lokal

Lokaler Export der Claude-App **Tonpaar** (https://claude.ai/artifact/6taGhXC1f5bG3pstQaEter, Stand 1796250536-91cc). Läuft ohne claude.ai und ohne Internet auf dem eigenen Rechner.

> **Tonpaar ruft Claude nicht auf und nutzt keine Datenbank.** Du brauchst keinen Anthropic-API-Schlüssel, es entstehen keine
> Kosten. Die Abschnitte „Anthropic-API-Schlüssel“, „Verbrauch sehen“, „Werkzeuge“ und „Inhalte“ weiter unten gehören zur
> gemeinsamen Laufzeit und betreffen diese App nicht; `schluessel.command` brauchst du nicht. Spielstand und Serie liegen im
> Browser-Speicher des App-Fensters.

## Start (macOS, z. B. MacBook Pro M1)

1. Einmalig **Node.js 22.13 oder neuer** installieren: <https://nodejs.org> (LTS) oder `brew install node`.
2. ZIP entpacken und den Ordner an einen festen Platz legen, z. B. `~/Apps/tonpaar-local` (nicht in Downloads, Schreibtisch
   oder Dokumente: dort kann der Datenschutz von macOS den Start über die `.app` stumm verhindern).
3. **Einmalig die Sperre für heruntergeladene Dateien aufheben.** Sonst meldet macOS beim Doppelklick „Apple konnte nicht
   überprüfen, ob „start.command“ frei von Schadsoftware ist …“, weil die Skripte nicht von Apple signiert sind.
   Terminal öffnen (⌘ Leertaste → „Terminal“), `xattr -dr com.apple.quarantine ` eintippen (mit Leerzeichen am Ende),
   den Ordner aus dem Finder ins Terminalfenster ziehen und Enter drücken. Das gilt für alle Dateien im Ordner.
   Ohne Terminal: nach dem ersten Doppelklick die Meldung mit „Fertig“ schließen, dann Systemeinstellungen → Datenschutz &
   Sicherheit → ganz unten „Dennoch öffnen“ (gilt nur für diese eine Datei; Rechtsklick → Öffnen reicht seit macOS 15 nicht mehr).
4. **`start.command`** doppelklicken. Das Terminalfenster, das dabei aufgeht, offen lassen, solange du spielst;
   schließen beendet den lokalen Server.
5. Die App öffnet sich in einem eigenen Fenster (Chrome/Edge/Brave im App-Modus, sonst Safari).
6. Optional: **`app-erstellen.command`** legt „Tonpaar.app“ in `~/Applications` an – dann startet sie wie jede andere App
   aus Launchpad oder dem Programme-Ordner (ohne eigenes Dock-Symbol; das Fenster selbst erscheint im Dock) und beendet
   ihren Server selbst, wenn das Fenster zu ist.

## Anthropic-API-Schlüssel

Beim ersten Claude-Aufruf fragt die App nach dem Schlüssel (oder vorab `schluessel.command`). Er liegt im
macOS-Schlüsselbund (Dienst „LocalExport“, Konto „anthropic“) und gilt für alle exportierten Apps ohne eigenen Schlüssel; er
steht nie in diesem Ordner. Alternativ: Umgebungsvariable `ANTHROPIC_API_KEY` oder Datei `~/.config/local-export/anthropic-key`.
Modelle stehen in `local-export.json` → `modelle`.

## Verbrauch sehen

Jeder Claude-Aufruf schreibt eine Zeile ins Terminal von `start.command` (bei der `.app` nach
`~/Library/Logs/LocalExport-tonpaar.log`, ansehen mit `tail -f` oder der App „Konsole“) und in die Browser-Konsole:

```
🪙 14.230 gew. Tokens · index.html:812 erzeugen ← index.html:1540 bauen (default) · Summe 1,02 Mio.
```

Nur gewichtete Tokens (Eingabe 1, Cache lesen 0,1, Cache schreiben 2, Ausgabe 5, wie Chat-Kosten in Claude), die Stelle im
Code (siehe `CODEKARTE.md`), die Stufe und die Summe seit dem Start; lokale Skills als „Skill <name> (Skill-Brücke)“.

## Werkzeuge: Websuche und Webseiten

Lokal darf Claude bei Aufrufen Werkzeuge der Anthropic-API nutzen, die es in Claude für Apps nicht gibt:

| Werkzeug | Claude-Aufrufe der App | lokal ausgeführte Skills |
|---|---|---|
| Websuche (`web_search`, je Suche kostenpflichtig) | an, höchstens 5 je Aufruf | an, höchstens 15 |
| Webseiten abrufen (`web_fetch`) | aus | an, höchstens 15 |

Umschalten in den Einstellungen der App (`http://localhost:<port>/?le-einstellungen`, dort auch ein ungefährer Ort für
die Suche) oder dauerhaft in `local-export.json` → `werkzeuge`, z. B.
`{"web_fetch": {"app": true}, "web_search": {"allowed_domains": ["wikipedia.org"]}}`.

## Was wo liegt

| | |
|---|---|
| `app/` | die App – derselbe Code wie in Claude; Änderungen mit Logbuch-Eintrag (siehe AGENTS.md) |
| `runtime/` | lokaler Server (Node, ohne Zusatzpakete) und der Ersatz für `window.claude` |
| Daten | Spielstand im Browser-Profil des App-Fensters: `~/Library/Application Support/LocalExport/tonpaar/browser` (Chrome, Edge, Brave), sonst im Safari-Speicher |

Fähigkeiten aus Claude: keine. Was lokal anders ist, steht in **PARITAET.md**.

## Inhalte mit einem Coding-Assistenten hinzufügen

Was die App sonst zur Laufzeit mit Claude erzeugt, kann ein Coding-Assistent in der IDE (Copilot, Claude Code, Cursor …)
vorab als Dateien in `inhalte/` schreiben. Die Anleitung dafür liest der Assistent selbst aus **AGENTS.md**
(auch als `CLAUDE.md` und `.github/copilot-instructions.md`). Prüfen: `node runtime/inhalte-pruefen.mjs`.

## Zwilling: lokale und Claude-Fassung gleich halten

Diese App gibt es auch in Claude. Einen Abgleich-Knopf ⇅ gibt es in **keiner** der beiden Fassungen (so gewählt); Spielstände
wandern nicht. Änderungen am Code wandern als **Prompt**:

- **Änderung hier** (z. B. mit Copilot): `node runtime/logbuch.mjs neu "Kurztitel"` legt `logbuch/lokal/<id>.md` an; ausfüllen,
  prüfen mit `node runtime/logbuch.mjs pruefen`. Den Prompt (`node runtime/logbuch.mjs prompt <id>`) in einen neuen Claude-Chat
  kopieren – er beginnt mit `/local-export nachziehen`. Ein Git-Hook lehnt Commits an `app/` ohne vollständigen Eintrag ab.
  Hat Claude ihn umgesetzt, markierst du ihn hier selbst: `node runtime/logbuch.mjs uebernommen <id>`.
- **Änderung in Claude:** Fortschreiben ist aus. Bitte Claude bei einer Änderung, dir einen Prompt fürs lokale Nachziehen zu
  geben, und lege ihn als `logbuch/aus-claude/<id>.md` ab (Copilot-Prompt: `.github/prompts/aus-claude-nachziehen.prompt.md`).
- **Gleichstand auf Wunsch:** `node runtime/logbuch.mjs gleichstand` und die ZIP in Claude mit `/local-export gleichstand Tonpaar`
  übergeben; Claude übernimmt `app/` dann 1:1. Daten und Training gibt es bei Tonpaar nicht.

## Befehle

- `./start.command --port 45000` – anderer Port (Achtung: anderer Port = eigener Browser-Speicher)
- Spielstand zurücksetzen: im App-Fenster die Website-Daten von `localhost` löschen (Chrome: Einstellungen → Datenschutz → Website-Daten).
