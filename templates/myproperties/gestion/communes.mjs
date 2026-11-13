// Les communes du site, et les communes nouvelles (Julien, 12.11.2026 : « si
// demain j'ai besoin de publier une annonce dans une commune en Suisse, je
// fais comment ? »). Une annonce peut désormais être créée dans n'importe
// quelle commune de Suisse : la gestion la retrouve dans la liste officielle
// (communes-suisses.mjs, Office fédéral de la statistique), et la première
// annonce y crée la commune sur le site (sa facette, d'où sa page, son nom
// anglais et sa phrase de résumé). Un nom mal écrit (« Colonier ») est refusé
// avec les communes proches ; un nom porté par plusieurs communes demande le
// canton. Hors de Suisse (Marbella, Dubaï, la France voisine), la commune
// n'est créée que si on le confirme (hors_suisse), faute de liste à vérifier.
//
// Importé par gestion/annonces.mjs, jamais servi.
import { COMMUNES_SUISSES } from "./communes-suisses.mjs";

/** Un nom ramené à ses lettres : sans accents ni casse, « œ » en « oe », la ponctuation en espaces. */
export const plat = (t) => String(t ?? "")
  .replace(/œ/g, "oe").replace(/Œ/g, "Oe").replace(/æ/g, "ae")
  .normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const sansCanton = (nom) => String(nom).replace(/\s*\([A-Z]{2}\)$/, "");
export const slugCommune = (t) => plat(t).replace(/ /g, "-");

// Les communes officielles par nom sans canton (plusieurs pour un homonyme).
const PAR_NOM = new Map();
for (const [nom, canton] of COMMUNES_SUISSES) {
  const cle = plat(sansCanton(nom));
  PAR_NOM.set(cle, [...(PAR_NOM.get(cle) || []), [nom, canton]]);
}

function distance(a, b) {
  if (Math.abs(a.length - b.length) > 3) return 99;
  let prec = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prec[j] + 1, cur[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prec = cur;
  }
  return prec[b.length];
}

const libelle = ([nom, canton]) => (/\([A-Z]{2}\)$/.test(nom) ? nom : `${nom} (${canton})`);

/** La commune officielle, telle que le site la nommera : {nom, canton, slug}. */
function officielle([nom, canton], prises) {
  const base = sansCanton(nom);
  const homonyme = (PAR_NOM.get(plat(base)) || []).length > 1;
  const affiche = homonyme ? `${base} (${canton})` : base;
  let slug = slugCommune(homonyme ? `${base} ${canton}` : base);
  if (prises.has(slug)) slug = `${slug}-${canton.toLowerCase()}`;
  return { nom: affiche, canton, slug };
}

/**
 * La commune voulue pour une annonce, d'après ce qu'on a écrit (un slug ou un
 * nom) : {facette} si le site la connaît, {officielle} si c'est une commune de
 * Suisse à créer, {ambigu: [libellés]} si plusieurs portent ce nom,
 * {suggestions: [libellés]} sinon.
 */
export function trouverCommune(donnees, saisie) {
  const facettes = donnees.facettes.filter((f) => f.champ === "localite_slug");
  const brut = String(saisie ?? "").trim();
  if (!brut) return { suggestions: [] };
  const q = plat(brut);
  const qSans = plat(sansCanton(brut));
  const facette = facettes.find((f) => f.valeur === brut || plat(f.nom) === q || plat(f.nom) === qSans || plat(f.en?.nom) === q);
  if (facette) return { facette };

  const prises = new Set(facettes.map((f) => f.valeur));
  // « Corsier (GE) », « Corsier GE » ou « Corsier » : avec ou sans canton.
  const avecCanton = COMMUNES_SUISSES.filter(([nom, canton]) => plat(nom) === q || plat(`${sansCanton(nom)} ${canton}`) === q);
  const candidats = avecCanton.length ? avecCanton : PAR_NOM.get(qSans) || [];
  if (candidats.length === 1) {
    const c = officielle(candidats[0], prises);
    // Une commune du site déjà créée sous ce nom (« Corsier » pour « Corsier (GE) ») : c'est elle.
    const deja = facettes.find((f) => f.valeur === c.slug || plat(f.nom) === plat(c.nom));
    return deja ? { facette: deja } : { officielle: c };
  }
  if (candidats.length > 1) return { ambigu: candidats.map(libelle) };

  // Les noms proches : peu de lettres d'écart, ou le même début (une transcription écorche souvent la fin).
  const proches = [...PAR_NOM.entries()]
    .map(([cle, liste]) => ({ d: qSans.length >= 4 && cle.startsWith(qSans) ? 0.5 : distance(qSans, cle) - (cle.slice(0, 4) === qSans.slice(0, 4) ? 1 : 0), liste }))
    .filter((x) => x.d <= Math.max(2, Math.ceil(qSans.length / 3)))
    .sort((a, b) => a.d - b.d)
    .slice(0, 4)
    .flatMap((x) => x.liste.map(libelle));
  return { suggestions: proches };
}

/**
 * Toutes les communes de Suisse, telles que la gestion les propose à la saisie
 * (Grégory, 14.11.2026 : il en manquait) : le nom seul, ou avec le canton
 * quand plusieurs communes le portent (« Corsier (GE) »).
 */
export function nomsSuisses() {
  const noms = COMMUNES_SUISSES.map(([nom, canton]) => {
    const base = sansCanton(nom);
    return (PAR_NOM.get(plat(base)) || []).length > 1 ? `${base} (${canton})` : base;
  });
  return [...new Set(noms)].sort((a, b) => a.localeCompare(b, "fr"));
}

/** La facette d'une commune nouvelle ; son résumé anglais est recalculé ensuite (resumesAnglais). */
export function facetteCommune({ nom, slug }) {
  return {
    chemin: `property-location/${slug}.html`,
    champ: "localite_slug",
    valeur: slug,
    nom,
    amorce: "Biens à",
    en: { nom: nom === "Genève" ? "Geneva" : nom, amorce: "Properties in", resume: "-" },
  };
}

/** Le message d'une commune introuvable, avec ce qui s'en approche. */
export function erreurCommune(saisie, r) {
  const dit = String(saisie ?? "").trim().slice(0, 60);
  if (!dit) return "Indiquez la commune.";
  if (r.ambigu?.length) return `Plusieurs communes de Suisse s'appellent « ${dit} » : ${r.ambigu.join(", ")}. Précisez le canton.`;
  const peutEtre = r.suggestions?.length ? ` Peut-être : ${r.suggestions.join(", ")} ?` : "";
  return `Commune inconnue : « ${dit} » n'est pas dans la liste officielle des communes de Suisse.${peutEtre} Hors de Suisse, confirmez-la (hors de Suisse).`;
}
