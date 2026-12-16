/* hoer-kern.js · gemeinsamer Kern der drei iPhone-Apps Vorleser, Reiseführer Vietnam und Vietnam-Notizbuch
   (Tutor „Vorleser, Reiseführer und Notizbuch als iPhone-Apps“, Schritt A3, 13.12.2026).
   - Speicher: dauerhaft im Gerät. In der App (Capacitor) als Dateien der App, sonst IndexedDB, notfalls nur im Arbeitsspeicher (mit Hinweis).
   - db(): dieselbe Schnittstelle wie claude.use("db") (doc/collection, get/set/update/delete, onSnapshot), nur lokal.
   - vmDb(app): wie db(), Lesen von der Claude-VM (Spiegel im Gerät), Schreiben zuerst ins Gerät und in die Warteschlange,
     gesendet, sobald die VM über Tailscale erreichbar ist; gelöscht erst nach Bestätigung der VM.
   - Statusanzeige 🖥️ mit Zahl der wartenden Einträge; Blatt mit „Jetzt senden“.
   Konfiguration: window.HOER_KONFIG = { app, vm: "https://<vm>.ts.net" | "", probe: true|false }  (probe nur in der Testfassung) */
(function () {
  "use strict";
  const K = Object.assign({ app: "app", vm: "", probe: false, pillOrt: null }, window.HOER_KONFIG || {});
  const kopie = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));
  const jetzt = () => Date.now();
  const nativ = (() => { try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) { return false; } })();
  const lauscher = new Set();
  const melden = () => lauscher.forEach((f) => { try { f(); } catch (e) {} });

  /* ---------------- Speicher (Schlüssel → JSON-Wert) ---------------- */
  const SPEICHER = (() => {
    const mem = new Map();
    let art = "speicher", bereit;
    const FS = nativ && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem;
    const ns = (k) => { const i = String(k).indexOf(":"); return i > 0 ? String(k).slice(0, i).replace(/[^a-z0-9-]/gi, "_") : "_"; };
    const enc = (k) => encodeURIComponent(k).replace(/~/g, "%7E").replace(/%/g, "~");
    const ordner = (k) => "hoer/" + K.app + "/" + ns(k);
    const datei = (k) => ordner(k) + "/" + enc(k) + ".json";
    const ausDatei = (n) => decodeURIComponent(n.replace(/\.json$/, "").replace(/~/g, "%"));
    const fehlt = (e) => /does not exist|not exist|no such file|ENOENT|not found/i.test(String((e && (e.message || e.errorMessage)) || e));
    let idb = null;
    const tx = (mode, fn) => new Promise((ja, nein) => {
      try { const t = idb.transaction("kv", mode), r = fn(t.objectStore("kv")); t.oncomplete = () => ja(r && r.result); t.onerror = () => nein(t.error); t.onabort = () => nein(t.error); }
      catch (e) { nein(e); }
    });
    bereit = (async () => {
      if (FS) {
        try {   // Probe: schreiben und zurücklesen; geht das nicht (Plugin fehlt), weiter mit IndexedDB
          const pf = "hoer/" + K.app + "/_probe.json";
          await FS.writeFile({ path: pf, directory: "DATA", encoding: "utf8", data: "{\"ok\":1}", recursive: true });
          const r = await FS.readFile({ path: pf, directory: "DATA", encoding: "utf8" });
          if (JSON.parse(r.data).ok === 1) { art = "dateien"; return; }
        } catch (e) { /* weiter mit IndexedDB */ }
      }
      idb = await new Promise((ja) => {
        try { const r = indexedDB.open("hoer-" + K.app, 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ja(r.result); r.onerror = () => ja(null); r.onblocked = () => ja(null); }
        catch (e) { ja(null); }
      });
      art = idb ? "geraet" : "arbeitsspeicher";
    })();
    async function lies(k) {
      await bereit;
      if (art === "dateien") {
        let r; try { r = await FS.readFile({ path: datei(k), directory: "DATA", encoding: "utf8" }); }
        catch (e) { if (!fehlt(e)) throw e; try { r = await FS.readFile({ path: datei(k) + ".neu", directory: "DATA", encoding: "utf8" }); } catch (x) { return null; } }   // Absturz beim Umbenennen: Zwischendatei gilt
        return JSON.parse(r.data);
      }
      if (art === "geraet") { const v = await tx("readonly", (os) => os.get(k)); return v === undefined ? null : v; }
      return mem.has(k) ? kopie(mem.get(k)) : null;
    }
    async function schreib(k, v) {
      await bereit;
      if (v == null) return weg(k);
      if (art === "dateien") {   // erst in eine Zwischendatei, dann umbenennen: nie eine halb geschriebene Datei
        const z = datei(k) + ".neu";
        await FS.writeFile({ path: z, directory: "DATA", encoding: "utf8", data: JSON.stringify(v), recursive: true });
        try { await FS.rename({ from: z, to: datei(k), directory: "DATA", toDirectory: "DATA" }); }
        catch (e) { await FS.writeFile({ path: datei(k), directory: "DATA", encoding: "utf8", data: JSON.stringify(v), recursive: true }); try { await FS.deleteFile({ path: z, directory: "DATA" }); } catch (x) {} }
        return;
      }
      if (art === "geraet") { try { await tx("readwrite", (os) => os.put(kopie(v), k)); return; } catch (e) { art = "arbeitsspeicher"; } }
      mem.set(k, kopie(v));
    }
    async function weg(k) {
      await bereit;
      if (art === "dateien") { try { await FS.deleteFile({ path: datei(k), directory: "DATA" }); } catch (e) {} return; }
      if (art === "geraet") { try { await tx("readwrite", (os) => os.delete(k)); return; } catch (e) {} }
      mem.delete(k);
    }
    async function schluessel(vorn) {
      await bereit;
      let alle = [];
      if (art === "dateien") { try { const r = await FS.readdir({ path: ordner(vorn), directory: "DATA" }); alle = (r.files || []).map((f) => (typeof f === "string" ? f : f.name)).filter((n) => /\.json$/.test(n)).map(ausDatei); } catch (e) { alle = []; } }
      else if (art === "geraet") { try { alle = (await tx("readonly", (os) => os.getAllKeys())) || []; } catch (e) { alle = [...mem.keys()]; } }
      else alle = [...mem.keys()];
      return alle.map(String).filter((k) => k.startsWith(vorn));
    }
    async function sichereKopie(k, neuK) {   // unlesbaren Inhalt unverändert beiseitelegen
      await bereit;
      try {
        if (art === "dateien") { const r = await FS.readFile({ path: datei(k), directory: "DATA", encoding: "utf8" }); await FS.writeFile({ path: datei(neuK), directory: "DATA", encoding: "utf8", data: r.data, recursive: true }); }
        else if (art === "geraet") { const v = await tx("readonly", (os) => os.get(k)); await tx("readwrite", (os) => os.put(v, neuK)); }
      } catch (e) {}
    }
    return { lies: (k) => lies(k).catch(() => null), liesStreng: lies, schreib, weg, schluessel, bereit, sichereKopie, art: () => art };
  })();

  /* ---------------- Schnappschüsse wie bei claude.use("db") ---------------- */
  const schnapp = (pfad, v, ausCache) => Object.freeze({ id: pfad.split("/").pop(), exists: v != null, data: () => (v == null ? undefined : kopie(v)), metadata: { fromCache: !!ausCache } });
  const kinder = (keys, vorn) => keys.filter((k) => k.startsWith(vorn) && k.slice(vorn.length).indexOf("/") < 0);

  /* Lokaler Speicher mit db-Schnittstelle (Namensraum ns) */
  function lokalDb(ns) {
    const L = new Map(); // pfad → Set(fn)
    const k = (p) => ns + ":" + p;
    const tell = async (p) => { const fs = L.get(p); if (!fs || !fs.size) return; const v = await SPEICHER.lies(k(p)); fs.forEach((f) => { try { f(schnapp(p, v, true)); } catch (e) {} }); };
    const doc = (p) => ({
      id: p.split("/").pop(), path: p,
      async get() { return schnapp(p, await SPEICHER.lies(k(p)), true); },
      async set(d, opt) { const neu = opt && opt.merge ? Object.assign((await SPEICHER.lies(k(p))) || {}, kopie(d)) : kopie(d); await SPEICHER.schreib(k(p), neu); tell(p); },
      async update(d) { const alt = await SPEICHER.lies(k(p)); if (alt == null) throw new Error("Dokument fehlt: " + p); await SPEICHER.schreib(k(p), Object.assign(alt, kopie(d))); tell(p); },
      async delete() { await SPEICHER.weg(k(p)); tell(p); },
      onSnapshot(cb, err) { if (!L.has(p)) L.set(p, new Set()); L.get(p).add(cb); this.get().then(cb, err || (() => {})); return () => L.get(p).delete(cb); }
    });
    const collection = (c) => ({
      path: c, doc: (id) => doc(c + "/" + (id || ("x" + jetzt().toString(36) + Math.random().toString(36).slice(2, 6)))),
      async get() { const vorn = k(c + "/"); const ks = kinder(await SPEICHER.schluessel(vorn), vorn); const docs = []; for (const x of ks) { const v = await SPEICHER.lies(x); docs.push(schnapp(x.slice(ns.length + 1), v, true)); } return { docs, empty: !docs.length, size: docs.length, metadata: { fromCache: true } }; },
      async add(d) { const r = this.doc(); await r.set(d); return r; }
    });
    return { doc, collection, _tell: tell, _k: k };
  }

  /* ---------------- Claude-VM ---------------- */
  const PROBE_KEY = "hoer-probe-" + K.app;
  const VM = {
    erreichbar: false, geprueft: 0, zuletztErreicht: 0, fehler: "", abgleich: 0, abgleichErgebnis: "", abgleichNotiz: "",
    probeAn() { if (!K.probe) return false; try { return localStorage.getItem(PROBE_KEY) !== "0"; } catch (e) { return true; } },
    probeSetzen(an) { try { localStorage.setItem(PROBE_KEY, an ? "1" : "0"); } catch (e) {} VM.geprueft = 0; takt(); },
    adresse() { return VM.probeAn() ? "Probe-VM (nur Testfassung)" : (K.vm || ""); },
    async anfrage(methode, pfad, body) {
      if (VM.probeAn() && window.HOER_PROBE) return window.HOER_PROBE.antwort(methode, pfad, body ? kopie(body) : null);
      if (!K.vm) throw new Error("Keine VM-Adresse eingetragen");
      const ctl = typeof AbortController === "function" ? new AbortController() : null, uhr = setTimeout(() => ctl && ctl.abort(), 10000);
      try {
        const r = await fetch(K.vm.replace(/\/$/, "") + "/hoer/" + pfad, { method: methode, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined, signal: ctl ? ctl.signal : undefined, cache: "no-store" });
        if (!r.ok) throw Object.assign(new Error("VM antwortet mit " + r.status), { status: r.status });
        return await r.json();
      } finally { clearTimeout(uhr); }
    },
    blobUrl(app, id) { return VM.probeAn() && window.HOER_PROBE ? window.HOER_PROBE.blobUrl(app, id) : K.vm.replace(/\/$/, "") + "/hoer/" + app + "/blob/" + encodeURIComponent(id); },
    async pruefen(sofort) {
      if (VM._laeuft) return VM._laeuft;
      if (!sofort && jetzt() - VM.geprueft < 15000) return VM.erreichbar;
      VM._laeuft = VM._pruefen().finally(() => { VM._laeuft = null; });
      return VM._laeuft;
    },
    async _pruefen() {
      VM.geprueft = jetzt();
      let r = null;   // 16.12.2026: r stand nur im try-Block; bei erreichbarer VM brach die Prüfung unten mit „r is not defined“ ab
      try { r = await VM.anfrage("GET", "status"); VM.erreichbar = !!(r && r.ok); VM.fehler = VM.erreichbar ? "" : "VM meldet keinen Dienst"; }
      catch (e) { VM.erreichbar = false; VM.fehler = String((e && e.message) || e).slice(0, 120); }
      if (VM.erreichbar) { VM.zuletztErreicht = jetzt(); try { await SPEICHER.schreib("meta:vmZuletzt", VM.zuletztErreicht); } catch (e) {} }
      if (VM.erreichbar && r && "abgleich" in r) { VM.abgleich = +r.abgleich || 0; VM.abgleichErgebnis = String(r.ergebnis || ""); VM.abgleichNotiz = String(r.notiz || ""); try { await SPEICHER.schreib("meta:vmAbgleich", { am: VM.abgleich, ergebnis: VM.abgleichErgebnis, notiz: VM.abgleichNotiz }); } catch (e) {} }
      melden();
      return VM.erreichbar;
    }
  };
  SPEICHER.lies("meta:vmZuletzt").then((v) => { if (v) VM.zuletztErreicht = v; });
  SPEICHER.lies("meta:vmAbgleich").then((v) => { if (v && !VM.abgleich) { VM.abgleich = +v.am || 0; VM.abgleichErgebnis = v.ergebnis || ""; VM.abgleichNotiz = v.notiz || ""; } });

  /* Nie still verwerfen (16.12.2026): lehnt die VM einen Eintrag ab, meldet die App das deutlich (rote Meldung der App, sonst lange Einblendung);
     der Eintrag bleibt im Gerät und wird später erneut versucht, bis er gesendet oder bewusst verworfen ist. */
  let rotFn = null;
  function abgelehntMelden(e) {
    const t = "Die VM hat „" + zeileVon(e) + "“ abgelehnt (" + String(e.fehler || "ohne Grund").slice(0, 100) + "). Es bleibt im Gerät; neuer Versuch in 10 Minuten.";
    try { if (rotFn) return rotFn(t); } catch (x) {}
    try { toast("⚠ " + t, 15000); } catch (x) {}
  }

  /* ---------------- Warteschlange (je Pfad nur der neueste Wunsch) ---------------- */
  const AUSGANG = (() => {
    let liste = null, laeuft = false;
    const bestaetigt = [];
    const laden = async () => {
      if (liste) return liste;
      try { liste = (await SPEICHER.liesStreng("ausgang")) || {}; }
      catch (e) { await SPEICHER.sichereKopie("ausgang", "ausgang-defekt-" + jetzt()); liste = {}; }   // unlesbar: beiseitelegen, nie still überschreiben
      return liste;
    };
    const sichern = () => SPEICHER.schreib("ausgang", liste);
    return {
      async add(app, pfad, op, data, art) {
        await laden();
        art = art || (/^(szenen_wertung|turnier_)/.test(pfad) ? "wertung" : /^eingang\//.test(pfad) ? "auftrag" : /^auftraege\//.test(pfad) ? "karte" : /^data\/users\//.test(pfad) ? "abgleich" : "db");
        const key = app + "|" + pfad, alt = liste[key];
        liste[key] = { app, pfad, op, data: op === "delete" ? null : kopie(data), art: art || "db", am: jetzt(), id: jetzt().toString(36) + Math.random().toString(36).slice(2, 8), seit: alt ? alt.seit : jetzt(), versuche: alt ? alt.versuche : 0 };
        await sichern(); melden(); setTimeout(() => AUSGANG.senden(), 30);
      },
      async liste() { await laden(); return Object.values(liste).sort((a, b) => a.seit - b.seit); },
      anzahl() { return liste ? Object.keys(liste).length : 0; },
      async verwerfen(key) { await laden(); delete liste[key]; await sichern(); melden(); },
      async offenFuer(app, pfad) { await laden(); return liste[app + "|" + pfad] || null; },
      beiBestaetigung(fn) { bestaetigt.push(fn); },
      async senden() {
        await laden();
        if (laeuft || !Object.keys(liste).length) return;
        if (!(await VM.pruefen())) return;
        laeuft = true; melden(); let gesendet = 0;
        try {
          for (const e of Object.values(liste).sort((a, b) => a.seit - b.seit)) {
            if (e.abgelehnt && jetzt() - e.abgelehnt < 10 * 60000) continue;   // abgelehnt: andere nicht aufhalten, später erneut
            let r = null;
            try { r = await VM.anfrage("POST", e.app + "/db/" + e.pfad.split("/").map(encodeURIComponent).join("/"), { op: e.op, data: e.data, am: e.am, id: e.id }); }
            catch (err) {
              e.versuche = (e.versuche || 0) + 1; e.fehler = String((err && err.message) || err).slice(0, 120);
              if (err && err.status >= 400 && err.status < 500) { if (!e.abgelehnt) abgelehntMelden(e); e.abgelehnt = jetzt(); await sichern(); continue; }
              await sichern(); VM.erreichbar = false; break;   // Netz, Zeitgrenze, 5xx: später alles erneut
            }
            if (!(r && r.ok)) { e.versuche = (e.versuche || 0) + 1; e.fehler = (r && r.fehler) || "keine Bestätigung"; if (!e.abgelehnt) abgelehntMelden(e); e.abgelehnt = jetzt(); await sichern(); continue; }
            const key = e.app + "|" + e.pfad;
            if (liste[key] && liste[key].am === e.am) { delete liste[key]; await sichern(); if (e.art !== "db" && e.art !== "abgleich") gesendet++; }   // erst nach Bestätigung löschen; ein neuerer Wunsch bleibt
            bestaetigt.forEach((f) => { try { f(e, r); } catch (x) {} });
          }
        } finally { laeuft = false; melden(); if (gesendet && !Object.keys(liste).length) toast("✓ " + (gesendet === 1 ? "1 Eintrag" : gesendet + " Einträge") + " an die VM gesendet"); }
      },
      laeuft: () => laeuft
    };
  })();

  /* db-Schnittstelle über die VM: Spiegel im Gerät, Schreiben über die Warteschlange */
  const vmDbs = {};
  function vmDb(app, opt) {
    if (vmDbs[app]) return vmDbs[app];
    opt = opt || {};
    const spiegel = lokalDb("vm-" + app);
    const gesperrt = (p) => (opt.nurLesen || []).some((v) => p === v || p.startsWith(v + "/"));
    const url = (p) => app + "/db/" + p.split("/").map(encodeURIComponent).join("/");
    const L = new Map();
    const tell = async (p) => { const fs = L.get(p); if (!fs || !fs.size) return; const s = await doc(p).get(); fs.forEach((f) => { try { f(s); } catch (e) {} }); };
    const doc = (p) => ({
      id: p.split("/").pop(), path: p,
      async get() {
        const offen = await AUSGANG.offenFuer(app, p);
        if (offen) return schnapp(p, offen.op === "delete" ? null : offen.data, true);
        if (await VM.pruefen()) {
          try { const r = await VM.anfrage("GET", url(p)); const v = r && r.exists ? r.data : null; await spiegel.doc(p).set(v); if (v == null) await spiegel.doc(p).delete(); return schnapp(p, v, false); }
          catch (e) { /* Spiegel */ }
        }
        return spiegel.doc(p).get();
      },
      async set(d) {
        if (gesperrt(p)) throw Object.assign(new Error("In der App nur lesbar: " + p), { code: "nur_lesen" });
        await AUSGANG.add(app, p, "set", d); await spiegel.doc(p).set(d); tell(p);
      },
      async update(d) { const alt = (await this.get()).data(); if (alt == null) throw new Error("Dokument fehlt: " + p); return this.set(Object.assign(alt, kopie(d))); },
      async delete() {
        if (gesperrt(p)) throw Object.assign(new Error("In der App nur lesbar: " + p), { code: "nur_lesen" });
        await AUSGANG.add(app, p, "delete", null); await spiegel.doc(p).delete(); tell(p);
      },
      onSnapshot(cb, err) { if (!L.has(p)) L.set(p, new Set()); L.get(p).add(cb); this.get().then(cb, err || (() => {})); return () => L.get(p).delete(cb); }
    });
    const collection = (c) => ({
      path: c, doc: (id) => doc(c + "/" + (id || ("x" + jetzt().toString(36) + Math.random().toString(36).slice(2, 6)))),
      async get(opt) {
        let docs = null, ausCache = true;
        if (!(opt && opt.nurSpiegel) && await VM.pruefen()) {
          try {
            const r = await VM.anfrage("GET", url(c));
            docs = (r && r.docs) || []; ausCache = false;
            const vorn = spiegel._k(c + "/"), alt = kinder(await SPEICHER.schluessel(vorn), vorn).map((x) => x.slice(vorn.length));
            const da = new Set(docs.map((d) => String(d.id)));
            for (const d of docs) { const alt = await SPEICHER.lies(spiegel._k(c + "/" + d.id)); if (JSON.stringify(alt) !== JSON.stringify(d.data == null ? null : d.data)) await spiegel.doc(c + "/" + d.id).set(d.data); }
            for (const id of alt) if (!da.has(id)) await spiegel.doc(c + "/" + id).delete();
          } catch (e) { docs = null; }
        }
        let snaps = docs ? docs.map((d) => schnapp(c + "/" + d.id, d.data, false)) : (await spiegel.collection(c).get()).docs;
        const offen = (await AUSGANG.liste()).filter((e) => e.app === app && e.pfad.startsWith(c + "/") && e.pfad.slice(c.length + 1).indexOf("/") < 0);
        for (const e of offen) {
          snaps = snaps.filter((s) => s.id !== e.pfad.split("/").pop());
          if (e.op === "set") snaps.push(schnapp(e.pfad, e.data, true));
        }
        return { docs: snaps, empty: !snaps.length, size: snaps.length, metadata: { fromCache: ausCache } };
      },
      async add(d) { const r = this.doc(); await r.set(d); return r; }
    });
    const api = { doc, collection, blobUrl: (id) => VM.blobUrl(app, id), neuLesen: async () => { for (const p of L.keys()) await tell(p); } };
    vmDbs[app] = api;
    return api;
  }

  /* ---------------- Takt: beim Öffnen, im Vordergrund, bei Netz, alle 30 s ---------------- */
  const beiVerbindung = [];
  let taktLaeuft = false;
  async function takt(sofort) {
    if (taktLaeuft || K.vmAus) return;
    taktLaeuft = true;
    try {
      const ok = await VM.pruefen(sofort);
      if (ok) { await AUSGANG.senden(); for (const f of beiVerbindung) { try { await f(); } catch (e) {} } }
    } finally { taktLaeuft = false; melden(); }
  }
  function sichtbar() { try { return document.visibilityState !== "hidden"; } catch (e) { return true; } }
  document.addEventListener("visibilitychange", () => { if (sichtbar()) { VM.geprueft = 0; takt(true); } });
  window.addEventListener("online", () => { VM.geprueft = 0; takt(true); });
  setInterval(() => { if (sichtbar()) takt(); }, 30000);
  setTimeout(() => takt(true), 400);
  try { const App = nativ && window.Capacitor.Plugins && window.Capacitor.Plugins.App; if (App && App.addListener) App.addListener("appStateChange", (s) => { if (s && s.isActive) { VM.geprueft = 0; takt(true); } }); } catch (e) {}

  /* ---------------- Anzeige ---------------- */
  const vor = (ms) => { if (!ms) return "noch nie"; const m = Math.max(0, Math.round((jetzt() - ms) / 60000)); return m < 1 ? "gerade eben" : m < 60 ? "vor " + m + " Min." : m < 2880 ? "vor " + Math.round(m / 60) + " Std." : "vor " + Math.round(m / 1440) + " Tagen"; };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const STIL = `.hoer-pill{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:4px 12px;border-radius:999px;border:1px solid #d8d2c4;background:#fff;color:#1d1d1f;font:600 13px/1.2 system-ui,-apple-system,sans-serif;cursor:pointer;white-space:nowrap}
.hoer-pill .p{width:10px;height:10px;border-radius:50%;background:#8E8E93;flex:none;box-shadow:0 0 0 2px #fff}.hoer-pill.ok .p{background:#1E7A3C}
.hoer-pill.fix{position:fixed;z-index:9000;right:max(10px,env(safe-area-inset-right));bottom:max(10px,env(safe-area-inset-bottom));background:#fff;color:#1d1d1f;box-shadow:0 2px 10px rgba(0,0,0,.18)}
.hoer-blatt{position:fixed;inset:0;z-index:9100;display:none;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.35)}.hoer-blatt.an{display:flex}
.hoer-blatt>div{width:min(560px,100%);max-height:85vh;overflow:auto;background:#fff;color:#1d1d1f;border-radius:16px 16px 0 0;padding:16px 16px max(16px,env(safe-area-inset-bottom));font:15px/1.45 system-ui,-apple-system,sans-serif}
.hoer-blatt .griff{width:36px;height:5px;border-radius:3px;background:#C7C7CC;margin:0 auto 10px}.hoer-blatt h3{margin:0 0 8px;font-size:17px;display:flex;justify-content:space-between;align-items:center}.hoer-blatt button{min-height:44px;padding:8px 14px;border-radius:10px;border:1px solid #c9c4b8;background:#f4f1ea;color:#1d1d1f;font:600 15px system-ui,sans-serif;cursor:pointer}
.hoer-blatt .z{margin:6px 0;color:#3a3a3c}.hoer-blatt .w{font-size:13px;color:#5b5b60;border-top:1px solid #e6e1d6;padding-top:8px;margin-top:8px}.hoer-blatt ul{margin:4px 0;padding-left:20px;font-size:14px}
.hoer-blatt .probe{margin-top:10px;padding:10px;border:2px dashed #C96B1A;border-radius:10px;background:#fff8ef}
.hoer-toast{position:fixed;z-index:9200;left:50%;transform:translateX(-50%);bottom:max(64px,calc(env(safe-area-inset-bottom) + 64px));max-width:min(92vw,520px);background:#1d1d1f;color:#fff;padding:10px 14px;border-radius:12px;font:600 14px/1.35 system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.3);opacity:0;pointer-events:none;transition:opacity .25s}.hoer-toast.an{opacity:1}
@media (prefers-reduced-motion:reduce){.hoer-toast{transition:none}}`;
  function stil() { if (document.getElementById("hoer-stil")) return; const s = document.createElement("style"); s.id = "hoer-stil"; s.textContent = STIL; document.head.appendChild(s); }
  let toastFn = null;
  function toast(t, ms) { if (toastFn) { try { return toastFn(t); } catch (e) {} } stil(); let el = document.getElementById("hoer-toast"); if (!el) { el = document.createElement("div"); el.id = "hoer-toast"; el.className = "hoer-toast"; el.setAttribute("role", "status"); document.body.appendChild(el); } el.textContent = t; el.classList.add("an"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("an"), ms || 4500); }
    const warten = (n) => n + (n === 1 ? " wartet" : " warten");
  function pillText() {
    const n = AUSGANG.anzahl(), ok = VM.erreichbar;
    return (ok ? "VM verbunden" : "VM offline") + (n ? " · " + warten(n) : "") + (VM.probeAn() ? " · Probe" : "");
  }
  function zeileVon(e) {
    const d = e.data || {};
    if (e.art === "auftrag") { const m = String(d.text || "").match(/^Titel:\s*(.+)$/m); return "Neuer Strang" + (m ? " „" + m[1].trim() + "“" : ""); }
    if (e.art === "karte") return "Kartenwunsch" + (d.wunsch ? " „" + String(d.wunsch).slice(0, 50) + "“" : "");
    if (e.art === "wertung") return "Wertung einer Szene";
    if (e.art === "abgleich") return /\/stand$/.test(e.pfad) ? "Gehörtes und Länge" : /\/w-/.test(e.pfad) ? (e.op === "delete" ? "Wunsch-Karte löschen" : "Wunsch-Karte") : "Abgleich";
    if (/^duo\//.test(e.pfad)) return "Kopplung mit dem Laptop";
    if (/^einstellungen\//.test(e.pfad)) return "Einstellung";
    return e.op === "delete" ? "Löschen" : "Eintrag";
  }
  let pillEl = null, extraZeilen = null;
  function pill(ort) {
    stil();
    if (!pillEl) {
      pillEl = document.createElement("button"); pillEl.type = "button"; pillEl.className = "hoer-pill"; pillEl.setAttribute("aria-label", "Verbindung zur Claude-VM");
      pillEl.innerHTML = '<span class="p" aria-hidden="true"></span><span class="t"></span>';
      pillEl.onclick = blatt;
    }
    const ziel = ort && (typeof ort === "string" ? document.querySelector(ort) : ort);
    if (ziel) { pillEl.classList.remove("fix"); if (pillEl.parentNode !== ziel) ziel.insertBefore(pillEl, ziel.firstChild); }
    else { pillEl.classList.add("fix"); if (!pillEl.parentNode) document.body.appendChild(pillEl); }
    aktualisieren();
    return pillEl;
  }
  function aktualisieren() {
    if (pillEl) { pillEl.classList.toggle("ok", VM.erreichbar); pillEl.querySelector(".t").textContent = "🖥️ " + pillText(); }
    const b = document.getElementById("hoer-blatt"); if (b && b.classList.contains("an")) blattInhalt();
  }
  lauscher.add(aktualisieren);
  async function blattInhalt() {
    const b = document.getElementById("hoer-blatt"); if (!b) return;
    const l = await AUSGANG.liste();
    const zeilen = l.slice(0, 12).map((e) => `<li>${esc(zeileVon(e))}${e.abgelehnt ? ` · <span style="color:#B3261E">von der VM abgelehnt (${esc(e.fehler || "")})</span> <button type="button" data-hv="${esc(e.app + "|" + e.pfad)}" style="min-height:36px;padding:4px 10px">${verwerfenFrage === e.app + "|" + e.pfad ? "Wirklich verwerfen?" : "Verwerfen"}</button>` : ""}</li>`).join("");
    const extra = typeof extraZeilen === "function" ? extraZeilen() : "";
    b.firstChild.innerHTML = `<div class="griff" aria-hidden="true"></div><h3>🖥️ Claude-VM <button type="button" data-hz aria-label="Schließen">✕</button></h3>
      ${VM.erreichbar ? "" : `<p class="z"><b>Offline.</b> Alles im Gerät bleibt nutzbar. Zum Senden: Tailscale am iPhone einschalten, dann „Jetzt prüfen und senden“.</p>`}
      <p class="z">${VM.erreichbar ? "<b>Verbunden</b> · " : ""}${esc(VM.adresse() || "Adresse der VM noch nicht eingetragen")}</p>
      <p class="z">Zuletzt verbunden: ${esc(vor(VM.zuletztErreicht))}${!VM.erreichbar && VM.fehler ? " · " + esc(VM.fehler) : ""}</p>
      <p class="z">Letzter Abgleich mit Claude: ${esc(vor(VM.abgleich))}${VM.abgleich ? " (" + esc(new Date(VM.abgleich).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })) + ")" : ""}${VM.abgleichErgebnis === "fehler" ? ` · <span style="color:#B3261E">mit Fehler${VM.abgleichNotiz ? ": " + esc(VM.abgleichNotiz.slice(0, 160)) : ""}</span>` : ""}. Der Abgleich läuft einmal am Tag um 4:44 Uhr; erst dann kommen neue Stränge, Karten und Gehörtes in den Apps an.</p>
      <p class="z">${l.length ? `<b>${warten(l.length)}</b> auf das Senden. Alles bleibt im Gerät, bis die VM den Empfang bestätigt.` : "Nichts wartet. Alles ist bei der VM angekommen."}</p>
      ${zeilen ? `<ul>${zeilen}${l.length > 12 ? `<li>… und ${l.length - 12} weitere</li>` : ""}</ul>` : ""}
      ${extra}
      <p><button type="button" data-hs>${AUSGANG.laeuft() ? "Sendet …" : "Jetzt prüfen und senden"}</button></p>
      <p class="w">Gespeichert im Gerät (${esc({ dateien: "Dateien der App", geraet: "Gerätespeicher", arbeitsspeicher: "nur bis zum Neuladen – dieses Gerät erlaubt kein Speichern", speicher: "…" }[SPEICHER.art()])}). Die VM ist nur im eigenen Tailscale-Netz erreichbar.</p>
      ${K.probe ? `<div class="probe"><b>🧪 Nur in der Testfassung:</b> Die echte VM ist hier nicht erreichbar (Artefakte dürfen keine fremden Adressen aufrufen). Die Probe-VM spielt sie im Gerät nach, damit du Warteschlange, Senden und Laden ausprobieren kannst.<p><button type="button" data-hp>${VM.probeAn() ? "Probe-VM ausschalten (wie ohne Netz)" : "Probe-VM einschalten"}</button></p></div>` : ""}`;
  }
  let verwerfenFrage = null;
  function blatt() {
    stil();
    let b = document.getElementById("hoer-blatt");
    if (!b) {
      b = document.createElement("div"); b.id = "hoer-blatt"; b.className = "hoer-blatt"; b.setAttribute("role", "dialog"); b.setAttribute("aria-modal", "true"); b.appendChild(document.createElement("div"));
      b.addEventListener("click", async (ev) => {
        if (ev.target === b || ev.target.closest("[data-hz]")) { b.classList.remove("an"); return; }
        if (ev.target.closest("[data-hs]")) { VM.geprueft = 0; await takt(true); blattInhalt(); return; }
        if (ev.target.closest("[data-hp]")) { VM.probeSetzen(!VM.probeAn()); setTimeout(blattInhalt, 300); return; }
        const hv = ev.target.closest("[data-hv]");
        if (hv) { const k = hv.dataset.hv; if (verwerfenFrage === k) { verwerfenFrage = null; await AUSGANG.verwerfen(k); } else verwerfenFrage = k; blattInhalt(); return; }
      });
      document.body.appendChild(b);
    }
    b.classList.add("an"); blattInhalt();
  }

  window.HOER = {
    konfig: K, nativ, speicher: SPEICHER, db: (ns) => lokalDb(ns || "lokal"), vmDb, vm: VM, ausgang: AUSGANG,
    takt, beiVerbindung: (f) => beiVerbindung.push(f), aendert: (f) => lauscher.add(f), melden,
    pill, blatt, toast, vor, esc, warten, setzeToast: (f) => { toastFn = f; }, setzeRot: (f) => { rotFn = f; }, setzeBlattZusatz: (f) => { extraZeilen = f; }
  };
})();
