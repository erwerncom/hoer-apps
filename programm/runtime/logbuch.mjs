#!/usr/bin/env node
// 📦 Local Export – Logbuch-Werkzeug für Coding-Assistenten (Copilot, Claude Code …) und Menschen.
// Jede Änderung an app/ bekommt einen Logbuch-Eintrag mit einem Prompt, der die Claude-Fassung auf denselben Stand bringt.
//
//   node runtime/logbuch.mjs neu "Kurztitel"      Eintrag anlegen (logbuch/lokal/<id>.md), Orte aus git vorbelegt
//   node runtime/logbuch.mjs offen                offene Einträge beider Richtungen
//   node runtime/logbuch.mjs prompt <id>          Prompt eines Eintrags ausgeben (zum Kopieren nach Claude)
//   node runtime/logbuch.mjs uebernommen <id>     Eintrag aus Claude als lokal umgesetzt markieren
//   node runtime/logbuch.mjs verwerfen <id>       Eintrag ungültig machen (statt Datei löschen; wandert mit)
//   node runtime/logbuch.mjs pruefen              Einträge vollständig? App-Skripte syntaktisch in Ordnung? Keine Schlüssel?
//   node runtime/logbuch.mjs codekarte            CODEKARTE.md neu schreiben (Dateien, Funktionen, Sammlungen)
//   node runtime/logbuch.mjs gleichstand          aus/gleichstand-<slug>-<zeit>.zip: app/ 1:1 für Claude, auf Wunsch mit Daten
//        [--daten=alle|keine|<bereich,bereich>] [--training=ja|nein]   ohne Angaben fragt das Terminal (Copilot: Angaben nötig)
//   node runtime/logbuch.mjs hook                 (vom Git-Hook) Commit mit Änderung an app/ braucht einen Logbuch-Eintrag
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as F from "./logbuch-format.mjs";
import * as GD from "./gleichstand-daten.mjs";

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CFG = JSON.parse(fs.readFileSync(path.join(WURZEL, "local-export.json"), "utf8"));
const APP = path.join(WURZEL, CFG.appDir || "app");
const LB = path.join(WURZEL, "logbuch");
const [, , befehl, ...rest] = process.argv;
const git = (...a) => { try { return execFileSync("git", ["-C", WURZEL, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch (e) { return ""; } };
const zwei = (n) => String(n).padStart(2, "0");
function isoJetzt() {
  const d = new Date(), o = -d.getTimezoneOffset(), s = o >= 0 ? "+" : "-";
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}T${zwei(d.getHours())}:${zwei(d.getMinutes())}:${zwei(d.getSeconds())}${s}${zwei(Math.floor(Math.abs(o) / 60))}:${zwei(Math.abs(o) % 60)}`;
}
const kurz = (t) => String(t).toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "aenderung";
function alle() {
  const aus = [];
  for (const ordner of ["lokal", "aus-claude"]) {
    const d = path.join(LB, ordner); if (!fs.existsSync(d)) continue;
    for (const n of fs.readdirSync(d).sort()) if (n.endsWith(".md")) { const f = path.join(d, n), e = F.lesen(fs.readFileSync(f, "utf8")); if (e) aus.push({ ...e, datei: path.relative(WURZEL, f), ordner }); }
  }
  return aus;
}
const finde = (id) => { const e = alle().find((x) => x.id === id || x.datei.endsWith(id) || x.datei.endsWith(id + ".md")); if (!e) { console.error("FEHLER: kein Eintrag " + id); process.exit(1); } return e; };
const ABSCHNITTE = ["Ziel", "Orte", "Umsetzung", "Wortlaut", "Prüfpunkte"];

// Geänderte Dateien und Funktionen (aus git, ungestaged + gestaged gegenüber HEAD)
function orteAusGit() {
  const dateien = git("diff", "HEAD", "--name-only", "--", (CFG.appDir || "app") + "/").split("\n").filter(Boolean);
  if (!dateien.length) return "- <Datei> · <Funktion oder Suchanker> · <was hier geändert wurde>  (git zeigt noch keine Änderung unter app/ – erst ändern, dann `neu`, oder von Hand eintragen)";
  const zeilen = [];
  for (const d of dateien) {
    const diff = git("diff", "HEAD", "-U0", "--", d), funk = new Set();
    for (const z of diff.split("\n")) {
      const m = z.match(/^@@[^@]*@@\s*(.*)$/); if (m && m[1]) { const n = m[1].match(/(?:function\s+([\w$]+)|(?:const|let|var)\s+([\w$]+)\s*=|([\w$]+)\s*\([^)]*\)\s*\{|class\s+([\w$]+))/); if (n) funk.add(n[1] || n[2] || n[3] || n[4]); }
    }
    zeilen.push("- " + d + " · <Funktion oder eindeutiger Suchanker" + (funk.size ? ", git nennt: " + [...funk].slice(0, 8).join(", ") : "") + "> · <was hier geändert wurde>");
  }
  return zeilen.join("\n");
}

function vorlageLokal(id, titel) {
  return `/local-export nachziehen ${CFG.name} · ${id}

Ziehe in der Claude-Fassung von „${CFG.name}“ (${(CFG.quelle && CFG.quelle.url) || "Artefakt aus Meine Apps"}) diese Änderung aus der lokalen Fassung nach. Setze sie so um, dass sich beide Fassungen gleich verhalten; übernimm Code nur aus dem Abschnitt „Wortlaut“ wörtlich.

**${titel}**

## Ziel
<!-- Was ändert sich für den Nutzer? 1–3 Sätze, beobachtbar. -->

## Orte
${orteAusGit()}

## Umsetzung
<!-- Schritte in Worten: welche Funktion, welches Feld, welcher Ablauf, welche Daten. Kein Code. -->

## Wortlaut
<!-- Nur was exakt gleich sein muss (Prompt-Texte an Claude, Datenformate, Feld- und Sammlungsnamen, Konstanten). Sonst „–“. -->

## Prüfpunkte
<!-- 2–5 beobachtbare Prüfungen, an denen man erkennt, dass beide Fassungen gleich sind. -->
`;
}

function pruefeEintrag(e) {
  const fehl = [], text = e.prompt || "";
  for (const a of ABSCHNITTE) {
    const m = text.match(new RegExp("^## " + a + "\\s*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))", "m"));
    if (!m) { fehl.push("Abschnitt „" + a + "“ fehlt"); continue; }
    const inhalt = m[1].replace(/<!--[\s\S]*?-->/g, "").trim();
    if (!inhalt) fehl.push("Abschnitt „" + a + "“ ist leer");
    if (/<(?:Datei|Funktion|was hier)[^>]*>/.test(m[1])) fehl.push("Abschnitt „" + a + "“: Platzhalter in spitzen Klammern ersetzen (Datei · Suchanker · was)");
  }
  const code = (text.match(/```[\s\S]*?```/g) || []).reduce((n, b) => n + b.split("\n").length - 2, 0);
  if (code > 60) fehl.push(`zu viel Code (${code} Zeilen in Codeblöcken; Ziel: Beschreibung statt Code, höchstens 60 Zeilen Wortlaut)`);
  if (/sk-ant-(?:api|admin)\d{2}-/.test(text)) fehl.push("enthält einen API-Schlüssel");
  return fehl;
}

function syntaxPruefen() {
  const fehl = [], tmp = fs.mkdtempSync(path.join(os.tmpdir(), "le-syntax-"));
  const lauf = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) lauf(p); else pruefe(p); } };
  const check = (code, ext, wo) => {
    const f = path.join(tmp, crypto.randomBytes(4).toString("hex") + ext); fs.writeFileSync(f, code);
    const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
    if (r.status !== 0) fehl.push(wo + ": " + (r.stderr || "").split("\n").filter((z) => /Error/.test(z)).slice(0, 1).join(" ").trim());
  };
  const pruefe = (p) => {
    const rel = path.relative(WURZEL, p);
    if (/\.(js|mjs)$/.test(p)) check(fs.readFileSync(p, "utf8"), path.extname(p), rel);
    if (/\.html?$/.test(p)) {
      const html = fs.readFileSync(p, "utf8"), re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi; let m, i = 0;
      while ((m = re.exec(html))) {
        i++; const attr = m[1];
        if (/\bsrc=/.test(attr) || (/\btype=/.test(attr) && !/type=["']?(module|text\/javascript|application\/javascript)/i.test(attr))) continue;
        const zeile = html.slice(0, m.index).split("\n").length;
        check(m[2], /type=["']?module/i.test(attr) ? ".mjs" : ".js", rel + " <script> Nr. " + i + " (ab Zeile " + zeile + ")");
      }
    }
  };
  lauf(APP); fs.rmSync(tmp, { recursive: true, force: true });
  return fehl;
}

function codekarte() {
  const z = [`# Codekarte – ${CFG.name}`, "", "Automatisch erzeugt mit `node runtime/logbuch.mjs codekarte` (nach größeren Änderungen neu erzeugen). Zeilennummern zum Springen; Suchanker sind die Namen.", ""];
  const lauf = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? lauf(path.join(d, e.name)) : [path.join(d, e.name)]));
  const sammlungen = new Map(), faehig = new Set(), sample = [];
  for (const f of lauf(APP).sort()) {
    const rel = path.relative(WURZEL, f);
    if (!/\.(html?|js|mjs|css)$/.test(f)) { z.push(`## ${rel}`, "", `Binär oder Daten, ${fs.statSync(f).size} Bytes.`, ""); continue; }
    const t = fs.readFileSync(f, "utf8"), zeilen = t.split("\n");
    z.push(`## ${rel}`, "", `${zeilen.length} Zeilen.`, "");
    if (/\.html?$/.test(f)) {
      const re = /<script\b([^>]*)>/gi; let m; const sk = [];
      while ((m = re.exec(t))) { const nr = t.slice(0, m.index).split("\n").length; sk.push(`Zeile ${nr}${/data-local-export/.test(m[1]) ? " (Local-Export-Abgleich, nicht von Hand ändern)" : /src=/.test(m[1]) ? " " + (m[1].match(/src=["']?([^"' >]+)/) || [])[1] : ""}`); }
      if (sk.length) z.push("Skripte: " + sk.join(" · "), "");
      const ids = [...new Set([...t.matchAll(/\bid=["']([\w-]{3,})["']/g)].map((x) => x[1]))].slice(0, 60);
      if (ids.length) z.push("Elemente (id): " + ids.join(", "), "");
    }
    const funk = [];
    zeilen.forEach((l, i) => {
      const m = l.match(/^\s{0,6}(?:async\s+)?function\s*\*?\s*([\w$]+)\s*\(|^\s{0,6}(?:const|let|var)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>|[\w$]+\s*=>)|^\s{0,6}class\s+([\w$]+)/);
      if (m) funk.push(`${m[1] || m[2] || m[3]}:${i + 1}`);
      for (const c of l.matchAll(/(?:collection|doc)\(\s*["'`]([\w\-./:@+~${}]+)["'`]/g)) sammlungen.set(c[1], (sammlungen.get(c[1]) || new Set()).add(rel + ":" + (i + 1)));
      for (const c of l.matchAll(/use\(\s*["'](\w+)["']\s*\)/g)) faehig.add(c[1]);
      if (/\bsample(?:\.json)?\s*\(/.test(l) && !/function\s+sample/.test(l)) sample.push(rel + ":" + (i + 1));
    });
    if (funk.length) z.push("Funktionen: " + funk.join(", "), "");
  }
  z.push("## Datenbank", "", "| Pfad im Code | Fundstellen |", "|---|---|");
  for (const [k, v] of [...sammlungen].sort()) z.push(`| \`${k}\` | ${[...v].slice(0, 6).join(", ")}${v.size > 6 ? " …" : ""} |`);
  z.push("", "Fähigkeiten (`claude.use`): " + ([...faehig].sort().join(", ") || "keine"), "", "Claude-Aufrufe (`sample`): " + (sample.slice(0, 30).join(", ") || "keine"), "");
  fs.writeFileSync(path.join(WURZEL, "CODEKARTE.md"), z.join("\n"));
  console.log("OK CODEKARTE.md (" + z.length + " Zeilen)");
}

// Minimaler ZIP-Schreiber (Methode „store“), damit kein Paket nötig ist
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(eintraege) {
  const teile = [], zentral = []; let off = 0;
  for (const [name, daten] of eintraege) {
    const n = Buffer.from(name, "utf8"), c = crc32(daten), k = Buffer.alloc(30);
    k.writeUInt32LE(0x04034b50, 0); k.writeUInt16LE(20, 4); k.writeUInt16LE(0x0800, 6); k.writeUInt16LE(0, 8); k.writeUInt32LE(0, 10);
    k.writeUInt32LE(c, 14); k.writeUInt32LE(daten.length, 18); k.writeUInt32LE(daten.length, 22); k.writeUInt16LE(n.length, 26); k.writeUInt16LE(0, 28);
    teile.push(k, n, daten);
    const z = Buffer.alloc(46);
    z.writeUInt32LE(0x02014b50, 0); z.writeUInt16LE(20, 4); z.writeUInt16LE(20, 6); z.writeUInt16LE(0x0800, 8); z.writeUInt16LE(0, 10); z.writeUInt32LE(0, 12);
    z.writeUInt32LE(c, 16); z.writeUInt32LE(daten.length, 20); z.writeUInt32LE(daten.length, 24); z.writeUInt16LE(n.length, 28);
    z.writeUInt32LE(0, 30); z.writeUInt32LE(0, 34); z.writeUInt32LE(0, 38); z.writeUInt32LE(off, 42);
    zentral.push(z, n); off += 30 + n.length + daten.length;
  }
  const zb = Buffer.concat(zentral), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(eintraege.length, 8); e.writeUInt16LE(eintraege.length, 10); e.writeUInt32LE(zb.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...teile, zb, e]);
}

switch (befehl) {
  case "neu": {
    const titel = rest.join(" ").trim(); if (!titel) { console.error('Aufruf: node runtime/logbuch.mjs neu "Kurztitel"'); process.exit(1); }
    const d = new Date(), id = `l-${d.getFullYear()}${zwei(d.getMonth() + 1)}${zwei(d.getDate())}-${zwei(d.getHours())}${zwei(d.getMinutes())}${zwei(d.getSeconds())}-${kurz(titel)}`;
    const e = { id, herkunft: "lokal", titel, am: isoJetzt(), geaendert: Date.now(), status: "offen", basis: git("rev-parse", "--short", "HEAD"), prompt: vorlageLokal(id, titel) };
    fs.mkdirSync(path.join(LB, "lokal"), { recursive: true });
    const f = path.join(LB, "lokal", id + ".md"); fs.writeFileSync(f, F.schreiben(e));
    console.log("OK " + path.relative(WURZEL, f) + " – jetzt Ziel, Orte, Umsetzung, Wortlaut und Prüfpunkte ausfüllen (HTML-Kommentare entfernen), dann: node runtime/logbuch.mjs pruefen");
    break;
  }
  case "offen": {
    const l = alle().filter((e) => e.status === "offen");   // verworfene und übernommene zählen nicht
    if (!l.length) { console.log("Keine offenen Einträge."); break; }
    for (const e of l) console.log(`${e.ordner === "lokal" ? "→ Claude" : "← aus Claude"}  ${e.id}  ${e.titel}  (${e.datei})`);
    break;
  }
  case "prompt": { process.stdout.write(finde(rest[0]).prompt); break; }
  case "verwerfen": {
    const e = finde(rest[0]);
    fs.writeFileSync(path.join(WURZEL, e.datei), F.schreiben({ ...e, status: "verworfen", geaendert: Date.now() }));
    console.log("OK " + e.id + " verworfen (bleibt als Datei, gilt nicht mehr; wandert mit dem Abgleich zur anderen Fassung).");
    break;
  }
  case "uebernommen": {
    const e = finde(rest[0]); if (e.ordner !== "aus-claude") console.log("Hinweis: " + e.id + " ist ein lokaler Eintrag; als übernommen markiert ihn normalerweise die Claude-Fassung.");
    fs.writeFileSync(path.join(WURZEL, e.datei), F.schreiben({ ...e, status: "uebernommen", uebernommenAm: isoJetzt(), uebernommenIn: "lokal", geaendert: Date.now() }));
    console.log("OK " + e.id + " übernommen. Wenn die App läuft, landet der Status im internen Logbuch; mit dem Abgleich (Bereich „Änderungen“) erfährt es die Claude-Fassung.");
    break;
  }
  case "pruefen": {
    let n = 0;
    for (const e of alle().filter((x) => x.ordner === "lokal" && x.status === "offen")) { const f = pruefeEintrag(e); if (f.length) { n += f.length; console.log("✕ " + e.datei + "\n  - " + f.join("\n  - ")); } }
    const s = syntaxPruefen(); for (const f of s) console.log("✕ Syntax " + f); n += s.length;
    for (const f of fs.readdirSync(APP, { recursive: true })) { const p = path.join(APP, String(f)); if (fs.statSync(p).isFile() && fs.statSync(p).size < 5e6 && /sk-ant-(?:api|admin)\d{2}-[A-Za-z0-9_-]{20,}/.test(fs.readFileSync(p, "utf8"))) { console.log("✕ API-Schlüssel in " + f); n++; } }
    console.log(n ? `FEHLER ${n} Befunde` : "OK Logbuch und App-Skripte in Ordnung"); process.exit(n ? 1 : 0);
  }
  case "codekarte": codekarte(); break;
  case "gleichstand": {
    const offen = alle().filter((e) => e.ordner === "aus-claude" && e.status === "offen");
    if (offen.length && !rest.includes("--trotzdem")) { console.error("FEHLER: " + offen.length + " Änderung(en) aus Claude sind lokal noch nicht übernommen (" + offen.map((e) => e.id).join(", ") + "). Erst nachziehen, sonst überschreibt der Gleichstand sie in Claude."); process.exit(1); }
    // Daten: Programmdaten je Bereich (Format des ⇅-Abgleichs) und Training als Block – nur, was gewählt ist
    const angabe = (n) => { const x = rest.find((r) => r.startsWith("--" + n + "=")); return x ? x.slice(n.length + 3).trim() : null; };
    const D = await GD.oeffnen(CFG), bereiche = D ? GD.programmBereiche(CFG) : [], mitTraining = D ? GD.trainingVorhanden(D, CFG) : false;
    let wahlDaten = angabe("daten"), wahlTraining = angabe("training");
    const fehlt = (bereiche.length && wahlDaten === null) || (mitTraining && wahlTraining === null);
    if (fehlt && !process.stdin.isTTY) {
      console.error("FEHLER: Angaben fehlen. Ohne Terminal-Eingabe (z. B. Copilot) bitte angeben, was mit in die ZIP soll:\n" +
        (bereiche.length ? "   --daten=alle | --daten=keine | --daten=" + bereiche.map((b) => b.id).join(",") + "   (Programmdaten: " + bereiche.map((b) => b.name).join(", ") + ")\n" : "") +
        (mitTraining ? "   --training=ja | --training=nein   (Training: Turniere mit allen Varianten, Duellen und Bewertungen)\n" : "") +
        "   Den Nutzer fragen, nicht selbst entscheiden. Nur Code: " + (bereiche.length ? "--daten=keine " : "") + (mitTraining ? "--training=nein" : ""));
      process.exit(1);
    }
    if (fehlt) {
      const rl = (await import("node:readline/promises")).createInterface({ input: process.stdin, output: process.stdout });
      if (bereiche.length && wahlDaten === null) {
        console.log("📦 Welche Programmdaten sollen mit in die ZIP nach Claude?");
        bereiche.forEach((b, i) => console.log("   " + (i + 1) + ") " + b.name + "  (" + [].concat(b.pfade).join(", ") + ")"));
        for (;;) {
          const a = (await rl.question("   [a] alle · [k] keine (nur Code) · Nummern, z. B. 1,3: ")).trim().toLowerCase();
          if (a === "a" || a === "alle") { wahlDaten = "alle"; break; }
          if (a === "k" || a === "keine" || a === "") { wahlDaten = "keine"; break; }
          const n = a.split(/[\s,]+/).map(Number);
          if (n.every((x) => x >= 1 && x <= bereiche.length)) { wahlDaten = n.map((x) => bereiche[x - 1].id).join(","); break; }
          console.log("   Bitte a, k oder Nummern zwischen 1 und " + bereiche.length + ".");
        }
      }
      if (mitTraining && wahlTraining === null) {
        const T = GD.trainingExport(D, CFG);
        console.log("📦 Training mitnehmen? " + T.stellen.map((s) => s.id + ": Generation " + s.generation + ", " + s.varianten + " Varianten, " + s.duelle + " Duelle" + (s.eingefroren ? ", eingefroren" : "")).join(" · "));
        if (T.eingefroren) console.log("   Hinweis: Lokal läuft nur der eingefrorene Sieger. Mitnehmen ersetzt das ganze Training in Claude durch ihn – Claude fragt dann nach.");
        const a = (await rl.question("   [j] ja, ganzes Training · [n] nein: ")).trim().toLowerCase();
        wahlTraining = a.startsWith("j") ? "ja" : "nein";
      }
      rl.close();
    }
    const lauf = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? lauf(path.join(d, e.name)) : [path.join(d, e.name)]));
    const dateien = lauf(APP).sort(), h = crypto.createHash("sha256");
    const eintraege = dateien.map((f) => { const b = fs.readFileSync(f); const rel = "app/" + path.relative(APP, f).split(path.sep).join("/"); h.update(rel).update(b); return [rel, b]; });
    const lokalOffen = alle().filter((e) => e.ordner === "lokal" && e.status === "offen");
    const gewaehlt = wahlDaten === "alle" ? bereiche : !wahlDaten || wahlDaten === "keine" ? [] : wahlDaten.split(",").map((id) => { const b = bereiche.find((x) => x.id === id.trim()); if (!b) { console.error("FEHLER: Bereich „" + id + "“ unbekannt (vorhanden: " + bereiche.map((x) => x.id).join(", ") + ")"); process.exit(1); } return b; });
    const hd = crypto.createHash("sha256"), daten = [];
    for (const b of gewaehlt) {
      const x = GD.bereichExport(D, CFG, b), rel = "daten/" + b.id + ".json", buf = Buffer.from(JSON.stringify(x));
      hd.update(rel).update(buf); eintraege.push([rel, buf]); daten.push({ id: b.id, name: b.name, datei: rel, dokumente: x.dokumente.length, geloescht: x.geloescht.length });
    }
    let training = null;
    if (mitTraining && wahlTraining === "ja") {
      const x = GD.trainingExport(D, CFG), rel = "training/training.json", buf = Buffer.from(JSON.stringify(x));
      hd.update(rel).update(buf); eintraege.push([rel, buf]); training = { datei: rel, dokumente: x.dokumente.length, eingefroren: x.eingefroren, stellen: x.stellen };
    }
    if (D) D.schliessen();
    const info = { format: "le-gleichstand/2", app: CFG.name, slug: CFG.slug, quelle: CFG.quelle && CFG.quelle.url, erstellt: isoJetzt(), basis: git("rev-parse", "--short", "HEAD"), sha256: h.digest("hex"), dateien: eintraege.length,
      lokalOffen: lokalOffen.map((e) => e.id), daten, training, sha256Daten: daten.length || training ? hd.digest("hex") : null };
    for (const e of lokalOffen) eintraege.push(["logbuch-offen/" + e.id + ".md", fs.readFileSync(path.join(WURZEL, e.datei))]);   // Titel und Prompt für das Logbuch in Claude
    eintraege.push(["gleichstand.json", Buffer.from(JSON.stringify(info, null, 1))]);
    const nApp = eintraege.filter(([n]) => n.startsWith("app/")).length;
    const d = new Date(), aus = path.join(WURZEL, "aus"); fs.mkdirSync(aus, { recursive: true });
    const f = path.join(aus, `gleichstand-${CFG.slug}-${d.getFullYear()}${zwei(d.getMonth() + 1)}${zwei(d.getDate())}-${zwei(d.getHours())}${zwei(d.getMinutes())}.zip`);
    fs.writeFileSync(f, zip(eintraege));
    const was = [nApp + " App-Dateien", daten.length ? "Daten: " + daten.map((x) => x.name + " (" + x.dokumente + ")").join(", ") : "ohne Programmdaten",
      training ? "mit Training (" + training.dokumente + " Dokumente)" : mitTraining ? "ohne Training" : null, lokalOffen.length + " offene Logbuch-Einträge"].filter(Boolean);
    console.log(`OK ${path.relative(WURZEL, f)} (${was.join(", ")}). In Claude einen Chat öffnen, die ZIP anhängen und schreiben: /local-export gleichstand ${CFG.name}`);
    break;
  }
  case "hook": {
    if (process.env.LE_OHNE_LOGBUCH) process.exit(0);
    const gest = git("diff", "--cached", "--name-only").split("\n").filter(Boolean);
    const app = gest.filter((p) => p.startsWith((CFG.appDir || "app") + "/")), log = gest.filter((p) => /^logbuch\/(lokal|aus-claude)\/[^/]+\.md$/.test(p));
    if (app.length && log.length) {   // Einträge im Commit müssen vollständig sein
      const fehl = [];
      for (const p of log) { if (!fs.existsSync(path.join(WURZEL, p))) continue; const e = F.lesen(fs.readFileSync(path.join(WURZEL, p), "utf8")); if (!e) { fehl.push(p + ": Kopf fehlt"); continue; } if (p.startsWith("logbuch/lokal/") && e.status === "offen") for (const f of pruefeEintrag(e)) fehl.push(p + ": " + f); }
      if (fehl.length) { console.error("📦 Logbuch-Eintrag unvollständig:\n   - " + fehl.join("\n   - ") + "\n   Ausfüllen, dann: node runtime/logbuch.mjs pruefen"); process.exit(1); }
    }
    if (app.length && !log.length) {
      console.error("📦 Logbuch fehlt: Dieser Commit ändert app/ (" + app.slice(0, 3).join(", ") + (app.length > 3 ? " …" : "") + "), aber keinen Eintrag unter logbuch/.\n" +
        '   Neu: node runtime/logbuch.mjs neu "Kurztitel"  (ausfüllen, dann git add logbuch/)\n' +
        "   Setzt die Änderung einen Eintrag aus Claude um: node runtime/logbuch.mjs uebernommen <id> und git add logbuch/\n" +
        "   Bewusst ohne Eintrag: LE_OHNE_LOGBUCH=1 git commit …");
      process.exit(1);
    }
    break;
  }
  default:
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((z) => z.startsWith("//")).slice(0, 13).map((z) => z.slice(3)).join("\n"));
}
