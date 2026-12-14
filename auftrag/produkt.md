# Tonpaar – Produkt auf einer Seite

Stand 01.12.2026 · App-Name „Tonpaar“ (Arbeitstitel, geprüft in A3) · kostenlos, nur iPhone, Deutsch und Englisch

## Grundlage
Die App entsteht aus einem **fertigen Programm**, das in `programm/` liegt (Schritt D4).
Es wird nicht neu geschrieben, sondern zur iOS-App umgebaut. `programm/` bleibt als
Original unverändert; der Web-Teil der App liegt in `web/`.

## Was das Programm heute kann
(Stand Baustein 01, aus `programm/app/index.html`)

- **Zweck:** Tägliches Hörrätsel für das Tonhöhen-Gehör. Jeden Tag zehn Rätsel, aus dem
  Datum erzeugt (für alle gleich, ohne Internet). Dazu freies Üben ohne Limit.
- **Stufen:** 1 Tonpaar (tiefer/gleich/höher) · 2 Schritt oder Sprung · 3 Tonlinie aus
  4–6 Tönen, Verlauf mit ▲ ▼ = nachlegen.
- **Bildschirme:** Startseite (Tageslinie, Wochenpunkte, Tagesrunde, Freies Üben) ·
  Frage · Auflösung (mit Linie und Nochmal-Hören) · Tagesergebnis (Tageslinie, Text zum
  Kopieren) · Info (So geht's, Statistik, Sprache, Datenschutz, Impressum) · Einstieg
  mit drei Schritten beim ersten Start.
- **Weiteres:** Serie ohne Strafe (Tage dieser Woche), Statistik auf dem Gerät,
  Deutsch/Englisch nach Gerätesprache mit Umschalter, Hell/Dunkel automatisch.
- **Technik:** Eine einzige HTML-Datei mit eingebettetem CSS und JavaScript, ohne
  Bibliotheken, ohne Build-Schritt, ohne Schriften von außen.
- **Speicher:** `localStorage` (Schlüssel `tonpaar.lang`, `.days`, `.intro`) hinter einem
  Adapter `Speicher`.
- **Ton:** Web Audio (Sinus-Obertöne), `navigator.audioSession = playback` plus
  stilles Audio-Element, Start nur nach Tipp.
- **Haptik:** Adapter `Haptik` (nutzt Capacitor Haptics, falls vorhanden).
- **Teilen:** Text in die Zwischenablage (`navigator.clipboard`), kein Download.
- **Netzanfragen:** keine. Nicht genutzt: Claude-Aufrufe, Datenbank.

## Was die App zusätzlich braucht
- Läuft offline im Paket, ohne Browser-Oberfläche
- Speichern über @capacitor/preferences statt nur localStorage
- Ton auch bei eingeschaltetem Stummschalter (falls das Programm Ton nutzt)
- Teilen-Blatt bzw. Dateien-App statt Browser-Download
- Safe Area (Kamera-Aussparung, untere Kante), Tippziele ab 44 pt, kein Hover
- Etwas App-Typisches, damit Apple die App nicht als verpackte Webseite ablehnt
  (Regel 4.2): Haptik, Teilen, Offline-Fähigkeit
- Einstieg beim ersten Start, Impressum und Datenschutz in der App

## Was bewusst fehlt
Kauf, Abo, Werbung, Konto · Analyse, Mitteilungen · Verbindungen ins Netz, außer das
Programm braucht sie zwingend (dann im Bericht nennen; Datenschutzangaben ändern sich) ·
iPad · Bekanntmachen.

## Bauart
Web-App im Paket mit iOS-Hülle: Capacitor 9, gebaut mit Xcode 27, Node 24.
Plan B: native Neufassung, falls Apple die Hülle nach Regel 4.2 ablehnt.

## Reihenfolge
- Baustein 00: Gerüst und Tontest – braucht das Programm nicht. Das ist das erste Tor:
  Ton hörbar bei eingeschaltetem Stummschalter.
- Bausteine 01–04: Umbau des Programms – erst, wenn `programm/` gefüllt ist (D4).
