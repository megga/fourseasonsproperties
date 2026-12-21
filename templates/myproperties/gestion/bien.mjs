// Le bien d'une annonce, modifiable depuis la gestion (Julien, 19.11.2026, nouvelle gestion, « Modifier » > « Le bien ») :
// ses chiffres (surface, terrain, pièces, chambres, salles de bains, places de parc), son type, sa transaction,
// son adresse, sa commune (Genève et environs) ou son quartier (Dubaï, Marbella).
//
// Tout se tient : la ligne des détails (et sa traduction, à la même place dans en.details), la clé affichée sur la
// carte (cles et en.cles : surface, chambres, salles de bains, parkings), la facette de la commune et les phrases
// anglaises qui comptent les biens (resumesAnglais). Une valeur nulle retire la ligne.
//
// Importé par gestion/serveur.mjs, jamais servi.
import { CATEGORIES, etageAnglais, etageDe, libelleEtage, resumesAnglais } from "./annonces.mjs";
import { erreurCommune, facetteCommune, plat, slugCommune, trouverCommune } from "./communes.mjs";

const NOMBRES = {
  surface: { libelle: "Surface habitable", m2: true, max: 100000, cle: 0 },
  terrain: { libelle: "Surface du terrain", m2: true, max: 10000000 },
  pieces: { libelle: "Pièces", max: 200 },
  chambres: { libelle: "Chambres", max: 100, cle: 1 },
  sdb: { libelle: "Salles de bains", max: 100, cle: 2 },
  parkings: { libelle: "Parkings", max: 500, cle: 3 },
};
// L'ordre des lignes à la création (annonces.mjs) : une ligne nouvelle s'y range.
const ORDRE = ["Type", "Quartier", "Référence", "Pièces", "Chambres", "Salles de bains", "Surface habitable", "Surface utile", "Surface du terrain",
  "Surface de la terrasse", "Étage", "Étages", "Parkings", "Ascenseur", "Appartement indépendant", "Dépendance", "Année de construction",
  "Année de rénovation", "Chauffage", "Énergie"];

// Le bâtiment et ses équipements (Greg, 21.12.2026) : années, chauffage, énergie, surfaces, oui ou non. Chacun pose sa
// ligne des détails ; vide, la ligne part. `autres` : le libellé qu'une annonce reprise porte parfois pour la même
// donnée (« Type de chauffage »), retiré quand la ligne s'écrit, pour qu'elle ne soit jamais là deux fois.
// Le chauffage et l'énergie proposés dans la gestion (app/fenetres.js, CHAUFFAGES et ENERGIES), et leur anglais ;
// un autre texte garde son français sur la page anglaise.
export const CHAUFFAGES_EN = { "Au sol": "Underfloor", Radiateurs: "Radiators", "Au sol et radiateurs": "Underfloor and radiators",
  "Électrique au sol": "Electric underfloor", "Plafond rayonnant": "Radiant ceiling", Convecteurs: "Convectors", "Chauffage au sol": "Underfloor heating" };
export const ENERGIES_EN = { "Pompe à chaleur": "Heat pump", Gaz: "Gas", Mazout: "Oil", "Électrique": "Electric", Bois: "Wood",
  "Chauffage à distance": "District heating", Solaire: "Solar" };
const BATIMENT = {
  annee: { libelle: "Année de construction", genre: "annee" },
  renovation: { libelle: "Année de rénovation", genre: "annee" },
  chauffage: { libelle: "Chauffage", genre: "texte", en: CHAUFFAGES_EN, autres: ["Type de chauffage"] },
  energie: { libelle: "Énergie", genre: "texte", en: ENERGIES_EN },
  // saisie : le libellé du champ dans le formulaire (app/fenetres.js, batiment), repris par les erreurs.
  utile: { libelle: "Surface utile", saisie: "Surface utile (m²)", genre: "m2" },
  terrasse: { libelle: "Surface de la terrasse", saisie: "Terrasse (m²)", genre: "m2", autres: ["Surface des terrasses"] },
  ascenseur: { libelle: "Ascenseur", genre: "ouiNon" },
  appartement: { libelle: "Appartement indépendant", genre: "ouiM2" },
  dependance: { libelle: "Dépendance", genre: "ouiM2" },
};
const anglaisDe = (table, v) => { const p = plat(v); const k = Object.keys(table).find((x) => plat(x) === p); return k ? table[k] : null; };
const PARKINGS_DETAILLES = ["Parkings intérieurs", "Parkings extérieurs"];
const SITES_A_QUARTIER = ["dubai", "marbella"];

const propre = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const milliers = (n, sep) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, sep);

/** Les deux écritures d'un nombre : « 1’440 m² » et « 1,440 m² » ; à Dubaï, avec les pieds carrés. */
function ecritures(n, m2, annonce) {
  if (!m2) return [String(n), String(n)];
  if (annonce.localite_slug !== "dubai") return [`${milliers(n, "’")} m²`, `${milliers(n, ",")} m²`];
  const pieds = Math.round(n * 10.7639);
  return [`${milliers(n, "’")} m² (${milliers(pieds, "’")} pi²)`, `${milliers(n, ",")} m² (${milliers(pieds, ",")} sq ft)`];
}

/** Pose, change ou retire (fr null) une ligne des détails, avec sa traduction à la même place. */
function poser(annonce, libelle, fr, en) {
  annonce.details = annonce.details || [];
  annonce.en = annonce.en || {};
  const enD = (annonce.en.details = annonce.en.details || []);
  while (enD.length < annonce.details.length) enD.push(null);
  const i = annonce.details.findIndex((d) => d[0] === libelle);
  if (fr == null) {
    if (i >= 0) { annonce.details.splice(i, 1); enD.splice(i, 1); }
    return;
  }
  if (i >= 0) { annonce.details[i][1] = fr; enD[i] = en; return; }
  const rang = ORDRE.indexOf(libelle);
  let j = 0;
  annonce.details.forEach((d, k) => { const r = ORDRE.indexOf(d[0]); if (r >= 0 && r <= rang) j = k + 1; });
  annonce.details.splice(j, 0, [libelle, fr]);
  enD.splice(j, 0, en);
}

function cle(annonce, rang, fr, en) {
  if (!Array.isArray(annonce.cles) || annonce.cles.length < 4) return;
  annonce.cles[rang] = fr ?? "—";
  if (Array.isArray(annonce.en?.cles) && annonce.en.cles.length >= 4) annonce.en.cles[rang] = en ?? "—";
}

const nombreDe = (annonce, libelle) => {
  const l = (annonce.details || []).find((d) => d[0] === libelle);
  const n = l ? parseInt(String(l[1]).replace(/[^\d]/g, ""), 10) : NaN;
  return Number.isFinite(n) ? n : 0;
};

/**
 * Applique à l'annonce ce que « Le bien » a changé. champs.en.adresse vient de la traduction (traduction.mjs).
 * Rend la liste des erreurs ; vide, l'annonce est à jour.
 */
export function appliquerBien(donnees, annonce, champs) {
  const erreurs = [];
  // Un bien qui change de type ou de transaction change les comptes des pages « Villas », « À louer »… (resumesAnglais).
  let recompter = false;

  for (const [k, n] of Object.entries(NOMBRES)) {
    if (!(k in champs)) continue;
    const brut = champs[k];
    const v = brut === null || brut === "" ? null : Number(brut);
    if (v !== null && (!Number.isInteger(v) || v < 0 || v > n.max)) { erreurs.push(`« ${n.libelle} » doit être un nombre entier.`); continue; }
    const [fr, en] = v === null ? [null, null] : ecritures(v, n.m2, annonce);
    if (k === "parkings") {
      const detailles = PARKINGS_DETAILLES.some((l) => (annonce.details || []).some((d) => d[0] === l));
      const somme = PARKINGS_DETAILLES.reduce((s, l) => s + nombreDe(annonce, l), 0);
      // Le détail intérieur et extérieur reste tant que son total ne change pas.
      if (detailles && v === somme) continue;
      PARKINGS_DETAILLES.forEach((l) => poser(annonce, l, null));
    }
    poser(annonce, n.libelle, fr, en);
    if (n.cle != null) cle(annonce, n.cle, fr, en);
  }

  for (const [k, d] of Object.entries(BATIMENT)) {
    if (!(k in champs)) continue;
    const brut = champs[k], vide = brut === null || brut === "" || brut === undefined;
    let fr = null, en = null;
    if (vide) { /* la ligne part */ }
    else if (d.genre === "annee") {
      const n = Number(brut);
      if (!Number.isInteger(n) || n < 1000 || n > 2100) { erreurs.push(`« ${d.libelle} » s'écrit en 4 chiffres.`); continue; }
      fr = en = String(n);
    } else if (d.genre === "texte") {
      fr = propre(brut, 60);
      if (!fr) fr = null;
      else en = anglaisDe(d.en, fr);
    } else if (d.genre === "m2") {
      const n = Number(brut);
      if (!Number.isInteger(n) || n < 1 || n > 100000) { erreurs.push(`« ${d.saisie} » : un nombre entier positif, ou vide.`); continue; }
      [fr, en] = ecritures(n, true, annonce);
    } else {
      // Oui ou non ; un « oui » peut porter sa surface (ouiM2 : un nombre de m²).
      const n = typeof brut === "number" ? brut : NaN;
      if (brut === "oui" || brut === true) [fr, en] = ["Oui", "Yes"];
      else if (brut === "non" || brut === false) [fr, en] = ["Non", "No"];
      else if (d.genre === "ouiM2" && Number.isInteger(n) && n >= 1 && n <= 100000) [fr, en] = ecritures(n, true, annonce);
      else { erreurs.push(`« ${d.libelle} » : oui ou non${d.genre === "ouiM2" ? ", ou une surface en nombre entier positif" : ""}.`); continue; }
    }
    for (const l of d.autres || []) poser(annonce, l, null);
    poser(annonce, d.libelle, fr, en);
  }

  // L'étage, du texte (« 4ᵉ et 5ᵉ ») : une ligne « Étage », ou « Étages » pour un duplex ; vide, la ligne part.
  if ("etage" in champs) {
    const t = champs.etage == null || champs.etage === "" ? null : etageDe(champs.etage);
    if (champs.etage && !t) erreurs.push("L'étage fait 60 caractères au plus.");
    else {
      poser(annonce, "Étage", null);
      poser(annonce, "Étages", null);
      if (t) poser(annonce, libelleEtage(t), t, etageAnglais(t));
    }
  }

  if ("categorie" in champs) {
    const slug = CATEGORIES[champs.categorie];
    if (!slug) erreurs.push(`Type de bien inconnu : choisissez parmi ${Object.keys(CATEGORIES).join(", ")}.`);
    else {
      if (annonce.categorie_slug !== slug) recompter = true;
      annonce.categorie = champs.categorie;
      annonce.categorie_slug = slug;
      poser(annonce, "Type", champs.categorie, null);
    }
  }

  if ("transaction" in champs) {
    if (!["vente", "location"].includes(champs.transaction)) erreurs.push("La transaction doit être « vente » ou « location ».");
    else if (champs.transaction !== annonce.transaction && !champs.prix) erreurs.push("Changer la transaction demande aussi le prix.");
    else {
      if (annonce.transaction !== champs.transaction) recompter = true;
      annonce.transaction = champs.transaction;
    }
  }

  if ("adresse" in champs) {
    const fr = propre(champs.adresse, 200);
    const en = propre(champs.en?.adresse, 200);
    if (!fr || !en) erreurs.push("L'adresse, en français et en anglais, doit faire 1 à 200 caractères.");
    else { annonce.adresse = fr; annonce.en = annonce.en || {}; annonce.en.adresse = en; }
  }

  if ("quartier" in champs) {
    const q = propre(champs.quartier, 80);
    poser(annonce, "Quartier", q || null, null);
  }

  if ("localite" in champs) {
    if (SITES_A_QUARTIER.includes(annonce.localite_slug)) erreurs.push("À Dubaï et à Marbella, on change le quartier, pas la commune.");
    else erreurs.push(...changerCommune(donnees, annonce, champs.localite, champs.hors_suisse === true));
  }

  if (recompter) resumesAnglais(donnees);
  return erreurs;
}

/** Une commune connue du site, une commune de Suisse à créer, ou une commune hors de Suisse confirmée. */
function changerCommune(donnees, annonce, saisie, horsSuisse) {
  const trouvee = trouverCommune(donnees, saisie);
  let facette = trouvee.facette || null;
  let nouvelle = trouvee.officielle ? facetteCommune(trouvee.officielle) : null;
  if (!facette && !nouvelle && horsSuisse) {
    const nom = propre(saisie, 60);
    const slug = slugCommune(nom);
    if (nom && slug) nouvelle = facetteCommune({ nom, slug: donnees.facettes.some((f) => f.valeur === slug) ? `${slug}-2` : slug });
  }
  facette = facette || nouvelle;
  if (!facette) return [erreurCommune(saisie, trouvee)];
  if (SITES_A_QUARTIER.includes(facette.valeur)) return ["Un bien de Genève ne passe pas à Dubaï ni à Marbella : créez une annonce sur ce site."];
  if (facette.valeur === annonce.localite_slug) return [];
  if (nouvelle) donnees.facettes.push(nouvelle);
  annonce.localite = facette.nom;
  annonce.localite_slug = facette.valeur;
  resumesAnglais(donnees);
  return [];
}
