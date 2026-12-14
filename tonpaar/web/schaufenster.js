/* Tonpaar · Schaufenster für Store-Bilder.
   NUR für den Simulator-Lauf von .github/workflows/tonpaar.yml (erwerncom/hoer-apps):
   der Ablauf hängt diese Datei nach dem Build in web/dist/index.html ein. Sie gehört nie in
   TestFlight oder den App Store (der Ablauf prüft das) und liegt deshalb nicht in web/public/.

   Was es tut: klickt die App über ihre data-act-Knöpfe zeitgesteuert durch und meldet jeden
   Zustand mit einer Konsolenzeile „SCHAUFENSTER <n> <name>“, nach der der Ablauf ein
   Bildschirmfoto macht. Je Zustand 10 s Pause. Sprache: window.SCHAUFENSTER_SPRACHE (Standard de).
   Die Lösungen der Tagesrunde rechnet es mit demselben Erzeuger wie die App (aus web/index.html,
   Abschnitt „Baustein 2“, wörtlich übernommen); ändert sich der Erzeuger dort, hier mitziehen. */
(function () {
  'use strict';
  var PAUSE = window.SCHAUFENSTER_PAUSE || 10000, SETZEN = 1500;  // PAUSE nur für den lokalen Test kürzer
  var sprache = window.SCHAUFENSTER_SPRACHE || 'de';
  try { if (localStorage.getItem('tonpaar.lang') == null) localStorage.setItem('tonpaar.lang', JSON.stringify(sprache)); } catch (e) { /* ohne Vorgabe weiter */ }

  /* ---- Vorbereiteter Spielstand (Entscheidung des Nutzers vom 14.12.2026) ----
     Kein Neuling auf 08, 09 und 10: „heute“ ist der Freitag der laufenden Woche (nur in diesem
     Schaufenster, die Uhr der App wird um ganze Tage verschoben), Montag bis Donnerstag sind
     gespielt, dazu 7 Tage in den Wochen davor; mit der heutigen Runde (8 von 10) 12 Tage. */
  var EchtDatum = Date, jetzt = new EchtDatum(), wt = (jetzt.getDay() + 6) % 7;
  var VERSATZ = (4 - wt) * 86400000;  // auf Freitag dieser Woche (Mo = 0)
  function SchaufensterDatum() {
    var a = Array.prototype.slice.call(arguments);
    if (!(this instanceof SchaufensterDatum)) return new EchtDatum(EchtDatum.now() + VERSATZ).toString();
    return a.length ? new (Function.prototype.bind.apply(EchtDatum, [null].concat(a)))() : new EchtDatum(EchtDatum.now() + VERSATZ);
  }
  SchaufensterDatum.prototype = EchtDatum.prototype;
  SchaufensterDatum.now = function () { return EchtDatum.now() + VERSATZ; };
  SchaufensterDatum.UTC = EchtDatum.UTC; SchaufensterDatum.parse = EchtDatum.parse;
  window.Date = SchaufensterDatum;

  /* ---- Erzeuger der Tagesrunde (wörtlich aus web/index.html) ---- */
  const DUR = [0, 2, 4, 5, 7, 9, 11];
  const stufeMidi = (ton, d) => ton + 12 * Math.floor(d / 7) + DUR[((d % 7) + 7) % 7];
  function zufall(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
  function streuwert(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  const ganz = (r, a, b) => a + Math.floor(r() * (b - a + 1));
  const tagSchluessel = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

  function raetselS1(r) {
    const ton = ganz(r, 55, 62), d1 = ganz(r, 2, 7);
    const k = r() < 0.2 ? 0 : (r() < 0.5 ? -1 : 1) * ganz(r, 1, 4);
    const n = [stufeMidi(ton, d1), stufeMidi(ton, d1 + k)];
    return { st: 1, noten: n, loesung: n[1] > n[0] ? 'u' : n[1] < n[0] ? 'd' : 's' };
  }
  function raetselS2(r) {
    const ton = ganz(r, 55, 62), d1 = ganz(r, 3, 6), sprung = r() < 0.5;
    const k = (r() < 0.5 ? -1 : 1) * (sprung ? ganz(r, 2, 5) : 1);
    const n = [stufeMidi(ton, d1), stufeMidi(ton, d1 + k)];
    return { st: 2, noten: n, loesung: Math.abs(n[1] - n[0]) <= 2 ? 'step' : 'leap' };
  }
  function raetselS3(r, laenge) {
    const ton = ganz(r, 55, 60);
    for (let versuch = 0; versuch < 40; versuch++) {
      let d = ganz(r, 3, 6); const grade = [d], weg = []; let gleichZuvor = false;
      for (let i = 0; i < laenge - 1; i++) {
        let richtung = (!gleichZuvor && r() < 0.2) ? 's' : (r() < 0.5 ? 'u' : 'd');
        const weite = r() < 0.15 ? 3 : ganz(r, 1, 2);
        if (richtung === 'u' && d + weite > 11) richtung = 'd';
        if (richtung === 'd' && d - weite < 0) richtung = 'u';
        d += richtung === 'u' ? weite : richtung === 'd' ? -weite : 0;
        gleichZuvor = richtung === 's'; grade.push(d); weg.push(richtung);
      }
      if (weg.includes('u') && weg.includes('d')) return { st: 3, noten: grade.map(g => stufeMidi(ton, g)), loesung: weg.join('') };
    }
    const n = [0, 2, 1, 3, 2, 4].slice(0, laenge).map(g => stufeMidi(ton, g + 2));
    return { st: 3, noten: n, loesung: n.slice(1).map((m, i) => m > n[i] ? 'u' : m < n[i] ? 'd' : 's').join('') };
  }
  const PLAN = [1, 1, 1, 1, 2, 2, 2, 3, 3, 3], LAENGEN = [4, 5, 6];
  function tagesrunde(schluessel) {
    const r = zufall(streuwert('tonpaar:' + schluessel)); let l = 0;
    return PLAN.map(st => st === 1 ? raetselS1(r) : st === 2 ? raetselS2(r) : raetselS3(r, LAENGEN[l++]));
  }
  /* ---- Spielstand anlegen (nur wenn noch keiner da ist) ---- */
  (function spielstand() {
    try { if (localStorage.getItem('tonpaar.days') != null) return; } catch (e) { return; }
    var heute = new Date(), mo = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() - 4);
    // Tage relativ zum Montag dieser Woche und Treffer je Tag
    var TAGE = [[-14, 6], [-11, 7], [-9, 7], [-7, 8], [-6, 6], [-4, 9], [-3, 7], [0, 8], [1, 9], [2, 7], [3, 9]];
    var FEHLER_REIHE = [9, 5, 7, 2, 8, 4, 0, 6, 3, 1];  // Fehler meist in Stufe 3 und 2, ab und zu in Stufe 1
    var days = {};
    TAGE.forEach(function (x, n) {
      var d = new Date(mo.getFullYear(), mo.getMonth(), mo.getDate() + x[0]), k = tagSchluessel(d), runde = tagesrunde(k);
      var falsch = FEHLER_REIHE.slice(n % 2, n % 2 + 10 - x[1]);
      var a = runde.map(function (p, i) {
        if (falsch.indexOf(i) < 0) return { ok: true, g: p.loesung };
        var g = p.st === 3 ? (p.loesung[0] === 'u' ? 'd' : 'u') + p.loesung.slice(1) : p.st === 2 ? (p.loesung === 'step' ? 'leap' : 'step') : (p.loesung === 'u' ? 'd' : 'u');
        return { ok: false, g: g };
      });
      days[k] = { i: 10, a: a, done: true, score: a.filter(function (y) { return y.ok; }).length };
    });
    localStorage.setItem('tonpaar.days', JSON.stringify(days));
  })();

  /* ---- Ablauf ---- */
  var zustaende = [];
  window.SCHAUFENSTER_ZUSTAENDE = zustaende;
  var warte = function (ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); };
  function knopf(act, v) {
    var sel = '[data-act="' + act + '"]' + (v != null ? '[data-v="' + v + '"]' : '');
    var b = document.querySelector(sel);
    if (!b) throw new Error('Knopf fehlt: ' + sel);
    if (b.disabled) throw new Error('Knopf gesperrt: ' + sel);
    b.click();
  }
  async function tippe(act, v) { knopf(act, v); await warte(400); }
  async function zustand(name) {
    await warte(SETZEN);
    zustaende.push(name);
    console.log('SCHAUFENSTER ' + zustaende.length + ' ' + name);
    await warte(PAUSE);
  }
  async function beantworte(p, falsch) {
    if (p.st === 3) {
      var weg = p.loesung.split('');
      if (falsch) weg[0] = weg[0] === 'u' ? 'd' : 'u';
      for (var i = 0; i < weg.length; i++) await tippe('antwort', weg[i]);
      await tippe('pruefen');
      return;
    }
    var a = p.loesung;
    if (falsch) a = p.st === 2 ? (a === 'step' ? 'leap' : 'step') : (a === 'u' ? 'd' : 'u');
    await tippe('antwort', a);
  }
  async function lauf() {
    var app = document.getElementById('app');
    for (var n = 0; n < 100 && !(app && app.children.length); n++) { await warte(100); app = document.getElementById('app'); }
    await warte(1500);
    var runde = tagesrunde(tagSchluessel());
    var FALSCH = [2, 5];  // zwei Fehler, damit die Tageslinie nicht nur steigt (8 von 10)

    if (document.querySelector('[data-act="einstieg-ende"]')) {
      await zustand('einstieg-hoeren');
      await tippe('demo1'); await warte(2500);
      await tippe('einstieg', 1); await warte(300);
      await tippe('demo2-antwort', 'u'); await warte(1500);
      await tippe('einstieg', 2);
      await zustand('einstieg-linie');
      await tippe('einstieg-ende');
    }
    await zustand('start-leer');

    await tippe('tagesrunde');
    await zustand('frage-stufe1');
    await beantworte(runde[0], false);
    await zustand('aufloesung-richtig');
    await tippe('weiter');
    for (var i = 1; i < 8; i++) { await beantworte(runde[i], FALSCH.indexOf(i) >= 0); await warte(600); await tippe('weiter'); }

    // Frage 9: Tonlinie aus 5 Tönen, zwei von vier Feldern gefüllt
    var p = runde[8];
    await tippe('antwort', p.loesung[0]); await tippe('antwort', p.loesung[1]);
    await zustand('tonlinie-teilweise');
    for (var k = 2; k < p.loesung.length; k++) await tippe('antwort', p.loesung[k]);
    await tippe('pruefen');
    await zustand('aufloesung-tonlinie');
    await tippe('weiter');
    await beantworte(runde[9], false); await warte(600);
    await tippe('weiter');
    await zustand('ergebnis');

    await tippe('start-seite');
    await zustand('start-fertig');
    await tippe('stats');
    await zustand('statistik');
    await tippe('start-seite');
    console.log('SCHAUFENSTER ENDE ' + zustaende.length);
  }
  function start() { lauf().catch(function (e) { console.log('SCHAUFENSTER FEHLER ' + (e && e.message || e)); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
