# Bauregeln für Tonpaar (gelten für jeden Baustein)

Diese Datei hängt lauf.sh jedem Lauf an. Der Skriptmodus liest keine CLAUDE.md.
Lies zu Beginn auch auftrag/produkt.md.

## Ordner
- `programm/` = das fertige Programm, Original. **Nie verändern**, nur lesen und kopieren.
- `web/` = Web-Teil der App (in Baustein 00 als Testseite angelegt, ab 01 aus dem Programm).
- `ios/` = Capacitor-Hülle. `auftrag/`, `store/`, `recht/` = Unterlagen, nicht anfassen,
  außer der Baustein verlangt es.

## Umbau statt Neubau
- Logik, Oberfläche und Texte des Programms übernehmen. Nicht neu schreiben, nicht
  „verbessern“, was der Baustein nicht verlangt.
- Sprache, Bibliotheken und Build-System des Programms bleiben, solange sie offline im
  Paket laufen. Muss etwas ersetzt werden: im Bericht begründen.
- Fehlt `programm/` oder ist es leer, bricht ein Baustein ab 01 sofort ab und meldet das
  im Bericht.

## Technik
- Capacitor 9, Node 24, Xcode 27. Baustein 00 nutzt Vite und TypeScript.
- Erlaubte Zusatzpakete: @capacitor/haptics, @capacitor/preferences, @capacitor/share,
  @capacitor/filesystem. Weitere nur mit Begründung im Bericht.
- App-ID `de.tonpaar.app` (vorläufig), Anzeigename „Tonpaar“, nur iPhone.
- Info.plist: ITSAppUsesNonExemptEncryption = NO.

## Offline und Daten
- Keine Anfrage an fremde Server zur Laufzeit, auch nicht für Schriften, Symbole oder
  Bibliotheken; alles liegt im Paket. Braucht das Programm zwingend das Netz: nicht
  heimlich abschalten, sondern im Bericht melden.
- Keine Analyse, keine Absturzdienste von Dritten, keine Werbung, keine Mitteilungen.
- Keine Schlüssel, Passwörter oder Zugangsdaten im Code oder im Repository.

## Sprache und Texte
- Deutsch und Englisch nach Gerätesprache. Hat das Programm nur eine Sprache: die zweite
  ergänzen, Texte in `web/i18n/de.json` und `en.json` (oder dem Muster des Programms).
- Keine Namen fremder Apps, Marken oder Spiele in App und Texten.

## Bedienung für alle
- Tippziele mindestens 44 × 44 pt. Lesbar ohne Farbe. Dynamische Schriftgröße,
  „Weniger Bewegung“ und VoiceOver-Beschriftungen beachten.

## Arbeitsweise
- Nur im Projektordner arbeiten. Nichts außerhalb lesen.
- Nur den aktuellen Baustein umsetzen; „Nicht“ im Auftrag ist verbindlich.
- Vor dem Commit: Tests und Build fehlerfrei, `npx cap sync ios` ohne Fehler.
- Genau ein Commit je Baustein: „Baustein NN“.
- Bericht in `laeufe/NN.md`: was gebaut, welche Abnahmepunkte erfüllt, was offen ist,
  was der Mensch am iPhone prüfen soll.
- Ist ein Punkt nicht erreichbar oder ein Befehl nicht erlaubt: nicht raten, nichts
  vortäuschen, im Bericht beschreiben und den Rest fertig machen.
