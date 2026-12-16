#!/bin/bash
# Pflicht-Selbsttest des Vorlesers im iPhone-Simulator vor jedem TestFlight-Bau (16.12.2026, Wertungs-Reparatur G).
# Ablauf: Probe-VM starten (hoer_dienst.py mit erfundenem Strang), Test-Bau mit selbsttest: true für den Simulator,
# danach sofort die echte Konfiguration zurück (der TestFlight-Bau enthält keinen Selbsttest). Im Simulator:
#   Start 0 „saat“ (Wertungs-Reparatur I): alten Stand mit 4 Wertungen in 1 Strang in IndexedDB und localStorage legen,
#   Rettungs-Marke löschen (so wie auf dem iPhone vor dem Update).
#   App beenden, Start 1 „werten“: die Rettung muss 4 Wertungen aus 1 Strang finden, in den Ausgang legen und von der
#   Probe-VM bestätigt bekommen; dann Strang holen, 4 Szenen werten, Wertungen im Ausgang und von der Probe-VM bestätigt.
#   App beenden, Start 2 „pruefen“: Wertungen und Hörstand noch da, Speichern geht, keine rote Meldung, Rettung lief nicht noch einmal.
#   Zum Schluss bei der Probe-VM: mindestens 4 getestete szenen_wertung-Einträge, 4 gerettete (gerettet: true) und der
#   Rettungsbericht einstellungen/rettung-20261216 mit n = 4.
# Jeder Fehler beendet das Skript mit Code 1; der Workflow bricht dann vor dem Archiv ab (kein TestFlight-Build).
# Aufruf aus der Wurzel des Repos: bash werkzeug/vorleser-selbsttest/simulator-selbsttest.sh
set -euo pipefail
WURZEL=$(pwd)
APP_DIR="$WURZEL/vorleser"
WZ="$WURZEL/werkzeug/vorleser-selbsttest"
OUT="$WURZEL/selbsttest"
TMP="${RUNNER_TEMP:-$(mktemp -d)}"
PROBE="$TMP/probe-vm"
KONF="$APP_DIR/web/hoer-konfig.js"
PLIST="$APP_DIR/ios/App/App/Info.plist"
mkdir -p "$OUT"
cp "$KONF" "$TMP/hoer-konfig.orig.js"
ATS_NEU=0
DIENST=""

zurueck() {   # echte Konfiguration wiederherstellen, egal wie das Skript endet
  cp "$TMP/hoer-konfig.orig.js" "$KONF"
  if [ "$ATS_NEU" = 1 ]; then /usr/libexec/PlistBuddy -c "Delete :NSAppTransportSecurity" "$PLIST" || true; fi
  (cd "$APP_DIR" && npx cap sync ios >/dev/null 2>&1) || true
  [ -n "$DIENST" ] && kill "$DIENST" 2>/dev/null || true
}
trap zurueck EXIT
scheitern() { echo "➡ Selbsttest gescheitert: $*"; exit 1; }

echo "1/7 Probe-VM anlegen und starten"
python3 "$WZ/probe-vm-anlegen.py" "$PROBE"
HOER_BASIS="$PROBE" HOER_LOG="$OUT/probe-vm.log" HOER_PORT=8787 HOER_HOST=127.0.0.1 python3 "$WZ/hoer_dienst.py" &
DIENST=$!
for i in $(seq 1 40); do curl -sf http://127.0.0.1:8787/hoer/status >/dev/null && break; sleep 0.5; done
curl -sf http://127.0.0.1:8787/hoer/status >/dev/null || scheitern "Probe-VM antwortet nicht"

echo "2/7 Test-Bau für den Simulator (selbsttest: true)"
printf 'window.HOER_KONFIG={app:"vorleser",vm:"http://127.0.0.1:8787",selbsttest:true,selbsttestVm:true,selbsttestRettung:true};\n' > "$KONF"
if ! /usr/libexec/PlistBuddy -c "Print :NSAppTransportSecurity" "$PLIST" >/dev/null 2>&1; then
  /usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity dict" -c "Add :NSAppTransportSecurity:NSAllowsArbitraryLoads bool true" "$PLIST"
  ATS_NEU=1   # nur im Test-Bau: die Probe-VM spricht http auf 127.0.0.1
fi
(cd "$APP_DIR" && npx cap sync ios > "$OUT/cap-sync.log" 2>&1) || scheitern "cap sync (Test-Bau)"
set -o pipefail
xcodebuild -project "$APP_DIR/ios/App/App.xcodeproj" -scheme App -configuration Debug -sdk iphonesimulator \
  -derivedDataPath "$TMP/sim-build" CODE_SIGNING_ALLOWED=NO build > "$OUT/bau-simulator.log" 2>&1 || { tail -n 40 "$OUT/bau-simulator.log"; scheitern "Simulator-Bau"; }
APP=$(find "$TMP/sim-build/Build/Products" -maxdepth 3 -name "App.app" | head -1)
[ -n "$APP" ] || scheitern "App.app nicht gefunden"
ID=$(/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$APP/Info.plist")

echo "3/7 Echte Konfiguration zurück (vor dem Archiv)"
zurueck; ATS_NEU=0; DIENST=""
# zurueck() hat auch die Probe-VM beendet: wieder starten
HOER_BASIS="$PROBE" HOER_LOG="$OUT/probe-vm.log" HOER_PORT=8787 HOER_HOST=127.0.0.1 python3 "$WZ/hoer_dienst.py" &
DIENST=$!
for i in $(seq 1 40); do curl -sf http://127.0.0.1:8787/hoer/status >/dev/null && break; sleep 0.5; done
grep -q selbsttest "$APP_DIR/ios/App/App/public/hoer-konfig.js" && scheitern "Test-Konfiguration steckt noch im Projekt"
/usr/libexec/PlistBuddy -c "Print :NSAppTransportSecurity:NSAllowsArbitraryLoads" "$PLIST" >/dev/null 2>&1 && scheitern "Test-Ausnahme für http steckt noch im Projekt"
echo "   ✓ Projekt wieder ohne Selbsttest"

echo "4/7 Simulator starten"
GERAET=$(xcrun simctl list devices available -j | python3 -c "import json,sys;d=json.load(sys.stdin)['devices'];l=[x['udid'] for k,v in d.items() if 'iOS' in k for x in v if x['name'].startswith('iPhone')];print(l[-1])")
xcrun simctl boot "$GERAET" 2>/dev/null || true
xcrun simctl bootstatus "$GERAET" -b >/dev/null
xcrun simctl install "$GERAET" "$APP"
ergebnis() {   # $1 = erwartete Phase; wartet bis 8 Minuten auf die Ergebnisdatei dieser Phase
  local ende=$((SECONDS + 480)) f=""
  while [ $SECONDS -lt $ende ]; do
    local C; C=$(xcrun simctl get_app_container "$GERAET" "$ID" data 2>/dev/null || true)
    [ -n "$C" ] && f=$(find "$C" -name "selbsttest*ergebnis*.json" ! -name "*.neu" 2>/dev/null | head -1)
    if [ -n "$f" ] && python3 -c "import json,sys;d=json.load(open(sys.argv[1]));sys.exit(0 if d.get('phase')==sys.argv[2] and d.get('fertig') else 1)" "$f" "$1" 2>/dev/null; then
      cp "$f" "$OUT/ergebnis-$1.json"; return 0
    fi
    sleep 3
  done
  return 1
}
zeigen() { python3 -c "
import json,sys;d=json.load(open(sys.argv[1]))
print('   Phase',d.get('phase'),'· ok',d.get('ok'),'· gewertet',d.get('gewertet'),'· bestätigt',len(d.get('bestaetigt') or []),'· Speicher',d.get('speicherArt'),'· storageOk',d.get('storageOk'),'· Datei',d.get('datei'),'· IDB',d.get('idb'))
d.get('saat') and print('   Saat:',d.get('saat')); d.get('rettung') and print('   Rettung:',{k:v for k,v in d['rettung'].items() if k!='pfade'},'· von der VM bestätigt',d.get('rettungBestaetigt'))
print('   Grund:',d.get('grund') or '–'); [print('   ·',s) for s in d.get('schritte',[])]
[print('   Fehler:',s) for s in d.get('fehler',[])]; [print('   Rot:',s) for s in d.get('rot',[])]
sys.exit(0 if d.get('ok') else 1)" "$1"; }

echo "5/7 Start 0: alten Stand mit Wertungen anlegen (Saat für die Rettung)"
xcrun simctl launch --terminate-running-process --stdout="$OUT/app-start0.log" --stderr="$OUT/app-start0.log" "$GERAET" "$ID" >/dev/null
ergebnis saat || { xcrun simctl io "$GERAET" screenshot "$OUT/start0-fehler.png" || true; tail -n 40 "$OUT/app-start0.log" || true; scheitern "kein Ergebnis von Start 0"; }
zeigen "$OUT/ergebnis-saat.json" || scheitern "Start 0 (Saat)"
xcrun simctl terminate "$GERAET" "$ID" || true
sleep 3

echo "6/7 Start 1: Rettung prüfen, dann werten"
xcrun simctl launch --terminate-running-process --stdout="$OUT/app-start1.log" --stderr="$OUT/app-start1.log" "$GERAET" "$ID" >/dev/null
ergebnis werten || { xcrun simctl io "$GERAET" screenshot "$OUT/start1-fehler.png" || true; tail -n 40 "$OUT/app-start1.log" || true; scheitern "kein Ergebnis von Start 1"; }
xcrun simctl io "$GERAET" screenshot "$OUT/start1.png" || true
zeigen "$OUT/ergebnis-werten.json" || scheitern "Start 1 (werten)"
xcrun simctl terminate "$GERAET" "$ID" || true
sleep 3

echo "7/7 Start 2: nach dem Neustart prüfen"
xcrun simctl launch --stdout="$OUT/app-start2.log" --stderr="$OUT/app-start2.log" "$GERAET" "$ID" >/dev/null
ergebnis pruefen || { xcrun simctl io "$GERAET" screenshot "$OUT/start2-fehler.png" || true; tail -n 40 "$OUT/app-start2.log" || true; scheitern "kein Ergebnis von Start 2"; }
sleep 2; xcrun simctl io "$GERAET" screenshot "$OUT/start2.png" || true
zeigen "$OUT/ergebnis-pruefen.json" || scheitern "Start 2 (prüfen)"
grep -h "vorleser-speicher\|vorleser-rettung" "$OUT"/app-start*.log || true

read -r N G B <<< "$(python3 -c "
import json,os,sys;w=sys.argv[1];n=g=0;b=-1
for d in (w,os.path.join(w,'erledigt')):
  for f in os.listdir(d) if os.path.isdir(d) else []:
    p=os.path.join(d,f)
    if f.endswith('.json') and os.path.isfile(p):
      try: e=json.load(open(p))
      except Exception: continue
      pf=e.get('pfad',''); dt=e.get('data') if isinstance(e.get('data'),dict) else {}
      if pf.startswith('szenen_wertung/'):
        if dt.get('gerettet'): g+=1
        else: n+=1
      if pf=='einstellungen/rettung-20261216': b=dt.get('n',-1)
print(n,g,b)" "$PROBE/warteschlange")"
echo "   Probe-VM: $N getestete Szenen-Wertungen, $G gerettete, Rettungsbericht n = $B"
[ "$N" -ge 4 ] || scheitern "nur $N getestete Szenen-Wertungen bei der Probe-VM angekommen"
[ "$G" -ge 4 ] || scheitern "nur $G gerettete Wertungen bei der Probe-VM angekommen (erwartet 4)"
[ "$B" = 4 ] || scheitern "Rettungsbericht fehlt oder falsch bei der Probe-VM (n = $B, erwartet 4)"
echo "✓ Selbsttest bestanden: Rettung fand 4 alte Wertungen und schickte sie an die Probe-VM ($G angekommen); 4 Szenen im Simulator gewertet, nach Neustart noch da, $N Wertungen bei der Probe-VM angekommen"
