/* 📋 Erzähler – Kopiertexte zwischen lokaler App und dem Vorleser in Claude (im Browser window.ErzFormat, in Node globalThis.ErzFormat)
 *
 * Lokal → Claude: ein Strang (eine Story mit ihren erzählten Zielen, den Kernpunkten, die diese Ziele tragen, dem roten Faden und den
 *   Beschreibungen der Erzähler-Agenten). Dauer 5, 10, 20 oder 30 Minuten.
 *   Enthält keine Bücher, keine Landkarte, keine Wertungen – nur, was der Vorleser zum Erzählen braucht.
 * Claude → lokal: die Rückmeldung. Je exportiertem Ziel „vorhanden“ oder „entfernt“; dazu optional eigene Ziele („Eigenes Ziel:“,
 *   wieder entfernte als „Eigenes Ziel entfernt:“), Kernsätze, Urteile zum Erzählstil („Stil <Agent>: positiv|neutral|negativ“),
 *   zu den Kernpunkten („Kernpunkt <ID>: sinnvoll|nicht sinnvoll“) und zum roten Faden („Roter Faden: positiv|neutral|negativ“).
 *   Breite und Fortsetzung bestimmt allein die lokale App (strangPlanen): Je erzähltem Ziel „Breite <Ziel-ID>: <Stufe – was hineingehört>“
 *   (passend zur Dauer). „Offen <ID>: <Thema>“ ist die einzige Quelle für eine Fortsetzung: ausgelassene Ziele (ID des Ziels) und
 *   Vertiefungen schmal oder mittel erzählter Ziele (ID des Ziels + „V“). Zu jedem Offen-Thema, wenn bekannt, „Reiz <ID>: <ein Satz,
 *   was daran spannend wäre>“ (aus `reiz`/`tiefer` der Landkarte; fehlt er, schreibt der Vorleser den Satz selbst). Wünscht die Person am Ende eine Fortsetzung, kommt
 *   „Fortsetzung: ja“ und je angehaktem Offen-Thema „Fortsetzung Ziel <ID>: ja“ zurück („Fortsetzung Thema: …“ älterer Vorleser wird
 *   noch gelesen, aber nicht mehr vorausgesetzt). Ein Strang für Teil 2 trägt „Teil: 2“ und „Bisher: <Kernsätze aus Teil 1>“.
 * Beide sind Zeilen der Form „Schlüssel: Wert“ zwischen einer Kopfzeile und „ENDE“. Mehrere Blöcke dürfen hintereinander stehen.
 */
(function (g) {
  "use strict";
  const KOPF_STRANG = "ERZÄHLER-STRANG 1", KOPF_RUECK = "ERZÄHLER-RÜCKMELDUNG 1";
  const LAENGEN = [5, 10, 20, 30];
  const eine = (t) => String(t == null ? "" : t).replace(/\s+/g, " ").trim();
  const STIMME_TEXT = (s) => s ? [s.geschlecht || "", s.tonhoehe != null ? "Tonhöhe " + s.tonhoehe : "", s.tempo != null ? "Tempo " + s.tempo : ""].filter(Boolean).join(", ") : "";
  // „positiv“ / „neutral“ / „negativ“ aus freiem Text (sonst null); „nicht gut“, „nicht gefallen“ sind negativ
  const urteil3 = (v) => { v = String(v || "").toLowerCase(); return /negativ|schlecht|nicht\s+(gut|gefallen|positiv)|👎|✕/.test(v) ? "negativ" : /positiv|gut|gefiel|gefallen|👍|✓/.test(v) ? "positiv" : /neutral|egal|mittel/.test(v) ? "neutral" : null; };
  const urteilKern = (v) => { v = String(v || "").toLowerCase(); return /nicht|unsinnig|👎|✕/.test(v) ? "nicht sinnvoll" : /sinnvoll|ja\b|👍|✓/.test(v) ? "sinnvoll" : null; };

  /* ---------- Breite und Offen (entscheidet allein die lokale App) ----------
   * Wörter je Ziel = Minuten × 150 / erzählte Ziele. Daraus die Stufe: unter 450 schmal, unter 900 mittel, sonst breit
   * (10 Min. mit 5 Zielen = 300 Wörter → schmal; 20 Min. mit 4 → mittel; 30 Min. mit 5 → breit). Der Text beschreibt nur, was hineingehört. */
  const WOERTER_JE_MINUTE = 150, OFFEN_MAX = 5;
  const BREITE = {
    schmal: "schmal – nur der Mechanismus, ein Beleg, keine Gegenpositionen",
    mittel: "mittel – Mechanismus mit einem Beispiel und einer Grenze, keine Gegenpositionen",
    breit: "breit – Mechanismus, zwei Beispiele, Gegenpositionen und Grenzen",
  };
  const BREITE_VERTIEFT = {
    schmal: "schmal, vertiefend – ein neuer Beleg oder Schritt über das bisher Erzählte hinaus, nichts wiederholen",
    mittel: "mittel, vertiefend – ein neues Beispiel und eine Grenze über das bisher Erzählte hinaus, nichts wiederholen",
    breit: "breit, vertiefend – neue Beispiele, Gegenpositionen und Grenzen über das bisher Erzählte hinaus, nichts wiederholen",
  };
  function breiteStufe(laenge, anzahl) {
    const w = (LAENGEN.includes(Number(laenge)) ? Number(laenge) : 20) * WOERTER_JE_MINUTE / Math.max(1, anzahl || 1);
    return w >= 900 ? "breit" : w >= 450 ? "mittel" : "schmal";
  }
  // Kurzes, hörbares Thema: eine Zeile, ohne Klammern, ohne Schlusszeichen
  const hoerbar = (t) => eine(t).replace(/\s*\([^)]*\)/g, "").replace(/[()[\]]/g, "").replace(/[\s.;:!,]+$/, "");
  const woerter = (t) => eine(t).split(" ").filter(Boolean).length;
  // Ein Satz, was an einem Offen-Thema spannend wäre (aus `reiz`/`tiefer` der Landkarte): einzeilig, ohne Klammern, höchstens 40 Wörter
  const satz = (t) => { const s = eine(t).replace(/\s*\([^)]*\)/g, "").replace(/[()[\]]/g, ""); return s && woerter(s) <= 40 ? s : ""; };
  // Setzt je erzähltem Ziel `breite`/`breiteStufe` und liefert die Offen-Liste:
  //   ausgelassene Ziele (abgewaehlt + ausgelassen) → { id: Ziel-ID, art: "ausgelassen", reiz?: Satz aus `reiz` }
  //   Vertiefungen schmal/mittel erzählter Ziele    → { id: Ziel-ID + "V", art: "vertiefung", reiz?: Satz aus `tiefer` } (nur mit kurzem Thema, höchstens OFFEN_MAX insgesamt)
  // Offen-IDs sind eindeutig und nie zugleich Ziel-ID eines erzählten Ziels.
  // Kernpunkte, die kein erzähltes Ziel trägt, bekommen `ausgelassen: true` und gehen nicht nach Claude (kernpunkteWahl).
  function strangPlanen(strang) {
    const alle = strang.ziele || [], erzaehlt = alle.filter((z) => !z.abgewaehlt);
    const wahl = kernpunkteWahl(strang.kernpunkte, alle.map((z) => ({ key: z.id, text: z.text, erzaehlt: !z.abgewaehlt })));
    (strang.kernpunkte || []).forEach((k, i) => { if (wahl[i]) delete k.ausgelassen; else k.ausgelassen = true; });
    const stufe = breiteStufe(strang.laenge, erzaehlt.length);
    erzaehlt.forEach((z) => { z.breiteStufe = stufe; z.breite = (z.vertiefung ? BREITE_VERTIEFT : BREITE)[stufe]; });
    const ids = new Set(erzaehlt.map((z) => String(z.id).toUpperCase())), offen = [];
    const dazu = (o) => { const k = String(o.id).toUpperCase(); if (ids.has(k) || offen.length >= OFFEN_MAX || !o.text) return; ids.add(k); offen.push(o); };
    alle.filter((z) => z.abgewaehlt && z.ausgelassen).forEach((z) => dazu(Object.assign({ id: z.id, art: "ausgelassen", ziel: z.id, agent: z.agent, zieltext: z.text, herkunft: z.herkunft || "karte", text: hoerbar(z.kurz || z.text) },
      satz(z.reiz) ? { reiz: satz(z.reiz) } : {}, satz(z.tiefer) ? { tiefer: satz(z.tiefer) } : {})));
    if (stufe !== "breit") erzaehlt.forEach((z) => {
      const kurz = hoerbar(z.kurz || z.text); if (woerter(kurz) > 10) return;
      dazu(Object.assign({ id: z.id + "V", art: "vertiefung", ziel: z.id, agent: z.agent, zieltext: z.text, herkunft: z.herkunft || "karte", text: "Vertiefung: " + kurz },
        satz(z.tiefer) ? { reiz: satz(z.tiefer) } : {}));
    });
    strang.offen = offen;
    return offen;
  }

  /* ---------- Kernpunkte passend zu den erzählten Zielen ----------
   * kernpunkte: [{ text, ziele? [Schlüssel der Ziele, die ihn tragen] }], ziele: [{ key, text, erzaehlt }] → [true|false je Kernpunkt].
   * Ein Kernpunkt mit Zuordnung bleibt, wenn mindestens eines seiner Ziele erzählt wird (leere Zuordnung: kein Ziel trägt ihn, etwa in
   * einem Teil 2). Ohne Zuordnung (ältere Stories): alle, wenn alle Ziele erzählt werden, sonst ein Anteil wie erzählte Ziele / alle Ziele,
   * gewählt nach Wortnähe zu den erzählten gegenüber den ausgelassenen Zielen. Solange etwas erzählt wird, bleibt mindestens ein Kernpunkt. */
  const wortSet = (t) => new Set(eine(t).toLowerCase().split(/[^a-zäöüß0-9]+/).filter((w) => w.length >= 5));
  function kernpunkteWahl(kernpunkte, ziele) {
    const K = kernpunkte || [], Z = ziele || [], drin = Z.filter((z) => z.erzaehlt), raus = Z.filter((z) => !z.erzaehlt);
    if (!K.length) return [];
    const ein = new Set(drin.map((z) => String(z.key)));
    const zugeordnet = K.map((k) => (Array.isArray(k.ziele) ? k.ziele.some((x) => ein.has(String(x))) : null));
    const out = zugeordnet.map((x) => x === true), ohne = K.map((k, i) => i).filter((i) => zugeordnet[i] === null);
    if (ohne.length && drin.length) {
      if (!raus.length) ohne.forEach((i) => { out[i] = true; });
      else {
        const nah = (k, l) => { const w = wortSet(k.text); return l.reduce((m, z) => { const v = wortSet(z.text); let n = 0; w.forEach((x) => { if (v.has(x)) n++; }); return Math.max(m, n); }, 0); };
        const n = Math.max(1, Math.round(ohne.length * drin.length / Z.length));
        ohne.map((i) => ({ i, s: nah(K[i], drin) - nah(K[i], raus) })).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, n).forEach((x) => { out[x.i] = true; });
      }
    }
    if (drin.length && !out.some(Boolean)) out[0] = true;
    return out;
  }

  // strang: { id, titel, einstieg, niveau, vorwissen[], laenge (5|10|20|30) oder dauer {min,max}, faden, kernpunkte [{id, text, ziele?, ausgelassen?}],
  //           ziele [{id, text, agent, breite?, abgewaehlt?, ausgelassen?}], offen [{id, text}], teil (2 = Fortsetzung), bisher [Sätze aus Teil 1] }
  // agenten: Map/Objekt id → Agent. Ältere Stränge ohne `offen`: ausgelassene Ziele werden zu Offen-Zeilen, ohne Breite-Zeilen.
  function strangText(strang, agenten) {
    const hol = (id) => (agenten instanceof Map ? agenten.get(id) : agenten && agenten[id]) || { id, name: id };
    const ziele = (strang.ziele || []).filter((z) => !z.abgewaehlt);
    const offen = Array.isArray(strang.offen) ? strang.offen : (strang.ziele || []).filter((z) => z.abgewaehlt && z.ausgelassen);
    const benutzt = [...new Set(ziele.map((z) => z.agent))].map(hol);
    const d = strang.dauer, laenge = LAENGEN.includes(Number(strang.laenge)) ? Number(strang.laenge) : null;
    const z = [KOPF_STRANG, "Strang: " + strang.id, "Titel: " + eine(strang.titel), "Einstieg: " + eine(strang.einstieg),
      "Dauer: " + (laenge ? laenge + " Minuten" : ((d && d.min) || 18) + "–" + ((d && d.max) || 25) + " Minuten"),
      "Niveau: " + (strang.niveau || 4)];
    if (Number(strang.teil) > 1) z.push("Teil: " + Number(strang.teil));
    if ((strang.bisher || []).length) z.push("Bisher: " + strang.bisher.map(eine).join(" "));
    if ((strang.vorwissen || []).length) z.push("Vorwissen: " + strang.vorwissen.map(eine).join("; "));
    if (strang.faden) z.push("Roter Faden: " + eine(strang.faden));
    (strang.kernpunkte || []).filter((k) => !k.ausgelassen).forEach((k) => z.push("Kernpunkt " + k.id + ": " + eine(k.text)));
    ziele.forEach((x) => { if (x.breite) z.push("Breite " + x.id + ": " + eine(x.breite)); });
    offen.forEach((x) => { z.push("Offen " + x.id + ": " + eine(x.text)); if (x.reiz) z.push("Reiz " + x.id + ": " + eine(x.reiz)); });
    benutzt.forEach((a) => {
      z.push("", "Agent " + a.id + ": " + eine(a.name));
      if (a.charakter) z.push("Charakter: " + eine(a.charakter));
      if (a.praesentation) z.push("Präsentation: " + eine(a.praesentation));
      if (a.ziel) z.push("Eigenes Ziel: " + eine(a.ziel));
      if (a.stimme) z.push("Stimme: " + STIMME_TEXT(a.stimme));
    });
    z.push("");
    ziele.forEach((x) => z.push("Ziel " + x.id + " · Agent " + x.agent + ": " + eine(x.text)));
    z.push("ENDE");
    return z.join("\n");
  }

  // Liest einen Strang-Text zurück (für Tests und den Vorleser-Prompt als Referenz)
  function strangLesen(text) {
    const bloecke = bloeckeVon(text, KOPF_STRANG);
    return bloecke.map((zeilen) => {
      const s = { ziele: [], agenten: {}, kernpunkte: [], offen: [], breite: {} }; let agent = null;
      zeilen.forEach((l) => {
        let m;
        if ((m = l.match(/^Agent\s+(\S+)\s*:\s*(.*)$/i))) { agent = { id: m[1], name: m[2] }; s.agenten[m[1]] = agent; return; }
        if ((m = l.match(/^Ziel\s+(\S+)\s*·\s*Agent\s+(\S+)\s*:\s*(.*)$/i))) { s.ziele.push({ id: m[1], agent: m[2], text: m[3] }); return; }
        if ((m = l.match(/^Kernpunkt\s+(\S+?)\s*:\s*(.*)$/i))) { s.kernpunkte.push({ id: m[1], text: m[2] }); return; }
        if ((m = l.match(/^Breite\s+(\S+?)\s*:\s*(.*)$/i))) { s.breite[m[1]] = m[2]; return; }
        if ((m = l.match(/^Offen\s+(\S+?)\s*:\s*(.*)$/i))) { s.offen.push({ id: m[1], text: m[2] }); return; }
        if ((m = l.match(/^Reiz\s+(\S+?)\s*:\s*(.*)$/i))) { const o = s.offen.find((x) => x.id.toUpperCase() === m[1].toUpperCase()); if (o) o.reiz = m[2]; return; }
        const kv = l.match(/^([^:]+):\s*(.*)$/); if (!kv) return;
        const k = kv[1].trim().toLowerCase(), v = kv[2].trim();
        if (agent && ["charakter", "präsentation", "eigenes ziel", "stimme"].includes(k)) agent[{ "präsentation": "praesentation", "eigenes ziel": "ziel" }[k] || k] = v;
        else if (k === "strang") s.id = v; else if (k === "titel") s.titel = v; else if (k === "einstieg") s.einstieg = v;
        else if (k === "niveau") s.niveau = +v || 4; else if (k === "vorwissen") s.vorwissen = v.split(/;\s*/).filter(Boolean);
        else if (k === "roter faden") s.faden = v;
        else if (k === "teil") s.teil = parseInt(v, 10) || 1; else if (k === "bisher") s.bisher = v;
        else if (k === "dauer") { s.dauer = v; const n = parseInt(v, 10); if (LAENGEN.includes(n) && !/[–-]\s*\d/.test(v)) s.laenge = n; }
      });
      s.ziele.forEach((z) => { if (s.breite[z.id]) z.breite = s.breite[z.id]; });
      return s;
    });
  }

  // Blöcke ab einer Kopfzeile bis „ENDE“ (fehlt ENDE, bis zum nächsten Kopf oder Textende); tolerant gegenüber Markdown-Zeichen
  function bloeckeVon(text, kopf) {
    const norm = (l) => String(l).replace(/^[\s>*#`-]+|[\s*`]+$/g, "");
    const L = String(text || "").replace(/\r/g, "").split("\n").map(norm);
    const k = kopf.toUpperCase().replace(/Ü/g, "(?:Ü|UE)").replace(/Ä/g, "(?:Ä|AE)").replace(/\s+/g, "\\s*");
    const re = new RegExp("^" + k + "$", "i"), out = []; let akt = null;
    L.forEach((l) => {
      if (re.test(l)) { if (akt) out.push(akt); akt = []; return; }
      if (!akt) return;
      if (/^ENDE$/i.test(l)) { out.push(akt); akt = null; return; }
      if (l) akt.push(l);
    });
    if (akt) out.push(akt);
    return out;
  }

  // Rückmeldung lesen → [{ strang, ziele [{id, status vorhanden|entfernt}], eigene [text], eigeneEntfernt [text], kern [text], abgebrochen, minuten,
  //                        stil [{agent, urteil}], kernpunkte [{id, urteil}], faden,
  //                        fortsetzung null | { gewuenscht, ziele [Ziel-ID aus „Offen“], themen [text] } }]
  function rueckmeldungLesen(text) {
    return bloeckeVon(text, KOPF_RUECK).map((zeilen) => {
      const r = { strang: "", ziele: [], eigene: [], eigeneEntfernt: [], kern: [], abgebrochen: false, minuten: null, stil: [], kernpunkte: [], faden: null, fortsetzung: null };
      const fs = () => r.fortsetzung || (r.fortsetzung = { gewuenscht: null, ziele: [], themen: [] });
      zeilen.forEach((l) => {
        let m;
        if ((m = l.match(/^Ziel\s+(\S+?)\s*:\s*(.*)$/i))) {
          const v = m[2].toLowerCase();
          const status = /vorhanden|behalten|da\b|ja\b|✓/.test(v) && !/nicht|entfernt|gelöscht|geloescht|weg|✕/.test(v) ? "vorhanden" : "entfernt";
          r.ziele.push({ id: m[1], status }); return;
        }
        if ((m = l.match(/^Stil\s+(\S+?)\s*:\s*(.*)$/i))) { const u = urteil3(m[2]); if (u && !r.stil.some((x) => x.agent.toUpperCase() === m[1].toUpperCase())) r.stil.push({ agent: m[1].toUpperCase(), urteil: u }); return; }
        if ((m = l.match(/^Kernpunkt\s+(\S+?)\s*:\s*(.*)$/i))) { const u = urteilKern(m[2]); if (u && !r.kernpunkte.some((x) => x.id.toUpperCase() === m[1].toUpperCase())) r.kernpunkte.push({ id: m[1], urteil: u }); return; }
        if ((m = l.match(/^Fortsetzung\s+Ziel\s+(\S+?)\s*:/i))) { if (!fs().ziele.some((x) => x.toUpperCase() === m[1].toUpperCase())) fs().ziele.push(m[1]); return; }
        if ((m = l.match(/^Fortsetzung\s+Thema\s*:\s*(.*)$/i))) { const t = eine(m[1]).slice(0, 200); if (t) fs().themen.push(t); return; }
        const kv = l.match(/^([^:]+):\s*(.*)$/); if (!kv) return;
        const k = kv[1].trim().toLowerCase(), v = kv[2].trim();
        if (k === "strang") r.strang = v;
        else if (k === "fortsetzung") fs().gewuenscht = /^(ja|yes|true|gewünscht|gewuenscht)/i.test(v);
        else if (k === "roter faden") r.faden = urteil3(v);
        else if (/^eigenes ziel\b/.test(k) && /entfernt|gelöscht|geloescht/.test(k) && v) r.eigeneEntfernt.push(v.slice(0, 200));
        else if (k === "eigenes ziel" && v) r.eigene.push(v.slice(0, 200));
        else if (k === "kern" && v) r.kern.push(v.slice(0, 300));
        else if (k === "abgebrochen") r.abgebrochen = /^(ja|yes|true)/i.test(v);
        else if (k === "gehört" || k === "gehoert") { const n = parseFloat(v); if (Number.isFinite(n)) r.minuten = n; }
      });
      // Fortsetzung: gewünscht bei „Fortsetzung: ja“ oder wenn Themen/Ziele dafür genannt sind (außer ausdrücklich „nein“)
      if (r.fortsetzung) { const f = r.fortsetzung; f.gewuenscht = f.gewuenscht === false ? false : !!(f.gewuenscht || f.ziele.length || f.themen.length); if (!f.gewuenscht) r.fortsetzung = null; }
      return r;
    }).filter((r) => r.strang);
  }

  function rueckmeldungText(r) {
    const z = [KOPF_RUECK, "Strang: " + r.strang];
    if (r.minuten != null) z.push("Gehört: " + Math.round(r.minuten) + " Minuten");
    if (r.abgebrochen) z.push("Abgebrochen: ja");
    (r.ziele || []).forEach((x) => z.push("Ziel " + x.id + ": " + (x.status === "vorhanden" ? "vorhanden" : "entfernt")));
    (r.stil || []).forEach((x) => z.push("Stil " + x.agent + ": " + x.urteil));
    (r.kernpunkte || []).forEach((x) => z.push("Kernpunkt " + x.id + ": " + x.urteil));
    if (r.faden) z.push("Roter Faden: " + r.faden);
    (r.eigene || []).forEach((t) => z.push("Eigenes Ziel: " + eine(t)));
    (r.eigeneEntfernt || []).forEach((t) => z.push("Eigenes Ziel entfernt: " + eine(t)));
    if (r.fortsetzung && r.fortsetzung.gewuenscht) {
      z.push("Fortsetzung: ja");
      (r.fortsetzung.ziele || []).forEach((id) => z.push("Fortsetzung Ziel " + id + ": ja"));
      (r.fortsetzung.themen || []).forEach((t) => z.push("Fortsetzung Thema: " + eine(t)));
    }
    (r.kern || []).forEach((t) => z.push("Kern: " + eine(t)));
    z.push("ENDE");
    return z.join("\n");
  }

  // Kurze, gut abtippbare IDs (ohne 0/O/1/I)
  const ZEICHEN = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  function kurzId(n) { let s = ""; for (let i = 0; i < (n || 4); i++) s += ZEICHEN[Math.floor(Math.random() * ZEICHEN.length)]; return s; }

  g.ErzFormat = { KOPF_STRANG, KOPF_RUECK, LAENGEN, BREITE, BREITE_VERTIEFT, OFFEN_MAX, breiteStufe, strangPlanen, kernpunkteWahl, strangText, strangLesen, rueckmeldungLesen, rueckmeldungText, kurzId };
})(typeof window !== "undefined" ? window : globalThis);
