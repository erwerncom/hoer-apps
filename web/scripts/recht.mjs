// Erzeugt web/src/recht.generated.ts aus recht/*.html (Inhalt wird nicht umformuliert).
// Links werden zu Text: Die App öffnet keine Webseiten.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const PLATZ = "<p>[RECHT FEHLT]</p>";

function lesen(name) {
  const p = resolve(root, "recht", name);
  return existsSync(p) ? readFileSync(p, "utf8") : null;
}
function hauptteil(html) {
  if (!html) return null;
  const m = html.match(/<main>([\s\S]*)<\/main>/);
  return m ? m[1] : null;
}
function bereinigen(h) {
  return h
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<nav>[\s\S]*?<\/nav>/g, "")
    .replace(/<footer>[\s\S]*?<\/footer>/g, "")
    .replace(/<h1[^>]*>[\s\S]*?<\/h1>/g, "")
    .replace(/<a\s[^>]*href="(https?:[^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_, u, t) => (t.trim().startsWith("http") ? t : t + " (" + u + ")"))
    .replace(/<a\s[^>]*href="mailto:([^"]*)"[^>]*>[\s\S]*?<\/a>/g, "$1")
    .replace(/<a\s[^>]*>([\s\S]*?)<\/a>/g, "$1")
    .trim();
}
const imp = hauptteil(lesen("impressum.html"));
const dat = hauptteil(lesen("datenschutz.html"));
const sup = hauptteil(lesen("index.html"));
let supDe = null, supEn = null;
if (sup) {
  const teile = sup.split('<hr id="en">');
  supDe = bereinigen(teile[0]);
  supEn = bereinigen(teile[1] || "").replace(/<div lang="en">/, "").replace(/<\/div>\s*$/, "");
}
const out = {
  impressum: imp ? bereinigen(imp) : PLATZ,
  datenschutz: dat ? bereinigen(dat) : PLATZ,
  supportDe: supDe || PLATZ,
  supportEn: supEn || PLATZ,
};
const ts = "// Automatisch erzeugt von scripts/recht.mjs aus recht/ – nicht von Hand ändern.\nexport const RECHT = " + JSON.stringify(out, null, 1) + " as const;\n";
writeFileSync(resolve(root, "web/src/recht.generated.ts"), ts);
console.log("recht.generated.ts geschrieben");

