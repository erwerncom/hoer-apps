// 📦 Local Export – Dateiformat eines Logbuch-Eintrags (logbuch/lokal/<id>.md, logbuch/aus-claude/<id>.md)
// Kopf zwischen zwei Zeilen "---" (schlüssel: wert), danach der Prompt genau so, wie er in die andere Fassung kopiert wird.
// status: offen | uebernommen | verworfen (verworfen = gilt als gelöscht, wandert aber mit)
const FELDER = ["id", "herkunft", "titel", "am", "geaendert", "status", "basis", "version", "uebernommenAm", "uebernommenIn"];

export function lesen(text) {
  const m = String(text).replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return null;
  const e = {};
  for (const z of m[1].split("\n")) {
    const i = z.indexOf(":"); if (i < 1) continue;
    const k = z.slice(0, i).trim(), v = z.slice(i + 1).trim();
    if (FELDER.includes(k)) e[k] = k === "geaendert" ? Number(v) || 0 : v;
  }
  e.prompt = m[2].replace(/^\n+/, "").replace(/\s+$/, "") + "\n";
  return e;
}

export function schreiben(e) {
  const kopf = FELDER.filter((k) => e[k] !== undefined && e[k] !== null && e[k] !== "").map((k) => k + ": " + String(e[k]).replace(/\n/g, " "));
  return "---\n" + kopf.join("\n") + "\n---\n\n" + String(e.prompt || "").replace(/\s+$/, "") + "\n";
}

// Datenbank-Dokument (Sammlung le_logbuch) aus einem gelesenen Eintrag
export function alsDokument(e) {
  const d = { herkunft: e.herkunft || "lokal", titel: e.titel || e.id, am: e.am || new Date().toISOString(), status: e.status || "offen", prompt: e.prompt || "" };
  for (const k of ["basis", "version", "uebernommenAm", "uebernommenIn"]) if (e[k]) d[k] = e[k];
  return d;
}

// Gleich im Inhalt (ohne Zeitstempel)?
export function gleich(doc, neu) {
  for (const k of ["herkunft", "titel", "status", "basis", "version", "uebernommenAm", "uebernommenIn"]) if ((doc[k] || "") !== (neu[k] || "")) return false;
  return String(doc.prompt || "").replace(/\s+$/, "") === String(neu.prompt || "").replace(/\s+$/, "");
}
