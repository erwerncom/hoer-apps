// Erzähler-Stimme (Kopie von Lumens Live-Stimme, mit dauerhaftem Gerätespeicher): neuronale Sprachsynthese im Browser mit sherpa-onnx (WebAssembly).
// Ein Worker lädt genau ein Stimmpaket (Supertonic oder eine Piper-Stimme) und erzeugt daraus Sätze.
// Nachrichten: {typ:"laden", basis, paket, modell} → {typ:"fortschritt", anteil} … {typ:"bereit", rate, sprecher}
//              {typ:"sprich", id, text?, phoneme?, sid, speed, steps} → {typ:"audio", id, samples, rate} oder {typ:"fehler", id, text}
"use strict";
let tts = null, BASIS = "";
const melde = (m, t) => self.postMessage(m, t || []);
// Ein Stück ist ein WebAssembly-Modul mit einem eigenen Abschnitt „lumen“, der die Daten trägt (packen.py); hier nur den Abschnitt lesen
function stueckDaten(a) {
  if (a[0] !== 0 || a[1] !== 0x61 || a[2] !== 0x73 || a[3] !== 0x6d || a[8] !== 0) throw new Error("Stimmstück hat das falsche Format");
  let p = 9; const leb = () => { let n = 0, s = 0, b; do { b = a[p++]; n += (b & 0x7f) * 2 ** s; s += 7; } while (b & 0x80); return n; };
  const groesse = leb(), start = p, namLen = leb(); p += namLen; return a.subarray(p, start + groesse);
}
// Erzähler: Stimmdateien dauerhaft auf dem Gerät halten. Schlüssel ist nur der Dateiname, nicht die Adresse der
// Seitenversion, damit eine neue Version des Erzählers die Stimme nicht erneut herunterlädt.
// Erst Cache Storage, sonst IndexedDB; geht beides nicht, wird geladen und das gemeldet.
const CACHE = "erzaehler-stimme-v2";
let quelle = "speicher", speicherFehlt = false;
const schluessel = (url) => location.origin + "/__erzaehler_stimme/" + url.split("?")[0].split("/").pop();
function idbOeffnen() { return new Promise((ja, nein) => { const r = indexedDB.open("erzaehler-stimme", 1); r.onupgradeneeded = () => r.result.createObjectStore("dateien"); r.onsuccess = () => ja(r.result); r.onerror = () => nein(r.error); }); }
function idbHol(db, k) { return new Promise((ja) => { try { const q = db.transaction("dateien").objectStore("dateien").get(k); q.onsuccess = () => ja(q.result || null); q.onerror = () => ja(null); } catch (e) { ja(null); } }); }
function idbPut(db, k, v) { return new Promise((ja) => { try { const t = db.transaction("dateien", "readwrite"); t.objectStore("dateien").put(v, k); t.oncomplete = () => ja(true); t.onerror = () => ja(false); t.onabort = () => ja(false); } catch (e) { ja(false); } }); }
async function vomNetz(url) { const r = await fetch(url, { cache: "no-store" }); if (!r.ok) throw new Error(url.split("/").pop() + ": HTTP " + r.status); quelle = "netz"; return r.arrayBuffer(); }
// 08.11.2026: Ein Eintrag im Gerätespeicher kann nach einem System-Update beschädigt oder abgeschnitten sein. Dann wird er
// gelöscht und die Datei frisch vom Netz geholt, statt bei jedem Start am selben kaputten Stück zu scheitern.
async function vergiss(url) {
  const k = schluessel(url);
  try { const c = await caches.open(CACHE); await c.delete(k); } catch (e) {}
  try { idb = idb || await idbOeffnen(); await new Promise((ja) => { try { const t = idb.transaction("dateien", "readwrite"); t.objectStore("dateien").delete(k); t.oncomplete = () => ja(); t.onerror = () => ja(); t.onabort = () => ja(); } catch (e) { ja(); } }); } catch (e) {}
}
async function geprueft(url, pruefe) {
  let b = await holenPuffer(url);
  try { return pruefe(b); } catch (e) {
    if (quelle === "netz" && !(b && b.byteLength === 0)) { /* frisch geladen und trotzdem falsch: nicht endlos wiederholen */ }
    await vergiss(url); b = await holenPuffer(url); return pruefe(b);
  }
}
let PHASE = "";
let idb = null;
async function holenPuffer(url) {
  const k = schluessel(url);
  try {
    const c = await caches.open(CACHE);
    const hit = await c.match(k); if (hit) return await hit.arrayBuffer();
    const b = await vomNetz(url);
    try { await c.put(k, new Response(b.slice(0))); } catch (e) { speicherFehlt = true; }
    return b;
  } catch (e) { /* Cache Storage hier nicht erlaubt: IndexedDB versuchen */ }
  try {
    idb = idb || await idbOeffnen();
    const hit = await idbHol(idb, k); if (hit) return hit;
    const b = await vomNetz(url);
    if (!(await idbPut(idb, k, b.slice(0)))) speicherFehlt = true;
    return b;
  } catch (e) { /* auch IndexedDB gesperrt */ }
  speicherFehlt = true; return vomNetz(url);
}
async function laden(basis, paket, modell) {
  BASIS = basis;
  PHASE = "Inhaltsverzeichnis";
  const idx = await geprueft(basis + paket + ".json", (b) => { const j = JSON.parse(new TextDecoder().decode(b)); if (!j || !Array.isArray(j.stuecke) || !j.remote_package_size) throw new Error("Inhaltsverzeichnis unvollständig"); return j; });
  const daten = new Uint8Array(idx.remote_package_size); let pos = 0;
  for (let i = 0; i < idx.stuecke.length; i++) {
    PHASE = "Stimmstück " + (i + 1) + " von " + idx.stuecke.length;
    const a = await geprueft(basis + idx.stuecke[i], (b) => stueckDaten(new Uint8Array(b)));
    daten.set(a, pos); pos += a.length; melde({ typ: "fortschritt", anteil: (i + 1) / (idx.stuecke.length + 1), quelle, phase: PHASE });
  }
  if (pos !== idx.remote_package_size) throw new Error("Stimmpaket unvollständig: " + pos + " von " + idx.remote_package_size);
  self.LUMEN_PAKET = { files: idx.files, remote_package_size: idx.remote_package_size };
  PHASE = "Laufzeit";
  const laufzeit = await geprueft(basis + "sherpa-onnx-wasm-main-tts.wasm", (b) => { const u = new Uint8Array(b); if (u.length < 1024 || u[0] !== 0 || u[1] !== 0x61 || u[2] !== 0x73 || u[3] !== 0x6d) throw new Error("Laufzeit beschädigt"); return b; });
  PHASE = "Sprachmodell starten";
  melde({ typ: "fortschritt", anteil: idx.stuecke.length / (idx.stuecke.length + 1), quelle, phase: PHASE });
  await new Promise((fertig, fehler) => {
    self.Module = {
      locateFile: (p) => basis + p,
      wasmBinary: laufzeit,
      getPreloadedPackage: () => daten.buffer,
      setStatus: () => {},
      print: () => {}, printErr: () => {},
      onAbort: (w) => fehler(new Error("WebAssembly abgebrochen: " + w)),
      onRuntimeInitialized: () => fertig(),
    };
    importScripts(basis + "sherpa-onnx-wasm-main-tts.js");
  });
  importScripts(basis + "sherpa-onnx-tts.js");
  // Modellart: 7 Supertonic, 0 VITS (Piper, Phoneme kommen fertig aus dem Phonemizer)
  modelType = modell === "supertonic" ? 7 : 0;   // globale Variable aus sherpa-onnx-tts.js
  if (modell !== "supertonic") setUsePhonemize(true);
  tts = createOfflineTts(self.Module);
  if (!tts || !tts.sampleRate) throw new Error("Sprachmodell lieferte keine Stimme");
  try { self.Module.getPreloadedPackage = null; } catch (e) {}   // Paketkopie freigeben, spart rund 145 MB Arbeitsspeicher
  melde({ typ: "bereit", rate: tts.sampleRate, sprecher: tts.numSpeakers, quelle, speicherFehlt });
}
self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.typ === "laden") await laden(m.basis, m.paket, m.modell);
    else if (m.typ === "sprich") {
      if (!tts) throw new Error("Stimme nicht geladen");
      const cfg = { sid: m.sid || 0, speed: m.speed || 1 };
      if (m.phoneme) cfg.phonemeCodepoints = m.phoneme; else { cfg.numSteps = m.steps || 10; cfg.extra = { lang: m.lang || "de" }; }
      const a = tts.generateWithConfig(m.phoneme ? "" : m.text, cfg);
      const s = a.samples; melde({ typ: "audio", id: m.id, samples: s, rate: a.sampleRate || tts.sampleRate }, [s.buffer]);
    }
  } catch (err) {
    const t = String((err && err.message) || err);
    melde({ typ: "fehler", id: m.id, text: m.typ === "laden" && PHASE ? PHASE + ": " + t : t });
  }
};
