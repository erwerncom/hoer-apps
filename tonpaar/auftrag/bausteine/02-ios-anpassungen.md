# Baustein 02: iOS-Anpassungen

Ziel: Das Programm verhält sich auf dem iPhone wie eine App, nicht wie eine Webseite.

Abnahme (nur, was laut Bestandsaufnahme aus 01 zutrifft):
- Speichern über @capacitor/preferences; vorhandene Daten gehen beim Update nicht verloren
- Ton über Web Audio mit Sitzung „playback“ bzw. der Lösung aus 00b
  (Tontest am iPhone am 03.12.2026 bestanden, in 00 und 01: Ton bei eingeschaltetem
  Stummschalter hörbar – Ton-Code nicht umbauen; nach 02 war der Ton bei Stummschalter weg,
  darum setzt AppDelegate.swift seit 03.12.2026 AVAudioSession .playback – nicht entfernen)
- Downloads und Exporte über Teilen-Blatt (@capacitor/share) oder Dateien-App
  (@capacitor/filesystem) statt Browser-Download
- Safe Area beachtet (oben Kamera-Aussparung, unten Home-Leiste), kein Überscrollen
  der ganzen Seite, kein Zoomen per Doppeltipp, keine Textauswahl auf Knöpfen
- Tippziele ab 44 pt; Hover-Effekte haben einen Ersatz für Berührung
- Bildschirmtastatur verdeckt keine Eingabefelder
- Netzanfragen entfernt oder im Bericht begründet
- Tests für geänderte Stellen; Build und npx cap sync ios ohne Fehler
- Ein Commit „Baustein 02“, Bericht in laeufe/02.md

Nicht: neue Funktionen, neues Design, Einstieg, Rechtsseiten.

Prüfe ich am iPhone: pruefliste-iphone.md komplett.
