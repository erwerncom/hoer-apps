/* Browser-Test des Vorlesers mit nachgebauter App-Umgebung (16.12.2026, Wertungs-Reparatur A und G).
   Lädt vorleser/web in Chromium wie ein iPhone quer (844×390, Touch), mit dem echten hoer-kern.js (window.HOER) und
   hoer-konfig.js mit selbsttest: true. Die Probe-VM (hoer_dienst.py mit probe-vm-anlegen.py) liefert den erfundenen Strang.
   Lauf 1 „ausgang“ (quer): Senden der Szenen-Wertungen an die VM ist blockiert → nach 4× Wischen müssen 4 Einträge
   „Wertung einer Szene“ im Ausgang stehen, ohne Skriptfehler. Lauf 2 „vm“ (quer) und Lauf 3 (hochkant, Seitenknöpfe wie im Simulator): Senden erlaubt → die VM bestätigt 4 Wertungen.
   Danach Neuladen derselben Seite → Phase „pruefen“ (Wertungen und Hörstand noch da).
   Lauf 4 „rettung“ (hochkant, Wertungs-Reparatur I): erst Phase „saat“ (alter Stand mit 4 Wertungen in IndexedDB und
   localStorage, Rettungs-Marke gelöscht), Neuladen → die Rettung muss 4 Wertungen aus 1 Strang finden und an die Probe-VM
   schicken (dort 4 Einträge mit gerettet: true und der Rettungsbericht mit n = 4), dann werten und prüfen wie Lauf 3.
   Jeder Lauf startet eine frische Probe-VM (probe-vm-anlegen.py + hoer_dienst.py aus diesem Ordner) auf einem eigenen Port.
   Aufruf: node browser-test.js <web-Ordner-URL> [Chrome-Pfad]
   Ausgabe: je Lauf eine Zeile JSON; Rückgabewert 0 nur, wenn alles bestanden ist. */
const { chromium } = (() => { try { return require("playwright"); } catch (e) { return require("playwright-core"); } })();
const [WEB, CHROME] = process.argv.slice(2);
const { spawn, execFileSync } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path");
let PORT = 8790;
async function probeVm() {   // frische Probe-VM je Lauf, Ursprung = Adresse der Seite
  const basis = fs.mkdtempSync(path.join(os.tmpdir(), "probe-vm-")), port = PORT++;
  execFileSync("python3", [path.join(__dirname, "probe-vm-anlegen.py"), basis]);
  const kind = spawn("python3", [path.join(__dirname, "hoer_dienst.py")], { stdio: "ignore",
    env: Object.assign({}, process.env, { HOER_BASIS: basis, HOER_LOG: path.join(basis, "dienst.log"), HOER_PORT: String(port), HOER_URSPRUNG: new URL(WEB).origin }) });
  const url = "http://127.0.0.1:" + port;
  for (let i = 0; i < 40; i++) { try { if ((await fetch(url + "/hoer/status")).ok) break; } catch (e) { /* startet noch */ } await new Promise((r) => setTimeout(r, 250)); }
  return { url, basis, ende: () => kind.kill() };
}

function probeZaehlen(basis) {   // getestete und gerettete Szenen-Wertungen und den Rettungsbericht in der Warteschlange der Probe-VM
  const z = { getestet: 0, gerettet: 0, bericht: null }, w = path.join(basis, "warteschlange");
  for (const d of [w, path.join(w, "erledigt")]) {
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d)) {
      if (!f.endsWith(".json")) continue;
      let e; try { e = JSON.parse(fs.readFileSync(path.join(d, f), "utf8")); } catch (x) { continue; }
      const dt = e.data && typeof e.data === "object" ? e.data : {};
      if (String(e.pfad || "").startsWith("szenen_wertung/")) { if (dt.gerettet) z.gerettet++; else z.getestet++; }
      if (e.pfad === "einstellungen/rettung-20261216") z.bericht = dt;
    }
  }
  return z;
}
async function lauf(name, blockSenden, hochkant, rettung) {
  const probe = await probeVm(), VM = probe.url;
  try { return await laufMit(name, blockSenden, hochkant, VM, rettung, probe.basis); } finally { probe.ende(); }
}
async function laufMit(name, blockSenden, hochkant, VM, rettung, basis) {
  const b = await chromium.launch(Object.assign({ headless: true, args: ["--no-sandbox"] }, CHROME ? { executablePath: CHROME } : {}));
  const ctx = await b.newContext({ viewport: hochkant ? { width: 390, height: 844 } : { width: 844, height: 390 }, hasTouch: true, isMobile: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
  const p = await ctx.newPage(), fehler = [];
  p.on("pageerror", (e) => fehler.push(String(e.message)));
  p.on("console", (m) => { const t = m.text(); if (/^\[selbsttest\]|\[vorleser-verworfen\]|\[vorleser-speicher\]|\[vorleser-rettung\]/.test(t)) console.error("  " + name + ": " + t); });
  await p.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await p.route(/hoer-konfig\.js$/, (r) => r.fulfill({ contentType: "application/javascript",
    body: `window.HOER_KONFIG={app:"vorleser",vm:${JSON.stringify(VM)},selbsttest:true,selbsttestVm:${!blockSenden}${rettung ? ",selbsttestRettung:true" : ""}};` }));
  if (blockSenden) await p.route(/\/vorleser\/db\/szenen_wertung\//, (r) => r.request().method() === "POST" ? r.abort() : r.continue());
  const ergebnis = async () => { await p.waitForFunction(() => window.SELBSTTEST_ERGEBNIS, null, { timeout: 300000 }); return p.evaluate(() => window.SELBSTTEST_ERGEBNIS); };
  await p.goto(WEB + "/index.html");
  let e0 = null;
  if (rettung) { e0 = await ergebnis(); if (!e0.ok) { await b.close(); return { lauf: name, ok: false, saat: { ok: false, grund: e0.grund || "", saat: e0.saat } }; } await p.reload(); }
  const e1 = await ergebnis();
  const zeilen = await p.evaluate(async () => (await HOER.ausgang.liste()).filter((e) => e.art === "wertung").length);
  await p.reload();
  const e2 = await ergebnis();
  await b.close();
  const probe = rettung ? probeZaehlen(basis) : null;
  const rettOk = !rettung || (probe.gerettet === 4 && probe.bericht && probe.bericht.n === 4 && probe.getestet >= 4 && e1.rettung && e1.rettung.n === 4);
  const ok = e1.ok && e2.ok && !fehler.length && rettOk && (blockSenden ? zeilen === 4 : (e1.bestaetigt || []).length >= 4);
  return { lauf: name, ok, ...(rettung ? { rettung: { saat: e0.saat, app: e1.rettung && { n: e1.rettung.n, m: e1.rettung.m, gelegt: e1.rettung.gelegt }, vmBestaetigt: e1.rettungBestaetigt, probeVm: probe } } : {}), werten: { ok: e1.ok, grund: e1.grund || "", gewertet: e1.gewertet, ausgangWertungen: zeilen, bestaetigt: (e1.bestaetigt || []).length },
    pruefen: { ok: e2.ok, grund: e2.grund || "", gewertet: e2.gewertet }, skriptfehler: fehler.concat(e1.fehler || [], e2.fehler || []) };
}

(async () => {
  let alle = true;
  for (const [n, blk, hk, rt] of [["ausgang (quer, wischen)", true, false], ["vm (quer, wischen)", false, false], ["vm (hochkant, Seitenknopf)", false, true], ["rettung (hochkant, Saat → Rettung → werten)", false, true, true]]) {
    let r; try { r = await lauf(n, blk, hk, rt); } catch (e) { r = { lauf: n, ok: false, grund: String(e.message || e) }; }
    console.log(JSON.stringify(r)); alle = alle && r.ok;
  }
  process.exit(alle ? 0 : 1);
})();
