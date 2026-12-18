// Le dossier préparé, servi (tâche 12, décision 12.9) : pour chaque site de Four Seasons, scripts/preparer-site.mjs
// prépare son dossier, que sert son propre _worker.js avec RENDU=d1, un faux D1 chargé du fichier des annonces et un
// faux ASSETS qui lit le dossier. L'accueil, /en/ et trois fiches, dans les deux langues, sont ceux de la référence,
// à l'octet près. Les pages d'erreur, robots.txt et rendu/empreintes.mjs aussi.
//
// La référence est celle de la garde du rendu (tests/rendu-identique.test.mjs) : tests/reference/pages/, figée à la
// bascule (tâche 16, étape 9), ou ORACLE_DOSSIER. La comparaison de css/, js/, fonts/ et images/charte/ à la sortie
// Python est partie avec la chaîne Python (décision de Julien, 18.12.2026). Les dossiers préparés vont dans un
// dossier temporaire, effacé à la fin.
//
// Usage : node tests/preparer-site-parite.test.mjs (dans npm run test:parite)

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { comparer, dossierOracle, objetsDonnee, SITES as SITES_ORACLE } from "./rendu-identique.test.mjs";
import { fauxD1, texteFige } from "./gestion-faux.mjs";
import { preparer as preparerSite, tableDesChemins } from "../scripts/preparer-site.mjs";
import { chargerD1, preparer as preparerD1 } from "../templates/myproperties/gestion/annonces-d1.mjs";
import { CHEMIN_DONNEES, SITES } from "../templates/myproperties/gestion/depot.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "application/javascript", ".mjs": "application/javascript",
  ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".txt": "text/plain", ".xml": "application/xml" };

/** Un faux ASSETS : le fichier du dossier (ou <chemin>.html, <chemin>/index.html), sinon la page 404 du site, en 404. */
function assetsDe(dossier) {
  const lire = (relatif) => {
    const plein = path.join(dossier, relatif);
    if (!plein.startsWith(dossier + path.sep) || !fs.existsSync(plein) || !fs.statSync(plein).isFile()) return null;
    return new Response(fs.readFileSync(plein), { headers: { "Content-Type": TYPES[path.extname(plein)] || "application/octet-stream" } });
  };
  return {
    fetch: async (requete) => {
      const chemin = decodeURIComponent(new URL(requete.url).pathname);
      for (const c of [chemin, `${chemin}.html`, chemin.endsWith("/") ? `${chemin}index.html` : `${chemin}/index.html`]) {
        const r = lire(c);
        if (r) return r;
      }
      const page = lire(chemin.startsWith("/en/") ? "/en/404.html" : "/404.html");
      return new Response(page ? await page.text() : "", { status: 404, headers: { "Content-Type": TYPES[".html"] } });
    },
  };
}

const oracle = dossierOracle();
const MOT_DU_SITE = "preversion-de-test";
const COOKIE = `mp_acces=${crypto.createHash("sha256").update(MOT_DU_SITE).digest("hex")}`;
globalThis.caches = { default: { match: async () => undefined, put: async () => {}, delete: async () => false } };

// Le D1 de test : le fichier des annonces de la référence, tel que la gestion le charge.
const db = await fauxD1();
await preparerD1(db);
await chargerD1(db, { [CHEMIN_DONNEES]: texteFige(RACINE) }, SITES);

const objets = objetsDonnee();
const TEMPORAIRE = fs.mkdtempSync(path.join(os.tmpdir(), "preparer-site-parite-"));
try {
  for (const site of SITES_ORACLE) {
    const dossier = path.join(TEMPORAIRE, site);
    preparerSite("fourseasons", site, dossier);
    const worker = (await import(pathToFileURL(path.join(dossier, "_worker.js")))).default;
    const { SITE } = await import(pathToFileURL(path.join(dossier, "site.mjs")));
    const env = { RENDU: "d1", ANNONCES: db, ASSETS: assetsDe(dossier), MYPROPERTIES_ACCES: MOT_DU_SITE };
    const servir = async (chemin) => {
      const r = await worker.fetch(new Request(`https://${SITE.domaine}${chemin}`, { headers: { Cookie: COOKIE } }), env);
      return { statut: r.status, corps: Buffer.from(await r.arrayBuffer()) };
    };

    // L'accueil, dans les deux langues.
    for (const [chemin, reference] of [["/", "index.html"], ["/en/", "en/index.html"]]) {
      const r = await servir(chemin);
      cas(`${site} ${chemin} : 200, identique à la référence`, r.statut === 200 && comparer(site, reference, r.corps));
    }

    // Trois fiches de la référence (la première, celle du milieu, la dernière), hors mandats confidentiels, qui ne
    // sortent que par la porte de leur bien.
    const prives = new Set(objets.annonces.filter((a) => a.prive).map((a) => a.slug));
    const fiches = fs.readdirSync(path.join(oracle, site, "property")).filter((f) => f.endsWith(".html")).map((f) => f.slice(0, -5))
      .filter((s) => !prives.has(s)).sort();
    const choisies = [...new Set([fiches[0], fiches[Math.floor(fiches.length / 2)], fiches[fiches.length - 1]])];
    for (const slug of choisies) {
      for (const prefixe of ["", "/en"]) {
        const r = await servir(`${prefixe}/property/${slug}`);
        cas(`${site} ${prefixe}/property/${slug} : 200, identique à la référence`, r.statut === 200 && comparer(site, `${prefixe.slice(1)}${prefixe ? "/" : ""}property/${slug}.html`, r.corps));
      }
    }
    cas(`${site} : trois fiches comparées`, choisies.length === 3);

    // Les pages d'erreur et robots.txt du dossier.
    for (const f of ["401.html", "404.html", "en/401.html", "en/404.html", "robots.txt"]) {
      cas(`${site} ${f} : identique à la référence`, comparer(site, f, fs.readFileSync(path.join(dossier, f))));
    }

    // Le rendu/empreintes.mjs de la référence (celui de la chaîne Python à la bascule), le même que le dossier préparé.
    const empreintesRef = fs.readFileSync(path.join(oracle, site, "rendu", "empreintes.mjs"), "utf8");
    cas(`${site} : rendu/empreintes.mjs de la référence, celui du dossier préparé`,
      empreintesRef === fs.readFileSync(path.join(dossier, "rendu", "empreintes.mjs"), "utf8") && empreintesRef.includes(`site ${site} :`));
    // La table des fichiers renommés (tableDesChemins) : chaque fichier renommé est, dans le dossier préparé, à son
    // nouveau chemin, aux octets du gabarit, et l'ancien n'y est plus (ce que la garde vérifiait sur la sortie Python).
    const modele = path.join(RACINE, "templates", "myproperties");
    const renommes = Object.entries(tableDesChemins()).filter(([ancien, nouveau]) => {
      const ici = path.join(dossier, nouveau);
      return !fs.existsSync(ici) || fs.existsSync(path.join(dossier, ancien)) || !fs.readFileSync(ici).equals(fs.readFileSync(path.join(modele, ancien)));
    }).map(([ancien]) => ancien);
    if (renommes.length) console.error(`  ${site} : ${renommes.slice(0, 10).join(", ")}`);
    cas(`${site} : chaque fichier renommé à son nouveau chemin, aux octets du gabarit`, renommes.length === 0);
    fs.rmSync(dossier, { recursive: true, force: true });
  }
  cas("la table des fichiers renommés couvre chaque fichier à identifiant du gabarit",
    Object.keys(tableDesChemins()).length === ["images", "fonts"].flatMap((d) => fs.readdirSync(path.join(RACINE, "templates", "myproperties", d))).filter((n) => /^[0-9a-f]{24}_/.test(n)).length);
} finally {
  fs.rmSync(TEMPORAIRE, { recursive: true, force: true });
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  for (const e of echecs) console.log(`  - ${e}`);
  process.exit(1);
}
