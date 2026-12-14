# Baustein 01: Programm in die Hülle übernehmen (braucht programm/)

Ziel: Das fertige Programm läuft unverändert in der iOS-Hülle, so wie im Browser.

Abnahme:
- Bestandsaufnahme in laeufe/01.md: Zweck, Bildschirme, Bibliotheken, Build-Befehl,
  Speicher (localStorage, IndexedDB …), Ton, Downloads, Netzanfragen, Hover, Tastatur
- Abschnitt „Was das Programm heute kann“ in auftrag/produkt.md ausgefüllt
- Programm nach `web/` übernommen (Kopie aus programm/), die Testseite aus 00 bleibt
  als versteckter Punkt „Ton testen“ erreichbar oder wird im Bericht ersetzt
- Build des Programms erzeugt das Verzeichnis, das Capacitor als webDir nutzt
- Build, vorhandene Tests und npx cap sync ios ohne Fehler; xcodebuild baut für den Simulator
- Liste der iOS-Probleme für Baustein 02 im Bericht (nach Dringlichkeit)
- programm/ unverändert
- Ein Commit „Baustein 01“

Nicht: Funktionen ändern, Oberfläche umbauen, iOS-Anpassungen (kommen in 02).

Prüfe ich am iPhone: Startet die App? Sieht sie aus wie im Browser? Was hakt?
