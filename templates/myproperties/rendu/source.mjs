// Ce que le rendu lit dans D1 (gestion/annonces-d1.mjs), et ce qu'il en garde en mémoire dans l'isolat.
//
// La version (etat.version) avance d'un cran à chaque écriture réussie : tout ce qui se lit ici est gardé par
// version, et se relit quand elle change. La version elle-même est gardée 2 secondes par isolat : une écriture se
// voit donc au plus 2 secondes après.
//
// Les lectures, et ce qu'elles lisent :
//   versionDe        SELECT valeur FROM etat                        une ligne
//   annonceDuSite    SELECT site, donnee FROM annonces WHERE slug   une annonce entière (sa fiche)
//   resumesDuSite    SELECT resume FROM annonces / masquees         les résumés d'un site, jamais `donnee`
//   rangsRecentsDe   SELECT slug, json_extract(resume, '$.ajoutee') tous les sites, ni `donnee` ni le résumé entier
//   tauxDe           SELECT texte FROM documents WHERE chemin       le taux de change
//   communesDe       SELECT texte FROM documents WHERE chemin       le reste du fichier des annonces (ses facettes)
// La grille, le plan du site, le manifeste et les cartes masquées ne lisent que des résumés.
//
// Chaque fonction gardée par version prend la version en dernier paramètre ; sans elle, elle la lit (versionDe).
// La mémoire est rangée par base (WeakMap) : deux bases, deux mémoires.
//
// Aucune dépendance : ce module tourne dans le worker comme dans les scripts Node.

import { rangsRecents } from "./carte.mjs";
import { manifeste, texteCartesCachees } from "./page.mjs";

/** Combien de temps la version se garde dans l'isolat. */
export const GARDE_VERSION = 2000;

// Seules des valeurs lues se gardent, jamais une promesse en vol ni un échec : dans un worker, une lecture lancée par
// une requête ne peut pas être attendue par une autre. Deux requêtes qui arrivent ensemble lisent donc chacune.
const versions = new WeakMap(); // base → {jusqua, valeur}
const memoires = new WeakMap(); // base → Map(clé → {version, valeur})

/** etat.version, gardée GARDE_VERSION millisecondes par isolat. maintenant : l'heure, en millisecondes. */
export async function versionDe(db, maintenant = Date.now()) {
  const gardee = versions.get(db);
  if (gardee && maintenant < gardee.jusqua) return gardee.valeur;
  const ligne = await db.prepare("SELECT valeur FROM etat WHERE cle = 'version'").first();
  const v = Number(ligne?.valeur);
  if (!ligne || !Number.isInteger(v)) throw new Error("etat.version absente");
  versions.set(db, { jusqua: maintenant + GARDE_VERSION, valeur: v });
  return v;
}

// Une valeur gardée par version : lue une fois par version et par isolat ; gardée seulement une fois lue.
async function parVersion(db, cle, version, lire) {
  const v = version ?? await versionDe(db);
  const gardee = memoires.get(db)?.get(cle);
  if (gardee && gardee.version === v) return gardee.valeur;
  const valeur = await lire(v);
  let table = memoires.get(db);
  if (!table) memoires.set(db, (table = new Map()));
  table.set(cle, { version: v, valeur });
  return valeur;
}

/** L'annonce entière d'un slug, si elle est de ce site (la colonne site de D1), sinon null. Jamais gardée : la page l'est. */
export async function annonceDuSite(db, site, slug) {
  const ligne = await db.prepare("SELECT site, donnee FROM annonces WHERE slug = ?").bind(slug).first();
  return ligne && ligne.site === site.cle ? JSON.parse(ligne.donnee) : null;
}

/** Les résumés (resumeDe) des annonces et des biens masqués du site, dans l'ordre de la donnée. Gardés par version. */
export function resumesDuSite(db, site, version) {
  return parVersion(db, `resumes:${site.cle}`, version, async () => {
    const [annonces, masquees] = await db.batch(["annonces", "masquees"].map((t) =>
      db.prepare(`SELECT resume FROM ${t} WHERE site = ? ORDER BY rang`).bind(site.cle)));
    const lire = (r) => r.results.map((l) => JSON.parse(l.resume));
    return { annonces: lire(annonces), masquees: lire(masquees) };
  });
}

/**
 * Le rang d'ajout de chaque bien (rangsRecents, carte.mjs), calculé sur toutes les annonces et tous les biens
 * masqués, tous sites confondus : Map slug → rang. Une seule lecture légère, gardée par version.
 */
export function rangsRecentsDe(db, version) {
  return parVersion(db, "rangs", version, async () => {
    const [annonces, masquees] = await db.batch(["annonces", "masquees"].map((t) =>
      db.prepare(`SELECT slug, json_extract(resume, '$.ajoutee') AS ajoutee FROM ${t} ORDER BY rang`)));
    // Une clé absente du résumé : json_extract rend NULL, que rangsRecents lit comme une date vide, comme Python.
    const biens = (r) => r.results.map((l) => ({ slug: l.slug, ajoutee: l.ajoutee }));
    return rangsRecents(biens(annonces), biens(masquees));
  });
}

// Un taux lisible : la forme de config/myproperties-taux.json, celle qu'attributsTaux (devises.mjs) lit.
const tauxLisible = (t) => !!t && typeof t === "object" && typeof t.date === "string" && t.date !== ""
  && [t.EUR, t.AED].every((x) => typeof x === "number" && Number.isFinite(x) && x > 0);

/**
 * Le taux de change rangé dans documents sous « taux » ({date, EUR, AED}), ou null s'il n'y est pas ou ne se lit
 * pas : l'appelant prend alors le taux du site. Gardé par version.
 */
export function tauxDe(db, version) {
  return parVersion(db, "taux", version, async () => {
    const ligne = await db.prepare("SELECT texte FROM documents WHERE chemin = 'taux'").first();
    if (!ligne) return null;
    let taux = null;
    try {
      taux = JSON.parse(ligne.texte);
    } catch {
      taux = null;
    }
    if (tauxLisible(taux)) return taux;
    console.error("rendu : taux illisible dans D1, taux du site gardé");
    return null;
  });
}

/**
 * Le nom anglais de chaque commune qui en a un ({« Genève »: « Geneva »}), tiré des facettes du reste du fichier des
 * annonces, rangé dans documents sous « objets:reste » (gestion/annonces-d1.mjs), comme paires_generees() de Python.
 * {} s'il n'y est pas ou ne se lit pas. Gardé par version.
 */
export function communesDe(db, version) {
  return parVersion(db, "communes", version, async () => {
    const ligne = await db.prepare("SELECT texte FROM documents WHERE chemin = 'objets:reste'").first();
    if (!ligne) return {};
    let reste = null;
    try {
      reste = JSON.parse(ligne.texte);
    } catch {
      console.error("rendu : reste du fichier des annonces illisible dans D1, communes sans traduction");
      return {};
    }
    const facettes = Array.isArray(reste?.facettes) ? reste.facettes : [];
    return Object.fromEntries(facettes.filter((f) => f && typeof f.nom === "string").map((f) => [f.nom, (f.en && f.en.nom) || f.nom]));
  });
}

/** Les biens donnés, chacun avec son rang d'ajout _recent. */
export const avecRecents = (biens, rangs) => biens.map((a) => ({ ...a, _recent: rangs.get(a.slug) }));

/**
 * Le manifeste des accès du site (manifeste(), page.mjs) depuis les résumés de ses annonces et de ses biens
 * masqués : l'objet que sérialise jsonPython(…, true). Gardé par version.
 */
export function manifesteDe(db, site, version) {
  return parVersion(db, `manifeste:${site.cle}`, version, async (v) => {
    const { annonces, masquees } = await resumesDuSite(db, site, v);
    return manifeste(annonces, masquees);
  });
}

/**
 * Le texte de cadenas/cartes.json du site (texteCartesCachees, page.mjs) : les cartes de ses biens masqués, par
 * langue, chemins renommés compris. Gardé par version.
 */
export function cartesCacheesDe(db, site, version) {
  return parVersion(db, `cartes:${site.cle}`, version, async (v) => {
    const [{ masquees }, rangs] = await Promise.all([resumesDuSite(db, site, v), rangsRecentsDe(db, v)]);
    return texteCartesCachees(avecRecents(masquees, rangs), site);
  });
}
