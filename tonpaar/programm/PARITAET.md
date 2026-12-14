# Parität – Tonpaar lokal

Zustände: ✓ gleich · ≈ gleichwertig anders umgesetzt · ✕ fehlt

| Funktion | in Claude | lokal treu | lokal nativ | Hinweis |
|---|---|---|---|---|
| Tagesrunde mit 10 Rätseln aus dem Datum | ✓ | ✓ | – | gleicher Code, gleiche Rätsel am gleichen Tag |
| Stufe 1 tiefer/gleich/höher, Stufe 2 Schritt/Sprung, Stufe 3 Tonlinie ▲ ▼ = | ✓ | ✓ | – | |
| Klang (Web Audio, eigene Synthese) | ✓ | ✓ | – | Mac-Lautsprecher; der iPhone-Stummschalter spielt am Mac keine Rolle |
| Auflösung mit gezeichneter, leuchtender Tonlinie | ✓ | ✓ | – | |
| Ergebnis, Tageslinie, Teilen-Zeile mit Kopieren | ✓ | ✓ | – | Kopieren geht lokal in der Regel direkt (localhost) |
| Serie je Woche, Statistik | ✓ | ≈ | – | lokal eigener Browser-Speicher (localhost); Spielstände aus Claude kommen nicht mit |
| Freies Üben: Stufenwahl Gemischt/1/2/3, Übungszähler, Intervallnamen | ✓ | ✓ | – | |
| Angefangene Tagesrunde fortsetzen | ✓ | ✓ | – | Stand im Browser-Speicher des jeweiligen Fensters |
| Tastaturbedienung (Pfeil hoch/runter, =, Rücktaste, Enter) | ✓ | ✓ | – | am Mac besonders praktisch |
| Dunkelmodus nach Systemeinstellung | ✓ | ✓ | – | |
| Ansagen für Bildschirmleser (aria-live) | ✓ | ✓ | – | |
| Ton stoppt beim Fenster- oder Tabwechsel | ✓ | ✓ | – | |
| Einstieg in 3 Schritten mit Tontest | ✓ | ✓ | – | der Hinweis nennt den Stummschalter des iPhones, auch am Mac (treu übernommen) |
| Deutsch/Englisch | ✓ | ✓ | – | Sprache folgt dem Browser, umschaltbar unter Info |
| Haptik | ≈ | ✕ | – | am Mac wirkungslos, kein Ersatz; der Adapter für Capacitor Haptics bleibt im Code |
| Info, Datenschutz, Impressum (Platzhalter) | ✓ | ✓ | – | |

## Unterschiede, die man merkt

- Spielstand und Serie liegen in Claude und lokal in getrennten Browser-Speichern; es gibt keinen Daten-Abgleich, weil Tonpaar keine Datenbank nutzt.
- Die App ruft Claude nicht auf: kein API-Schlüssel nötig, keine Kosten, keine 🪙-Zeilen. Websuche und Webseiten-Werkzeuge der Laufzeit bleiben ungenutzt.
- Die Claude-Fassung hat keinen ⇅-Baustein (so gewünscht): Änderungen wandern als Logbuch-Prompt per Kopieren; Fortschreiben in Claude ist aus.
- Port fest aus dem Namen abgeleitet; ein anderer Port (`--port`) bedeutet einen anderen Browser-Speicher (Serie scheinbar weg).
- Der Spielstand liegt im Browser-Profil des App-Fensters (`~/Library/Application Support/LocalExport/tonpaar/browser` bei Chrome, Edge oder Brave; ohne diese im Safari-Speicher). Wer später Chrome installiert, sieht die Serie scheinbar verloren.
- Das Terminal von `start.command` meldet beim Start allgemein „Anthropic-API-Schlüssel: noch keiner …“ und „🪙-Zeilen“; das stammt aus der gemeinsamen Laufzeit und betrifft Tonpaar nicht.
- Das Terminalfenster von `start.command` muss offen bleiben, solange man spielt (schließen beendet den lokalen Server); die `.app` aus `app-erstellen.command` braucht kein Terminal.
- Lokale Logbuch-Einträge bleiben „offen“, bis du sie selbst als übernommen markierst: Es gibt keinen Abgleich, über den Claude das meldet.
