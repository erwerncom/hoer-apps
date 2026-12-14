# Baustein 00: Gerüst und Tontest (braucht programm/ nicht)

Ziel: Leeres Capacitor-9-Projekt „Tonpaar“ mit Testseite in `web/`, die auf dem iPhone
einen Testton spielt. Dieses Gerüst nimmt in Baustein 01 das fertige Programm auf.

Abnahme:
- Capacitor-Projekt im Projektordner, Web-Teil in `web/` (Vite, TypeScript), Hülle in `ios/`
- Build, Tests und npx cap sync ios laufen ohne Fehler
- xcodebuild baut das iOS-Projekt für den Simulator ohne Fehler
- Testseite mit Titel „Tonpaar“ und Knopf „Ton testen“ / „Test sound“
- Der Knopf spielt einen Sinuston von 1 Sekunde (440 Hz, weich ein- und ausgeblendet)
  über Web Audio; wo verfügbar, setzt die Seite die Audio-Sitzung auf „playback“
- Keine Anfrage an fremde Server
- Info.plist: ITSAppUsesNonExemptEncryption = NO
- programm/ unverändert
- Ein Commit „Baustein 00“, Bericht in laeufe/00.md

Nicht: Code aus programm/ übernehmen, Spielinhalte, Store-Texte.

Prüfe ich am iPhone: Ton hörbar bei eingeschaltetem Stummschalter, auch im Flugmodus.
Falls nicht: getrennter Lauf mit Commit „Baustein 00b“, der die Tonsitzung der Hülle
nativ auf „playback“ setzt (AVAudioSession, Kategorie playback).
