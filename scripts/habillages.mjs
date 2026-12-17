// Les habillages des pages des sites (rendu/habillage/*.mjs, chacun `export default "<texte>"`) : la page servie par Python, sans ce qui vient du site ni de l'annonce, des
// marques {{…}} à leur place. templates/myproperties/rendu/page.mjs les remplit.
//
// Pour chaque page de la référence (accueil et fiches, deux langues, trois sites), le script calcule ce que le rendu
// mettrait dans chaque marque (marquesFiche, marquesAccueil), retrouve ces valeurs à leur place exacte dans la page
// et les remplace par leur marque, retire les empreintes « ?v= » (versionne les remet). Les trois sites doivent alors
// se ramener au même fichier, par sorte de page et par langue : sinon le script échoue en nommant le premier écart.
//
// Usage : PATH="$PWD/.venv/bin:$PATH" node scripts/habillages.mjs <dossier-oracle>
// (le dossier fait par bash scripts/oracle-sites.sh <dossier> ; Python lit les réglages des sites).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`habillages : ${e.message}`);
    process.exit(1);
  });
}
