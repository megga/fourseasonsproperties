// La garde du rendu : le rendu JavaScript du worker doit être identique, à l'octet près,
// à ce que fabriquent les scripts Python, la référence jusqu'à la bascule.
//
// La référence est construite par scripts/oracle-sites.sh (les commandes exactes des trois
// workflows de déploiement), une seule fois par passage : la première comparaison la
// fabrique, les suivantes la réutilisent. ORACLE_DOSSIER donne un dossier déjà construit à
// réutiliser (rien n'est alors refabriqué) ; sans lui, un dossier temporaire sert, supprimé
// à la sortie. PYTHON choisit l'interpréteur (python3 du PATH par défaut, avec beautifulsoup4 4.15.0).
//
// Les tâches suivantes importent `comparer` et `dossierOracle` : importer ce fichier ne lance
// aucun cas, ceux-ci ne tournent que quand il est lancé tel quel.
//
// Usage : node tests/rendu-identique.test.mjs (ou npm run test:parite)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
export const SITES = ["geneve", "marbella", "dubai"];

let dossier = null;

// Le dossier de la référence, fabriqué à la première demande.
export function dossierOracle() {
  if (dossier) return dossier;
  if (process.env.ORACLE_DOSSIER) {
    dossier = path.resolve(process.env.ORACLE_DOSSIER);
    if (!SITES.every((s) => fs.existsSync(path.join(dossier, s, "index.html")))) {
      throw new Error(`ORACLE_DOSSIER (${dossier}) ne contient pas les trois sites : lancer bash scripts/oracle-sites.sh dessus`);
    }
    return dossier;
  }
  const temporaire = fs.mkdtempSync(path.join(os.tmpdir(), "oracle-sites-"));
  process.on("exit", () => fs.rmSync(temporaire, { recursive: true, force: true }));
  execFileSync("bash", [path.join(RACINE, "scripts", "oracle-sites.sh"), temporaire], { cwd: RACINE, stdio: ["ignore", "ignore", "inherit"] });
  dossier = temporaire;
  return dossier;
}

// Le taux gardé dans config/, tel que la référence l'a lu.
export function tauxOracle() {
  return JSON.parse(fs.readFileSync(path.join(dossierOracle(), "taux.json"), "utf8"));
}

// Compare le rendu d'une page à celle de la référence, à l'octet près, sans aucune normalisation.
// Au premier écart : le site, le chemin et les 200 caractères autour du premier octet différent.
export function comparer(site, chemin, rendu) {
  const fichier = path.join(dossierOracle(), site, chemin);
  if (!fs.existsSync(fichier)) {
    console.error(`  écart ${site} ${chemin} : la référence n'a pas cette page`);
    return false;
  }
  const attendu = fs.readFileSync(fichier);
  const obtenu = Buffer.isBuffer(rendu) ? rendu : Buffer.from(String(rendu), "utf8");
  if (attendu.equals(obtenu)) return true;
  let i = 0;
  const n = Math.min(attendu.length, obtenu.length);
  while (i < n && attendu[i] === obtenu[i]) i++;
  const autour = (b) => b.subarray(Math.max(0, i - 100), i + 100).toString("utf8").replace(/\n/g, "\\n");
  console.error(`  écart ${site} ${chemin} : premier octet différent à ${i} (référence ${attendu.length} octets, rendu ${obtenu.length})`);
  console.error(`    référence : ${autour(attendu)}`);
  console.error(`    rendu     : ${autour(obtenu)}`);
  return false;
}

// Les pages HTML sous sousDossier (tout le site par défaut), chemins relatifs à la racine du site.
function pages(racine, sousDossier = "") {
  const sortie = [];
  const lire = (rel) => {
    for (const e of fs.readdirSync(path.join(racine, rel), { withFileTypes: true })) {
      const r = path.posix.join(rel, e.name);
      if (e.isDirectory()) lire(r);
      else if (e.name.endsWith(".html")) sortie.push(r);
    }
  };
  lire(sousDossier);
  return sortie;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let reussis = 0;
  const echecs = [];
  const cas = (nom, ok) => { if (ok) reussis++; else echecs.push(nom); };

  const racine = dossierOracle();
  for (const site of SITES) {
    const base = path.join(racine, site);
    const fiches = (langue) => {
      const d = path.join(base, langue === "en" ? "en/property" : "property");
      return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith(".html")).sort() : [];
    };
    const fr = fiches("fr");
    const en = fiches("en");
    console.log(`${site} : ${pages(base).filter((p) => !p.startsWith("en/")).length} pages en français, ${pages(base, "en").length} en anglais, ${fr.length} fiches en français, ${en.length} en anglais`);
    cas(`${site} : index.html`, fs.existsSync(path.join(base, "index.html")));
    cas(`${site} : en/index.html`, fs.existsSync(path.join(base, "en", "index.html")));
    cas(`${site} : au moins une fiche`, fr.length > 0);
    cas(`${site} : autant de fiches en français qu'en anglais, aux mêmes noms`, fr.length === en.length && fr.every((f, i) => f === en[i]));
  }
  cas("taux.json : la date, l'EUR et l'AED", (() => { const t = tauxOracle(); return typeof t.date === "string" && t.EUR > 0 && t.AED > 0; })());

  // La fiche de Marbella par bien de Marbella dans la donnée, celle de Dubaï par bien de Dubaï.
  const objets = JSON.parse(fs.readFileSync(path.join(RACINE, "config", "myproperties-objets.json"), "utf8"));
  const compte = (prefixe) => objets.annonces.filter((a) => String(a.slug || "").startsWith(prefixe)).length;
  const nbFiches = (site) => fs.readdirSync(path.join(racine, site, "property")).filter((f) => f.endsWith(".html")).length;
  cas("marbella : une fiche par bien de Marbella", nbFiches("marbella") === compte("marbella-"));
  cas("dubai : une fiche par bien de Dubaï", nbFiches("dubai") === compte("dubai-"));

  // comparer lui-même : une page identique passe, un octet de plus échoue.
  const accueil = fs.readFileSync(path.join(racine, "geneve", "index.html"));
  const bruit = console.error; console.error = () => {};
  const identique = comparer("geneve", "index.html", accueil.toString("utf8"));
  const different = comparer("geneve", "index.html", accueil.toString("utf8") + " ");
  const absente = comparer("geneve", "nexiste-pas.html", "");
  console.error = bruit;
  cas("comparer : identique, rendu en chaîne", identique === true);
  cas("comparer : un espace de plus est un écart", different === false);
  cas("comparer : une page absente de la référence est un écart", absente === false);

  console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
  for (const e of echecs) console.log(`  ÉCHEC : ${e}`);
  if (echecs.length) process.exit(1);
}
