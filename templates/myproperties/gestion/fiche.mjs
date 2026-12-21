// La fiche d'une annonce, prête à mettre en page — pour le PDF qu'Alix
// compose et envoie sur WhatsApp (Worker fourseasons-alix, alix/src/fiche/pdf.js).
//
// Importé par gestion/actions.mjs, jamais servi. Le site fournit les mots,
// Alix la mise en page : la fiche dit ici ce que la page du bien dit, dans
// la langue demandée, avec les traductions du site lui-même — celles de
// l'annonce (clé « en ») et celles du châssis (config/myproperties-chassis.json),
// comme le fait myproperties-anglais.py pour le miroir anglais.
//
// Un mandat off-market garde sa discrétion : la commune seule, « adresse sur
// demande », et la mention de confidentialité des fiches de Grégory.

// Le site du contact : celui de ce déploiement, qui porte la gestion (site.mjs).
import { SITE } from "../site.mjs";

// Les pictogrammes du site et leur nom (cf. ICONES de myproperties-annonces.py).
export const ICONES = {
  "air-conditioner": "Climatisation", "cable-tv": "Télévision", "chimney": "Cheminée",
  "dish-washer": "Lave-vaisselle", "elevator": "Ascenseur", "fire-extinguisher": "Extincteur",
  "garage": "Garage", "garden": "Jardin", "grill": "Barbecue", "gym": "Salle de sport",
  "heater": "Chauffage", "internet": "Internet", "iron": "Buanderie", "kids-zone": "Espace enfants",
  "kitchen": "Cuisine", "laundry": "Buanderie", "lockpad": "Portail sécurisé", "microwave": "Micro-ondes",
  "pet-friendly": "Animaux acceptés", "pool": "Piscine", "refrigerator": "Réfrigérateur",
  "security-cameras": "Vidéosurveillance", "smoking-area": "Espace fumeurs", "sports-fields": "Terrain de sport",
};

// Les quatre chiffres clés de la fiche, dans l'ordre du modèle, puis de quoi
// compléter quand l'un manque (un terrain n'a ni chambres ni salles de bains).
const CHIFFRES = ["Surface habitable", "Chambres", "Salles de bains", "Pièces", "Surface du terrain", "Parkings"];

const MOTS = {
  fr: { adresseSurDemande: "adresse sur demande", confidentiel: "Document confidentiel, mandat off-market", sur: "Prix sur demande" },
  en: { adresseSurDemande: "address on request", confidentiel: "Confidential document, off-market mandate", sur: "Price on request" },
};

/** Le châssis aplati en une table français → anglais. */
export function tableChassis(chassis) {
  const table = {};
  for (const [cle, rubrique] of Object.entries(chassis || {})) {
    if (!cle.startsWith("_") && rubrique && typeof rubrique === "object") Object.assign(table, rubrique);
  }
  return table;
}

// Les libellés du bâtiment (gestion/bien.mjs, Greg, 21.12.2026), quand le châssis ne les a pas.
const LIBELLES_EN = { "Année de construction": "Year built", "Année de rénovation": "Year renovated", Chauffage: "Heating", "Énergie": "Energy source",
  "Surface utile": "Usable area", "Surface de la terrasse": "Terrace area", Ascenseur: "Lift", "Appartement indépendant": "Self-contained apartment",
  "Dépendance": "Outbuilding" };

/**
 * La fiche d'une annonce dans une langue (« fr » ou « en »). `contact` : le
 * courtier dont la fiche portera les coordonnées, s'il y en a.
 */
export function ficheDe(annonce, { langue = "fr", chassis = {}, communes = {}, contact = null } = {}) {
  const en = langue === "en";
  const t = en ? tableChassis(chassis) : {};
  const tr = (v) => (en ? t[v] ?? LIBELLES_EN[v] ?? v : v);
  const a = en ? annonce.en || {} : annonce;
  const mots = MOTS[en ? "en" : "fr"];
  const commune = en ? communes[annonce.localite] ?? annonce.localite : annonce.localite;

  // Le tableau des détails, comme sur la page : la valeur anglaise de
  // l'annonce si elle en a une, sinon celle du châssis.
  const valeursEn = (annonce.en || {}).details || [];
  const details = (annonce.details || []).map(([l, v], i) => [tr(l), en ? valeursEn[i] || tr(v) : v]);
  const parLibelle = Object.fromEntries((annonce.details || []).map(([l], i) => [l, details[i][1]]));

  const chiffres = [];
  for (const l of CHIFFRES) {
    if (chiffres.length === 4) break;
    if (parLibelle[l] != null && parLibelle[l] !== "") chiffres.push({ libelle: tr(l), valeur: parLibelle[l] });
  }

  const prive = !!annonce.prive;
  return {
    langue: en ? "en" : "fr",
    titre: a.titre || annonce.titre,
    adresse: prive ? `${commune}, ${mots.adresseSurDemande}` : a.adresse || annonce.adresse,
    confidentiel: prive ? mots.confidentiel : null,
    prix: en ? (annonce.en || {}).prix || tr(annonce.prix) : annonce.prix,
    accroche: a.accroche || annonce.accroche,
    description: a.description || annonce.description || [],
    chiffres,
    details,
    equipements: [...new Set((annonce.equipements || []).map((e) => ICONES[e]).filter(Boolean))].map(tr),
    reference: annonce.reference || null,
    // La première photo fait la couverture. Les chemins se lisent sous la
    // gestion, avec la même session (ou la même clé) que cette fiche.
    photos: (annonce.photos || []).map(([f]) => `/gestion/images/${encodeURIComponent(f)}`),
    contact: contact && {
      nom: contact.nom,
      fonction: (en ? (contact.en || {}).fonction : contact.fonction) || contact.fonction || "",
      email: contact.email || "",
      telephone: contact.telephone || "",
      site: SITE.domaine,
    },
  };
}

// ─── La fiche enregistrée ────────────────────────────────────────
//
// Greg ou Alix retouchent la fiche d'une annonce sans toucher au site : la fiche se range dans l'annonce, sous
// `fiche` ({fr?, en?}), à part de `description` (décision de Julien, 16.12.2026). Seuls les textes et l'ordre des
// photos s'y rangent ; adresse, chiffres, prix, mention de confidentialité et contact se relisent toujours de
// l'annonce. Une fiche jamais enregistrée se recompose depuis l'annonce, comme avant. Le champ ne sert qu'à la
// gestion : aucune page des sites ne le lit (scripts/myproperties-*.py prennent leurs champs un à un).
//
// L'éditeur de Greg (étape 5, 17.12.2026) y ajoute trois marques, posées par gestion/actions.mjs : `langueTexte`
// ("fr" | "en"), la langue d'une fiche née par « Nouvelle fiche » ; `alix: true`, la fiche née d'une écriture d'Alix,
// jamais effacé par Greg ; `supprimee`, la fiche d'avant sa suppression (null si elle n'en avait pas), que « remettre »
// rétablit telle quelle. Une fiche supprimée ne porte plus fr ni en.

export const CHAMPS_FICHE = ["titre", "accroche", "description", "details", "equipements", "photos"];
// Les blocs d'un seul mot de la description d'une fiche (étape 3 du plan de la fiche PDF, validée par Julien le
// 16.12.2026) : ["saut"], un saut de page à cet endroit ; ["details"] et ["equipements"], l'endroit du tableau des
// détails et des équipements, une fois chacun (absents : après le texte, dans cet ordre). Le compositeur du socle les
// dessine (fiche/src/typst) ; la page des biens ne lit jamais la fiche.
export const MARQUES = ["saut", "details", "equipements"];
// Les plafonds du compositeur de la fiche (socle MEGGA) : au-delà, il refuse de la composer. CARACTERES_FICHE et
// MOT_FICHE comme CARACTERES_MAX et MOT_MAX de fiche/src/typst/commun.mjs (tropDeTexte), comptés sur la fiche telle
// qu'elle se lit, adresse, mention de confidentialité, chiffres et prix compris ; le contact n'y entre pas, il vient du
// courtier qui la demande. ELEMENTS_FICHE comme FLUX_MAX de fiche/src/typst/pdf.mjs.
export const CARACTERES_FICHE = 40000;
export const MOT_FICHE = 200;
export const ELEMENTS_FICHE = 400;

/** La fiche telle qu'elle se lit : celle de l'annonce (`base`, ficheDe), et par-dessus les champs rangés s'il y en a.
 *  Un champ absent de la fiche rangée suit l'annonce (règle 1 de l'étape 5, 17.12.2026 : le PUT ne range pas un champ
 *  égal à ce que l'annonce donne ; les fiches rangées avant portent les six). Les photos rangées encore dans l'annonce
 *  gardent leur ordre ; suivent celles ajoutées à l'annonce depuis l'enregistrement, dans l'ordre de l'annonce.
 *  `photosAnnonce`, rangé par le serveur à côté des photos, dit lesquelles l'annonce avait alors : une photo retirée de
 *  la fiche ne revient pas. Il ne sort jamais de la gestion. */
export function ficheLue(base, rangee) {
  if (!rangee) return base;
  const lue = { ...base };
  for (const c of ["titre", "accroche", "description", "details", "equipements"]) if (c in rangee) lue[c] = rangee[c];
  if (Array.isArray(rangee.photos)) {
    const actuelles = base.photos;
    const connues = rangee.photosAnnonce || [];
    const gardees = rangee.photos.filter((p) => actuelles.includes(p));
    lue.photos = [...gardees, ...actuelles.filter((p) => !gardees.includes(p) && !connues.includes(p))];
  }
  return lue;
}

/** Les puces consécutives en une seule liste (règle 3 de l'étape 5) : deux ["liste", …] qui se suivent n'en font qu'une ;
 *  un paragraphe, un intertitre, un saut ou la place d'un tableau coupe la liste. Le reste ne bouge pas. */
export function listesJointes(description) {
  const sortie = [];
  for (const b of description || []) {
    const avant = sortie.at(-1);
    if (Array.isArray(b) && b[0] === "liste" && Array.isArray(avant) && avant[0] === "liste") sortie[sortie.length - 1] = ["liste", [...avant[1], ...b[1]]];
    else sortie.push(Array.isArray(b) && b[0] === "liste" ? ["liste", [...b[1]]] : b);
  }
  return sortie;
}

/** La fiche à ranger (règle 1 de l'étape 5) : seuls les champs que l'éditeur a changés par rapport à l'annonce (`base`,
 *  ficheDe dans la même langue). Un champ égal à l'annonce n'est pas rangé : il la suit. Les photos rangées emportent
 *  `photosAnnonce`, les photos de l'annonce à cet instant. Une fiche toute égale à l'annonce se range vide : {}. */
export function ficheARanger(fiche, base) {
  const meme = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const rangee = {};
  if (fiche.titre !== base.titre) rangee.titre = fiche.titre;
  if (fiche.accroche !== base.accroche) rangee.accroche = fiche.accroche;
  const description = listesJointes(fiche.description);
  if (!meme(description, listesJointes(base.description))) rangee.description = description;
  if (!meme(fiche.details, base.details)) rangee.details = fiche.details;
  if (!meme(fiche.equipements, base.equipements)) rangee.equipements = fiche.equipements;
  if (!meme(fiche.photos, base.photos)) Object.assign(rangee, { photos: fiche.photos, photosAnnonce: base.photos });
  return rangee;
}

const texte = (v) => typeof v === "string";
const plein = (v) => texte(v) && v.trim() !== "";
const longueur = (v) => [...v].length;

/** Le refus d'une fiche à ranger, ou null. `photos` : les chemins de photo de l'annonce, tels que ficheDe les rend. */
export function erreurFiche(f, photos) {
  if (!f || typeof f !== "object" || Array.isArray(f)) return "La fiche est illisible.";
  const cles = Object.keys(f);
  if (cles.length !== CHAMPS_FICHE.length || !CHAMPS_FICHE.every((c) => cles.includes(c))) {
    return `La fiche porte exactement ${CHAMPS_FICHE.join(", ")}.`;
  }
  if (!plein(f.titre)) return "Le titre de la fiche est vide.";
  if (!texte(f.accroche)) return "L'accroche de la fiche doit être un texte.";
  if (!Array.isArray(f.description)) return "La description de la fiche est illisible.";
  for (const b of f.description) {
    const bon = plein(b) || (Array.isArray(b) && b.length === 2 && b[0] === "titre" && plein(b[1]))
      || (Array.isArray(b) && b.length === 2 && b[0] === "liste" && Array.isArray(b[1]) && b[1].length && b[1].every(plein))
      || (Array.isArray(b) && b.length === 1 && MARQUES.includes(b[0]));
    if (!bon) return "Un bloc de la description est illisible : un paragraphe, un intertitre, une liste, un saut de page, ou la place des détails ou des équipements.";
  }
  for (const m of ["details", "equipements"]) {
    if (f.description.filter((b) => Array.isArray(b) && b[0] === m).length > 1) {
      return `La place ${m === "details" ? "des détails" : "des équipements"} apparaît deux fois dans la description.`;
    }
  }

  if (!Array.isArray(f.details)) return "Les détails de la fiche sont illisibles.";
  for (const d of f.details) {
    if (!Array.isArray(d) || d.length !== 2 || !plein(d[0]) || !texte(d[1])) return "Une ligne des détails est illisible : un libellé et une valeur.";
  }

  if (!Array.isArray(f.equipements) || !f.equipements.every(plein)) return "Les équipements de la fiche sont illisibles.";

  if (!Array.isArray(f.photos) || !f.photos.every(texte)) return "Les photos de la fiche sont illisibles.";
  if (new Set(f.photos).size !== f.photos.length) return "Une photo apparaît deux fois.";
  if (f.photos.some((p) => !photos.includes(p))) return "Une photo de la fiche n'est pas dans l'annonce.";
  return null;
}

// ─── Les plafonds du compositeur ─────────────────────────────────
// Repris de fiche/src/typst/commun.mjs et pdf.mjs (socle MEGGA), sans le contact : nettoyer, texteCourant, les textes
// de textesAttendus et les éléments du flux de composerFicheTypst. À garder en phase avec eux.

const MOTS_COMPOSITEUR = { fr: { equipements: "Équipements et prestations" }, en: { equipements: "Amenities" } };
const ARABE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFC]/;
const INVISIBLES = /[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
const nettoyer = (t) => {
  const s = String(t ?? "").replace(INVISIBLES, "");
  return (ARABE.test(s) ? s : s.replace(/[\u200c\u200d]/g, "")).replace(/[\u00a0\u2009\u202f \t\r\n\u2028\u2029]+/g, " ").trim();
};

/** L'accroche ouvre le texte, sauf si la description commence déjà par elle (texteCourant). */
function texteCourant(fiche) {
  const blocs = Array.isArray(fiche.description) ? fiche.description : [];
  const accroche = nettoyer(fiche.accroche);
  const premier = typeof blocs[0] === "string" ? blocs[0] : "";
  return { accroche: accroche && !premier.startsWith(accroche.replace(/[.…]+$/, "")) ? accroche : "", blocs };
}

/** Les textes que le compositeur imprime, sans le contact (textesAttendus, marque: false). */
function textesImprimes(fiche) {
  const capitales = (t) => nettoyer(t).toLocaleUpperCase(fiche.langue === "en" ? "en" : "fr");
  const a = [capitales(fiche.adresse), capitales(fiche.confidentiel), fiche.titre];
  for (const c of fiche.chiffres || []) a.push(`${capitales(c.libelle)} ${nettoyer(c.valeur)}`);
  a.push(fiche.prix);
  const { accroche, blocs } = texteCourant(fiche);
  if (accroche) a.push(accroche);
  for (const b of blocs) {
    if (typeof b === "string") a.push(b);
    else if (b[0] === "titre") a.push(b[1]);
    else if (b[0] === "liste") a.push(...b[1]);
  }
  for (const [l, v] of fiche.details || []) a.push(`${nettoyer(l)} ${nettoyer(v)}`);
  const mots = MOTS_COMPOSITEUR[fiche.langue === "en" ? "en" : "fr"];
  if ((fiche.equipements || []).map(nettoyer).some(Boolean)) a.push(capitales(mots.equipements), ...fiche.equipements);
  return a.map(nettoyer).filter(Boolean);
}

/** Les éléments du flux, comme composerFicheTypst les compte : l'accroche, chaque paragraphe, intertitre, puce, saut
 *  de page et ligne de détails, le titre des équipements et une rangée par trois équipements, et le contact (compté toujours :
 *  la version à la marque le porte). */
function elementsDuFlux(fiche) {
  const { accroche, blocs } = texteCourant(fiche);
  let n = accroche ? 1 : 0;
  for (const x of blocs) {
    if (typeof x === "string") n += nettoyer(x) ? 1 : 0;
    else if (x[0] === "titre") n += nettoyer(x[1]) ? 1 : 0;
    else if (x[0] === "liste") n += x[1].filter((t) => nettoyer(t)).length;
    else if (x[0] === "saut") n += 1;
  }
  n += (fiche.details || []).length;
  const equipements = (fiche.equipements || []).filter((t) => nettoyer(t)).length;
  if (equipements) n += 1 + Math.ceil(equipements / 3);
  return n + 1;
}

/** Le refus d'une fiche lue (ficheLue sur ficheDe) que le compositeur ne composerait pas, ou null. */
export function tropPourLaFiche(fiche) {
  const textes = textesImprimes(fiche);
  if (textes.reduce((n, t) => n + longueur(t), 0) > CARACTERES_FICHE) return `La fiche a trop de texte : ${CARACTERES_FICHE} caractères au plus.`;
  if (textes.some((t) => t.split(" ").some((m) => longueur(m) > MOT_FICHE))) return `Un mot de la fiche dépasse ${MOT_FICHE} caractères sans espace.`;
  if (elementsDuFlux(fiche) > ELEMENTS_FICHE) return `La fiche a trop de paragraphes, puces, détails et équipements : ${ELEMENTS_FICHE} au plus.`;
  return null;
}
