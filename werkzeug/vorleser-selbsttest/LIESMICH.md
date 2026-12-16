# Vorleser-Selbsttest, P20 und P21 (Wertungs-Reparatur, 16.12.2026)

- `p20-wertungs-reparatur.patch`: Änderung an `vorleser/web/index.html` gegenüber dem Bau aus dem Original mit P1–P19
  (Commit 9d6e404). Wird die App neu aus dem Original gebaut (Bauanleitung im Tutor, `dateien/bauanleitung`), muss
  dieser Patch danach angewendet werden (`git apply`), sonst gehen Werten ohne Turnier, Stand als Datei, rote Meldungen
  und der Selbsttest verloren.
- `p21-wertungs-rettung.patch`: danach anwenden (gegen den Stand nach P20, Commit 5f0665e). Rettung der Wertungen vom
  15.12.2026 (Aufgabe I): beim ersten Start nach dem Update alten Stand aus IndexedDB ohne Zeitgrenze und aus localStorage
  lesen, roh im Gerät sichern (Dateien `hoer/vorleser/rettung/20261216/` und eigene IndexedDB-Schlüssel), jede gespeicherte
  Szenen-Wertung aller Stränge mit `gerettet: true` in den Ausgang zur VM, Bericht `einstellungen/rettung-20261216`, große
  Anzeige mit der Zahl. Läuft je Gerät einmal (Marke). Dazu die Selbsttest-Phase „saat“ (`selbsttestRettung: true`).
: erfundener Strang „Selbsttest Leuchtturm“ als Paket für eine Probe-VM.
- `hoer_dienst.py`: Kopie des Hör-Dienstes der Claude-VM (Ursprung per `HOER_URSPRUNG` einstellbar).
- `simulator-selbsttest.sh`: Pflichtschritt in `testflight.yml` vor jedem Vorleser-Build (Simulator, drei Starts:
  Saat eines alten Stands mit 4 Wertungen, Rettung und Werten, Prüfen nach Neustart; an der Probe-VM müssen 4 gerettete,
  4 getestete Wertungen und der Rettungsbericht ankommen).
- `browser-test.js`: derselbe Selbsttest in Chromium wie ein iPhone (quer wischen, hochkant Seitenknopf), mit
  blockiertem und mit erlaubtem Senden an die Probe-VM, dazu Lauf 4 mit Saat und Rettung. Aufruf: `node browser-test.js http://127.0.0.1:8899 [Chrome-Pfad]`
  bei laufendem `python3 -m http.server 8899` im Ordner `vorleser/web`.
