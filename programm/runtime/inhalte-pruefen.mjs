// 📥 Prüft die Dateien in inhalte/, bevor die App sie einspielt (für Coding-Assistenten: nach jedem Schreiben ausführen).
// Aufruf: node runtime/inhalte-pruefen.mjs [datei …]   (ohne Angabe: alle)
// Prüft JSON, Dokumentpfad, Größe (≤ 256 KiB) und – falls vorhanden – die App-eigene Prüfung in inhalte/adapter.mjs
// (export function pruefen({rel, json, text}) → Liste von Fehlertexten) sowie die Übersetzung in Dokumente (einspielen).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const INHALTE = path.join(WURZEL, "inhalte");
const SEG = /^[A-Za-z0-9_\-.~:@+]{1,200}$/;
const adapterDatei = path.join(INHALTE, "adapter.mjs");
const adapter = fs.existsSync(adapterDatei) ? await import(adapterDatei) : null;

function pfadFehler(p) {
  const s = p.split("/");
  if (s.length % 2) return "Dokumentpfad braucht eine gerade Segmentzahl (Sammlung/Dokument[/Sammlung/Dokument…]): " + p;
  if (s.length > 16) return "höchstens 16 Segmente: " + p;
  const b = s.find(x => !SEG.test(x) || x === "." || x === ".."); if (b !== undefined) return "ungültiges Segment »" + b + "« (erlaubt: A-Z a-z 0-9 _ - . ~ : @ +)";
  return null;
}
function alle() {
  const aus = [];
  const lauf = (d) => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "README.md" || e.name === "adapter.mjs" || e.name === "schema") continue;
    const p = path.join(d, e.name); if (e.isDirectory()) lauf(p); else aus.push(path.relative(INHALTE, p).split(path.sep).join("/"));
  } };
  lauf(INHALTE); return aus;
}
const liste = process.argv.slice(2).length ? process.argv.slice(2).map(f => path.relative(INHALTE, path.resolve(f)).split(path.sep).join("/")) : alle();
let fehler = 0, docs = 0;
for (const rel of liste) {
  const f = [], datei = path.join(INHALTE, rel);
  if (rel.startsWith("..") || !fs.existsSync(datei)) { console.log("✕ " + rel + ": nicht im Ordner inhalte/"); fehler++; continue; }
  const text = fs.readFileSync(datei, "utf8"); let json;
  if (rel.endsWith(".json")) { try { json = JSON.parse(text); } catch (e) { f.push("kein gültiges JSON: " + e.message); } }
  let erzeugt = [];
  if (!f.length && rel.startsWith("db/")) {
    if (!rel.endsWith(".json")) f.push("unter inhalte/db/ nur .json-Dateien");
    else { const p = rel.slice(3, -5); const pf = pfadFehler(p); if (pf) f.push(pf); if (!json || typeof json !== "object" || Array.isArray(json)) f.push("Dokument muss ein JSON-Objekt sein"); erzeugt = [{ path: p, data: json }]; }
  } else if (!f.length) {
    if (!adapter || typeof adapter.einspielen !== "function") f.push("liegt außerhalb von inhalte/db/ und es gibt keinen Adapter (inhalte/adapter.mjs) dafür");
    else {
      if (typeof adapter.pruefen === "function") { try { f.push(...((await adapter.pruefen({ rel, json, text })) || [])); } catch (e) { f.push("Prüfung des Adapters: " + e.message); } }
      if (!f.length) { try { erzeugt = (await adapter.einspielen({ rel, text, json, bytes: Buffer.from(text), benutzer: "u_local", lesen: () => ({ exists: false }) })) || []; } catch (e) { f.push("Adapter: " + e.message); } }
      if (!f.length && !erzeugt.length) f.push("der Adapter erzeugt aus dieser Datei keine Dokumente (falscher Ordner oder Dateityp?)");
    }
  }
  for (const d of erzeugt) {
    const pf = pfadFehler(String(d.path || "").replace(/^data\/users\/me\//, "data/users/u_local/")); if (pf) f.push(pf);
    if (Buffer.byteLength(JSON.stringify(d.data || {})) > 256 * 1024) f.push("Dokument " + d.path + " größer als 256 KiB");
  }
  if (f.length) { fehler++; console.log("✕ " + rel + "\n   - " + f.join("\n   - ")); }
  else { docs += erzeugt.length; console.log("✓ " + rel + " → " + erzeugt.map(d => d.path).join(", ")); }
}
console.log(fehler ? `FEHLER ${fehler} von ${liste.length} Dateien` : `OK ${liste.length} Dateien, ${docs} Dokumente`);
process.exit(fehler ? 1 : 0);
