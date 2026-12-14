# Baustein 03: App-typischer Mehrwert (gegen Regel 4.2)

Ziel: Die App bietet spürbar mehr als die Webseite, damit Apple sie nicht als verpackte
Website ablehnt.

Abnahme:
- Haptik bei den wichtigsten Aktionen (@capacitor/haptics), abschaltbar
- Teilen eines Ergebnisses oder Inhalts über das Teilen-Blatt, wo es zum Programm passt
- Läuft vollständig im Flugmodus; Zustand übersteht Beenden und Neustart
- Kein sichtbares Browser-Verhalten: keine Links, die innerhalb der App Webseiten öffnen,
  kein Ziehen über den Rand hinaus, Startbildschirm und App-Symbol als Platzhalter
- Im Bericht: zwei Sätze, was die App gegenüber der Webseite mehr kann (für die
  Notiz an die Prüfer)
- Ein Commit „Baustein 03“, Bericht in laeufe/03.md

Nicht: Konten, Mitteilungen, Werbung, Widgets.

Prüfe ich am iPhone: Haptik spürbar, Teilen klappt, Flugmodus.
