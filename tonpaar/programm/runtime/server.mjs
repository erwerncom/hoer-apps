// 📦 Local Export – lokale Laufzeit (Node ≥ 22.13, keine Abhängigkeiten)
// Ersetzt für eine exportierte Claude-App die Dienste von claude.ai: Datenbank (db), Claude-Aufrufe (sample)
// über die Anthropic-API mit hinterlegtem Schlüssel, Nutzer, Assets, Raum, Neuveröffentlichen und die
// Skill-Brücke für Knöpfe, die in Claude einen Chat mit einem Skill öffnen würden.
// Aufruf: node --disable-warning=ExperimentalWarning runtime/server.mjs [--oeffnen] [--port N] [--seed-neu] [--test]
import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const RUNTIME = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.resolve(RUNTIME, "..");
const ARG = process.argv.slice(2);
const arg = (n, d) => { const i = ARG.indexOf(n); return i >= 0 ? ARG[i + 1] : d; };
const CFG = JSON.parse(fs.readFileSync(path.join(WURZEL, "local-export.json"), "utf8"));
const SLUG = String(CFG.slug || "app").replace(/[^a-z0-9-]/gi, "-").toLowerCase();
const APP = path.join(WURZEL, CFG.appDir || "app");
const MAC = process.platform === "darwin";
const DATEN = process.env.LE_DATA || (MAC ? path.join(os.homedir(), "Library/Application Support/LocalExport", SLUG)
  : path.join(os.homedir(), ".local/share/local-export", SLUG));
// API-Schlüssel: gemeinsam für alle Exporte (Konto „anthropic“) oder – mit local-export.json → schluessel.eigener –
// ein eigener Schlüssel nur für diese App (Konto = slug), damit die Kosten je App getrennt abgerechnet werden.
// Mit eigenem Schlüssel gibt es bewusst keinen Rückfall auf den gemeinsamen.
const EIGEN = !!(CFG.schluessel && CFG.schluessel.eigener);
const KONTO = EIGEN ? String(CFG.schluessel.konto || SLUG).replace(/[^a-z0-9-]/gi, "-").toLowerCase() : "anthropic";
const KEYDATEI = path.join(os.homedir(), ".config/local-export", EIGEN ? KONTO + "-key" : "anthropic-key");
const KEYENV = EIGEN ? "ANTHROPIC_API_KEY_" + KONTO.toUpperCase().replace(/-/g, "_") : "ANTHROPIC_API_KEY";
const API = (process.env.LE_API_BASE || "https://api.anthropic.com").replace(/\/$/, "");
// Modelle: Standard ist für ALLE Stufen (quick, default, complex) und die Skill-Brücke das neueste Opus mit Aufwand „high“.
// „opus:neuestes“ wird beim ersten Aufruf über GET /v1/models aufgelöst (jüngstes claude-opus-*), sonst OPUS_STD.
// alle_opus: true (Standard) leitet auch Modelle, die die App selbst nennt, auf das neueste Opus um.
// Abweichen: local-export.json → modelle (alle_opus: false und eigene Modell-IDs, effort je Stufe).
const OPUS_STD = "claude-opus-5-5";
const MOD = Object.assign({ quick: "opus:neuestes", default: "opus:neuestes", complex: "opus:neuestes", bruecke: "opus:neuestes", alle_opus: true,
  max_tokens: { quick: 64000, default: 64000, complex: 64000, bruecke: 64000 }, effort: { quick: "high", default: "high", complex: "high", bruecke: "high" } }, CFG.modelle || {});
const EFFORT_STD = { quick: "high", default: "high", complex: "high", bruecke: "high" };
let opusNeu = null, opusSuche = null;
function neuestesOpus() {
  if (opusNeu) return Promise.resolve(opusNeu);
  if (!opusSuche) opusSuche = (async () => {
    try {
      const k = await schluessel(); if (!k) return OPUS_STD;
      const r = await fetch(API + "/v1/models?limit=1000", { headers: { "x-api-key": k.key, "anthropic-version": "2023-06-01" } });
      if (!r.ok) return OPUS_STD;
      const l = ((await r.json()).data || []).filter((m) => /^claude-opus-/.test(m.id || "")).sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
      if (l.length) { opusNeu = l[0].id; console.log("📦 Modell: " + opusNeu + " (neuestes Opus), Aufwand high"); }
      return opusNeu || OPUS_STD;
    } catch (e) { return OPUS_STD; } finally { opusSuche = null; }
  })();
  return opusSuche;
}
async function modellAufloesen(m) {
  if (MOD.alle_opus !== false || !m || m === "opus:neuestes") return neuestesOpus();
  return m;
}
// Denken und Aufwand: jede Stufe denkt adaptiv mit dem Aufwand aus MOD.effort (Standard high); ohne Angabe liefe Opus 5.5 nur mit „medium“.
function denkenSetzen(b, tierVorgabe) {
  const tier = b.le_tier || tierVorgabe, eigen = b.le_effort; delete b.le_tier; delete b.le_effort;
  // Der Aufwand aus local-export.json gilt immer; einen von der App gewünschten Aufwand nur, wenn alle_opus aus ist
  const stufe = (MOD.alle_opus === false && eigen) || Object.assign({}, EFFORT_STD, MOD.effort || {})[tier || "default"];
  b.thinking = { type: "adaptive" };
  if (stufe) b.output_config = Object.assign({}, b.output_config || {}, { effort: stufe });
  const mt = (MOD.max_tokens || {})[tier || "default"]; if (mt && (!b.max_tokens || b.max_tokens < mt)) b.max_tokens = mt;
}
const BENUTZER = Object.assign({ id: "u_local", name: "Ich" }, CFG.benutzer || {});
// Werkzeuge der Anthropic-API, die Claude bei Aufrufen dieser App selbst nutzen darf (laufen bei Anthropic, nicht lokal).
// app = Claude-Aufrufe der App (sample), bruecke = lokal ausgeführte Skills. Überschreibbar in local-export.json → werkzeuge
// und vom Nutzer in den Einstellungen der App (Datei einstellungen.json im Datenordner, gewinnt).
const WERKZEUG_STANDARD = {
  web_search: { app: true, bruecke: true, typ: "web_search_20250305", max_uses: 5, max_uses_bruecke: 15 },
  web_fetch: { app: false, bruecke: true, typ: "web_fetch_20250910", max_uses: 5, max_uses_bruecke: 15, max_content_tokens: 60000, citations: true },
};
fs.mkdirSync(path.join(DATEN, "assets"), { recursive: true });
fs.mkdirSync(path.join(DATEN, "cdn"), { recursive: true });
fs.mkdirSync(path.join(DATEN, "versionen"), { recursive: true });
fs.mkdirSync(path.join(DATEN, "bruecke"), { recursive: true });
const EINST_DATEI = path.join(DATEN, "einstellungen.json");
function einstellungen() {
  let e = {}; try { e = JSON.parse(fs.readFileSync(EINST_DATEI, "utf8")); } catch (x) { /* keine */ }
  const w = {};
  for (const [n, std] of Object.entries(WERKZEUG_STANDARD)) w[n] = { ...std, ...((CFG.werkzeuge || {})[n] || {}), ...((e.werkzeuge || {})[n] || {}) };
  return { werkzeuge: w, ort: e.ort || (CFG.werkzeuge || {}).ort || null };
}
function einstellungenSetzen(neu) {
  const alt = (() => { try { return JSON.parse(fs.readFileSync(EINST_DATEI, "utf8")); } catch (x) { return {}; } })();
  const w = { ...(alt.werkzeuge || {}) };
  for (const [n, v] of Object.entries((neu && neu.werkzeuge) || {})) {
    if (!WERKZEUG_STANDARD[n] || !v || typeof v !== "object") continue;
    w[n] = { ...(w[n] || {}) };
    for (const k of ["app", "bruecke"]) if (typeof v[k] === "boolean") w[n][k] = v[k];
  }
  const aus = { ...alt, werkzeuge: w };
  if (neu && "ort" in neu) aus.ort = neu.ort && typeof neu.ort === "object" ? { type: "approximate", ...["city", "region", "country", "timezone"].reduce((o, k) => (neu.ort[k] ? { ...o, [k]: String(neu.ort[k]).slice(0, 80) } : o), {}) } : null;
  fs.writeFileSync(EINST_DATEI, JSON.stringify(aus, null, 1));
  return einstellungen();
}
// Server-Werkzeuge für einen Bereich ("app" oder "bruecke") im Format der Messages API
function serverWerkzeuge(bereich) {
  const { werkzeuge: w, ort } = einstellungen(), aus = [];
  for (const [name, c] of Object.entries(w)) {
    if (!c[bereich]) continue;
    const t = { type: c.typ, name, max_uses: bereich === "bruecke" ? c.max_uses_bruecke || c.max_uses : c.max_uses };
    if (Array.isArray(c.allowed_domains) && c.allowed_domains.length) t.allowed_domains = c.allowed_domains;
    else if (Array.isArray(c.blocked_domains) && c.blocked_domains.length) t.blocked_domains = c.blocked_domains;
    if (name === "web_search" && ort && Object.keys(ort).length > 1) t.user_location = ort;
    if (name === "web_fetch") { if (c.max_content_tokens) t.max_content_tokens = c.max_content_tokens; if (c.citations) t.citations = { enabled: true }; }
    aus.push(t);
  }
  return aus;
}

// ---------------------------------------------------------------- Datenbank
const db = new DatabaseSync(path.join(DATEN, "daten.sqlite"));
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS docs (path TEXT PRIMARY KEY, coll TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, version INTEGER NOT NULL, updated INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS docs_coll ON docs(coll);
CREATE TABLE IF NOT EXISTS leases (path TEXT PRIMARY KEY, holder TEXT, expires INTEGER);
CREATE TABLE IF NOT EXISTS assets (id TEXT PRIMARY KEY, type TEXT, size INTEGER, created TEXT);`);
const SEG = /^[A-Za-z0-9_\-.~:@+]{1,200}$/;
function pfadPruefen(p, gerade) {
  const s = String(p).split("/");
  if (!p || s.length > 16 || Buffer.byteLength(p) > 1000 || s.some(x => !SEG.test(x) || x === "." || x === "..")) throw fehler("invalid_argument", "Pfad ungültig: " + p);
  if ((s.length % 2 === 0) !== gerade) throw fehler("invalid_argument", (gerade ? "Dokument" : "Sammlung") + "pfad mit falscher Segmentzahl: " + p);
  return s;
}
const fehler = (code, message) => Object.assign(new Error(message), { code });
const zeile = (p) => db.prepare("SELECT body, version FROM docs WHERE path = ?").get(p);
function mischen(a, b) {
  const o = { ...a };
  for (const [k, v] of Object.entries(b)) o[k] = v && typeof v === "object" && !Array.isArray(v) && o[k] && typeof o[k] === "object" && !Array.isArray(o[k]) ? mischen(o[k], v) : v;
  return o;
}
function schreiben(p, body) {
  const s = pfadPruefen(p, true), json = JSON.stringify(body);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw fehler("invalid_argument", "Dokument muss ein Objekt sein");
  if (Buffer.byteLength(json) > 256 * 1024) throw fehler("invalid_argument", "Dokument größer als 256 KiB");
  const alt = zeile(p), v = (alt ? alt.version : 0) + 1;
  db.prepare("INSERT INTO docs(path,coll,id,body,version,updated) VALUES(?,?,?,?,?,?) ON CONFLICT(path) DO UPDATE SET body=excluded.body, version=excluded.version, updated=excluded.updated")
    .run(p, s.slice(0, -1).join("/"), s[s.length - 1], json, v, Date.now());
  melden({ t: "db", path: p, coll: s.slice(0, -1).join("/") });
  if (s[0] === "le_logbuch" && s.length === 2) logbuchBald();
  return v;
}
function vergleich(a, op, b) {
  switch (op) {
    case "==": return JSON.stringify(a) === JSON.stringify(b);
    case "!=": return a !== undefined && JSON.stringify(a) !== JSON.stringify(b);
    case "<": return a !== undefined && a < b; case "<=": return a !== undefined && a <= b;
    case ">": return a !== undefined && a > b; case ">=": return a !== undefined && a >= b;
    case "in": return Array.isArray(b) && b.some(x => JSON.stringify(x) === JSON.stringify(a));
    case "not-in": return a !== undefined && Array.isArray(b) && !b.some(x => JSON.stringify(x) === JSON.stringify(a));
    case "array-contains": return Array.isArray(a) && a.some(x => JSON.stringify(x) === JSON.stringify(b));
    default: throw fehler("invalid_argument", "Operator unbekannt: " + op);
  }
}
const DB_OPS = {
  get({ path: p }) { pfadPruefen(p, true); const r = zeile(p); return r ? { exists: true, data: JSON.parse(r.body), version: r.version } : { exists: false }; },
  set({ path: p, data }) { return { version: schreiben(p, data) }; },
  update({ path: p, data }) {
    const r = zeile(p); if (!r) throw fehler("invalid_argument", "update: Dokument existiert nicht: " + p);
    return { version: schreiben(p, mischen(JSON.parse(r.body), data || {})) };
  },
  delete({ path: p }) {
    const s = pfadPruefen(p, true);
    if (db.prepare("DELETE FROM docs WHERE path = ?").run(p).changes) melden({ t: "db", path: p, coll: s.slice(0, -1).join("/") });
    return {};
  },
  query({ coll, where = [], orderBy = null, limit = null }) {
    pfadPruefen(coll, false);
    if (where.length > 10) throw fehler("invalid_argument", "höchstens 10 Filter");
    let rows = db.prepare("SELECT id, body, version FROM docs WHERE coll = ? ORDER BY id").all(coll).map(r => ({ id: r.id, data: JSON.parse(r.body), version: r.version }));
    for (const [f, op, v] of where) rows = rows.filter(r => vergleich(r.data[f], op, v));
    if (orderBy) {
      const [f, dir] = orderBy, m = dir === "desc" ? -1 : 1;
      rows.sort((x, y) => { const a = x.data[f], b = y.data[f]; if (a === undefined) return b === undefined ? 0 : 1; if (b === undefined) return -1; return a < b ? -m : a > b ? m : 0; });
    }
    if (limit) rows = rows.slice(0, Math.max(1, Math.min(1000, limit | 0)));
    return { docs: rows };
  },
  acquire({ path: p, holder, ttlMs, data }) {
    pfadPruefen(p, true);
    const jetzt = Date.now(), ttl = Math.min(600000, Math.max(1000, ttlMs || 30000));
    const l = db.prepare("SELECT holder, expires FROM leases WHERE path = ?").get(p);
    if (l && l.expires > jetzt && l.holder !== holder) return { acquired: false, expiresAt: new Date(l.expires).toISOString() };
    db.prepare("INSERT INTO leases(path,holder,expires) VALUES(?,?,?) ON CONFLICT(path) DO UPDATE SET holder=excluded.holder, expires=excluded.expires").run(p, holder, jetzt + ttl);
    const r = zeile(p), v = schreiben(p, mischen(r ? JSON.parse(r.body) : {}, data || {}));
    return { acquired: true, version: v, expiresAt: new Date(jetzt + ttl).toISOString(), holder };
  },
};

// Startdaten (Schnappschuss aus Claude) beim ersten Start einspielen
function seedEinspielen(erzwingen) {
  const dir = path.join(WURZEL, "seed/db");
  if (!fs.existsSync(dir)) return 0;
  if (!erzwingen && db.prepare("SELECT COUNT(*) n FROM docs").get().n > 0) return 0;
  if (erzwingen) { db.exec("DELETE FROM docs"); try { db.exec("DELETE FROM inhalte"); } catch (e) { /* Tabelle noch nicht angelegt */ } }   // Inhalte aus Dateien danach neu einspielen
  let n = 0;
  const lauf = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) lauf(p);
    else if (e.name.endsWith(".json")) {
      const rel = path.relative(dir, p).split(path.sep).join("/").replace(/\.json$/, "").replace(/^data\/users\/me\//, "data/users/" + BENUTZER.id + "/");
      try { let b = JSON.parse(fs.readFileSync(p, "utf8")); if (b && b.data && b.id && Object.keys(b).length <= 4 && typeof b.version === "number") b = b.data; schreiben(rel, b); n++; }
      catch (e) { console.error("Startdaten übersprungen:", rel, e.message); }
    }
  } };
  lauf(dir);
  const aj = path.join(WURZEL, "seed/assets.json");
  if (fs.existsSync(aj)) for (const a of JSON.parse(fs.readFileSync(aj, "utf8"))) {
    const q = path.join(WURZEL, "seed/assets", a.datei);
    if (fs.existsSync(q)) { fs.copyFileSync(q, path.join(DATEN, "assets", a.id)); db.prepare("INSERT OR REPLACE INTO assets VALUES(?,?,?,?)").run(a.id, a.type, fs.statSync(q).size, a.created || new Date().toISOString()); }
  }
  return n;
}

// ---------------------------------------------------------------- Inhalte als Dateien (für Coding-Assistenten in der IDE)
// inhalte/db/<sammlung…>/<id>.json  → genau dieses Dokument in der Datenbank (data/users/me/… = eigener Bereich)
// inhalte/<anderes>/…               → über inhalte/adapter.mjs in Dokumente der App übersetzt (vom Export für die App geschrieben)
// Eingespielt bei jedem Start und live bei jeder Änderung. Wird eine Datei gelöscht, verschwinden ihre Dokumente,
// sofern die App sie seither nicht geändert hat.
const INHALTE = path.join(WURZEL, "inhalte");
db.exec("CREATE TABLE IF NOT EXISTS inhalte (datei TEXT PRIMARY KEY, hash TEXT, docs TEXT)");
let ADAPTER = null;
async function adapterLaden() {
  const f = path.join(INHALTE, "adapter.mjs");
  if (!fs.existsSync(f)) { ADAPTER = null; return; }
  try { ADAPTER = await import(f + "?v=" + fs.statSync(f).mtimeMs); } catch (e) { ADAPTER = null; console.error("inhalte/adapter.mjs fehlerhaft:", e.message); }
}
function inhaltDateien() {
  const aus = [];
  const lauf = (d) => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "README.md" || e.name === "adapter.mjs" || e.name === "schema") continue;
    const p = path.join(d, e.name); if (e.isDirectory()) lauf(p); else aus.push(path.relative(INHALTE, p).split(path.sep).join("/"));
  } };
  lauf(INHALTE); return aus;
}
async function inhaltZuDocs(rel) {
  const roh = fs.readFileSync(path.join(INHALTE, rel));
  if (rel.startsWith("db/")) {
    if (!rel.endsWith(".json")) return [];
    const p = meP(rel.slice(3).replace(/\.json$/, ""));
    return [{ path: p, data: JSON.parse(roh.toString("utf8")) }];
  }
  if (!ADAPTER || typeof ADAPTER.einspielen !== "function") return [];
  let json; if (rel.endsWith(".json")) json = JSON.parse(roh.toString("utf8"));
  const r = await ADAPTER.einspielen({ rel, text: roh.toString("utf8"), json, bytes: roh, benutzer: BENUTZER.id, lesen: (p) => DB_OPS.get({ path: meP(p) }) });
  return (r || []).map(d => ({ path: meP(d.path), data: d.data }));
}
let inhalteLaeuft = Promise.resolve();
function inhalteEinspielen(grund) {
  inhalteLaeuft = inhalteLaeuft.then(async () => {
    await adapterLaden();
    const da = new Set(inhaltDateien()), bekannt = new Map(db.prepare("SELECT * FROM inhalte").all().map(r => [r.datei, r]));
    let neu = 0, weg = 0, fehl = 0;
    for (const rel of da) {
      const hash = crypto.createHash("sha256").update(fs.readFileSync(path.join(INHALTE, rel))).update(ADAPTER && !rel.startsWith("db/") ? String(fs.statSync(path.join(INHALTE, "adapter.mjs")).mtimeMs) : "").digest("hex");
      const alt = bekannt.get(rel); if (alt && alt.hash === hash) continue;
      try {
        const docs = await inhaltZuDocs(rel), versionen = {};
        for (const d of docs) versionen[d.path] = schreiben(d.path, d.data);
        const vorher = alt ? JSON.parse(alt.docs) : {};
        for (const [p, v] of Object.entries(vorher)) if (!(p in versionen)) { const z = zeile(p); if (z && z.version === v) { DB_OPS.delete({ path: p }); weg++; } }
        db.prepare("INSERT OR REPLACE INTO inhalte VALUES(?,?,?)").run(rel, hash, JSON.stringify(versionen)); neu += docs.length;
      } catch (e) { fehl++; console.error("✕ inhalte/" + rel + ": " + e.message); }
    }
    for (const [rel, alt] of bekannt) if (!da.has(rel)) {
      for (const [p, v] of Object.entries(JSON.parse(alt.docs))) { const z = zeile(p); if (z && z.version === v) { DB_OPS.delete({ path: p }); weg++; } }
      db.prepare("DELETE FROM inhalte WHERE datei = ?").run(rel);
    }
    if (neu || weg || fehl) console.log(`📥 Inhalte aus Dateien (${grund}): ${neu} eingespielt, ${weg} entfernt${fehl ? ", " + fehl + " fehlerhaft" : ""}`);
  }).catch(e => console.error("Inhalte:", e.message));
  return inhalteLaeuft;
}
function inhalteBeobachten() {
  if (!fs.existsSync(INHALTE)) return;
  let t = null;
  try { fs.watch(INHALTE, { recursive: true }, () => { clearTimeout(t); t = setTimeout(() => inhalteEinspielen("geändert"), 400); }); }
  catch (e) { setInterval(() => inhalteEinspielen("Abgleich"), 5000).unref(); }
}

// ---------------------------------------------------------------- Logbuch (Zwilling): logbuch/*/<id>.md ↔ Sammlung le_logbuch
// Jede Änderung, die eine Fassung erhält, steht als Prompt im Logbuch. Lokale Einträge schreibt der Coding-Assistent
// (node runtime/logbuch.mjs neu …) nach logbuch/lokal/; Einträge aus Claude kommen über den Abgleich (Bereich „Änderungen“)
// in die Datenbank und erscheinen hier als Dateien in logbuch/aus-claude/. Je Eintrag gewinnt die neuere Fassung.
const LOGBUCH = path.join(WURZEL, "logbuch");
db.exec("CREATE TABLE IF NOT EXISTS logbuch_sync (id TEXT PRIMARY KEY, hash TEXT)");   // Stand beim letzten Abgleich Datei ↔ Datenbank
let LBF = null;
// Abgleich je Eintrag mit dem zuletzt gemeinsamen Stand: Hat sich nur die Datei geändert, gewinnt sie; nur die Datenbank,
// gewinnt diese; beide: der neuere Kopf-Zeitstempel. Eine gelöschte Datei (oder ein gelöschtes Dokument) löscht die andere
// Seite nur, wenn dort seit dem letzten Abgleich nichts geändert wurde. Unlesbare Dateien werden nie überschrieben.
async function logbuchSpiegeln() {
  if (!fs.existsSync(LOGBUCH)) return;
  try {
    LBF = LBF || await import(path.join(RUNTIME, "logbuch-format.mjs"));
    const h = (d) => { const n = LBF.alsDokument(d); n.am = d.am || ""; n.prompt = String(n.prompt || "").replace(/\s+$/, ""); return crypto.createHash("sha256").update(JSON.stringify(n)).digest("hex"); };
    const dateien = new Map(), unlesbar = new Set();
    for (const ordner of ["lokal", "aus-claude"]) {
      const d = path.join(LOGBUCH, ordner); if (!fs.existsSync(d)) continue;
      for (const n of fs.readdirSync(d)) if (n.endsWith(".md")) {
        const f = path.join(d, n), e = LBF.lesen(fs.readFileSync(f, "utf8"));
        if (!e || !e.id) { unlesbar.add(n.slice(0, -3)); console.error("Logbuch: " + path.relative(WURZEL, f) + " ist nicht lesbar (Kopf zwischen --- fehlt?) – bleibt unberührt."); continue; }
        if (dateien.has(e.id)) { console.error("Logbuch: Eintrag " + e.id + " gibt es doppelt – " + path.relative(WURZEL, f) + " wird übergangen."); continue; }
        dateien.set(e.id, { f, e });
      }
    }
    const docs = new Map(DB_OPS.query({ coll: "le_logbuch" }).docs.map((x) => [x.id, x.data]));
    const sync = new Map(db.prepare("SELECT id, hash FROM logbuch_sync").all().map((r) => [r.id, r.hash]));
    const merke = (id, hh) => (hh ? db.prepare("INSERT OR REPLACE INTO logbuch_sync VALUES(?,?)").run(id, hh) : db.prepare("DELETE FROM logbuch_sync WHERE id = ?").run(id));
    const dateiSchreiben = (id, d, alt) => {
      const f = alt || path.join(LOGBUCH, d.herkunft === "lokal" ? "lokal" : "aus-claude", id + ".md");
      fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, LBF.schreiben({ ...d, id }));
    };
    for (const id of new Set([...dateien.keys(), ...docs.keys()])) {
      if (unlesbar.has(id)) continue;
      const x = dateien.get(id), d = docs.get(id), hs = sync.get(id);
      const hf = x ? h(x.e) : null, hd = d ? h(d) : null;
      if (hf && hf === hd) { if (hs !== hf) merke(id, hf); continue; }
      if (x && !d) {
        if (hs && hf === hs) { fs.rmSync(x.f, { force: true }); merke(id, null); }          // in der App gelöscht, Datei unverändert
        else { schreiben("le_logbuch/" + id, { ...LBF.alsDokument(x.e), geaendert: x.e.geaendert || Date.now() }); merke(id, hf); }
        continue;
      }
      if (d && !x) {
        if (hs && hd === hs) { DB_OPS.delete({ path: "le_logbuch/" + id }); merke(id, null); }  // Datei gelöscht, Dokument unverändert
        else { dateiSchreiben(id, d); merke(id, hd); }
        continue;
      }
      const dateiNeu = hf !== hs, dbNeu = hd !== hs;
      const dateiGewinnt = dateiNeu && !dbNeu ? true : dbNeu && !dateiNeu ? false : (x.e.geaendert || 0) >= (d.geaendert || 0);
      if (dateiGewinnt) { schreiben("le_logbuch/" + id, { ...LBF.alsDokument(x.e), geaendert: Math.max(x.e.geaendert || 0, dateiNeu && !dbNeu ? Date.now() : 0, d.geaendert || 0) }); merke(id, hf); }
      else { dateiSchreiben(id, d, x.f); merke(id, hd); }
      if (dateiNeu && dbNeu) console.log("📒 Logbuch " + id + ": in Datei und App geändert – " + (dateiGewinnt ? "Datei" : "App") + " gewinnt (neuerer Zeitstempel).");
    }
  } catch (e) { console.error("Logbuch:", e.message); }
}
let logbuchT = null;
const logbuchBald = () => { clearTimeout(logbuchT); logbuchT = setTimeout(logbuchSpiegeln, 300); };

// ---------------------------------------------------------------- Ereignisse (SSE)
const KLIENTEN = new Set();
function melden(e) { const s = "data: " + JSON.stringify(e) + "\n\n"; for (const k of KLIENTEN) { try { k.res.write(s); } catch (x) { /* weg */ } } }
const RAEUME = new Map(); // name -> Map(peer -> {presence, updatedAt, tab})
function raum(n) { if (!RAEUME.has(n)) RAEUME.set(n, new Map()); return RAEUME.get(n); }
const peersVon = (n) => [...raum(n)].map(([peer, v]) => ({ peer, presence: v.presence, updatedAt: v.updatedAt }));

// ---------------------------------------------------------------- API-Schlüssel
function sh(cmd, args, input) {
  return new Promise((ok) => { const p = execFile(cmd, args, { timeout: 8000 }, (e, out) => ok(e ? null : String(out).trim())); if (input != null) { p.stdin.end(input); } });
}
async function schluessel() {
  if (process.env[KEYENV]) return { key: process.env[KEYENV], quelle: "Umgebungsvariable " + KEYENV };
  if (MAC) { const k = await sh("security", ["find-generic-password", "-s", "LocalExport", "-a", KONTO, "-w"]); if (k) return { key: k, quelle: "Schlüsselbund" + (EIGEN ? " (eigener Schlüssel „" + KONTO + "“)" : "") }; }
  try { const k = fs.readFileSync(KEYDATEI, "utf8").trim(); if (k) return { key: k, quelle: "Datei" }; } catch (e) { /* keiner */ }
  return null;
}
async function schluesselSetzen(k) {
  k = String(k || "").trim();
  if (!/^sk-ant-[A-Za-z0-9_\-]{20,}$/.test(k)) throw fehler("invalid_argument", "Das sieht nicht wie ein Anthropic-API-Schlüssel aus (sk-ant-…).");
  if (MAC) { const r = await sh("security", ["add-generic-password", "-U", "-s", "LocalExport", "-a", KONTO, "-l", EIGEN ? "Local Export – " + CFG.name + " (eigener Schlüssel)" : "Local Export – Anthropic API", "-w", k]); if (r !== null) return "Schlüsselbund" + (EIGEN ? " (nur " + CFG.name + ")" : ""); }
  fs.mkdirSync(path.dirname(KEYDATEI), { recursive: true }); fs.writeFileSync(KEYDATEI, k, { mode: 0o600 }); return "Datei";
}

// ---------------------------------------------------------------- Anthropic Messages API
function apiFehler(status, text) {
  if (status === 401 || status === 403) return { code: "not_granted", message: "API-Schlüssel abgelehnt (" + status + ")" };
  if (status === 429) return { code: "rate_limited", message: "Zu viele Anfragen oder Kontingent erschöpft" };
  if (status === 400 && /too long|too many tokens|prompt is too long/i.test(text)) return { code: "prompt_too_large", message: text.slice(0, 300) };
  if (status === 400) return { code: "invalid_request", message: text.slice(0, 300) };
  return { code: "upstream_error", message: "API-Fehler " + status + ": " + text.slice(0, 200) };
}
// Ein Aufruf mit Streaming; ruft beiText(delta) auf und liefert {content, stop_reason}
async function anfrage(body, { beiText, signal } = {}) {
  const k = await schluessel();
  if (!k) throw { code: "kein_schluessel", message: EIGEN ? "Kein eigener API-Schlüssel für " + CFG.name + " hinterlegt" : "Kein Anthropic-API-Schlüssel hinterlegt" };
  const r = await fetch(API + "/v1/messages", { method: "POST", signal, headers: { "content-type": "application/json", "x-api-key": k.key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ ...body, stream: true }) }).catch((e) => { throw signal && signal.aborted ? { code: "cancelled", message: "abgebrochen" } : { code: "upstream_error", message: String(e.message || e) }; });
  if (!r.ok) throw apiFehler(r.status, await r.text());
  const bloecke = []; let stop = null, puffer = "", usage = {};
  const dec = new TextDecoder();
  try {
  for await (const teil of r.body) {
    puffer += dec.decode(teil, { stream: true });
    let i;
    while ((i = puffer.indexOf("\n\n")) >= 0) {
      const ev = puffer.slice(0, i); puffer = puffer.slice(i + 2);
      const d = ev.split("\n").filter(l => l.startsWith("data:")).map(l => l.slice(5).trim()).join("");
      if (!d) continue;
      let e; try { e = JSON.parse(d); } catch (x) { continue; }
      if (e.type === "message_start") usage = verbrauchMischen(usage, e.message && e.message.usage);
      else if (e.type === "content_block_start") bloecke[e.index] = { ...e.content_block, _json: "" };
      else if (e.type === "content_block_delta") {
        const b = bloecke[e.index], dl = e.delta;
        if (dl.type === "text_delta") { b.text = (b.text || "") + dl.text; if (beiText) beiText(dl.text); }
        else if (dl.type === "input_json_delta") b._json += dl.partial_json;
        else if (dl.type === "thinking_delta") b.thinking = (b.thinking || "") + dl.thinking;
        else if (dl.type === "citations_delta") (b.citations = b.citations || []).push(dl.citation);
        else if (dl.type === "signature_delta") b.signature = (b.signature || "") + dl.signature;
      } else if (e.type === "content_block_stop") { const b = bloecke[e.index]; if (b && (b.type === "tool_use" || b.type === "server_tool_use")) { try { b.input = b._json ? JSON.parse(b._json) : {}; } catch (x) { b.input = {}; } } }
      else if (e.type === "message_delta") { stop = e.delta && e.delta.stop_reason || stop; usage = verbrauchMischen(usage, e.usage); }
      else if (e.type === "error") throw { code: e.error && e.error.type === "overloaded_error" ? "upstream_error" : "upstream_error", message: (e.error && e.error.message) || "Stream-Fehler" };
    }
  }
  } catch (x) { if (x && typeof x === "object") try { x.usage = usage; } catch (y) { /* - */ } throw x; }   // Abbruch kostet auch
  return { content: bloecke.filter(Boolean).map(({ _json, ...b }) => b), stop_reason: stop, usage };
}

// Wie anfrage, setzt aber nach stop_reason "pause_turn" (lange Websuchen) selbst fort und liefert einen Assistenten-Zug.
// usage ist die Summe aller Teilaufrufe dieses Zugs.
async function anfrageGanz(body, opt = {}) {
  let inhalt = [], r = null, usage = {};
  for (let i = 0; i < 6; i++) {
    const msgs = inhalt.length ? [...body.messages, { role: "assistant", content: inhalt }] : body.messages;
    try { r = await anfrage({ ...body, messages: msgs }, opt); }
    catch (e) { const u = { ...usage }; for (const [k, v] of Object.entries((e && e.usage) || {})) u[k] = (u[k] || 0) + v; if (e && typeof e === "object") try { e.usage = u; } catch (y) { /* - */ } throw e; }
    inhalt = inhalt.concat(r.content);
    for (const [k, v] of Object.entries(r.usage || {})) usage[k] = (usage[k] || 0) + v;
    if (r.stop_reason !== "pause_turn") break;
  }
  return { content: inhalt, stop_reason: r.stop_reason === "pause_turn" ? "end_turn" : r.stop_reason, usage };
}

// ---------------------------------------------------------------- Token-Anzeige
// Je Claude-Aufruf eine Zeile in der Server-Konsole (bei der .app: ~/Library/Logs/LocalExport-<slug>.log), nur gewichtete
// Tokens wie Chat-Kosten (Eingabe 1, Cache lesen 0,1, Cache schreiben 2, Ausgabe 5): „🪙 12.345 gew. Tokens · <Stelle> · Summe …“
const GEWICHT = { input_tokens: 1, cache_read_input_tokens: 0.1, cache_creation_input_tokens: 2, output_tokens: 5 };
let gewSumme = 0;
function verbrauchMischen(alt, neu) {   // message_delta liefert Zählerstände, keinen Zuwachs
  const o = { ...alt };
  for (const k of Object.keys(GEWICHT)) if (neu && typeof neu[k] === "number") o[k] = Math.max(o[k] || 0, neu[k]);
  return o;
}
const gewichtet = (u) => Math.round(Object.entries(GEWICHT).reduce((s, [k, g]) => s + g * ((u && u[k]) || 0), 0));
function zahlDe(n) {
  if (n >= 1e6) return (Math.round(n / 1e4) / 100).toFixed(2).replace(".", ",") + " Mio.";
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}
function tokensZeigen(usage, stelle) {
  const g = gewichtet(usage); gewSumme += g;
  console.log("🪙 " + zahlDe(g) + " gew. Tokens · " + (String(stelle || "").replace(/\s+/g, " ").trim().slice(0, 160) || "unbekannte Stelle") + " · Summe " + zahlDe(gewSumme));
  return { gew: g, summe: gewSumme, zeile: zahlDe(g) + " gew. Tokens · Summe " + zahlDe(gewSumme) };
}
const nutzung = (inhalt) => inhalt.filter(b => b.type === "server_tool_use").map(b => b.name);

// ---------------------------------------------------------------- Skill-Brücke
// Knöpfe, die in Claude einen neuen Chat mit „/skill …“ öffnen, laufen hier lokal: Der Skill-Text aus skills/<name>/SKILL.md
// wird mit Claude über die API ausgeführt; Werkzeuge sind ArtifactData (diese lokale Datenbank) und Artifact read (App-Dateien).
const BRUECKE_TOOLS = [
  { name: "ArtifactData", description: "Liest und schreibt die Datenbank DIESER App (lokal). Gleiche Felder wie im Claude-Werkzeug ArtifactData; `url` wird ignoriert. action: get|list|query|set|update|delete|batch.",
    input_schema: { type: "object", properties: { action: { type: "string" }, url: { type: "string" }, collection: { type: "string" }, doc_id: { type: "string" }, data: { type: "object" }, query: { type: "object" }, if_version: { type: "integer" }, writes: { type: "array" } }, required: ["action"] } },
  { name: "Artifact", description: "Nur action \"read\": liest eine Datei der App (path, z. B. \"index.html\").", input_schema: { type: "object", properties: { action: { type: "string" }, path: { type: "string" }, url: { type: "string" } }, required: ["action"] } },
];
const meP = (c) => String(c || "").replace(/^data\/users\/me(\/|$)/, "data/users/" + BENUTZER.id + "$1");
function artifactData(i) {
  const c = meP(i.collection), p = c && i.doc_id ? c + "/" + i.doc_id : null;
  const pin = (pp, v) => { const r = zeile(pp); if (r && v != null && r.version !== v) throw fehler("version_mismatch", "Version " + r.version + " statt " + v); if (r && v == null) throw fehler("version_required", "if_version fehlt; Dokument existiert (Version " + r.version + ")"); };
  switch (i.action) {
    case "get": { const r = DB_OPS.get({ path: p }); return r.exists ? { id: i.doc_id, data: r.data, version: r.version } : "No document"; }
    case "list": case "query": { const q = i.query || {}; return DB_OPS.query({ coll: c, where: q.where || [], orderBy: q.order_by ? [q.order_by.field, q.order_by.direction] : null, limit: q.limit || 100 }).docs; }
    case "set": pin(p, i.if_version); return DB_OPS.set({ path: p, data: i.data });
    case "update": pin(p, i.if_version); return DB_OPS.update({ path: p, data: i.data });
    case "delete": pin(p, i.if_version); return DB_OPS.delete({ path: p });
    case "batch": return (i.writes || []).map(w => artifactData({ ...w, action: w.op }));
    default: throw fehler("invalid_argument", "action unbekannt: " + i.action);
  }
}
async function bruecke(prompt, job) {
  const log = (s, extra) => { job.status = s; Object.assign(job, extra || {}); fs.writeFileSync(path.join(DATEN, "bruecke", job.id + ".json"), JSON.stringify(job, null, 1)); melden({ t: "bruecke", job: { id: job.id, skill: job.skill, status: job.status, meldung: job.meldung || "" } }); };
  try {
    const sp = path.join(WURZEL, "skills", job.skill, "SKILL.md");
    const skill = fs.readFileSync(sp, "utf8");
    const system = "Du führst in einer lokal laufenden Kopie der App »" + CFG.name + "« (außerhalb von claude.ai) den folgenden Skill aus. " +
      "Verfügbar sind die Werkzeuge ArtifactData (die Datenbank dieser App; jede Artefakt-URL meint diese App) und Artifact (nur read)" +
      (serverWerkzeuge("bruecke").length ? ", dazu " + serverWerkzeuge("bruecke").map(t => t.name).join(" und ") + " (heißen im Skill-Text WebSearch bzw. WebFetch)" : "") + ". " +
      "Schritte, die andere Werkzeuge, Skills, Skripte oder Artefakte brauchen (Bash, Skill, Chat-Kosten, Registry, Veröffentlichen), entfallen ersatzlos. " +
      "Arbeite ohne Rückfragen und beende mit einer kurzen Zusammenfassung auf Deutsch.\n\n<skill name=\"" + job.skill + "\">\n" + skill + "\n</skill>";
    const msgs = [{ role: "user", content: prompt }];
    log("in_arbeit");
    for (let runde = 0; runde < 40; runde++) {
      const anf = { model: await modellAufloesen(MOD.bruecke), max_tokens: 64000, system, tools: [...BRUECKE_TOOLS, ...serverWerkzeuge("bruecke")], messages: msgs };
      denkenSetzen(anf, "bruecke");
      const r = await anfrageGanz(anf);
      job.gewTokens = (job.gewTokens || 0) + tokensZeigen(r.usage, "Skill " + job.skill + " (Skill-Brücke) · Runde " + (runde + 1)).gew;
      job.websuchen = (job.websuchen || 0) + nutzung(r.content).length;
      msgs.push({ role: "assistant", content: r.content });
      if (r.stop_reason !== "tool_use") { log("fertig", { meldung: r.content.filter(b => b.type === "text").map(b => b.text).join("\n").slice(-2000) }); return; }
      const res = [];
      for (const b of r.content.filter(x => x.type === "tool_use")) {
        let out, err = false;
        try {
          if (b.name === "ArtifactData") out = artifactData(b.input);
          else if (b.name === "Artifact" && b.input.action === "read") { const f = path.resolve(APP, b.input.path || "index.html"); if (!f.startsWith(APP)) throw fehler("invalid_argument", "Pfad außerhalb der App"); out = fs.readFileSync(f, "utf8").slice(0, 200000); }
          else throw fehler("invalid_argument", "Werkzeug lokal nicht verfügbar");
        } catch (e) { out = "Error: " + (e.code ? e.code + ": " : "") + e.message; err = true; }
        res.push({ type: "tool_result", tool_use_id: b.id, content: typeof out === "string" ? out : JSON.stringify(out).slice(0, 100000), is_error: err });
      }
      msgs.push({ role: "user", content: res });
    }
    log("fehler", { meldung: "Zu viele Runden" });
  } catch (e) {
    if (e && e.usage && gewichtet(e.usage)) tokensZeigen(e.usage, "Skill " + job.skill + " (Skill-Brücke, abgebrochen)");
    log("fehler", { meldung: (e.code ? e.code + ": " : "") + (e.message || String(e)) });
  }
}

// ---------------------------------------------------------------- CDN-Zwischenspeicher (offline nach dem ersten Laden)
const CDN = ["cdnjs.cloudflare.com", "cdn.jsdelivr.net", "unpkg.com", "cdn.tailwindcss.com", "code.jquery.com", "fonts.googleapis.com", "fonts.gstatic.com"];
const CDN_RE = new RegExp("https://(" + CDN.map(h => h.replace(/\./g, "\\.")).join("|") + ")/", "g");
const umschreiben = (s) => s.replace(CDN_RE, "/__le/cdn/$1/");
async function cdnHolen(req, res, rest) {
  const h = crypto.createHash("sha256").update(rest).digest("hex").slice(0, 32), f = path.join(DATEN, "cdn", h), meta = f + ".json";
  if (!fs.existsSync(f)) {
    try {
      const r = await fetch("https://" + rest, { headers: { "user-agent": req.headers["user-agent"] || "Mozilla/5.0" } });
      if (!r.ok) { res.writeHead(r.status); return res.end(); }
      let buf = Buffer.from(await r.arrayBuffer()); const ct = r.headers.get("content-type") || "application/octet-stream";
      if (/css|javascript/.test(ct)) buf = Buffer.from(umschreiben(buf.toString("utf8")));
      fs.writeFileSync(f, buf); fs.writeFileSync(meta, JSON.stringify({ ct }));
    } catch (e) { res.writeHead(502); return res.end("offline und nicht zwischengespeichert: " + rest); }
  }
  res.writeHead(200, { "content-type": JSON.parse(fs.readFileSync(meta, "utf8")).ct, "cache-control": "max-age=31536000" });
  fs.createReadStream(f).pipe(res);
}

// ---------------------------------------------------------------- HTTP
const TYPEN = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".mp4": "video/mp4", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".pdf": "application/pdf", ".txt": "text/plain; charset=utf-8", ".md": "text/markdown; charset=utf-8", ".wasm": "application/wasm", ".glb": "model/gltf-binary", ".gltf": "model/gltf+json" };
const SKELETT = '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}</style></head><body>';
function seiteAufbereiten(html) {
  if (!/^\s*<!doctype/i.test(html)) html = SKELETT + html + "</body></html>";
  const tag = '<script src="/__le/claude-local.js"></script>';
  html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + tag) : tag + html;
  return umschreiben(html);
}
const lesenKoerper = (req, max = 64 * 1024 * 1024) => new Promise((ok, nein) => { const t = []; let n = 0; req.on("data", c => { n += c.length; if (n > max) { nein(fehler("invalid_argument", "zu groß")); req.destroy(); } else t.push(c); }); req.on("end", () => ok(Buffer.concat(t))); req.on("error", nein); });
const json = (res, code, o) => { res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); res.end(JSON.stringify(o)); };
const JOBS = new Map();

async function bedienen(req, res) {
  const u = new URL(req.url, "http://x"), p = decodeURIComponent(u.pathname);
  if (req.headers.host && !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host)) { res.writeHead(403); return res.end(); } // nur lokal, gegen DNS-Rebinding
  if (p.startsWith("/__le/") && req.method === "POST" && req.headers.origin && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(req.headers.origin)) return json(res, 403, { code: "forbidden" });
  try {
    if (p === "/__le/claude-local.js") { res.writeHead(200, { "content-type": TYPEN[".js"], "cache-control": "no-store" }); return res.end(fs.readFileSync(path.join(RUNTIME, "claude-local.js"), "utf8").replace("__LE_KONFIG__", JSON.stringify({ name: CFG.name, slug: SLUG, capabilities: CFG.capabilities || {}, benutzer: BENUTZER, modelle: MOD, bruecke: (CFG.bruecke && CFG.bruecke.skills) || [], links: CFG.links || {}, schluessel: { eigener: EIGEN, konto: KONTO } }))); }
    if (p === "/__le/events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" }); res.write(": ok\n\n");
      const k = { res, tab: u.searchParams.get("tab") || "" }; KLIENTEN.add(k);
      const ping = setInterval(() => res.write(": ping\n\n"), 20000);
      req.on("close", () => { clearInterval(ping); KLIENTEN.delete(k); for (const [n, m] of RAEUME) for (const [peer, v] of m) if (v.tab === k.tab) { m.delete(peer); melden({ t: "peers", raum: n, peers: peersVon(n) }); } });
      return;
    }
    if (p === "/__le/einstellungen.json") return json(res, 200, einstellungen());
    if (p === "/__le/info") { const k = await schluessel(); return json(res, 200, { name: CFG.name, slug: SLUG, schluessel: k ? k.quelle : null, eigenerSchluessel: EIGEN, konto: KONTO, daten: DATEN, quelle: CFG.quelle || null }); }
    if (p.startsWith("/__le/cdn/")) return cdnHolen(req, res, p.slice(10) + u.search);
    if (p.startsWith("/_blob/")) {
      const id = p.slice(7).replace(/[^A-Za-z0-9_-]/g, ""), a = db.prepare("SELECT * FROM assets WHERE id = ?").get(id);
      if (!a) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "content-type": a.type }); return fs.createReadStream(path.join(DATEN, "assets", id)).pipe(res);
    }
    if (req.method === "POST" || req.method === "DELETE") {
      const roh = await lesenKoerper(req);
      if (p === "/__le/assets" && req.method === "POST") {
        const id = crypto.randomBytes(16).toString("hex"), type = String(req.headers["content-type"] || "application/octet-stream").split(";")[0];
        fs.writeFileSync(path.join(DATEN, "assets", id), roh); const created = new Date().toISOString();
        db.prepare("INSERT INTO assets VALUES(?,?,?,?)").run(id, type, roh.length, created);
        return json(res, 200, { id, url: "/_blob/" + id, sizeBytes: roh.length, contentType: type });
      }
      const b = roh.length ? JSON.parse(roh.toString("utf8")) : {};
      if (p === "/__le/db") { const f = DB_OPS[b.op]; if (!f) throw fehler("invalid_argument", "op unbekannt"); return json(res, 200, f(b)); }
      if (p === "/__le/key") { if (req.method === "DELETE") { if (MAC) await sh("security", ["delete-generic-password", "-s", "LocalExport", "-a", KONTO]); try { fs.unlinkSync(KEYDATEI); } catch (e) { /* - */ } return json(res, 200, {}); } return json(res, 200, { quelle: await schluesselSetzen(b.key) }); }
      if (p === "/__le/assets/delete") { const a = db.prepare("DELETE FROM assets WHERE id = ?").run(String(b.id)); try { fs.unlinkSync(path.join(DATEN, "assets", String(b.id).replace(/[^A-Za-z0-9_-]/g, ""))); } catch (e) { /* - */ } return json(res, 200, { deleted: a.changes > 0 }); }
      if (p === "/__le/assets/list") return json(res, 200, { assets: db.prepare("SELECT * FROM assets ORDER BY created").all().map(a => ({ id: a.id, url: "/_blob/" + a.id, contentType: a.type, sizeBytes: a.size, createdAt: a.created })), usage: { files: 0, bytes: 0, maxFiles: 100000, maxBytes: 1e12 } });
      if (p === "/__le/publish") {
        const stand = new Date().toISOString().replace(/[:.]/g, "-"), sich = path.join(DATEN, "versionen", stand);
        fs.cpSync(APP, sich, { recursive: true });
        const dateien = b.html != null ? { "index.html": { content: b.html } } : b.files || {};
        for (const [rel, v] of Object.entries(dateien)) {
          const f = path.resolve(APP, rel); if (!f.startsWith(APP + path.sep)) throw fehler("invalid_argument", "Pfad außerhalb der App: " + rel);
          if (v === null || (v && v.delete)) { try { fs.unlinkSync(f); } catch (e) { /* - */ } continue; }
          fs.mkdirSync(path.dirname(f), { recursive: true });
          fs.writeFileSync(f, v.base64 ? Buffer.from(v.base64, "base64") : String(v.content));
        }
        melden({ t: "reload" }); return json(res, 200, { version: stand });
      }
      if (p === "/__le/sample") {
        res.writeHead(200, { "content-type": "application/x-ndjson", "cache-control": "no-store" });
        const ac = new AbortController(); res.on("close", () => { if (!res.writableFinished) ac.abort(); });
        const stelle = String(b.le_stelle || "").slice(0, 200) || "App", stufe = b.le_tier || "default"; delete b.le_stelle;
        try {
          const sw = b.ohneServerWerkzeuge ? [] : serverWerkzeuge("app"); delete b.ohneServerWerkzeuge;
          denkenSetzen(b); b.model = await modellAufloesen(b.model);
          if (sw.length) b.tools = [...(b.tools || []), ...sw];
          const r = await anfrageGanz(b, { signal: ac.signal, beiText: (d) => res.write(JSON.stringify({ t: "text", d }) + "\n") });
          const n = nutzung(r.content); if (n.length) res.write(JSON.stringify({ t: "werkzeuge", n }) + "\n");
          const tokens = tokensZeigen(r.usage, stelle + " (" + stufe + ")");
          res.end(JSON.stringify({ t: "end", content: r.content, stop_reason: r.stop_reason, tokens }) + "\n");
        } catch (e) {
          if (e && e.usage && gewichtet(e.usage)) tokensZeigen(e.usage, stelle + " (" + stufe + ", abgebrochen)");
          res.end(JSON.stringify({ t: "error", code: e.code || "upstream_error", message: e.message || String(e) }) + "\n");
        }
        return;
      }
      if (p === "/__le/room/emit") { melden({ t: "room", raum: b.raum || "", topic: b.topic, data: b.data, peer: b.peer, tab: b.tab }); return json(res, 200, {}); }
      if (p === "/__le/room/presence") {
        const m = raum(b.raum || ""), alt = m.get(b.peer) || { presence: {} }, pr = { ...alt.presence };
        for (const [k, v] of Object.entries(b.patch || {})) { if (v === null) delete pr[k]; else pr[k] = v; }
        m.set(b.peer, { presence: pr, updatedAt: Date.now(), tab: b.tab }); melden({ t: "peers", raum: b.raum || "", peers: peersVon(b.raum || "") }); return json(res, 200, {});
      }
      if (p === "/__le/room/leave") { raum(b.raum || "").delete(b.peer); melden({ t: "peers", raum: b.raum || "", peers: peersVon(b.raum || "") }); return json(res, 200, {}); }
      if (p === "/__le/room/peers") return json(res, 200, { peers: peersVon(b.raum || "") });
      if (p === "/__le/oeffnen") { const url = String(b.url || ""); if (!/^https:\/\//.test(url)) throw fehler("invalid_argument", "nur https-Links"); oeffnen(url, false); return json(res, 200, {}); }
      if (p === "/__le/einstellungen") return json(res, 200, einstellungenSetzen(b));
      if (p === "/__le/bruecke") {
        const text = String(b.prompt || ""), m = text.match(/^\s*\/([a-z0-9][a-z0-9:_-]*)/i), name = m ? m[1].split(":").pop() : null;
        if (!name || !fs.existsSync(path.join(WURZEL, "skills", name, "SKILL.md"))) return json(res, 200, { lokal: false, skill: name });
        const job = { id: "j" + Date.now().toString(36) + crypto.randomBytes(3).toString("hex"), skill: name, prompt: text, start: Date.now(), status: "wartet" };
        JOBS.set(job.id, job); bruecke(text, job); return json(res, 200, { lokal: true, job: { id: job.id, skill: name } });
      }
      return json(res, 404, { code: "not_found" });
    }
    if (p === "/__le/einstellungen") { res.writeHead(200, { "content-type": TYPEN[".html"] }); return res.end(seiteAufbereiten('<title>Einstellungen</title><script>addEventListener("load",()=>claude.__einstellungen&&claude.__einstellungen())</script>')); }
    // Statische App-Dateien
    let f = path.resolve(APP, "." + (p.endsWith("/") ? p + "index.html" : p));
    if (!f.startsWith(APP)) { res.writeHead(403); return res.end(); }
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end("nicht gefunden"); }
    const ext = path.extname(f).toLowerCase(), typ = TYPEN[ext] || "application/octet-stream";
    if (ext === ".html") { res.writeHead(200, { "content-type": typ, "cache-control": "no-store" }); return res.end(seiteAufbereiten(await fsp.readFile(f, "utf8"))); }
    if (/^\.(js|mjs|css)$/.test(ext)) { res.writeHead(200, { "content-type": typ, "cache-control": "no-store" }); return res.end(umschreiben(await fsp.readFile(f, "utf8"))); }
    res.writeHead(200, { "content-type": typ }); fs.createReadStream(f).pipe(res);
  } catch (e) {
    const code = e.code && /^[a-z_]+$/.test(e.code) ? e.code : "unavailable";
    if (!res.headersSent) json(res, code === "invalid_argument" ? 400 : 500, { code, message: e.message || String(e) });
  }
}

// ---------------------------------------------------------------- Fenster öffnen
function oeffnen(url, alsApp) {
  if (MAC) {
    if (alsApp) {
      const profil = path.join(DATEN, "browser");
      for (const b of ["Google Chrome", "Microsoft Edge", "Brave Browser", "Chromium"]) {
        if (fs.existsSync("/Applications/" + b + ".app") || fs.existsSync(path.join(os.homedir(), "Applications", b + ".app"))) {
          spawn("open", ["-na", b, "--args", "--app=" + url, "--user-data-dir=" + profil, "--no-first-run", "--no-default-browser-check", "--window-size=1440,900"], { stdio: "ignore", detached: true }).unref();
          return;
        }
      }
    }
    spawn("open", [url], { stdio: "ignore", detached: true }).unref();
  } else if (process.platform === "win32") spawn("cmd", ["/c", "start", "", url], { stdio: "ignore", detached: true }).unref();
  else spawn("xdg-open", [url], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

// ---------------------------------------------------------------- Start
function portAusSlug() { let h = 0x811c9dc5; for (const c of SLUG) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193); } return 41000 + ((h >>> 0) % 8000); }
const PORT = Number(arg("--port", CFG.port || portAusSlug()));
const n = seedEinspielen(ARG.includes("--seed-neu"));
if (n) console.log("📦 Startdaten eingespielt: " + n + " Dokumente");
await inhalteEinspielen("Start");
inhalteBeobachten();
await logbuchSpiegeln();
if (fs.existsSync(LOGBUCH)) { try { fs.watch(LOGBUCH, { recursive: true }, logbuchBald); } catch (e) { setInterval(logbuchSpiegeln, 5000).unref(); } }
const server = http.createServer(bedienen);
// --auto-ende (Start als macOS-App): Server beendet sich, wenn kein Fenster der App mehr offen ist
if (ARG.includes("--auto-ende")) {
  let leerSeit = Date.now(), gesehen = false;
  setInterval(() => {
    if (KLIENTEN.size) { gesehen = true; leerSeit = Date.now(); return; }
    if (Date.now() - leerSeit > (gesehen ? 60000 : 180000)) { console.log("📦 Kein Fenster mehr offen – beendet."); process.exit(0); }
  }, 5000).unref();
}
server.on("error", async (e) => {
  if (e.code === "EADDRINUSE") {
    try { const r = await (await fetch("http://127.0.0.1:" + PORT + "/__le/info")).json(); if (r.slug === SLUG) { console.log("📦 " + CFG.name + " läuft schon – öffne das Fenster."); if (ARG.includes("--oeffnen")) oeffnen("http://localhost:" + PORT + "/", true); setTimeout(() => process.exit(0), 500); return; } } catch (x) { /* fremd */ }
    console.error("Port " + PORT + " ist belegt. Mit --port <Nummer> starten."); process.exit(1);
  }
  throw e;
});
server.listen(PORT, "127.0.0.1", async () => {
  const k = await schluessel();
  console.log("📦 " + CFG.name + " läuft lokal: http://localhost:" + PORT + "/");
  console.log("   Daten: " + DATEN);
  console.log("   Anthropic-API-Schlüssel: " + (k ? "vorhanden (" + k.quelle + ")" : (EIGEN ? "noch keiner für diese App (eigener Schlüssel „" + KONTO + "“)" : "noch keiner") + " – die App fragt beim ersten Claude-Aufruf danach"));
  console.log("   Verbrauch: jeder Claude-Aufruf erscheint hier als 🪙-Zeile (gewichtete Tokens, Stelle in der App, Summe).");
  console.log("   Beenden: dieses Fenster schließen oder Ctrl+C.");
  if (ARG.includes("--oeffnen")) oeffnen("http://localhost:" + PORT + "/", true);
});
