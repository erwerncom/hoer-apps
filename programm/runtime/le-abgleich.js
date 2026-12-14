/* 📦 Local Export · Abgleich (le-abgleich/1)
 * Derselbe Code läuft in der App in Claude und in der lokalen Fassung. Er wird beim Export (einbauen.py) als eigener
 * Skript-Block mit dem Attribut data-local-export="abgleich" in die App eingebaut; davor steht die Konfiguration:
 *   window.LE_ABGLEICH = { app: "Erzähler", slug: "erzaehler", logbuch: true, knopf: true,
 *     bereiche: [ { id: "turniere", name: "Turniere", pfade: ["turniere", "turniere/*\/runden"], zeitfeld: "geaendert" } ] };
 * pfade: Sammlungen (ungerade Segmentzahl) oder Dokumente (gerade); "*" steht für jede Dokument-ID einer Ebene;
 *   "data/users/me/…" meint den eigenen Bereich (wird beim Austausch neutral als „me“ geschrieben).
 * zeitfeld (optional): Feld, das die App bei JEDER Änderung neu setzt (ms oder ISO). Es zählt nur, wenn es sich mit dem
 *   Inhalt geändert hat. Sonst gilt der Zeitpunkt, zu dem der Abgleich die Änderung bemerkt hat: Er beobachtet die
 *   Sammlungen live (onSnapshot), prüft beim Start und vor jedem Export und Import.
 * Regel beim Import: je Dokument gewinnt die neuere Fassung; Löschungen wandern als Löschvermerk mit. Hat eine Sammlung
 *   1000 oder mehr Dokumente, gleicht der Bereich nicht ab (die Datenbank liefert nicht mehr auf einmal; sonst würden
 *   Dokumente fälschlich als gelöscht gelten). Dateien aus einer anderen App werden nicht übernommen.
 * Bereich „aenderungen“ (bei logbuch: true): das interne Logbuch le_logbuch – Prompts, mit denen die jeweils
 *   andere Fassung eine Änderung nachzieht.
 * API: LeAbgleich.oeffnen(), LeAbgleich.exportieren(id), LeAbgleich.importieren(text), LeAbgleich.logbuch()
 */
(() => {
  "use strict";
  const K = window.LE_ABGLEICH;
  if (!K || window.LeAbgleich) return;
  const FORMAT = "le-abgleich/1", META = "le_abgleich", LOG = "le_logbuch";
  const TEIL = 800, LOESCH_TAGE = 120, MAX_ABOS = 40;   // Stand in Teilen zu 800 Pfaden; Löschvermerke 120 Tage; höchstens 40 Live-Abos
  const bereiche = (K.bereiche || []).map((b) => ({ ...b, pfade: [].concat(b.pfade || []) }));
  if (K.logbuch && !bereiche.some((b) => b.id === "aenderungen")) bereiche.push({ id: "aenderungen", name: "Änderungen (Logbuch)", pfade: [LOG], zeitfeld: "geaendert" });
  const lokal = () => !!(window.claude && window.claude.__lokal);
  const seite = () => (lokal() ? "lokal" : "claude");
  let letzterFehler = null;
  const fehlerMerken = (e) => { letzterFehler = (e && e.message) || String(e); console.warn("📦 Abgleich: " + letzterFehler); };

  // ---------------------------------------------------------------- Dienste
  let dbP = null, ichP = null;
  const db = () => (dbP = dbP || (window.claude ? window.claude.use("db") : Promise.resolve(null)));
  const ich = () => (ichP = ichP || (async () => { try { const u = window.claude && (await window.claude.use("user")); return (u && (await u.id())) || null; } catch (e) { return null; } })());
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Eigener Bereich: „data/users/me/…“ ↔ data/users/<eigene ID>/… (die ID unterscheidet sich zwischen Claude und lokal)
  const zuEcht = async (p) => { if (!/^data\/users\/me(\/|$)/.test(p)) return p; const i = await ich(); return i ? p.replace(/^data\/users\/me(\/|$)/, "data/users/" + i + "$1") : p; };
  const zuNeutral = async (p) => { if (!/^data\/users\//.test(p)) return p; const i = await ich(); return i ? p.replace(new RegExp("^data/users/" + reEsc(i) + "(/|$)"), "data/users/me$1") : p; };

  function stabil(v) {
    if (Array.isArray(v)) return "[" + v.map(stabil).join(",") + "]";
    if (v && typeof v === "object") return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stabil(v[k])).join(",") + "}";
    return JSON.stringify(v === undefined ? null : v);
  }
  async function hash(d) {
    const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(stabil(d)));
    return [...new Uint8Array(b)].slice(0, 8).map((x) => x.toString(16).padStart(2, "0")).join("");
  }
  const zeitAus = (d, feld) => {
    if (!feld || !d) return null;
    const v = d[feld];
    if (typeof v === "number" && v > 1e11) return v;
    if (typeof v === "string") { const t = Date.parse(v); if (!isNaN(t)) return t; }
    return null;
  };

  // Alle Dokumente eines Bereichs: {docs: [{p (neutral), d}], quellen: [{art: "c"|"d", p}]}
  async function sammeln(b) {
    const D = await db(); if (!D) throw new Error("Datenbank in dieser Ansicht nicht verfügbar");
    const aus = [], quellen = [];
    const holen = async (c) => {
      quellen.push({ art: "c", p: c });
      const s = await D.collection(c).get();
      if (s.size >= 1000) throw new Error(`Bereich „${b.name}“: ${c} hat 1000 oder mehr Dokumente – mehr liefert die Datenbank nicht auf einmal. Damit nichts fälschlich als gelöscht gilt, gleicht dieser Bereich nicht ab; Bereich aufteilen.`);
      return s.docs;
    };
    async function rek(prefix, teile, i) {
      if (i === teile.length) {
        if (teile.length % 2 === 1) for (const x of await holen(prefix)) aus.push({ p: prefix + "/" + x.id, d: x.data() });
        else { quellen.push({ art: "d", p: prefix }); const s = await D.doc(prefix).get(); if (s.exists) aus.push({ p: prefix, d: s.data() }); }
        return;
      }
      const seg = teile[i], neu = prefix ? prefix + "/" : "";
      if (i % 2 === 1 && seg === "*") { for (const x of await holen(prefix)) await rek(neu + x.id, teile, i + 1); }
      else await rek(neu + seg, teile, i + 1);
    }
    for (const muster of b.pfade) { const echt = await zuEcht(muster); await rek("", echt.split("/"), 0); }
    const gesehen = new Set(), docs = [];
    for (const x of aus) { const p = await zuNeutral(x.p); if (!gesehen.has(p)) { gesehen.add(p); docs.push({ p, d: x.d }); } }
    return { docs, quellen };
  }
  function passt(b, p) {
    return b.pfade.some((m) => {
      const a = m.split("/"), s = p.split("/");
      if (s.length !== (a.length % 2 ? a.length + 1 : a.length)) return false;
      return a.every((x, i) => x === "*" || x === s[i]);
    });
  }

  // Stand je Bereich: Liste [pfad, hash|null, zeit, zeitfeldwert] in Teilen (le_abgleich/<bereich>, <bereich>~1, …),
  // damit kein Dokument zu groß wird; hash null = gelöscht (Löschvermerk, wird nach LOESCH_TAGE vergessen).
  async function standLesen(b) {
    const D = await db(), s = await D.doc(META + "/" + b.id).get(), stand = {};
    if (!s.exists) return stand;
    const k = s.data(), teile = [k.liste || []];
    for (let n = 1; n < (k.teile || 1); n++) { const t = await D.doc(META + "/" + b.id + "~" + n).get(); if (t.exists) teile.push(t.data().liste || []); }
    for (const l of teile) for (const [p, h, t, z] of l) stand[p] = { h, t, z };
    return stand;
  }
  async function standSchreiben(b, stand) {
    const D = await db(), grenze = Date.now() - LOESCH_TAGE * 864e5;
    const liste = Object.entries(stand).filter(([, v]) => v.h || v.t > grenze).map(([p, v]) => [p, v.h || null, v.t, v.z === undefined ? null : v.z]);
    const teile = []; for (let i = 0; i < liste.length; i += TEIL) teile.push(liste.slice(i, i + TEIL));
    if (!teile.length) teile.push([]);
    const alt = await D.doc(META + "/" + b.id).get(), altTeile = alt.exists ? alt.data().teile || 1 : 1;
    for (let n = 1; n < teile.length; n++) await D.doc(META + "/" + b.id + "~" + n).set({ liste: teile[n] });
    await D.doc(META + "/" + b.id).set({ liste: teile[0], teile: teile.length, geaendert: Date.now(), seite: seite() });
    for (let n = teile.length; n < altTeile; n++) await D.doc(META + "/" + b.id + "~" + n).delete();
  }

  // Je Bereich läuft immer nur ein Vorgang (Bemerken, Import) zur Zeit
  const ketten = new Map();
  function exklusiv(b, f) { const k = (ketten.get(b.id) || Promise.resolve()).then(f, f); ketten.set(b.id, k.catch(() => {})); return k; }

  // Änderungen bemerken: vergleicht den heutigen Inhalt mit dem gemerkten Stand
  async function erfassenRoh(b) {
    const { docs, quellen } = await sammeln(b), stand = await standLesen(b), jetzt = Date.now(), da = new Set();
    let anders = false;
    for (const x of docs) {
      da.add(x.p);
      const h = await hash(x.d), alt = stand[x.p], z = zeitAus(x.d, b.zeitfeld);
      if (!alt || alt.h !== h) {
        // Das Zeitfeld zählt nur, wenn es sich mitgeändert hat (sonst ist es z. B. nur die Erstellzeit)
        stand[x.p] = { h, t: z !== null && (!alt || alt.z !== z) ? z : jetzt, z };
        anders = true;
      }
    }
    for (const [p, v] of Object.entries(stand)) if (v.h && !da.has(p)) { stand[p] = { h: null, t: jetzt, z: null }; anders = true; }
    if (anders) await standSchreiben(b, stand);
    beobachten(b, quellen);
    return { docs, stand };
  }
  const erfassen = (b) => exklusiv(b, () => erfassenRoh(b));

  // Live beobachten, damit die Zeit einer Änderung nahe an ihrem wirklichen Zeitpunkt liegt
  const abos = new Set(), zeitplan = new Map();
  function bald(b) { clearTimeout(zeitplan.get(b.id)); zeitplan.set(b.id, setTimeout(() => erfassen(b).catch(fehlerMerken), 1500)); }
  async function beobachten(b, quellen) {
    const D = await db(); if (!D) return;
    for (const q of quellen) {
      const key = b.id + "|" + q.art + "|" + q.p;
      if (abos.has(key) || abos.size >= MAX_ABOS) continue;
      abos.add(key);
      let erst = true;
      const weiter = () => { if (erst) { erst = false; return; } bald(b); };
      try { (q.art === "c" ? D.collection(q.p) : D.doc(q.p)).onSnapshot(weiter, () => abos.delete(key)); } catch (e) { abos.delete(key); }
    }
  }

  // ---------------------------------------------------------------- Export und Import
  async function exportDaten(id) {
    const b = bereiche.find((x) => x.id === id); if (!b) throw new Error("Bereich unbekannt: " + id);
    const { docs, stand } = await erfassen(b);
    const dokumente = docs.map((x) => ({ p: x.p, t: stand[x.p].t, d: x.d }));
    const geloescht = Object.entries(stand).filter(([, v]) => !v.h).map(([p, v]) => ({ p, t: v.t }));
    return { format: FORMAT, app: K.app, slug: K.slug, bereich: b.id, name: b.name, quelle: seite(), erstellt: new Date().toISOString(), dokumente, geloescht };
  }
  async function speichern(name, text) {
    const dl = window.claude ? await window.claude.use("downloads") : null;
    if (dl) { await dl.save({ filename: name, data: new Blob([text], { type: "application/json" }) }); return; }
    if (!lokal()) throw new Error("Speichern ist in dieser Ansicht nicht freigegeben (Fähigkeit „downloads“ fehlt)");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "application/json" })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  async function exportieren(id) {
    const daten = await exportDaten(id), z = new Date(), s = (n) => String(n).padStart(2, "0");
    const name = `${K.slug}-${id}-${z.getFullYear()}${s(z.getMonth() + 1)}${s(z.getDate())}-${s(z.getHours())}${s(z.getMinutes())}-${daten.quelle}.json`;
    await speichern(name, JSON.stringify(daten));
    return { name, dokumente: daten.dokumente.length, geloescht: daten.geloescht.length };
  }
  // Plan: was ein Import ändern würde (ohne zu schreiben)
  async function planen(text) {
    let f; try { f = typeof text === "string" ? JSON.parse(text) : text; } catch (e) { throw new Error("Keine gültige Abgleich-Datei (JSON)"); }
    if (!f || f.format !== FORMAT) throw new Error("Unbekanntes Format – erwartet " + FORMAT);
    const b = bereiche.find((x) => x.id === f.bereich); if (!b) throw new Error("Diese App kennt den Bereich „" + f.bereich + "“ nicht");
    const { stand } = await erfassen(b);
    const plan = { b, f, schreiben: [], loeschen: [], eigeneNeuer: 0, gleich: 0, fremd: 0, andereApp: f.slug !== K.slug, gleicheFassung: f.quelle === seite() };
    for (const x of f.dokumente || []) {
      if (!passt(b, x.p)) { plan.fremd++; continue; }
      const h = await hash(x.d), alt = stand[x.p];
      if (alt && alt.h === h) { plan.gleich++; continue; }
      if (!alt || (x.t || 0) > (alt.t || 0)) plan.schreiben.push({ p: x.p, d: x.d, t: x.t, h, neu: !alt || !alt.h, vorher: alt && alt.h ? alt.h : null });
      else plan.eigeneNeuer++;
    }
    for (const x of f.geloescht || []) {
      if (!passt(b, x.p)) continue;
      const alt = stand[x.p];
      if (alt && alt.h && (x.t || 0) > (alt.t || 0)) plan.loeschen.push({ p: x.p, t: x.t, vorher: alt.h });
      else if (alt && alt.h) plan.eigeneNeuer++;
    }
    return plan;
  }
  async function ausfuehren(plan) {
    if (plan.andereApp) throw new Error(`Die Datei stammt aus „${plan.f.app || plan.f.slug}“, nicht aus „${K.app}“ – nicht übernommen.`);
    return exklusiv(plan.b, async () => {
      const D = await db(), stand = await standLesen(plan.b), r = { neu: 0, aktualisiert: 0, geloescht: 0, eigeneNeuer: plan.eigeneNeuer, seitVorschau: 0 };
      // Je Dokument noch einmal prüfen: hat es sich seit der Vorschau geändert, bleibt es unberührt
      const aktuell = async (ref) => { const s = await ref.get(); return s.exists ? hash(s.data()) : null; };
      for (const x of plan.schreiben) {
        const ref = D.doc(await zuEcht(x.p));
        if ((await aktuell(ref)) !== x.vorher) { r.seitVorschau++; continue; }
        await ref.set(x.d); stand[x.p] = { h: x.h, t: x.t || Date.now(), z: zeitAus(x.d, plan.b.zeitfeld) };
        x.neu ? r.neu++ : r.aktualisiert++;
      }
      for (const x of plan.loeschen) {
        const ref = D.doc(await zuEcht(x.p));
        if ((await aktuell(ref)) !== x.vorher) { r.seitVorschau++; continue; }
        await ref.delete(); stand[x.p] = { h: null, t: x.t || Date.now(), z: null }; r.geloescht++;
      }
      await standSchreiben(plan.b, stand);
      return r;
    });
  }
  async function importieren(text) { return ausfuehren(await planen(text)); }

  // ---------------------------------------------------------------- Logbuch
  async function logbuch() {
    const D = await db(); if (!D) return [];
    const s = await D.collection(LOG).get();
    return s.docs.map((x) => ({ id: x.id, ...x.data() })).filter((x) => x.status !== "verworfen").sort((a, b) => (a.status === "offen" ? 0 : 1) - (b.status === "offen" ? 0 : 1) || String(b.am || "").localeCompare(String(a.am || "")));
  }
  async function logbuchStatus(id, status) {
    const D = await db(); const r = D.doc(LOG + "/" + id), s = await r.get(); if (!s.exists) return;
    await r.set({ ...s.data(), status, geaendert: Date.now(), ...(status === "uebernommen" ? { uebernommenAm: new Date().toISOString(), uebernommenIn: seite() } : {}) });
  }
  async function kopieren(text, feld) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* weiter */ }
    try { feld.value = text; feld.hidden = false; feld.select(); if (document.execCommand("copy")) return true; } catch (e) { /* - */ }
    feld.hidden = false; feld.value = text; feld.select(); return false;
  }

  // ---------------------------------------------------------------- Oberfläche (Schatten-DOM, stört die App nicht)
  let wirt = null, sch = null;
  function ui() {
    if (sch) return sch;
    wirt = document.createElement("le-abgleich");
    wirt.style.cssText = "position:fixed;left:12px;bottom:12px;z-index:2147483646";
    sch = wirt.attachShadow({ mode: "open" });
    sch.innerHTML = `<style>
      :host{all:initial}*{box-sizing:border-box;font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
      .knopf{width:40px;height:40px;border-radius:20px;border:0;background:#2f2b3a;color:#fff;font-size:18px;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.25);opacity:.75}
      .knopf:hover{opacity:1}
      .schleier{position:fixed;inset:0;background:rgba(10,8,20,.45);display:flex;align-items:center;justify-content:center;padding:16px}
      .dlg{background:#fff;color:#1d1b22;border-radius:16px;padding:18px;width:min(560px,100%);max-height:calc(100vh - 32px);overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,.3)}
      h2{margin:0 0 4px;font-size:17px}h3{margin:16px 0 6px;font-size:14px}p{margin:0 0 10px;color:#5b5866}
      .zeile{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:8px 0;border-top:1px solid #eee}
      .zeile b{font-weight:600}.klein{font-size:12px;color:#77738a}
      button{border:0;border-radius:8px;padding:6px 10px;cursor:pointer;background:#7c6cf0;color:#fff;font-weight:600}
      button.leise{background:#ecebf3;color:#2f2b3a}.reihe{display:flex;gap:6px;flex-wrap:wrap}
      textarea{width:100%;min-height:90px;border:1px solid #cfcbe0;border-radius:10px;padding:8px;font:12px ui-monospace,monospace}
      .meldung{min-height:1.3em;margin-top:8px;color:#2f6b3a}.fehler{color:#b3261e}
      .marke{font-size:11px;padding:1px 6px;border-radius:6px;background:#ecebf3}.offen{background:#fde7c7}
      @media (prefers-color-scheme:dark){.dlg{background:#232129;color:#f4f2f7}p,.klein{color:#b9b5c6}.zeile{border-color:#3a3646}button.leise{background:#3a3646;color:#f4f2f7}textarea{background:#18161d;color:#f4f2f7;border-color:#47435a}.marke{background:#3a3646}.offen{background:#6b4a14}}
    </style>`;
    (document.body || document.documentElement).appendChild(wirt);
    return sch;
  }
  function knopf() {
    if (K.knopf === false) return;
    const s = ui(), b = document.createElement("button");
    b.className = "knopf"; b.title = "Abgleich mit der " + (lokal() ? "Claude" : "lokalen") + " Fassung"; b.textContent = "⇅";
    b.onclick = oeffnen; s.appendChild(b);
  }
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  async function oeffnen() {
    const s = ui(), w = document.createElement("div");
    w.className = "schleier";
    const andere = lokal() ? "Claude-Fassung" : "lokalen Fassung";
    w.innerHTML = `<div class="dlg" role="dialog" aria-modal="true"><h2>⇅ Abgleich · ${esc(K.app)}</h2>
      <p>Daten je Bereich als Datei mit der ${andere} austauschen. Beim Import gewinnt je Dokument die neuere Fassung.</p>
      <div data-bereiche></div>
      <h3>Importieren</h3>
      <div class="reihe"><input type="file" accept=".json,application/json" data-datei></div>
      <details style="margin-top:6px"><summary class="klein">… oder Inhalt einfügen</summary><textarea data-text placeholder='{"format":"le-abgleich/1", …}'></textarea><button class="leise" data-text-los>Einfügen und prüfen</button></details>
      <div data-plan></div>
      ${K.logbuch ? `<h3>Logbuch · Änderungen zwischen beiden Fassungen</h3><div data-log></div><textarea data-kopie hidden></textarea>` : ""}
      <div class="meldung" data-m></div>
      <div class="reihe" style="justify-content:flex-end;margin-top:10px"><button class="leise" data-zu>Schließen</button></div></div>`;
    s.appendChild(w);
    const $ = (q) => w.querySelector(q), m = $("[data-m]");
    const melde = (t, f) => { m.textContent = t; m.className = "meldung" + (f ? " fehler" : ""); };
    if (letzterFehler) melde("Zuletzt: " + letzterFehler, true);
    $("[data-zu]").onclick = () => w.remove();
    w.addEventListener("click", (e) => { if (e.target === w) w.remove(); });
    const bl = $("[data-bereiche]");
    for (const b of bereiche) {
      const z = document.createElement("div"); z.className = "zeile";
      z.innerHTML = `<div><b>${esc(b.name)}</b><div class="klein">${esc(b.pfade.join(", "))}</div></div><button data-ex>Exportieren</button>`;
      z.querySelector("[data-ex]").onclick = async () => {
        melde("Exportiere „" + b.name + "“ …");
        try { const r = await exportieren(b.id); melde("✓ " + r.name + " (" + r.dokumente + " Dokumente" + (r.geloescht ? ", " + r.geloescht + " Löschvermerke" : "") + ")"); }
        catch (e) { melde(e && e.code === "declined" ? "Speichern abgelehnt." : "Export fehlgeschlagen: " + (e.message || e.code || e), true); }
      };
      bl.appendChild(z);
    }
    const planZeigen = async (text) => {
      const pl = $("[data-plan]"); pl.textContent = "";
      try {
        const p = await planen(text);
        pl.innerHTML = `<div class="zeile"><div><b>${esc(p.b.name)}</b> aus der Fassung „${esc(p.f.quelle)}“ vom ${esc(new Date(p.f.erstellt).toLocaleString())}${p.andereApp ? ' <span class="marke offen">andere App: ' + esc(p.f.slug) + "</span>" : ""}
          <div class="klein">${p.schreiben.filter((x) => x.neu).length} neu · ${p.schreiben.filter((x) => !x.neu).length} aktualisiert · ${p.loeschen.length} gelöscht · ${p.eigeneNeuer} eigene neuer (bleiben) · ${p.gleich} gleich${p.fremd ? " · " + p.fremd + " außerhalb des Bereichs" : ""}</div>
          ${p.andereApp ? '<div class="klein fehler">Datei aus einer anderen App – Import gesperrt.</div>' : ""}${p.gleicheFassung ? '<div class="klein">Hinweis: Die Datei stammt aus dieser Fassung selbst.</div>' : ""}</div>
          <button data-los ${p.schreiben.length + p.loeschen.length && !p.andereApp ? "" : "disabled"}>Übernehmen</button></div>`;
        pl.querySelector("[data-los]").onclick = async () => {
          melde("Übernehme …");
          try { const r = await ausfuehren(p); melde(`✓ ${r.neu} neu, ${r.aktualisiert} aktualisiert, ${r.geloescht} gelöscht, ${r.eigeneNeuer} eigene neuer behalten${r.seitVorschau ? ", " + r.seitVorschau + " seit der Vorschau hier geändert (unberührt)" : ""}.`); pl.textContent = ""; if (K.logbuch) logZeigen(); }
          catch (e) { melde("Import fehlgeschlagen: " + (e.message || e.code || e), true); }
        };
      } catch (e) { melde(e.message || String(e), true); }
    };
    $("[data-datei]").onchange = async (e) => { const f = e.target.files && e.target.files[0]; if (f) planZeigen(await f.text()); };
    $("[data-text-los]").onclick = () => planZeigen($("[data-text]").value);
    async function logZeigen() {
      const box = $("[data-log]"); if (!box) return;
      const l = await logbuch(), fremd = l.filter((x) => x.herkunft !== seite()), eigen = l.filter((x) => x.herkunft === seite());
      box.innerHTML = "";
      const liste = (titel, eintraege, nachziehen) => {
        const h = document.createElement("div"); h.className = "klein"; h.style.marginTop = "6px"; h.textContent = titel; box.appendChild(h);
        if (!eintraege.length) { const z = document.createElement("div"); z.className = "klein"; z.textContent = "– keine –"; box.appendChild(z); return; }
        for (const x of eintraege) {
          const z = document.createElement("div"); z.className = "zeile";
          z.innerHTML = `<div><span class="marke ${x.status === "offen" ? "offen" : ""}">${x.status === "offen" ? "offen" : "übernommen"}</span> <b>${esc(x.titel || x.id)}</b><div class="klein">${esc(x.am ? new Date(x.am).toLocaleString() : "")} · ${esc(x.id)}</div></div>
            <div class="reihe"><button class="leise" data-k>Prompt kopieren</button>${nachziehen && x.status === "offen" ? "<button data-u>Übernommen</button>" : ""}</div>`;
          z.querySelector("[data-k]").onclick = async () => { const ok = await kopieren(x.prompt || "", $("[data-kopie]")); melde(ok ? "Prompt kopiert – " + (nachziehen ? "hier in der " + (lokal() ? "lokalen Fassung (Copilot)" : "Claude-Fassung (neuer Chat)") + " einfügen." : "für die andere Fassung.") : "Bitte den markierten Text kopieren."); };
          const u = z.querySelector("[data-u]"); if (u) u.onclick = async () => { await logbuchStatus(x.id, "uebernommen"); logZeigen(); };
          box.appendChild(z);
        }
      };
      liste("Aus der " + andere + " – hier nachziehen", fremd, true);
      liste("Hier entstanden – für die " + andere, eigen, false);
    }
    if (K.logbuch) logZeigen().catch((e) => melde("Logbuch: " + (e.message || e), true));
  }

  // Änderungen regelmäßig bemerken (beim Start und beim Verlassen), damit „neuere gewinnt“ verlässlich bleibt
  let laeuft = false;
  async function alleErfassen() { if (laeuft) return; laeuft = true; try { if (!(await db())) return; for (const b of bereiche) await erfassen(b).catch(fehlerMerken); } finally { laeuft = false; } }
  function start() {
    knopf();
    setTimeout(alleErfassen, 4000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") alleErfassen(); });
  }
  window.LeAbgleich = Object.freeze({ oeffnen, exportieren, exportDaten, planen, importieren, logbuch, logbuchStatus, erfassen: alleErfassen, fehler: () => letzterFehler, bereiche: () => bereiche.map((b) => ({ id: b.id, name: b.name, pfade: b.pfade })) });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
