// 📦 Local Export – lokaler Ersatz für window.claude (Laufzeitvertrag 0.2.89 von claude.ai)
// Wird vom lokalen Server vor allen Skripten der App eingebunden. Stellt claude.use(name) mit denselben
// Namensräumen bereit, die die App in Claude hatte: db, sample, user, permissions, artifact/self, assets,
// downloads, room. Nicht lokal verfügbar (use() liefert null, wie in Claude bei fehlender Freigabe): comments, files, mcp.
(() => {
  "use strict";
  if (window.claude && window.claude.__lokal) return;
  const K = __LE_KONFIG__;
  const CAPS = K.capabilities || {};
  const TAB = "t" + Math.random().toString(36).slice(2, 10);
  const ICH = K.benutzer.id;
  const fehler = (code, message, extra) => Object.assign({ code, message: message || code }, extra || {});
  const tief = (o) => { if (o && typeof o === "object" && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) tief(v); } return o; };
  const klon = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  const warte = (ms) => new Promise((r) => setTimeout(r, ms));

  async function post(url, body) {
    let r;
    try { r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) }); }
    catch (e) { throw fehler("unavailable", "Lokaler Server nicht erreichbar"); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw fehler(j.code || "unavailable", j.message);
    return j;
  }

  // ------------------------------------------------------------ Ereignisstrom vom Server
  const HOERER = new Set();
  let es = null;
  function strom() {
    if (es) return;
    es = new EventSource("/__le/events?tab=" + TAB);
    es.onmessage = (m) => { let e; try { e = JSON.parse(m.data); } catch (x) { return; } for (const h of HOERER) { try { h(e); } catch (x) { console.error(x); } } };
    es.onerror = () => { /* EventSource verbindet sich selbst neu */ };
    es.onopen = () => { for (const h of HOERER) { try { h({ t: "wieder" }); } catch (x) { /* - */ } } };
  }
  HOERER.add((e) => { if (e.t === "reload") location.reload(); });

  // ------------------------------------------------------------ Oberfläche (Hinweise, Schlüssel-Dialog)
  let wirt = null, schatten = null;
  function ui() {
    if (schatten) return schatten;
    wirt = document.createElement("local-export-ui");
    wirt.style.cssText = "position:fixed;inset:auto 16px 16px auto;z-index:2147483647;";
    schatten = wirt.attachShadow({ mode: "open" });
    schatten.innerHTML = `<style>
      :host{all:initial}*{box-sizing:border-box;font:14px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
      .toasts{display:flex;flex-direction:column;gap:8px;align-items:flex-end;max-width:min(420px,calc(100vw - 32px))}
      .toast{background:#1d1b22;color:#f4f2f7;border-radius:12px;padding:10px 14px;box-shadow:0 6px 24px rgba(0,0,0,.25);display:flex;gap:10px;align-items:center}
      .toast button,.dlg button{border:0;border-radius:8px;padding:6px 12px;cursor:pointer;background:#7c6cf0;color:#fff;font-weight:600}
      .toast button.leise,.dlg button.leise{background:transparent;color:inherit;opacity:.8}
      .schleier{position:fixed;inset:0;background:rgba(10,8,20,.45);display:flex;align-items:center;justify-content:center}
      .dlg{background:#fff;color:#1d1b22;border-radius:16px;padding:22px;width:min(460px,calc(100vw - 32px));box-shadow:0 20px 60px rgba(0,0,0,.3)}
      .dlg h2{margin:0 0 6px;font-size:17px;font-weight:700}.dlg p{margin:0 0 12px;color:#5b5866}
      .dlg input{width:100%;padding:10px 12px;border:1px solid #cfcbe0;border-radius:10px;margin:4px 0 12px}
      .dlg .reihe{display:flex;gap:8px;justify-content:flex-end}.dlg .fehler{color:#b3261e;min-height:1.2em;margin:-6px 0 8px}
      @media (prefers-color-scheme:dark){.dlg{background:#232129;color:#f4f2f7}.dlg p{color:#b9b5c6}.dlg input{background:#18161d;color:#f4f2f7;border-color:#47435a}}
    </style><div class="toasts"></div>`;
    (document.body || document.documentElement).appendChild(wirt);
    return schatten;
  }
  function toast(text, { knopf, dauer = 6000, id } = {}) {
    const s = ui(), box = s.querySelector(".toasts");
    let t = id && box.querySelector(`[data-id="${id}"]`);
    if (!t) { t = document.createElement("div"); t.className = "toast"; if (id) t.dataset.id = id; box.appendChild(t); }
    t.replaceChildren();
    const sp = document.createElement("span"); sp.textContent = text; t.appendChild(sp);
    if (knopf) { const b = document.createElement("button"); b.textContent = knopf.text; b.onclick = () => { knopf.f(); t.remove(); }; t.appendChild(b); }
    clearTimeout(t._z); if (dauer) t._z = setTimeout(() => t.remove(), dauer);
    return t;
  }
  let dialogLaeuft = null;
  function schluesselDialog(grund) {
    if (dialogLaeuft) return dialogLaeuft;
    dialogLaeuft = new Promise((fertig) => {
      const s = ui(), w = document.createElement("div");
      w.className = "schleier";
      w.innerHTML = `<div class="dlg" role="dialog" aria-modal="true"><h2>Anthropic-API-Schlüssel</h2>
        <p>${grund || (K.schluessel && K.schluessel.eigener
          ? "Diese App hat einen eigenen API-Schlüssel, damit ihre Kosten getrennt abgerechnet werden. Lege in der Anthropic-Konsole einen Schlüssel mit dem Namen „" + K.name + "“ an und hinterlege ihn hier; er gilt nur für diese App und bleibt auf diesem Rechner (macOS-Schlüsselbund, Konto „" + K.schluessel.konto + "“)."
          : "Diese App fragt Claude über die Anthropic-API. Hinterlege einmal deinen Schlüssel; er gilt für alle lokal exportierten Apps ohne eigenen Schlüssel und bleibt auf diesem Rechner (macOS-Schlüsselbund).")}</p>
        <input type="password" placeholder="sk-ant-…" autocomplete="off" spellcheck="false"><div class="fehler"></div>
        <div class="reihe"><button class="leise" data-a="nein">Abbrechen</button><button data-a="ja">Speichern</button></div></div>`;
      s.appendChild(w);
      const inp = w.querySelector("input"), fe = w.querySelector(".fehler");
      setTimeout(() => inp.focus(), 30);
      const zu = (ok) => { w.remove(); dialogLaeuft = null; fertig(ok); };
      w.querySelector('[data-a="nein"]').onclick = () => zu(false);
      const speichern = async () => {
        try { const r = await post("/__le/key", { key: inp.value }); toast("🔑 Schlüssel gespeichert (" + r.quelle + ")"); zu(true); }
        catch (e) { fe.textContent = e.message || "Speichern fehlgeschlagen"; }
      };
      w.querySelector('[data-a="ja"]').onclick = speichern;
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") speichern(); if (e.key === "Escape") zu(false); });
    });
    return dialogLaeuft;
  }

  // ------------------------------------------------------------ db
  const SEG = /^[A-Za-z0-9_\-.~:@+]{1,200}$/;
  function pfad(p, gerade) {
    if (typeof p !== "string" || !p) throw new TypeError("db: Pfad muss ein nicht-leerer String sein");
    const s = p.split("/");
    if (s.length > 16) throw new TypeError("db: höchstens 16 Segmente");
    if (new TextEncoder().encode(p).length > 1000) throw new TypeError("db: Pfad länger als 1000 Bytes");
    for (const x of s) if (!SEG.test(x) || x === "." || x === "..") throw new TypeError("db: ungültiges Segment »" + x + "«");
    if ((s.length % 2 === 0) !== gerade) throw new TypeError("db: " + (gerade ? "Dokumentpfad braucht eine gerade" : "Sammlungspfad braucht eine ungerade") + " Segmentzahl (hat " + s.length + ")");
    return s;
  }
  const neueId = () => { const a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"; let s = ""; const r = crypto.getRandomValues(new Uint8Array(20)); for (const b of r) s += a[b % 62]; return s; };
  const META = Object.freeze({ fromCache: false, hasPendingWrites: false });
  const ABOS = { n: 0 };
  function dbOp(op, b) { return post("/__le/db", { op, ...b }); }
  async function mitRetry(f) { try { return await f(); } catch (e) { if (e.code === "unavailable") { await warte(300 + Math.random() * 500); return f(); } throw e; } }
  function snapDoc(id, r) {
    const data = r && r.exists ? tief(r.data) : undefined;
    return Object.freeze({ id, exists: !!(r && r.exists), data: () => data, metadata: META, _v: r && r.exists ? r.version : 0 });
  }
  function abo(art, schluessel, holen, next, error) {
    if (ABOS.n >= 64) { setTimeout(() => (error ? error(fehler("resource_exhausted", "höchstens 64 Abos")) : reportError(new Error("resource_exhausted"))), 0); return () => {}; }
    ABOS.n++; strom();
    let tot = false, t = null, laeuft = false, nochmal = false;
    const lauf = async () => {
      if (tot) return;
      if (laeuft) { nochmal = true; return; }
      laeuft = true;
      try { const s = await holen(); if (!tot && s) next(s); }
      catch (e) { if (e.code === "invalid_argument" || e.code === "resource_exhausted") { tot = true; ABOS.n--; HOERER.delete(h); if (error) error(e); } }
      laeuft = false; if (nochmal) { nochmal = false; lauf(); }
    };
    const h = (e) => { if (e.t === "wieder" || (e.t === "db" && (art === "doc" ? e.path === schluessel : e.coll === schluessel))) { clearTimeout(t); t = setTimeout(lauf, 15); } };
    HOERER.add(h);
    setTimeout(lauf, 0);
    return () => { if (!tot) { tot = true; ABOS.n--; HOERER.delete(h); } };
  }
  function docRef(p) {
    const s = pfad(p, true), id = s[s.length - 1];
    return Object.freeze({
      id, path: p,
      get: async () => snapDoc(id, await mitRetry(() => dbOp("get", { path: p }))),
      set: async (data) => { if (!data || typeof data !== "object" || Array.isArray(data)) throw fehler("invalid_argument", "set: Objekt erwartet"); await dbOp("set", { path: p, data: klon(data) }); },
      update: async (data) => { if (!data || typeof data !== "object" || Array.isArray(data)) throw fehler("invalid_argument", "update: Objekt erwartet"); await dbOp("update", { path: p, data: klon(data) }); },
      delete: async () => { await dbOp("delete", { path: p }); },
      acquire: async (o) => { if (!o || typeof o.holder !== "string") throw fehler("invalid_argument", "acquire: holder fehlt"); return dbOp("acquire", { path: p, holder: o.holder, ttlMs: o.ttlMs, data: o.data && klon(o.data) }); },
      onSnapshot(next, error) {
        let letzte = null;
        return abo("doc", p, async () => { const r = await dbOp("get", { path: p }); const v = r.exists ? r.version : 0; if (letzte && letzte._v === v) return null; letzte = snapDoc(id, r); return letzte; }, next, error);
      },
      collection: (sub) => sammlung(p + "/" + sub),
    });
  }
  function abfrage(coll, spec) {
    const q = {
      where(f, op, v) { if (spec.where.length >= 10) throw new TypeError("db: höchstens 10 Filter"); if (!["==", "!=", "<", "<=", ">", ">=", "in", "not-in", "array-contains"].includes(op)) throw new TypeError("db: Operator unbekannt: " + op); return abfrage(coll, { ...spec, where: [...spec.where, [String(f), op, klon(v)]] }); },
      orderBy(f, dir) { if (spec.orderBy) throw new TypeError("db: höchstens ein orderBy"); return abfrage(coll, { ...spec, orderBy: [String(f), dir === "desc" ? "desc" : "asc"] }); },
      limit(n) { if (!(n >= 1 && n <= 1000)) throw new TypeError("db: limit 1–1000"); return abfrage(coll, { ...spec, limit: n | 0 }); },
      async get() { const r = await mitRetry(() => dbOp("query", { coll, ...spec })); const docs = r.docs.map(d => snapDoc(d.id, { exists: true, data: d.data, version: d.version })); return snapQuery(docs, docs.map((d, i) => ({ type: "added", doc: d, oldIndex: -1, newIndex: i }))); },
      onSnapshot(next, error) {
        let alt = null;
        return abo("coll", coll, async () => {
          const r = await dbOp("query", { coll, ...spec }), vorher = alt ? new Map(alt.map((d, i) => [d.id, [d, i]])) : new Map();
          const docs = r.docs.map(d => { const a = vorher.get(d.id); return a && a[0]._v === d.version ? a[0] : snapDoc(d.id, { exists: true, data: d.data, version: d.version }); });
          const jetzt = new Map(docs.map((d, i) => [d.id, i])), ch = [];
          if (alt) for (const [id, [d, i]] of vorher) if (!jetzt.has(id)) ch.push({ type: "removed", doc: d, oldIndex: i, newIndex: -1 });
          docs.forEach((d, i) => { const a = vorher.get(d.id); if (!a) ch.push({ type: "added", doc: d, oldIndex: -1, newIndex: i }); else if (a[0] !== d || a[1] !== i) ch.push({ type: "modified", doc: d, oldIndex: a[1], newIndex: i }); });
          if (alt && !ch.length) return null;
          alt = docs; return snapQuery(docs, ch);
        }, next, error);
      },
    };
    return q;
  }
  function snapQuery(docs, ch) { const d = Object.freeze(docs.slice()), c = Object.freeze(ch.map(Object.freeze)); return Object.freeze({ docs: d, size: d.length, empty: !d.length, docChanges: () => c, metadata: META }); }
  function sammlung(p) {
    pfad(p, false);
    const q = abfrage(p, { where: [], orderBy: null, limit: null });
    return Object.freeze({ ...q, path: p, doc: (id) => docRef(p + "/" + (id === undefined ? neueId() : id)), add: async (data) => { const r = docRef(p + "/" + neueId()); await r.set(data); return r; } });
  }
  const DB = Object.freeze({ doc: docRef, collection: sammlung });

  // ------------------------------------------------------------ user
  const PROFIL = Object.freeze({ id: ICH, name: K.benutzer.name || "Ich", avatarUrl: "", color: "#7c6cf0", email: K.benutzer.email || null, isMe: true, guest: false });
  const mitUser = !!CAPS.user;
  const USER = Object.freeze({
    isOwner: async () => true, canEdit: async () => true, can: async () => true,
    id: async () => (mitUser ? ICH : null),
    me: async () => ({ id: mitUser ? ICH : null, name: PROFIL.name, avatarUrl: "", color: PROFIL.color, email: PROFIL.email, isOwner: true, canEdit: true }),
    profiles: async (ids) => { const o = {}; for (const i of [].concat(ids)) o[i] = i === ICH ? PROFIL : Object.freeze({ id: i, name: "", avatarUrl: "", color: "#888", email: null, isMe: false, guest: false }); return o; },
    name: async () => PROFIL.name, avatarUrl: async () => null, email: async () => PROFIL.email,
    search: async (q) => (!q || PROFIL.name.toLowerCase().includes(String(q).toLowerCase()) ? [PROFIL] : []),
  });

  // ------------------------------------------------------------ permissions
  const NAMEN = ["artifact", "assets", "comments", "db", "downloads", "files", "mcp", "room", "sample", "self", "user"];
  const verfuegbar = (n) => !!CAPS[n] && !["comments", "files", "mcp"].includes(n);
  const PERMISSIONS = Object.freeze({
    state: async (name) => { const z = (n) => (verfuegbar(n) ? "granted" : "unavailable"); if (name) return z(name); const o = {}; for (const n of NAMEN) o[n] = z(n); return o; },
    request: async (names) => { const o = {}; for (const n of names || NAMEN) o[n] = verfuegbar(n) ? "granted" : "unavailable"; return o; },
    manage: async () => { einstellungen(); },
  });

  // ------------------------------------------------------------ sample (Anthropic-API über den lokalen Server)
  const CACHE = new Map();
  const RAHMEN = "Du antwortest einer Web-App, die die Antwort direkt anzeigt oder weiterverarbeitet. Es gibt keinen Gesprächsverlauf außer dem übergebenen. Folge dem Format, das die Anweisung verlangt.";
  function jsonLesen(t) {
    const s = String(t).trim();
    try { return { ok: true, v: JSON.parse(s) }; } catch (e) { /* weiter */ }
    const f = s.match(/```(?:json)?\s*\n([\s\S]*?)\n?```/); if (f) { try { return { ok: true, v: JSON.parse(f[1]) }; } catch (e) { /* weiter */ } }
    const a = s.search(/[[{]/), b = Math.max(s.lastIndexOf("}"), s.lastIndexOf("]"));
    if (a >= 0 && b > a) { try { return { ok: true, v: JSON.parse(s.slice(a, b + 1)) }; } catch (e) { /* - */ } }
    return { ok: false };
  }
  async function bildBlock(blob) {
    const typ = blob.type || "";
    if (!/^image\/(jpeg|png|webp|gif)$/.test(typ)) throw fehler("image_rejected", "Bildtyp nicht erlaubt: " + typ);
    if (blob.size > 20 * 1024 * 1024) throw fehler("image_rejected", "Bild größer als 20 MB");
    let bmp; try { bmp = await createImageBitmap(blob, { imageOrientation: "from-image" }); } catch (e) { throw fehler("image_rejected", "Bild nicht lesbar"); }
    const mp = bmp.width * bmp.height, f = mp > 1.2e6 ? Math.sqrt(1.2e6 / mp) : 1;
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(bmp.width * f)); c.height = Math.max(1, Math.round(bmp.height * f));
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const aus = typ === "image/png" ? "image/png" : "image/jpeg", url = c.toDataURL(aus, 0.9);
    return { type: "image", source: { type: "base64", media_type: aus, data: url.slice(url.indexOf(",") + 1) } };
  }
  async function sha(blob) { const h = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join(""); }
  async function runde(body, signal, beiText) {
    let r;
    try { r = await fetch("/__le/sample", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal }); }
    catch (e) { throw signal.aborted ? fehler("cancelled") : fehler("upstream_error", "Lokaler Server nicht erreichbar"); }
    const rd = r.body.getReader(), dec = new TextDecoder(); let puf = "", ende = null;
    try {
      for (;;) {
        const { value, done } = await rd.read(); if (done) break;
        puf += dec.decode(value, { stream: true });
        let i; while ((i = puf.indexOf("\n")) >= 0) {
          const z = puf.slice(0, i); puf = puf.slice(i + 1); if (!z.trim()) continue;
          const e = JSON.parse(z);
          if (e.t === "text") beiText(e.d); else if (e.t === "end") { ende = e; if (e.tokens) console.info("🪙 " + e.tokens.zeile + " · " + (body.le_stelle || "App")); } else if (e.t === "error") throw fehler(e.code, e.message);
          else if (e.t === "werkzeuge") console.info("📦 Claude nutzte: " + e.n.join(", "));
        }
      }
    } catch (e) { if (signal.aborted) throw fehler("cancelled"); throw e.code ? e : fehler("upstream_error", String(e.message || e)); }
    if (!ende) throw fehler(signal.aborted ? "cancelled" : "upstream_error", "Antwort unvollständig");
    return ende;
  }
  // Aufrufstelle für die 🪙-Zeile: zwei Stack-Rahmen außerhalb der Laufzeit („index.html:812 erzeugen ← index.html:1540 bauen“)
  function aufrufStelle() {
    try {
      const out = [];
      for (const roh of String(new Error().stack || "").split("\n").slice(1)) {
        const z = roh.trim(); if (!z || /eval at |UtilityScript|__playwright/.test(z)) continue;
        let name = "", ort = "";
        const safari = !z.startsWith("at ") && z.match(/^([^\s@]*)@(.*)$/);
        if (safari) { name = safari[1]; ort = safari[2]; }
        else { const c = z.match(/^at (?:async )?(?:(.*?) \()?(.*?)\)?$/); if (!c) continue; name = c[1] || ""; ort = c[2]; }
        const m = ort.match(/^(.*):(\d+):\d+$/); if (!m || /\/__le\//.test(m[1])) continue;
        let datei = m[1].replace(/^blob:/, "").replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*\/?/i, "").split(/[?#]/)[0];
        datei = datei === "<anonymous>" ? "skript" : (datei || "index.html");
        name = name.replace(/^(?:Object|HTML\w*Element|Window|async)\.?\s*/, "");
        out.push(datei + ":" + m[2] + (name && !/^(?:<anonymous>|eval|new|global code|module code)$/.test(name) ? " " + name : ""));
        if (out.length === 2) break;
      }
      return out.join(" ← ");
    } catch (e) { return ""; }
  }
  async function frage(verb, input, opts) {
    const stelle = aufrufStelle();
    if (opts === null || (opts !== undefined && (typeof opts !== "object" || Object.getPrototypeOf(opts) !== Object.prototype))) throw fehler("invalid_request", "options muss ein einfaches Objekt sein");
    opts = opts || {};
    if (opts.signal !== undefined && !(opts.signal instanceof AbortSignal)) throw fehler("invalid_request", "signal muss ein AbortSignal sein (ctl.signal)");
    if (opts.onText !== undefined && typeof opts.onText !== "function") throw fehler("invalid_request", "onText muss eine Funktion sein");
    const tier = opts.modelTier || "default";
    if (!["default", "complex", "quick"].includes(tier)) throw fehler("invalid_request", "modelTier unbekannt: " + tier);
    let turns;
    if (typeof input === "string") { if (!input.trim()) throw fehler("invalid_request", "input leer"); turns = [{ role: "user", content: input }]; }
    else if (Array.isArray(input) && input.length) {
      turns = [];
      for (const t of input) {
        if (!t || (t.role !== "user" && t.role !== "assistant") || typeof t.content !== "string" || !t.content.trim()) throw fehler("invalid_request", "Turns: role user|assistant und nicht-leerer content");
        const l = turns[turns.length - 1]; if (l && l.role === t.role) l.content += "\n\n" + t.content; else turns.push({ role: t.role, content: t.content });
      }
      if (turns[0].role !== "user" || turns[turns.length - 1].role !== "user") throw fehler("invalid_request", "Turns müssen mit user beginnen und enden");
    } else throw fehler("invalid_request", "input: String oder Liste von Turns");
    if (new TextEncoder().encode(turns.map(t => t.content).join("")).length > 262144) throw fehler("prompt_too_large", "mehr als 256 KiB");
    const tools = opts.tools;
    if (tools !== undefined) {
      if (!Array.isArray(tools)) throw fehler("invalid_request", "tools muss eine Liste sein");
      if (opts.cache !== undefined && opts.cache !== false) throw fehler("invalid_request", "cache zusammen mit tools ist nicht erlaubt");
      const namen = new Set();
      for (const t of tools) { if (!t || !/^[A-Za-z0-9_-]{1,128}$/.test(t.name) || namen.has(t.name) || typeof t.description !== "string" || typeof t.execute !== "function") throw fehler("invalid_request", "Werkzeug ungültig: " + (t && t.name)); namen.add(t.name); }
    }
    let bilder = [];
    if (opts.images) {
      if (!(CAPS.sample && CAPS.sample.images)) throw fehler("images_unavailable", "Die App erlaubt keine Bilder");
      bilder = opts.images instanceof Blob ? [opts.images] : [...opts.images];
      if (bilder.length > 20) throw fehler("image_rejected", "zu viele Bilder");
    }
    const c = opts.cache, cachebar = !tools && c !== false;
    const gc = c && typeof c === "object" ? Math.min(864e5, c.gcTime || 3e5) : 3e5;
    const signal = opts.signal || new AbortController().signal;
    if (signal.aborted) throw fehler("cancelled");
    const schl = cachebar ? JSON.stringify([verb, turns, tier, opts.model || "", opts.effort || "", await Promise.all(bilder.map(sha))]) : null;
    const melde = (alles, delta) => { if (opts.onText && !signal.aborted) { try { const r = opts.onText({ text: alles, delta }); if (r && r.catch) r.catch(console.error); } catch (e) { console.error(e); } } };
    if (schl && !(c && c.refresh)) { const h = CACHE.get(schl); if (h && Date.now() - h.t < Math.min(gc, h.gc)) { await warte(0); melde(h.text, h.text); return h; } }
    const bloecke = await Promise.all(bilder.map(bildBlock));
    const messages = turns.map((t, i) => (i === turns.length - 1 && bloecke.length ? { role: "user", content: [...bloecke, { type: "text", text: t.content }] } : { role: t.role, content: t.content }));
    const system = RAHMEN + (verb === "json" ? " Die Antwort wird maschinell als JSON gelesen: Gib zum Schluss (nach eventuellen Werkzeug-Aufrufen oder Websuchen) nur den einen JSON-Wert aus." : "");
    let modell = opts.model || K.modelle[tier], text = "", gezeigt = "", stop = null, rundeNr = 0, modellAngewandt = !!opts.model;
    const maxRunden = tools ? 6 : 1;
    const beiText = (d) => {
      text += d;
      if (!gezeigt && !text.trim()) return;
      const neu = text.slice(gezeigt.length); if (!neu) return;
      gezeigt = text; melde(text, neu);
    };
    while (rundeNr < maxRunden) {
      const body = { model: modell, max_tokens: (K.modelle.max_tokens || {})[tier] || 16000, system, messages, le_tier: tier,
        le_stelle: (stelle || "App") + (verb === "json" ? " · json" : "") + (rundeNr ? " · Runde " + (rundeNr + 1) : "") };
      if (["low", "medium", "high"].includes(opts.effort)) body.le_effort = opts.effort;   // der Server setzt daraus Denken und Aufwand
      if (tools && tools.length) { body.tools = tools.map(t => ({ name: t.name, description: t.description, input_schema: t.inputSchema || { type: "object", properties: {} } })); if (rundeNr === maxRunden - 1) body.tool_choice = { type: "none" }; }
      if (rundeNr > 0 && text.trim()) text += "\n\n";
      let r;
      try { r = await runde(body, signal, beiText); }
      catch (e) {
        if (e.code === "kein_schluessel" || (e.code === "not_granted" && /abgelehnt/.test(e.message || ""))) {
          const ok = await schluesselDialog(e.code === "not_granted" ? "Der hinterlegte Schlüssel wurde von der Anthropic-API abgelehnt. Bitte einen gültigen Schlüssel eingeben." : undefined);
          if (ok && !signal.aborted) continue;
          throw fehler("not_granted", "Kein gültiger API-Schlüssel", text.trim() ? { text: gezeigt } : {});
        }
        if (opts.model && modell === opts.model && e.code === "invalid_request" && /model/i.test(e.message || "")) { modell = K.modelle[tier]; modellAngewandt = false; continue; }
        throw Object.assign(e, gezeigt ? { text: gezeigt } : {});
      }
      stop = r.stop_reason; messages.push({ role: "assistant", content: r.content }); rundeNr++;
      if (stop !== "tool_use" || !tools) break;
      const ergebnisse = await Promise.all(r.content.filter(b => b.type === "tool_use").map(async (b) => {
        const t = tools.find(x => x.name === b.name), ac = new AbortController(), zeit = setTimeout(() => ac.abort(), 150000);
        const ab = () => ac.abort(); signal.addEventListener("abort", ab);
        try {
          if (!t) throw new Error("Werkzeug unbekannt: " + b.name);
          let out = await t.execute(b.input || {}, { signal: ac.signal });
          out = typeof out === "string" ? out : JSON.stringify(out === undefined ? null : out);
          return { type: "tool_result", tool_use_id: b.id, content: out.slice(0, 32768) };
        } catch (e) { return { type: "tool_result", tool_use_id: b.id, content: "Error: " + (e && e.message || e), is_error: true }; }
        finally { clearTimeout(zeit); signal.removeEventListener("abort", ab); ac.abort(); }
      }));
      if (signal.aborted) throw fehler("cancelled", "abgebrochen", gezeigt ? { text: gezeigt } : {});
      messages.push({ role: "user", content: ergebnisse });
    }
    if (signal.aborted) throw fehler("cancelled", "abgebrochen", gezeigt ? { text: gezeigt } : {});
    const voll = gezeigt || text.trim();
    if (!voll.trim()) throw fehler("empty_completion", "Claude hat keinen Text geliefert");
    const truncated = stop === "max_tokens";
    if (verb === "json") {
      // nur der Text nach dem letzten Werkzeug-Block zählt (Websuche, Seitenwerkzeuge): Erzähltes davor wird nicht gelesen
      const inh = messages[messages.length - 1].content, ab = inh.map(b => b.type !== "text").lastIndexOf(true);
      const letzte = inh.slice(ab + 1).filter(b => b.type === "text").map(b => b.text).join("");
      const j = jsonLesen(letzte.trim() ? letzte : voll);
      if (!j.ok || truncated) throw fehler("invalid_json", truncated ? "Antwort abgeschnitten" : "Kein JSON in der Antwort", { text: voll });
      if (schl) CACHE.set(schl, { text: voll, truncated, t: Date.now(), gc, json: j.v, modelTierApplied: tier });
      return { json: j.v };
    }
    const erg = { text: voll, truncated, modelTierApplied: tier };
    if (modellAngewandt) erg.modelApplied = opts.model;
    if (schl) CACHE.set(schl, { ...erg, t: Date.now(), gc });
    return erg;
  }
  const strip = (r) => { const o = { text: r.text, truncated: r.truncated, modelTierApplied: r.modelTierApplied }; if (r.modelApplied) o.modelApplied = r.modelApplied; return o; };
  const SAMPLE = function sample(input, options) { return frage("sample", input, options).then(strip); };
  SAMPLE.json = function json(input, options) { return frage("json", input, options).then(r => (r.json !== undefined ? r.json : jsonLesen(r.text).v)); };
  SAMPLE.limits = async () => { const o = { maxPromptBytes: 262144, tools: { maxCount: 32 } }; if (CAPS.sample && CAPS.sample.images) o.images = { maxCount: 20, maxInputBytes: 20 * 1024 * 1024, mediaTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"] }; return o; };
  Object.freeze(SAMPLE);

  // ------------------------------------------------------------ artifact / self (Neuveröffentlichen = Dateien im App-Ordner ersetzen)
  const b64 = async (blob) => { const u8 = new Uint8Array(await blob.arrayBuffer()); let s = ""; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
  const ARTIFACT = Object.freeze({
    async publish(x) {
      if (typeof x === "string") return post("/__le/publish", { html: x });
      if (!x || typeof x !== "object") throw fehler("invalid_argument", "publish: HTML oder Dateien erwartet");
      const files = {};
      for (const [k, v] of Object.entries(x)) {
        if (v === null || (v && v.delete)) files[k] = null;
        else if (typeof v === "string") files[k] = { content: v };
        else if (v && v.content instanceof Blob) files[k] = { base64: await b64(v.content) };
        else files[k] = { content: String(v.content) };
      }
      return post("/__le/publish", { files });
    },
    edit: async () => { throw fehler("capability_removed", "artifact.edit ist lokal nicht verfügbar; publish nutzen"); },
    sync: async (fn) => { await fn(); },
    metadata: async (refs) => { const o = {}; for (const r of refs || []) o[r] = { id: r, title: K.name, type: null }; return o; },
  });

  // ------------------------------------------------------------ assets, downloads
  const ASSETS = Object.freeze({
    async upload(blob, o) {
      if (!(blob instanceof Blob)) throw fehler("invalid_argument", "upload: Blob erwartet");
      const r = await fetch("/__le/assets", { method: "POST", headers: { "content-type": (o && o.type) || blob.type || "application/octet-stream" }, body: blob });
      if (!r.ok) throw fehler("unavailable", "Upload fehlgeschlagen"); return r.json();
    },
    list: () => post("/__le/assets/list"),
    delete: (ref) => post("/__le/assets/delete", { id: String(ref).replace(/^.*\/_blob\//, "") }),
  });
  const DOWNLOADS = Object.freeze({
    async save({ filename, data } = {}) {
      if (!filename) throw fehler("invalid_request", "filename fehlt");
      const blob = data instanceof Blob ? data : new Blob([data]);
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000); return { status: "saved" };
    },
  });

  // ------------------------------------------------------------ room (alle offenen Fenster dieser App auf diesem Rechner)
  const PEER = "p" + TAB;
  function raumObjekt(name) {
    let peers = [], onPeersH = new Set();
    const ausWire = (l) => l.map(p => Object.freeze({ peer: p.peer, by: ICH, isMe: p.peer === PEER, sameTab: p.peer === PEER, kind: "viewer", guest: false, presence: Object.freeze(p.presence || {}), updatedAt: p.updatedAt }));
    HOERER.add((e) => {
      if (e.t !== "peers" || e.raum !== name) return;
      const alt = new Map(peers.map(p => [p.peer, p])), neu = ausWire(e.peers), nm = new Map(neu.map(p => [p.peer, p]));
      const joined = neu.filter(p => !alt.has(p.peer)), left = peers.filter(p => !nm.has(p.peer)), updated = neu.filter(p => alt.has(p.peer) && alt.get(p.peer).updatedAt !== p.updatedAt);
      peers = neu; if (joined.length || left.length || updated.length) for (const h of onPeersH) { try { h({ peers, joined, left, updated }); } catch (x) { console.error(x); } }
    });
    strom(); post("/__le/room/peers", { raum: name }).then(r => { peers = ausWire(r.peers); }).catch(() => {});
    return Object.freeze({
      name,
      emit: async (topic, data) => { await post("/__le/room/emit", { raum: name, topic: String(topic), data: klon(data), peer: PEER, tab: TAB }); },
      on(topic, handler) { const h = (e) => { if (e.t === "room" && e.raum === name && e.topic === topic) handler(Object.freeze({ topic, data: e.data, peer: e.peer, by: ICH, isMe: e.peer === PEER, sameTab: e.tab === TAB, kind: "viewer", guest: false })); }; HOERER.add(h); return () => HOERER.delete(h); },
      presence: async (patch) => { await post("/__le/room/presence", { raum: name, peer: PEER, tab: TAB, patch: klon(patch || {}) }); },
      peers: () => peers,
      onPeers(handler) { onPeersH.add(handler); setTimeout(() => handler({ peers, joined: peers, left: [], updated: [] }), 0); return () => onPeersH.delete(handler); },
      leave: async () => { await post("/__le/room/leave", { raum: name, peer: PEER }); },
    });
  }
  let ROOM = null;
  function room() {
    if (ROOM) return ROOM;
    const lobby = raumObjekt(""), benannt = new Map();
    ROOM = Object.freeze({
      ...lobby,
      join: (n) => { n = String(n); if (!benannt.has(n)) benannt.set(n, raumObjekt(n)); return benannt.get(n); },
      sendToClaudeSession: async () => { throw fehler("unavailable", "Lokal gibt es keine Claude-Sitzung"); },
      canSendToClaudeSession: async () => ({ ok: false, reason: "local" }),
    });
    return ROOM;
  }

  // ------------------------------------------------------------ Links nach claude.ai (Skill-Brücke)
  const istClaude = (u) => { try { const x = new URL(u, location.href); return /(^|\.)claude\.ai$/.test(x.hostname); } catch (e) { return false; } };
  HOERER.add((e) => {
    if (e.t !== "bruecke") return;
    const j = e.job, id = "b" + j.id;
    if (j.status === "in_arbeit") toast("⏳ /" + j.skill + " läuft lokal mit Claude …", { id, dauer: 0 });
    else if (j.status === "fertig") toast("✓ /" + j.skill + " fertig" + (j.meldung ? ": " + j.meldung.replace(/\s+/g, " ").slice(0, 160) : ""), { id, dauer: 9000 });
    else if (j.status === "fehler") toast("✕ /" + j.skill + " ging lokal nicht: " + (j.meldung || ""), { id, dauer: 12000 });
  });
  async function claudeLink(href) {
    const u = new URL(href, location.href), lokal = K.links && K.links[u.origin + u.pathname];
    if (lokal === "self") return;
    if (lokal) { window.open(lokal, "_blank"); return; }
    const extern = () => post("/__le/oeffnen", { url: u.href }).catch(() => {});
    if (u.pathname === "/new" && u.searchParams.get("q")) {
      const prompt = u.searchParams.get("q");
      try {
        const r = await post("/__le/bruecke", { prompt });
        if (r.lokal) { strom(); toast("⏳ /" + r.job.skill + " startet lokal …", { id: "b" + r.job.id, dauer: 0 }); return; }
        toast("Dieser Schritt braucht Claude" + (r.skill ? " (/" + r.skill + ")" : "") + " und läuft nicht lokal.", { knopf: { text: "In Claude öffnen", f: extern }, dauer: 15000 });
      } catch (e) { toast("Brücke nicht erreichbar: " + e.message); }
      return;
    }
    toast("Link führt zu claude.ai.", { knopf: { text: "Im Browser öffnen", f: extern }, dauer: 10000 });
  }
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0) return;
    const a = e.target && e.target.closest && e.target.closest("a[href]");
    if (a && istClaude(a.href)) { e.preventDefault(); claudeLink(a.href); }
  });
  const wo = window.open;
  window.open = function (url, ...rest) { if (url && istClaude(String(url))) { claudeLink(String(url)); return null; } return wo.call(window, url, ...rest); };

  // ------------------------------------------------------------ Einstellungen
  async function einstellungen() {
    const [info, e] = await Promise.all([fetch("/__le/info").then(r => r.json()).catch(() => ({})), fetch("/__le/einstellungen.json").then(r => r.json()).catch(() => ({ werkzeuge: {} }))]);
    const w = e.werkzeuge || {}, ort = e.ort || {};
    const s = ui(), d = document.createElement("div");
    d.className = "schleier";
    const haken = (n, b, t) => `<label style="display:flex;gap:8px;align-items:center;margin:4px 0"><input type="checkbox" data-w="${n}" data-b="${b}" ${w[n] && w[n][b] ? "checked" : ""} style="width:auto;margin:0"> ${t}</label>`;
    d.innerHTML = `<div class="dlg" role="dialog" aria-modal="true"><h2>Einstellungen · ${K.name}</h2>
      <p>Anthropic-API-Schlüssel${info.eigenerSchluessel ? " (eigener Schlüssel nur für diese App)" : ""}: ${info.schluessel ? "hinterlegt (" + info.schluessel + ")" : "noch keiner"}. Neuen eingeben, um ihn zu ersetzen.</p>
      <input type="password" data-k placeholder="sk-ant-… (leer lassen = unverändert)" autocomplete="off" spellcheck="false">
      <p style="margin-top:4px"><b>Werkzeuge, die Claude nutzen darf</b> (laufen bei Anthropic; Websuche kostet extra je Suche)</p>
      ${haken("web_search", "app", "Websuche bei Claude-Aufrufen der App")}
      ${haken("web_fetch", "app", "Webseiten abrufen bei Claude-Aufrufen der App")}
      ${haken("web_search", "bruecke", "Websuche für lokal ausgeführte Skills")}
      ${haken("web_fetch", "bruecke", "Webseiten abrufen für lokal ausgeführte Skills")}
      <p style="margin-top:10px">Ungefährer Ort für die Websuche (optional)</p>
      <div style="display:flex;gap:8px"><input data-o="city" placeholder="Stadt" value="${(ort.city || "").replace(/"/g, "")}"><input data-o="country" placeholder="Land (DE)" maxlength="2" style="max-width:110px" value="${(ort.country || "").replace(/"/g, "")}"></div>
      <div class="fehler"></div><p style="font-size:12px">Daten: ${info.daten || "?"}</p>
      <div class="reihe"><button class="leise" data-a="nein">Abbrechen</button><button data-a="ja">Speichern</button></div></div>`;
    s.appendChild(d);
    const fe = d.querySelector(".fehler");
    return new Promise((fertig) => {
      d.querySelector('[data-a="nein"]').onclick = () => { d.remove(); fertig(false); };
      d.querySelector('[data-a="ja"]').onclick = async () => {
        try {
          const k = d.querySelector("[data-k]").value.trim();
          if (k) await post("/__le/key", { key: k });
          const werkzeuge = {};
          for (const c of d.querySelectorAll("[data-w]")) (werkzeuge[c.dataset.w] = werkzeuge[c.dataset.w] || {})[c.dataset.b] = c.checked;
          const o = {}; for (const i of d.querySelectorAll("[data-o]")) if (i.value.trim()) o[i.dataset.o] = i.value.trim();
          await post("/__le/einstellungen", { werkzeuge, ort: Object.keys(o).length ? o : null });
          d.remove(); toast("⚙︎ Einstellungen gespeichert"); fertig(true);
        } catch (x) { fe.textContent = x.message || "Speichern fehlgeschlagen"; }
      };
    });
  }

  // ------------------------------------------------------------ claude.use
  const NS = { db: () => DB, user: () => USER, sample: () => SAMPLE, artifact: () => ARTIFACT, self: () => ARTIFACT, assets: () => ASSETS, downloads: () => DOWNLOADS, room: () => room(), permissions: () => PERMISSIONS };
  const MEMO = new Map();
  function use(name) {
    if (MEMO.has(name)) return MEMO.get(name);
    const dekl = name === "permissions" ? true : name === "self" || name === "artifact" ? !!(CAPS.self || CAPS.artifact) : verfuegbar(name);
    if (!dekl || !NS[name]) return new Promise((r) => setTimeout(() => r(null), 0));
    const p = new Promise((r) => setTimeout(() => r(NS[name]()), 0));
    MEMO.set(name, p); return p;
  }
  const C = { use };
  Object.defineProperty(C, "__lokal", { value: true });
  Object.defineProperty(C, "__einstellungen", { value: einstellungen });
  Object.defineProperty(window, "claude", { value: Object.freeze(C), configurable: false, writable: false });
  if (/[?&]le-einstellungen\b/.test(location.search)) addEventListener("load", einstellungen);
  strom(); // hält die Verbindung zum lokalen Server (Neuladen nach publish, Ende der App beim Schließen des Fensters)
})();
