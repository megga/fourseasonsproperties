// La liste officielle des communes de Suisse (Office fédéral de la
// statistique), rangée dans templates/myproperties/gestion/communes-suisses.mjs :
// la gestion y vérifie une commune nouvelle avant de la créer sur le site.
//
//   node scripts/myproperties-communes-suisses.mjs            la télécharge à la date du jour
//   node scripts/myproperties-communes-suisses.mjs <fichier>   depuis un fichier CSV déjà téléchargé
//
// Source : https://www.agvchapp.bfs.admin.ch/api/communes/snapshot?date=JJ-MM-AAAA
// (colonnes HistoricalCode, BfsCode, Level, Parent, Name ; niveaux 1 canton, 2 district, 3 commune).
// À relancer après des fusions de communes (le 1er janvier, en général).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CIBLE = path.join(RACINE, "templates", "myproperties", "gestion", "communes-suisses.mjs");

function lireCsv(texte) {
  const [tete, ...lignes] = texte.trim().split(/\r?\n/);
  const cols = tete.split(",");
  return lignes.map((l) => {
    const v = [];
    let cur = "", guil = false;
    for (const ch of l) {
      if (ch === '"') guil = !guil;
      else if (ch === "," && !guil) (v.push(cur), (cur = ""));
      else cur += ch;
    }
    v.push(cur);
    return Object.fromEntries(cols.map((c, i) => [c, v[i] ?? ""]));
  });
}

const source = process.argv[2];
let texte;
let date;
if (source) {
  texte = fs.readFileSync(source, "utf8");
  date = fs.statSync(source).mtime;
} else {
  date = new Date();
  const jour = `${String(date.getDate()).padStart(2, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${date.getFullYear()}`;
  const r = await fetch(`https://www.agvchapp.bfs.admin.ch/api/communes/snapshot?date=${jour}`);
  if (!r.ok) throw new Error(`OFS ${r.status}`);
  texte = await r.text();
}
const lignes = lireCsv(texte);
const cantons = Object.fromEntries(lignes.filter((l) => l.Level === "1").map((l) => [l.HistoricalCode, l.ShortName]));
const districts = Object.fromEntries(lignes.filter((l) => l.Level === "2").map((l) => [l.HistoricalCode, l.Parent]));
const communes = lignes.filter((l) => l.Level === "3")
  .map((l) => [l.Name, cantons[districts[l.Parent]] || cantons[l.Parent] || ""])
  .sort((a, b) => a[0].localeCompare(b[0], "fr"));
if (communes.length < 2000 || communes.some(([, c]) => !c)) throw new Error(`liste douteuse : ${communes.length} communes`);

const sortie = `// Les communes de Suisse, liste officielle de l'Office fédéral de la statistique
// (${communes.length} communes, état du ${date.toISOString().slice(0, 10)}). Fichier fabriqué par
// scripts/myproperties-communes-suisses.mjs : ne pas éditer à la main.
// [nom officiel, canton] ; un nom porté par plusieurs communes a son canton entre parenthèses.
export const COMMUNES_SUISSES = ${JSON.stringify(communes)};
`;
fs.writeFileSync(CIBLE, sortie);
console.log(`${communes.length} communes écrites dans ${path.relative(RACINE, CIBLE)}`);
