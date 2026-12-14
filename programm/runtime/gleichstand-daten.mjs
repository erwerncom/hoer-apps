// 📦 Local Export · Daten für den Gleichstand (le-gleichstand/2)
// Liest die lokale Datenbank (nur lesend) und bildet je Programmdaten-Bereich eine Datei im Format des ⇅-Abgleichs
// (le-abgleich/1, gleiche Pfade, Hashes und Zeiten), dazu das Training als Block (le-training/1).
// Claude spielt beides mit gleichstand-daten.py ein: je Dokument gewinnt die neuere Fassung, das Training als Ganzes.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";

export const FORMAT = "le-abgleich/1", TRAINING = "le-training/1";
const META = "le_abgleich";

export function datenOrdner(cfg) {
  const slug = String(cfg.slug || "app").replace(/[^a-z0-9-]/gi, "-").toLowerCase();
  return process.env.LE_DATA || (process.platform === "darwin" ? path.join(os.homedir(), "Library/Application Support/LocalExport", slug)
    : path.join(os.homedir(), ".local/share/local-export", slug));
}

// Gleich wie im ⇅-Baustein (runtime/le-abgleich.js), damit beide Seiten dieselben Hashes rechnen
export function stabil(v) {
  if (Array.isArray(v)) return "[" + v.map(stabil).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stabil(v[k])).join(",") + "}";
  return JSON.stringify(v === undefined ? null : v);
}
export const hash = (d) => crypto.createHash("sha256").update(stabil(d)).digest().subarray(0, 8).toString("hex");
const zeitAus = (d, feld) => {
  if (!feld || !d) return null;
  const v = d[feld];
  if (typeof v === "number" && v > 1e11) return v;
  if (typeof v === "string") { const t = Date.parse(v); if (!isNaN(t)) return t; }
  return null;
};

export async function oeffnen(cfg, ordner) {
  const datei = path.join(ordner || datenOrdner(cfg), "daten.sqlite");
  if (!fs.existsSync(datei)) return null;
  const warn = process.emitWarning;   // Hinweis „SQLite is an experimental feature“ nicht ins Terminal
  process.emitWarning = (w, ...r) => (String((w && w.message) || w).includes("SQLite") ? undefined : warn.call(process, w, ...r));
  const { DatabaseSync } = await import("node:sqlite");
  process.emitWarning = warn;
  let db; try { db = new DatabaseSync(datei, { readOnly: true }); } catch (e) { db = new DatabaseSync(datei); }
  const ich = Object.assign({ id: "u_local" }, cfg.benutzer || {}).id;
  const sammlung = (c) => db.prepare("SELECT path, id, body, updated FROM docs WHERE coll = ?").all(c);
  const dok = (p) => db.prepare("SELECT path, id, body, updated FROM docs WHERE path = ?").get(p);
  const echt = (p) => p.replace(/^data\/users\/me(\/|$)/, "data/users/" + ich + "$1");
  const neutral = (p) => p.replace(new RegExp("^data/users/" + ich.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(/|$)"), "data/users/me$1");
  return { db, sammlung, dok, echt, neutral, schliessen: () => db.close() };
}

// Alle Dokumente eines Bereichs (Pfadmuster wie im ⇅-Baustein: "*" = jede Dokument-ID einer Ebene)
function sammeln(D, b) {
  const aus = new Map();
  const rek = (prefix, teile, i) => {
    if (i === teile.length) {
      if (teile.length % 2 === 1) for (const r of D.sammlung(prefix)) aus.set(D.neutral(r.path), r);
      else { const r = D.dok(prefix); if (r) aus.set(D.neutral(r.path), r); }
      return;
    }
    const seg = teile[i], neu = prefix ? prefix + "/" : "";
    if (i % 2 === 1 && seg === "*") { for (const r of D.sammlung(prefix)) rek(neu + r.id, teile, i + 1); }
    else rek(neu + seg, teile, i + 1);
  };
  for (const m of [].concat(b.pfade || [])) rek("", D.echt(m).split("/"), 0);
  return aus;
}
function standLesen(D, b) {
  const stand = {}, k = D.dok(META + "/" + b.id);
  if (!k) return stand;
  const kopf = JSON.parse(k.body), teile = [kopf.liste || []];
  for (let n = 1; n < (kopf.teile || 1); n++) { const t = D.dok(META + "/" + b.id + "~" + n); if (t) teile.push(JSON.parse(t.body).liste || []); }
  for (const l of teile) for (const [p, h, t, z] of l) stand[p] = { h, t, z };
  return stand;
}

// Wie exportDaten() im Baustein. Zeit eines Dokuments: gemerkter Stand, wenn unverändert; sonst das Zeitfeld, wenn es
// sich mitgeändert hat; sonst die Änderungszeit der lokalen Datenbank (genauer als „jetzt bemerkt“).
export function bereichExport(D, cfg, b) {
  const docs = sammeln(D, b), stand = standLesen(D, b), jetzt = Date.now(), dokumente = [], geloescht = [];
  for (const [p, r] of docs) {
    const d = JSON.parse(r.body), h = hash(d), alt = stand[p], z = zeitAus(d, b.zeitfeld);
    const t = alt && alt.h === h ? alt.t : z !== null && (!alt || alt.z !== z) ? z : r.updated;
    dokumente.push({ p, t, d });
  }
  for (const [p, v] of Object.entries(stand)) if (!v.h) geloescht.push({ p, t: v.t }); else if (!docs.has(p)) geloescht.push({ p, t: jetzt });
  return { format: FORMAT, app: cfg.name, slug: cfg.slug, bereich: b.id, name: b.name, pfade: [].concat(b.pfade || []), zeitfeld: b.zeitfeld || null,
    quelle: "lokal", erstellt: new Date().toISOString(), dokumente, geloescht };
}

// Training als Block: alle Dokumente der Turnier-Sammlungen samt Linien-Speichern (<sammlung>--<linie>)
export function trainingExport(D, cfg) {
  const T = (cfg.daten && cfg.daten.training) || {}, basis = [].concat(T.pfade || ["turnier_stellen", "turnier_varianten", "turnier_duelle", "turnier_nachwirkung"]);
  const varianten = D.sammlung("turnier_varianten").map((r) => JSON.parse(r.body));
  const linien = new Set(varianten.map((v) => v.linie).filter(Boolean));
  const alleSammlungen = D.db.prepare("SELECT DISTINCT coll FROM docs").all().map((r) => r.coll);
  const linienSammlungen = alleSammlungen.filter((c) => !c.includes("/") && !basis.includes(c) && [...linien].some((l) => c.endsWith("--" + l)));
  const sammlungen = [...new Set([...basis, ...linienSammlungen, ...[].concat(T.linien || [])])];
  const dokumente = [];
  for (const c of sammlungen) for (const r of D.sammlung(c)) dokumente.push({ p: D.neutral(r.path), u: r.updated, d: JSON.parse(r.body) });
  const stellen = D.sammlung("turnier_stellen").map((r) => {
    const s = JSON.parse(r.body), du = D.sammlung("turnier_duelle").map((x) => JSON.parse(x.body)).filter((d) => d.stelle === r.id);
    return { id: r.id, generation: s.generation, aktiv: s.aktiv !== false, eingefroren: !!s.eingefroren, varianten: varianten.filter((v) => v.stelle === r.id).length, duelle: du.length,
      letzte: Math.max(0, ...dokumente.filter((x) => x.p.startsWith("turnier_")).map((x) => x.u)) };
  });
  return { format: TRAINING, app: cfg.name, slug: cfg.slug, quelle: "lokal", erstellt: new Date().toISOString(), modus: T.modus || null,
    eingefroren: stellen.length > 0 && stellen.every((s) => s.eingefroren), sammlungen, stellen, dokumente };
}

export function trainingVorhanden(D, cfg) {
  return D.sammlung("turnier_stellen").length > 0;
}

// Programmdaten-Bereiche: aus local-export.json → daten.bereiche, sonst die ⇅-Bereiche ohne Turnier-Sammlungen
export function programmBereiche(cfg) {
  const l = (cfg.daten && cfg.daten.bereiche) || ((cfg.zwilling && cfg.zwilling.bereiche) || []);
  return l.filter((b) => b.id !== "aenderungen" && ![].concat(b.pfade || []).every((p) => /^turnier_/.test(p)));
}
