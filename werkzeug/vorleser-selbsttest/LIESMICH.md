# Vorleser-Selbsttest und P20 (Wertungs-Reparatur, 16.12.2026)

- `p20-wertungs-reparatur.patch`: Änderung an `vorleser/web/index.html` gegenüber dem Bau aus dem Original mit P1–P19
  (Commit 9d6e404). Wird die App neu aus dem Original gebaut (Bauanleitung im Tutor, `dateien/bauanleitung`), muss
  dieser Patch danach angewendet werden (`git apply`), sonst gehen Werten ohne Turnier, Stand als Datei, rote Meldungen
  und der Selbsttest verloren.
- `probe-vm-anlegen.py`: erfundener Strang „Selbsttest Leuchtturm“ als Paket für eine Probe-VM.
- `hoer_dienst.py`: Kopie des Hör-Dienstes der Claude-VM (Ursprung per `HOER_URSPRUNG` einstellbar).
- `simulator-selbsttest.sh`: Pflichtschritt in `testflight.yml` vor jedem Vorleser-Build (Simulator, zwei Starts).
- `browser-test.js`: derselbe Selbsttest in Chromium wie ein iPhone (quer wischen, hochkant Seitenknopf), mit
  blockiertem und mit erlaubtem Senden an die Probe-VM. Aufruf: `node browser-test.js http://127.0.0.1:8899 [Chrome-Pfad]`
  bei laufendem `python3 -m http.server 8899` im Ordner `vorleser/web`.
