// Abruf der Prognosen für den Reiter „Route & Wetter“ (Vietnam-Notizbuch).
// Ausführen im eingebauten Browser auf einer Seite von www.accuweather.com (gleiche Herkunft für fetch),
// z. B. nach navigate auf https://www.accuweather.com/en/vn/hanoi/353412/weather-forecast/353412 .
// Ergebnis: JSON-Text im Format von prognose.json (siehe bau.py). Nichts wird ausgelassen: alle 22 Reisetage (tage) und je Station ein grauer Folgetag (extra).
await (async () => {
const PLAN = [['2026-12-15','saigon'],['2026-12-16','saigon'],['2026-12-17','phuquoc'],['2026-12-18','phuquoc'],['2026-12-19','phuquoc'],['2026-12-20','hanoi'],['2026-12-21','hanoi'],['2026-12-22','hanoi'],['2026-12-23','halong'],['2026-12-24','halong'],['2026-12-25','halong'],['2026-12-26','ninhbinh'],['2026-12-27','ninhbinh'],['2026-12-28','ninhbinh'],['2026-12-29','hue'],['2026-12-30','hue'],['2026-12-31','hue'],['2027-01-01','hue'],['2027-01-02','hoian'],['2027-01-03','hoian'],['2027-01-04','hoian'],['2027-01-05','hoian']];
// Graue Folgetage: je Station der Tag nach dem letzten Reisetag dort (falls wir einen Tag länger bleiben; nicht im Plan).
const EXTRA = [['2026-12-17','saigon'],['2026-12-20','phuquoc'],['2026-12-23','hanoi'],['2026-12-26','halong'],['2026-12-29','ninhbinh'],['2027-01-02','hue'],['2027-01-06','hoian']];
const L = {saigon:['ho-chi-minh-city','353981',10.776,106.701],phuquoc:['phu-quoc','354237',10.217,103.96],hanoi:['hanoi','353412',21.028,105.852],halong:['ha-long','1-355736_1_al',20.85,107.08],ninhbinh:['ninh-binh','2-355447_1_al',20.25,105.975],hue:['hue','2-356204_1_al',16.463,107.59],hoian:['hoi-an','355711',15.88,108.335]};
const MON = ['january','february','march','april','may','june','july','august','september','october','november','december'];
const fehler = [];
const heute = new Date(); const h0 = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate());
const tageBis = d => Math.round((new Date(d + 'T00:00:00') - h0) / 864e5);
const parse = t => new DOMParser().parseFromString(t, 'text/html');
const num = s => { const m = (s || '').match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; };
async function holen(u) { for (let i = 0; i < 3; i++) { try { const r = await fetch(u, {cache: 'no-store'}); if (r.ok) return r; } catch (e) {} await new Promise(r => setTimeout(r, 1200)); } throw new Error('nicht erreichbar: ' + u); }
// 1) AccuWeather Monatsseiten: Höchst, Tiefst, Wettertext für jeden Tag (Prognose bis etwa 45 Tage)
const acc = {};
for (const [st, [slug, key]] of Object.entries(L)) {
  acc[st] = {};
  for (const [y, m] of [[2026, 11], [2027, 0]]) {
    try {
      const d = parse(await (await holen(`/en/vn/${slug}/${key}/${MON[m]}-weather/${key}?year=${y}`)).text());
      const ps = [...d.querySelectorAll('.monthly-daypanel')];
      const i = ps.findIndex(p => num(p.querySelector('.date')?.textContent) === 1);
      for (let k = i; k >= 0 && k < ps.length; k++) {
        const n = num(ps[k].querySelector('.date')?.textContent); if (k > i && n === 1) break;
        const ds = `${y}-${String(m + 1).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
        const hi = num(ps[k].querySelector('.high')?.textContent), lo = num(ps[k].querySelector('.low')?.textContent);
        acc[st][ds] = {max: hi, min: lo, text: ps[k].querySelector('img')?.alt || ''};
      }
    } catch (e) { fehler.push('AccuWeather Monat ' + st + ' ' + MON[m] + ': ' + e.message); }
  }
}
// 2) AccuWeather Tagesseiten für Tage bis 14 Tage voraus (day=1 ist heute): Regen Tag/Nacht, Wind, Böen, Text
// Schlüssel Datum|Station, weil ein grauer Folgetag dasselbe Datum wie ein Reisetag an einem anderen Ort haben kann.
const det = {};
for (const [d, st] of PLAN.concat(EXTRA)) {
  const v = tageBis(d); if (v < 0 || v > 14) continue;
  const [slug, key] = L[st];
  try {
    const doc = parse(await (await holen(`/en/vn/${slug}/${key}/daily-weather-forecast/${key}?day=${v + 1}`)).text());
    const cards = [...doc.querySelectorAll('.half-day-card')];
    const txt = c => (c?.textContent || '').replace(/\s+/g, ' ');
    const feld = (c, name) => { const m = txt(c).match(new RegExp(name + '\\s*([A-Z]{0,3}\\s*\\d+)\\s*(km/h|%)')); return m ? num(m[1]) : null; };
    const dm = txt(cards[0]).match(/(\d{1,2})\/(\d{1,2})/);
    const soll = new Date(d + 'T00:00:00');
    if (!dm || +dm[1] !== soll.getMonth() + 1 || +dm[2] !== soll.getDate()) { fehler.push('Tagesseite ' + d + ' ' + st + ': Datum passt nicht'); continue; }
    det[d + '|' + st] = {regen: feld(cards[0], 'Probability of Precipitation'), regenNacht: feld(cards[1], 'Probability of Precipitation'),
      wind: feld(cards[0], 'Wind'), boeen: feld(cards[0], 'Wind Gusts'), text: cards[0]?.querySelector('.phrase')?.textContent.trim() || ''};
  } catch (e) { fehler.push('Tagesseite ' + d + ' ' + st + ': ' + e.message); }
}
// 3) Open-Meteo Vorhersage (16 Tage): geringste Sicht (Nebel), Regenwahrscheinlichkeit, Wind
const om = {}; const ks = Object.keys(L);
try {
  const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + ks.map(k => L[k][2]).join(',') + '&longitude=' + ks.map(k => L[k][3]).join(',') + '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,visibility_min&forecast_days=16&timezone=Asia%2FBangkok';
  const arr = await (await holen(u)).json();
  arr.forEach((loc, i) => { const D = loc.daily; om[ks[i]] = {}; D.time.forEach((t, j) => om[ks[i]][t] = {max: D.temperature_2m_max[j], min: D.temperature_2m_min[j], regen: D.precipitation_probability_max[j], wind: D.wind_speed_10m_max[j], sicht: D.visibility_min[j]}); });
} catch (e) { fehler.push('Open-Meteo Vorhersage: ' + e.message); }
// 4) Langfrist-Ensemble (Open-Meteo Seasonal, 50 Läufe): Regen-Anteil und Wind für alle Reisetage
const ens = {}; const med = a => { a = a.filter(x => x != null).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
for (const k of ks) {
  try {
    const j = await (await holen(`https://seasonal-api.open-meteo.com/v1/seasonal?latitude=${L[k][2]}&longitude=${L[k][3]}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max&start_date=2026-12-15&end_date=2027-01-06&timezone=Asia%2FBangkok`)).json();
    const D = j.daily; const keys = Object.keys(D); const mem = v => keys.filter(x => x.startsWith(v + '_member'));
    ens[k] = {}; D.time.forEach((t, i) => { const p = mem('precipitation_sum').map(x => D[x][i]).filter(x => x != null);
      ens[k][t] = {max: med(mem('temperature_2m_max').map(x => D[x][i])), min: med(mem('temperature_2m_min').map(x => D[x][i])), regen: p.length ? Math.round(100 * p.filter(x => x >= 1).length / p.length) : null, wind: med(mem('wind_speed_10m_max').map(x => D[x][i]))}; });
  } catch (e) { fehler.push('Ensemble ' + k + ': ' + e.message); }
}
const jetzt = new Date(); const off = -jetzt.getTimezoneOffset(); const pad = n => String(Math.abs(n)).padStart(2, '0');
const stand = new Date(jetzt - jetzt.getTimezoneOffset() * 6e4).toISOString().slice(0, 19) + (off >= 0 ? '+' : '-') + pad(Math.floor(off / 60)) + ':' + pad(off % 60);
const tag = ([d, st]) => ({d, st, acc: acc[st]?.[d] || null, det: det[d + '|' + st] || null, ens: ens[st]?.[d] || null, om: (om[st] && om[st][d]) || null});
const tage = PLAN.map(tag), extra = EXTRA.map(tag);
return JSON.stringify({stand, quelle: 'Built-in-Browser (AccuWeather, Open-Meteo)', fehler, tage, extra});
})()
