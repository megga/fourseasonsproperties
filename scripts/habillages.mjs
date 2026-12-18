// Les habillages des pages des sites (rendu/habillage/*.mjs, chacun `export default "<texte>"`) : la page servie par Python, sans ce qui vient du site ni de l'annonce, des
// marques {{…}} à leur place. templates/myproperties/rendu/page.mjs les remplit.
//
// Pour chaque page de la référence (accueil et fiches, deux langues, trois sites), le script calcule ce que le rendu
// mettrait dans chaque marque (marquesFiche, marquesAccueil), retrouve ces valeurs à leur place exacte dans la page
// et les remplace par leur marque, retire les empreintes « ?v= » (versionne les remet). Les trois sites doivent alors
// se ramener au même fichier, par sorte de page et par langue : sinon le script échoue en nommant le premier écart.
//
// Il tire aussi de la référence, une fois, ce que scripts/preparer-site.mjs copie sans Python (tâche 12) :
//   - les pages 401 et 404 des deux langues (rendu/habillage/401.fr.mjs…), des marques {{mesure}}, {{nom}},
//     {{domaine}}, {{apercu}}, {{ville}}, {{fond}} et {{phrase}} à la place de ce qui change d'un client ou d'un site
//     à l'autre (décision 12.4, relecture) ;
//   - templates/statique/ : css/, js/, fonts/ et images/charte/ déjà nettoyés, et sous images/ les images génériques
//     que citent ses feuilles hors de charte/ (la coche des cases) ; les fichiers que les trois sites
//     ont à l'identique (décision 12.1), sans l'aperçu ni les images marquées du monogramme du client ;
//   - clients/fourseasons/statique/images/charte/ : ces images marquées, et celles qu'un seul site a (décision 12.10).
//
// Usage : PATH="$PWD/.venv/bin:$PATH" node scripts/habillages.mjs <dossier-oracle>
// (le dossier que faisait scripts/oracle-sites.sh, retiré le 18.12.2026 avec la chaîne Python : la référence figée,
// tests/reference/pages, n'a que les pages ; refaire un oracle complet demande de reprendre ce script dans l'histoire).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { composer, lireClient } from "./site-config.mjs";
import { PAGES_ERREUR, STATIQUE, marquesErreur } from "./preparer-site.mjs";

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SORTIE = path.join(RACINE, "templates", "myproperties", "rendu", "habillage");

/**
 * Remplace, dans l'ordre et chacune après la précédente, chaque valeur attendue par sa marque. pieces :
 * [avant, valeur, après, marque] ; la suite avant + valeur + après doit se trouver telle quelle.
 */
export function demonter(page, pieces) {
  let sortie = page;
  let curseur = 0;
  for (const [avant, valeur, apres, marque] of pieces) {
    const cherche = `${avant}${valeur}${apres}`;
    const i = sortie.indexOf(cherche, curseur);
    if (i < 0) throw new Error(`marque {{${marque}}} : « ${cherche.slice(0, 160)} » introuvable`);
    const pose = `${avant}{{${marque}}}${apres}`;
    sortie = sortie.slice(0, i) + pose + sortie.slice(i + cherche.length);
    curseur = i + pose.length;
  }
  return sortie;
}

// Les empreintes retirées : versionne() les remet au rendu. Une empreinte inconnue est une erreur.
export function sansEmpreintes(page, empreintes) {
  let sortie = page;
  for (const [fichier, empreinte] of Object.entries(empreintes)) sortie = sortie.split(`"${fichier}?v=${empreinte}"`).join(`"${fichier}"`);
  const reste = /"\/(?:css|js)\/[^"]*\?v=[^"]*"/.exec(sortie);
  if (reste) throw new Error(`empreinte inconnue : ${reste[0]}`);
  return sortie;
}

// La tête et la fin de page communes aux deux sortes de pages.
const tetePieces = (v) => [
  ["<html", v.taux, " lang=", "taux"],
  ["<title>", v.titre, "</title>", "titre"],
  ["<link href=", v.canonique, ' rel="canonical"/>', "canonique"],
  ["<link href=", v.alternat_fr, ' hreflang="fr" rel="alternate"/>', "alternat_fr"],
  ["<link href=", v.alternat_en, ' hreflang="en" rel="alternate"/>', "alternat_en"],
  ["<link href=", v.alternat_fr, ' hreflang="x-default" rel="alternate"/>', "alternat_fr"],
];
const corpsPieces = (v) => [
  ["<body>", v.corps, "<script", "corps"],
  ['<script defer="" src="/js/myproperties-photos.js"></script>', v.script_devise, "<", "script_devise"],
];

/** Une fiche de la référence, ramenée à son habillage. */
export function habillageFiche(page, valeurs, empreintes) {
  return demonter(sansEmpreintes(page, empreintes), [
    ...tetePieces(valeurs),
    ["<meta content=", valeurs.description, ' name="description"/>', "description"],
    ["<meta content=", valeurs.nom, ' property="og:title"/>', "nom"],
    ["<meta content=", valeurs.description, ' property="og:description"/>', "description"],
    ["<meta content=", valeurs.image, ' property="og:image"/>', "image"],
    ["<meta content=", valeurs.nom, ' name="twitter:title"/>', "nom"],
    ["<meta content=", valeurs.description, ' name="twitter:description"/>', "description"],
    ["<meta content=", valeurs.image, ' name="twitter:image"/>', "image"],
    // Le mandat confidentiel : construis() pose sa balise robots au bout de la tête du gabarit, après l'icône.
    [' rel="apple-touch-icon"/>', valeurs.robots, "<", "robots"],
    ...corpsPieces(valeurs),
  ]);
}

/** Un accueil de la référence, ramené à son habillage. */
export function habillageAccueil(page, valeurs, empreintes) {
  return demonter(sansEmpreintes(page, empreintes), [
    ...tetePieces(valeurs),
    ["<meta content=", valeurs.titre_meta, ' property="og:title"/>', "titre_meta"],
    ["<meta content=", valeurs.apercu, ' property="og:image"/>', "apercu"],
    ["<meta content=", valeurs.apercu, ' name="twitter:image"/>', "apercu"],
    ...corpsPieces(valeurs),
  ]);
}

// Le premier écart entre deux habillages, lisible.
function ecart(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const autour = (s) => s.slice(Math.max(0, i - 120), i + 120).replace(/\n/g, "\\n");
  return `au caractère ${i}\n    attendu : ${autour(a)}\n    trouvé  : ${autour(b)}`;
}

/** Une page d'erreur de la référence, ramenée à son habillage : chaque valeur du site remplacée par sa marque. */
export function habillageErreur(page, marques) {
  let sortie = marques.mesure ? page.split(marques.mesure).join("{{mesure}}") : page;
  sortie = sortie.split(marques.nom).join("{{nom}}");
  sortie = sortie.split(`https://${marques.domaine}${marques.apercu}`).join("https://{{domaine}}{{apercu}}");
  if (marques.fond) sortie = sortie.split(marques.fond).join("{{fond}}");
  sortie = sortie.split(`>${marques.phrase}</h1>`).join(">{{phrase}}</h1>");
  return sortie.split(`-${marques.ville}.svg`).join("-{{ville}}.svg");
}

// Le monogramme du client, que portent ses logos, sa favicon et son icône : ces images vont au client.
const MARQUE_DU_CLIENT = 'data-picto="fsp"';
const DOSSIERS_STATIQUES = ["css", "js", "fonts", "images/charte"];

// Les fichiers d'un dossier, chemins relatifs avec « / ».
function fichiersDe(dossier) {
  if (!fs.existsSync(dossier)) return [];
  return fs.readdirSync(dossier, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
    .map((e) => path.relative(dossier, path.join(e.parentPath ?? e.path, e.name)).split(path.sep).join("/")).sort();
}

/** Tire de la référence les pages d'erreur, templates/statique/ et les images du client (tâche 12). */
export function extraireDeploiement(oracle, sitesDuClient) {
  const client = lireClient("fourseasons");
  const erreurs = {};
  for (const [nom, chemin] of Object.entries(PAGES_ERREUR)) {
    for (const cle of sitesDuClient) {
      const { SITE } = composer(client, cle);
      const texte = habillageErreur(fs.readFileSync(path.join(oracle, cle, chemin), "utf8"), marquesErreur(client, SITE));
      if (erreurs[nom] === undefined) erreurs[nom] = { origine: `${cle}/${chemin}`, texte };
      else if (erreurs[nom].texte !== texte) throw new Error(`${nom} : ${cle}/${chemin} ne se ramène pas à l'habillage de ${erreurs[nom].origine}, ${ecart(erreurs[nom].texte, texte)}`);
    }
  }
  for (const [nom, { texte }] of Object.entries(erreurs)) {
    const fichier = path.join(SORTIE, `${nom}.mjs`);
    fs.writeFileSync(fichier, `export default ${JSON.stringify(texte)};\n`);
    console.log(`${path.relative(RACINE, fichier)} : ${texte.length} caractères`);
  }

  // Ce que les trois sites ont à l'identique va au gabarit ; l'aperçu reste à chaque site ; le reste d'images/charte/
  // (images marquées du client, images d'un seul site) va au client.
  const STATIQUE_CLIENT = path.join(RACINE, "clients", "fourseasons", "statique");
  fs.rmSync(STATIQUE, { recursive: true, force: true });
  fs.rmSync(path.join(STATIQUE_CLIENT, "images", "charte"), { recursive: true, force: true });
  const ecrireCopie = (base, r, octets) => {
    fs.mkdirSync(path.dirname(path.join(base, r)), { recursive: true });
    fs.writeFileSync(path.join(base, r), octets);
  };
  let auGabarit = 0;
  let auClient = 0;
  for (const d of DOSSIERS_STATIQUES) {
    const noms = new Set(sitesDuClient.flatMap((cle) => fichiersDe(path.join(oracle, cle, d))));
    for (const r of [...noms].sort()) {
      if (d === "images/charte" && r === "apercu.jpg") continue;
      const versions = sitesDuClient.map((cle) => path.join(oracle, cle, d, r)).filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f));
      const partout = versions.length === sitesDuClient.length && versions.every((v) => v.equals(versions[0]));
      const marque = d === "images/charte" && r.endsWith(".svg") && versions[0].toString("utf8").includes(MARQUE_DU_CLIENT);
      if (partout && !marque) {
        ecrireCopie(path.join(STATIQUE, d), r, versions[0]);
        auGabarit++;
      } else if (d === "images/charte" && versions.every((v) => v.equals(versions[0]))) {
        ecrireCopie(path.join(STATIQUE_CLIENT, d), r, versions[0]);
        auClient++;
      } else if (!partout && versions.every((v) => v.equals(versions[0]))) {
        console.log(`${d}/${r} : présent dans ${versions.length} site(s) sur ${sitesDuClient.length}, laissé de côté`);
      } else {
        throw new Error(`${d}/${r} : diffère d'un site à l'autre`);
      }
    }
  }
  // Les images génériques que citent les feuilles du gabarit hors d'images/charte/ (la coche des cases) : sous
  // templates/statique/images/, identiques dans les trois sites, jamais marquées du client.
  const citees = new Set();
  for (const r of fichiersDe(path.join(STATIQUE, "css")).filter((f) => f.endsWith(".css"))) {
    const t = fs.readFileSync(path.join(STATIQUE, "css", r), "utf8");
    for (const [, ref] of t.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
      const cible = path.posix.normalize(path.posix.join("css", path.posix.dirname(r), ref.split("#")[0].split("?")[0]));
      if (/^images\/[^/]+$/.test(cible)) citees.add(cible);
    }
  }
  for (const r of [...citees].sort()) {
    const versions = sitesDuClient.map((cle) => path.join(oracle, cle, r)).filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f));
    if (versions.length !== sitesDuClient.length || !versions.every((v) => v.equals(versions[0]))) throw new Error(`${r} : absente ou différente d'un site à l'autre`);
    if (versions[0].toString("utf8").includes(MARQUE_DU_CLIENT)) throw new Error(`${r} : marquée du client`);
    ecrireCopie(STATIQUE, r, versions[0]);
    auGabarit++;
  }
  console.log(`templates/statique : ${auGabarit} fichiers ; clients/fourseasons/statique/images/charte : ${auClient} fichiers`);
}

async function main() {
  const dossier = process.argv[2];
  if (!dossier) {
    console.error("usage : node scripts/habillages.mjs <dossier-oracle>");
    process.exit(2);
  }
  process.env.ORACLE_DOSSIER = path.resolve(dossier);
  const garde = await import("../tests/rendu-identique.test.mjs");
  const { marquesFiche, marquesAccueil } = await import("../templates/myproperties/rendu/page.mjs");
  const { biensDuSite } = await import("../templates/myproperties/rendu/tete.mjs");
  const { rangsRecents } = await import("../templates/myproperties/rendu/carte.mjs");
  const { resumeDe } = await import("../templates/myproperties/gestion/annonces-d1.mjs");
  const sites = garde.sitesRendu();
  const objets = garde.objetsDonnee();
  const recents = rangsRecents(objets.annonces, objets.masquees || []);
  const lire = (site, chemin) => fs.readFileSync(path.join(process.env.ORACLE_DOSSIER, site, chemin), "utf8");

  const habillages = {};
  const retenir = (nom, origine, texte) => {
    if (!habillages[nom]) {
      habillages[nom] = { origine, texte };
      return;
    }
    if (habillages[nom].texte !== texte) {
      throw new Error(`${nom} : ${origine} ne se ramène pas à l'habillage de ${habillages[nom].origine}, ${ecart(habillages[nom].texte, texte)}`);
    }
  };
  for (const cle of garde.SITES) {
    const site = sites[cle];
    const biens = biensDuSite(garde.annoncesDuSite(cle, objets.annonces), site);
    for (const langue of ["fr", "en"]) {
      const prefixe = langue === "en" ? "en/" : "";
      const accueil = `${prefixe}index.html`;
      const grille = biens.map((a) => ({ ...resumeDe(a), _recent: recents.get(a.slug) }));
      retenir(`accueil.${langue}.html`, `${cle}/${accueil}`,
        habillageAccueil(lire(cle, accueil), marquesAccueil(grille, langue, site), site.empreintes));
      for (const a of biens) {
        const chemin = `${prefixe}property/${a.slug}.html`;
        retenir(`fiche.${langue}.html`, `${cle}/${chemin}`, habillageFiche(lire(cle, chemin), marquesFiche(a, langue, site), site.empreintes));
      }
    }
  }
  fs.mkdirSync(SORTIE, { recursive: true });
  for (const [nom, { texte }] of Object.entries(habillages)) {
    // Un module JavaScript, pas une page : les scripts Python de la construction refusent un .html qu'ils ne
    // connaissent pas, et le worker importe le texte tel quel.
    const fichier = path.join(SORTIE, nom.replace(/\.html$/, ".mjs"));
    fs.writeFileSync(fichier, `export default ${JSON.stringify(texte)};\n`);
    console.log(`${path.relative(RACINE, fichier)} : ${texte.length} caractères`);
  }
  extraireDeploiement(process.env.ORACLE_DOSSIER, garde.SITES);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`habillages : ${e.message}`);
    process.exit(1);
  });
}
