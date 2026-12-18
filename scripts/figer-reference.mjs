// Refait les pages de référence de la garde du rendu (tests/reference/pages/) depuis le rendu JavaScript.
//
// Depuis la bascule (tâche 16, étape 9), la chaîne Python ne fabrique plus les sites et la garde compare le rendu à
// des pages figées : celles que scripts/oracle-sites.sh a fabriquées le 18.12.2026 à 68ed7b00, sur la donnée figée de
// tests/reference/donnees/. Après un changement voulu du rendu, des habillages, des feuilles ou des scripts (leurs
// empreintes « ?v= » entrent dans les pages), ce script réécrit la référence comme le worker la sert, et le diff des
// pages se relit avant le commit.
//
// Pour chaque site de Four Seasons : scripts/preparer-site.mjs prépare son dossier, d'où viennent site.mjs,
// rendu/empreintes.mjs, les pages 401 et 404 et robots.txt ; l'accueil, les fiches, le plan du site et les deux
// fichiers du cadenas sont rendus par rendu/ sur la donnée figée, avec le SiteRendu que compose le worker
// (siteRenduDe de _worker.js). taux.json est le taux de repli de config/, celui que le rendu prend sans D1.
//
// Usage : node scripts/figer-reference.mjs [dossier]   (tests/reference/pages par défaut)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { preparer as preparerSite } from "./preparer-site.mjs";
import { composerSiteRendu } from "../templates/myproperties/rendu/site-rendu.mjs";
import { pageAccueil, pageFiche, planDuSite, manifeste, texteCartesCachees, jsonPython } from "../templates/myproperties/rendu/page.mjs";
import { rangsRecents } from "../templates/myproperties/rendu/carte.mjs";
import { biensDuSite } from "../templates/myproperties/rendu/tete.mjs";
import { resumeDe } from "../templates/myproperties/gestion/annonces-d1.mjs";
import { annoncesDuSite, objetsDonnee, SITES } from "../tests/rendu-identique.test.mjs";

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SORTIE = path.resolve(process.argv[2] || path.join(RACINE, "tests", "reference", "pages"));
const HABILLAGES = path.join(RACINE, "templates", "myproperties", "rendu", "habillage");

const habillages = {};
for (const nom of ["fiche.fr", "fiche.en", "accueil.fr", "accueil.en"]) {
  habillages[nom] = (await import(pathToFileURL(path.join(HABILLAGES, `${nom}.mjs`)))).default;
}

const objets = objetsDonnee();
const recents = rangsRecents(objets.annonces, objets.masquees || []);
const avecRang = (a) => ({ ...resumeDe(a), _recent: recents.get(a.slug) });
const ecrire = (relatif, texte) => {
  const fichier = path.join(SORTIE, relatif);
  fs.mkdirSync(path.dirname(fichier), { recursive: true });
  fs.writeFileSync(fichier, texte);
};

const TEMPORAIRE = fs.mkdtempSync(path.join(os.tmpdir(), "figer-reference-"));
try {
  for (const site of SITES) {
    const dossier = path.join(TEMPORAIRE, site);
    preparerSite("fourseasons", site, dossier);
    const { SITE, CLIENT } = await import(pathToFileURL(path.join(dossier, "site.mjs")));
    const DEPLOIEMENT = (await import(pathToFileURL(path.join(dossier, "rendu", "empreintes.mjs")))).default;
    const sr = {
      ...composerSiteRendu(SITE, CLIENT, {
        taux: DEPLOIEMENT.taux,
        communes: Object.fromEntries((objets.facettes || []).map((f) => [f.nom, (f.en && f.en.nom) || f.nom])),
        empreintes: DEPLOIEMENT.empreintes,
        apercu: DEPLOIEMENT.apercu,
        chemins: DEPLOIEMENT.chemins,
      }),
      mapbox: false,
    };

    fs.rmSync(path.join(SORTIE, site), { recursive: true, force: true });
    const biens = biensDuSite(annoncesDuSite(site, objets.annonces), sr);
    for (const langue of ["fr", "en"]) {
      const prefixe = langue === "en" ? "en/" : "";
      ecrire(`${site}/${prefixe}index.html`, pageAccueil(habillages[`accueil.${langue}`], biens.map(avecRang), langue, sr));
      for (const a of biens) ecrire(`${site}/${prefixe}property/${a.slug}.html`, pageFiche(habillages[`fiche.${langue}`], a, langue, sr));
    }
    const resumes = annoncesDuSite(site, objets.annonces).map(resumeDe);
    const masquees = annoncesDuSite(site, objets.masquees || []).map(avecRang);
    ecrire(`${site}/sitemap.xml`, planDuSite(resumes, sr));
    ecrire(`${site}/cadenas/biens.json`, jsonPython(manifeste(resumes, masquees), true));
    ecrire(`${site}/cadenas/cartes.json`, texteCartesCachees(masquees, sr));
    for (const f of ["401.html", "404.html", "en/401.html", "en/404.html", "robots.txt", "rendu/empreintes.mjs"]) {
      ecrire(`${site}/${f}`, fs.readFileSync(path.join(dossier, f)));
    }
    console.log(`${site} : accueil et ${biens.length} fiches, dans les deux langues`);
  }
  ecrire("taux.json", fs.readFileSync(path.join(RACINE, "config", "myproperties-taux.json")));
} finally {
  fs.rmSync(TEMPORAIRE, { recursive: true, force: true });
}
console.log(`Référence réécrite dans ${path.relative(process.cwd(), SORTIE) || "."}`);
