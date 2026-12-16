/* Browser-Test des Vorlesers mit nachgebauter App-Umgebung (16.12.2026, Wertungs-Reparatur A und G).
   Lädt vorleser/web in Chromium wie ein iPhone quer (844×390, Touch), mit dem echten hoer-kern.js (window.HOER) und
   hoer-konfig.js mit selbsttest: true. Die Probe-VM (hoer_dienst.py mit probe-vm-anlegen.py) liefert den erfundenen Strang.
   Lauf 1 „ausgang“ (quer): Senden der Szenen-Wertungen an die VM ist blockiert → nach 4× Wischen müssen 4 Einträge
   „Wertung einer Szene“ im Ausgang stehen, ohne Skriptfehler. Lauf 2 „vm“ (quer) und Lauf 3 (hochkant, Seitenknöpfe wie im Simulator): Senden erlaubt → die VM bestätigt 4 Wertungen.
   Danach Neuladen derselben Seite → Phase „pruefen“ (Wertungen und Hörstand noch da).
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
  return { url, ende: () => kind.kill() };
}

async function lauf(name, blockSenden, hochkant) {
  const probe = await probeVm(), VM = probe.url;
  try { return await laufMit(name, blockSenden, hochkant, VM); } finally { probe.ende(); }
}
async function laufMit(name, blockSenden, hochkant, VM) {
  const b = await chromium.launch(Object.assign({ headless: true, args: ["--no-sandbox"] }, CHROME ? { executablePath: CHROME } : {}));
  const ctx = await b.newContext({ viewport: hochkant ? { width: 390, height: 844 } : { width: 844, height: 390 }, hasTouch: true, isMobile: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
  const p = await ctx.newPage(), fehler = [];
  p.on("pageerror", (e) => fehler.push(String(e.message)));
  p.on("console", (m) => { const t = m.text(); if (/^\[selbsttest\]|\[vorleser-verworfen\]|\[vorleser-speicher\]/.test(t)) console.error("  " + name + ": " + t); });
  await p.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await p.route(/hoer-konfig\.js$/, (r) => r.fulfill({ contentType: "application/javascript",
    body: `window.HOER_KONFIG={app:"vorleser",vm:${JSON.stringify(VM)},selbsttest:true,selbsttestVm:${!blockSenden}};` }));
  if (blockSenden) await p.route(/\/vorleser\/db\/szenen_wertung\//, (r) => r.request().method() === "POST" ? r.abort() : r.continue());
  const ergebnis = async () => { await p.waitForFunction(() => window.SELBSTTEST_ERGEBNIS, null, { timeout: 300000 }); return p.evaluate(() => window.SELBSTTEST_ERGEBNIS); };
  await p.goto(WEB + "/index.html");
  const e1 = await ergebnis();
  const zeilen = await p.evaluate(async () => (await HOER.ausgang.liste()).filter((e) => e.art === "wertung").length);
  await p.reload();
  const e2 = await ergebnis();
  await b.close();
  const ok = e1.ok && e2.ok && !fehler.length && (blockSenden ? zeilen === 4 : (e1.bestaetigt || []).length >= 4);
  return { lauf: name, ok, werten: { ok: e1.ok, grund: e1.grund || "", gewertet: e1.gewertet, ausgangWertungen: zeilen, bestaetigt: (e1.bestaetigt || []).length },
    pruefen: { ok: e2.ok, grund: e2.grund || "", gewertet: e2.gewertet }, skriptfehler: fehler.concat(e1.fehler || [], e2.fehler || []) };
}

(async () => {
  let alle = true;
  for (const [n, blk, hk] of [["ausgang (quer, wischen)", true, false], ["vm (quer, wischen)", false, false], ["vm (hochkant, Seitenknopf)", false, true]]) {
    let r; try { r = await lauf(n, blk, hk); } catch (e) { r = { lauf: n, ok: false, grund: String(e.message || e) }; }
    console.log(JSON.stringify(r)); alle = alle && r.ok;
  }
  process.exit(alle ? 0 : 1);
})();
