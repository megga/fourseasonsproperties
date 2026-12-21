// Créer et supprimer une annonce ; lui ajouter des photos et des documents.
//
// Importé par gestion/serveur.mjs, jamais servi. Ces fonctions travaillent sur
// la donnée déjà lue (config/myproperties-objets.json) : elles la modifient
// en place et disent ce qui ne va pas, sans rien écrire elles-mêmes.
//
// LES FICHIERS. Photos et PDF ne vont pas dans le dépôt : ils vont dans le
// bucket R2 « fourseasonsproperties-photos » (liaison PHOTOS), comme les
// photos de Marbella et de Dubaï. Une photo y est rangée sous son nom
// (« <slug>-07-k3x9.jpg ») et servie sous /images/<nom> ; un PDF est rangé
// sous « documents/<nom> » et servi sous /documents/<nom>, derrière les mêmes
// portes que la fiche. config/myproperties-photos-r2.txt les liste, et c'est
// cette liste que myproperties-verifie.py tient pour présente.
//
// LES COMPTES DES FACETTES. Chaque page de facette dit combien de biens elle
// présente : en français, la phrase se recalcule à la génération ; en anglais,
// elle est écrite dans la facette (en.resume). Ajouter, supprimer ou publier
// un bien (sa première photo le publie) change ces comptes : resumesAnglais()
// réécrit les phrases anglaises, sans quoi le contrôle des traductions
// arrêterait le déploiement.

import { appliquer, formaterPrix } from "./serveur.mjs";
import { normaliserReference, nouvelleReference, referencesPrises } from "./references.mjs";
import { erreurCommune, facetteCommune, slugCommune, trouverCommune } from "./communes.mjs";
import { CLIENT } from "../site.mjs";

// Les types de bien que le site sait déjà traduire, et la facette où ils vont.
export const CATEGORIES = {
  "Villa": "villas", "Maison": "villas", "Chalet": "villas", "Maison individuelle": "villas", "Maison de ville": "villas",
  "Château": "villas", "Propriété de campagne": "villas",
  "Appartement": "appartements", "Appartement terrasse": "appartements", "Duplex": "appartements", "Studio": "appartements",
  "Attique": "attiques", "Duplex en attique": "attiques",
  "Immeuble": "immeubles", "Terrain": "terrains", "Bureau": "bureaux",
};

// Les pictogrammes d'équipement du gabarit (cf. ICONES de myproperties-annonces.py).
export const EQUIPEMENTS = [
  "air-conditioner", "cable-tv", "chimney", "dish-washer", "elevator", "fire-extinguisher", "garage", "garden",
  "grill", "gym", "heater", "internet", "iron", "kids-zone", "kitchen", "laundry", "lockpad", "microwave",
  "pet-friendly", "pool", "refrigerator", "security-cameras", "smoking-area", "sports-fields",
];

const PERIODES = ["mois", "semaine", "jour", "an"];
export const MAX_PHOTOS = 80;
export const MAX_DOCUMENTS = 20;
export const TYPES_PHOTO = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const POIDS_PHOTO = 15 * 1024 * 1024;
export const POIDS_DOCUMENT = 30 * 1024 * 1024;

const propre = (v, max) => {
  const t = String(v == null ? "" : v).replace(/\s+/g, " ").trim();
  return t && t.length <= max ? t : null;
};

/** Les slugs qu'aucun bien ne prend : /api/gestion/annonces/<slug> les lirait comme les routes du fichier des annonces
 *  et de l'import (gestion/serveur.mjs). Une création qui y tomberait prend le suivant, « fichier-2 ». */
export const SLUGS_RESERVES = ["fichier", "importer"];

/** Un slug d'URL : minuscules, sans accent, des tirets. */
export function slugifier(texte, max = 70) {
  return String(texte || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[œ]/g, "oe").replace(/[æ]/g, "ae")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, max).replace(/-+$/, "");
}

const entier = (v) => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/[’',\s]/g, ""));
  return Number.isInteger(n) && n >= 0 && n < 1e7 ? n : NaN;
};
const milliers = (n, sep) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, sep);

// L'étage, écrit comme Greg l'écrit : « 4 », « 4 et 5 », « 4ᵉ et 5ᵉ », « Rez-de-chaussée » (Greg, 14.12.2026 :
// un duplex au 4ᵉ et au 5ᵉ). Du texte, pas un nombre : rien ne refuse « 4 et 5 ». Deux étages font la ligne « Étages ».
export const etageDe = (v) => propre(v, 60);
export const libelleEtage = (t) => (/\d\D+\d|(^|\s)et(\s|$)/i.test(t) ? "Étages" : "Étage");
/** L'étage en anglais : « 4ᵉ et 5ᵉ » → « 4th and 5th », « Rez-de-chaussée » → « Ground floor ». */
export function etageAnglais(t) {
  const rang = (n) => n + (/1[123]$/.test(n) ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n.slice(-1)] || "th");
  const en = t
    .replace(/rez[- ]de[- ]chauss[ée]e\s+sup[ée]rieur/gi, "upper ground floor")
    .replace(/rez[- ]de[- ]chauss[ée]e\s+inf[ée]rieur/gi, "lower ground floor")
    .replace(/rez[- ]de[- ]chauss[ée]e/gi, "ground floor")
    .replace(/sous[- ]sol/gi, "basement")
    .replace(/(\d+)\s*(?:ᵉʳ|ʳᵉ|ᵉ|ème|eme|ère|ere|er|re|e|è)(?![a-zà-ÿ])/gi, (_, n) => rang(n))
    .replace(/(^|\s)étage(s?)(?=\s|$|[,.])/gi, "$1floor$2")
    .replace(/(^|\s)et(?=\s|$)/gi, "$1and");
  return /^[A-ZÀ-Ý]/.test(t) ? en.charAt(0).toUpperCase() + en.slice(1) : en;
}

// ─── Créer ───────────────────────────────────────────────────────

/**
 * Ajoute une annonce à la donnée. `champs` :
 *   titre, accroche, description, adresse          en français
 *   en: {titre, accroche, description, adresse}    en anglais, découpage libre
 *   localite      slug d'une commune du site (« cologny », « marbella »…)
 *   categorie     un type de CATEGORIES (« Villa », « Appartement »…)
 *   transaction   « vente » ou « location »
 *   prix          {montant, devise[, periode]} ou {surDemande: true}
 *   surface, terrain, pieces, chambres, sdb, parkings   entiers, facultatifs
 *   etage         texte, facultatif : « 4 », « 4ᵉ et 5ᵉ »
 *   equipements   pictogrammes d'EQUIPEMENTS, facultatif
 *   quartier      facultatif : le quartier ou la résidence ; les sites de
 *                 Marbella et de Dubaï le montrent à la place de l'adresse
 *   reference     facultatif ; sans elle, le bien en reçoit une, opaque
 *                 (gestion/references.mjs), qui n'apparaît pas sur sa page
 *   courtier      slug du courtier, pour un compte admin seulement
 * Rend {annonce} ou {erreurs}.
 */
export function creerAnnonce(donnees, champs, session) {
  const erreurs = [];
  const en = champs.en || {};

  // Une commune du site, ou une commune de Suisse (liste officielle) que cette
  // première annonce crée sur le site ; hors de Suisse, seulement confirmée (communes.mjs).
  const trouvee = trouverCommune(donnees, champs.localite);
  let facette = trouvee.facette || null;
  let nouvelle = trouvee.officielle ? facetteCommune(trouvee.officielle) : null;
  if (!facette && !nouvelle && champs.hors_suisse === true) {
    const nom = propre(champs.localite, 60);
    const slug = slugCommune(nom);
    if (nom && slug) nouvelle = facetteCommune({ nom, slug: donnees.facettes.some((f) => f.valeur === slug) ? `${slug}-2` : slug });
  }
  facette = facette || nouvelle;
  if (!facette) erreurs.push(erreurCommune(champs.localite, trouvee));
  const categorieSlug = CATEGORIES[champs.categorie];
  if (!categorieSlug) erreurs.push(`Type de bien inconnu : choisissez parmi ${Object.keys(CATEGORIES).join(", ")}.`);
  const transaction = champs.transaction;
  if (!["vente", "location"].includes(transaction)) erreurs.push("La transaction doit être « vente » ou « location ».");

  const adresse = propre(champs.adresse, 200);
  const adresseEn = propre(en.adresse, 200);
  if (!adresse || !adresseEn) erreurs.push("L'adresse, en français et en anglais, doit faire 1 à 200 caractères.");

  // Un compte admin sans fiche de courtier (Julien) : le courtier demandé, sinon celui de la commune (par son slug, pas par
  // le nom saisi : « Cologny » ne valait pas « cologny », 18.12.2026), sinon le seul courtier du site, sinon le sien.
  let courtier = session.courtier;
  if (session.role === "admin") {
    const seul = donnees.courtiers.length === 1 ? donnees.courtiers[0].slug : null;
    courtier = champs.courtier
      || (facette && (donnees.courtiers.find((c) => (c.communes || []).includes(facette.valeur)) || {}).slug)
      || (donnees.courtiers.some((c) => c.slug === session.courtier) ? session.courtier : seul)
      || session.courtier;
  }
  if (!donnees.courtiers.some((c) => c.slug === courtier)) erreurs.push("Courtier inconnu.");

  const nombres = {};
  for (const k of ["surface", "terrain", "pieces", "chambres", "sdb", "parkings"]) {
    nombres[k] = entier(champs[k]);
    if (Number.isNaN(nombres[k])) erreurs.push(`« ${k} » doit être un nombre entier.`);
  }
  const etage = champs.etage == null || champs.etage === "" ? null : etageDe(champs.etage);
  if (champs.etage && !etage) erreurs.push("L'étage fait 60 caractères au plus.");
  const equipements = Array.isArray(champs.equipements) ? [...new Set(champs.equipements)] : [];
  if (equipements.some((e) => !EQUIPEMENTS.includes(e))) erreurs.push(`Équipement inconnu : choisissez parmi ${EQUIPEMENTS.join(", ")}.`);
  const quartier = propre(champs.quartier, 80);
  const reference = champs.reference ? propre(champs.reference, 40) : null;
  if (champs.reference && !reference) erreurs.push("La référence fait 40 caractères au plus.");
  // Une référence désigne un seul bien : les partenaires de Greg n'en ont pas d'autre.
  const prises = referencesPrises(donnees);
  if (reference && prises.has(normaliserReference(reference))) erreurs.push("Cette référence est déjà celle d'un autre bien.");
  if (erreurs.length) return { erreurs };

  const base = slugifier(`${facette.valeur} ${champs.titre}`) || facette.valeur;
  let slug = base;
  const pris = (x) => SLUGS_RESERVES.includes(x) || donnees.annonces.some((a) => a.slug === x) || (donnees.masquees || []).some((a) => a.slug === x);
  for (let i = 2; pris(slug); i++) slug = `${base}-${i}`;

  const m2 = (n, sep) => (n == null ? null : `${milliers(n, sep)} m²`);
  const lignes = [
    ["Type", champs.categorie, null],
    quartier && ["Quartier", quartier, quartier],
    reference && ["Référence", reference, reference],
    nombres.pieces != null && ["Pièces", String(nombres.pieces), String(nombres.pieces)],
    nombres.chambres != null && ["Chambres", String(nombres.chambres), String(nombres.chambres)],
    nombres.sdb != null && ["Salles de bains", String(nombres.sdb), String(nombres.sdb)],
    nombres.surface != null && ["Surface habitable", m2(nombres.surface, "’"), m2(nombres.surface, ",")],
    nombres.terrain != null && ["Surface du terrain", m2(nombres.terrain, "’"), m2(nombres.terrain, ",")],
    etage && [libelleEtage(etage), etage, etageAnglais(etage)],
    nombres.parkings != null && ["Parkings", String(nombres.parkings), String(nombres.parkings)],
  ].filter(Boolean);
  const cle = (n, f = String) => (n == null ? "—" : f(n));

  const annonce = {
    slug,
    titre: "",
    localite: facette.nom,
    adresse,
    categorie: champs.categorie,
    prix: transaction === "location" ? `/${PERIODES.includes(champs.prix?.periode) ? champs.prix.periode : "mois"}` : "",
    reference: reference || nouvelleReference(prises),
    accroche: "",
    description: [],
    cles: [cle(nombres.surface, (n) => m2(n, "’")), cle(nombres.chambres), cle(nombres.sdb), cle(nombres.parkings)],
    details: lignes.map(([l, v]) => [l, v]),
    equipements,
    carte: "",
    photos: [],
    documents: [],
    localite_slug: facette.valeur,
    categorie_slug: categorieSlug,
    transaction,
    courtier,
    // Le jour et l'heure de l'ajout : la gestion montre les derniers biens enregistrés en premier (Greg, 22.11.2026).
    ajoutee: new Date().toISOString(),
    en: {
      titre: "",
      adresse: adresseEn,
      accroche: "",
      cles: [cle(nombres.surface, (n) => m2(n, ",")), cle(nombres.chambres), cle(nombres.sdb), cle(nombres.parkings)],
      description: [],
      details: lignes.map(([, , v]) => v),
      photos: [],
      documents: [],
    },
  };

  // Titre, accroche, description et prix passent par la même validation que
  // la modification d'une annonce existante. La période d'un loyer est posée
  // provisoirement dans le prix, où appliquer() la relit.
  const textes = {
    titre: champs.titre, accroche: champs.accroche, description: champs.description,
    en: { titre: en.titre, accroche: en.accroche, description: en.description },
    prix: champs.prix,
  };
  for (const k of ["titre", "accroche", "description"]) {
    if (textes[k] == null) erreurs.push(`Il manque « ${k} » en français.`);
    if (textes.en[k] == null) erreurs.push(`Il manque « ${k} » en anglais.`);
  }
  if (!champs.prix) erreurs.push("Il manque le prix (un montant et sa devise, ou « sur demande »).");
  if (erreurs.length) return { erreurs };
  erreurs.push(...appliquer(annonce, textes));
  if (erreurs.length) return { erreurs };

  if (nouvelle) donnees.facettes.push(nouvelle);
  donnees.annonces.push(annonce);
  resumesAnglais(donnees);
  return { annonce, ...(nouvelle ? { communeCreee: nouvelle.nom } : {}) };
}

// ─── Supprimer ───────────────────────────────────────────────────

// ─── Masquer ─────────────────────────────────────────────────────
//
// Une annonce masquée quitte « annonces » pour « masquees », que la chaîne du
// site ne lit pas : plus de fiche, plus de carte, plus de compte dans les
// facettes. Elle reste dans la gestion, avec ses photos et ses documents, et
// revient telle quelle quand on l'affiche de nouveau.

/** L'annonce, affichée ou masquée, avec sa liste. */
export function trouverAnnonce(donnees, slug) {
  const affichee = donnees.annonces.find((a) => a.slug === slug);
  if (affichee) return { annonce: affichee, masquee: false };
  const masquee = (donnees.masquees || []).find((a) => a.slug === slug);
  return masquee ? { annonce: masquee, masquee: true } : { annonce: null, masquee: false };
}

/** Masque ou affiche l'annonce. Rend false si elle était déjà dans cet état.
 *  Afficher une annonce archivée la sort aussi des archives. */
export function masquerAnnonce(donnees, annonce, masquer) {
  const dedans = (liste) => (liste || []).includes(annonce);
  if (masquer ? dedans(donnees.masquees) : dedans(donnees.annonces)) return false;
  if (!masquer) delete annonce.archivee;
  if (masquer) {
    donnees.annonces = donnees.annonces.filter((a) => a !== annonce);
    donnees.masquees = [...(donnees.masquees || []), annonce];
  } else {
    donnees.masquees = donnees.masquees.filter((a) => a !== annonce);
    donnees.annonces = [...donnees.annonces, annonce];
  }
  if (!donnees.masquees.length) delete donnees.masquees;
  resumesAnglais(donnees);
  return true;
}

// ─── Archiver ────────────────────────────────────────────────────
//
// Un bien vendu ou retiré de la vente (Greg, 22.11.2026) : il sort des sites
// comme une annonce masquée (il va dans « masquees », marqué « archivee »),
// mais le cadenas ne le remontre jamais, et la gestion le range à part.

/** Archive l'annonce, ou la sort des archives (elle reste alors masquée). Rend false si rien ne change. */
export function archiverAnnonce(donnees, annonce, archiver) {
  if (!!annonce.archivee === archiver) return false;
  if (archiver) {
    masquerAnnonce(donnees, annonce, true);
    annonce.archivee = true;
  } else delete annonce.archivee;
  return true;
}

/** Les fichiers d'une annonce sous leur nom dans R2 : photos, vignette, PDF, vidéos déposées (pas les liens). */
const fichiersDe = (annonce) => [
  ...(annonce.photos || []).map(([f]) => f),
  annonce.carte,
  ...(annonce.documents || []).map(([f]) => `documents/${f}`),
  ...(annonce.videos || []).filter(([f]) => !/^https:/.test(f)).map(([f]) => `videos/${f}`),
].filter(Boolean);

/** Retire l'annonce de la donnée, affichée ou masquée. Rend ses fichiers qu'aucune autre annonce n'emploie : une même
 *  vidéo sert parfois à plusieurs villas de Marbella, elle reste. */
export function supprimerAnnonce(donnees, annonce) {
  donnees.annonces = donnees.annonces.filter((a) => a !== annonce);
  if (donnees.masquees) {
    donnees.masquees = donnees.masquees.filter((a) => a !== annonce);
    if (!donnees.masquees.length) delete donnees.masquees;
  }
  resumesAnglais(donnees);
  const employes = new Set([...donnees.annonces, ...(donnees.masquees || [])].flatMap(fichiersDe));
  return [...new Set(fichiersDe(annonce))].filter((f) => !employes.has(f));
}

// ─── Photos et documents ─────────────────────────────────────────

/** Le type d'une image d'après ses premiers octets, quel que soit l'en-tête annoncé. */
export function typePhoto(octets) {
  if (octets[0] === 0xff && octets[1] === 0xd8 && octets[2] === 0xff) return "image/jpeg";
  if (octets[0] === 0x89 && octets[1] === 0x50 && octets[2] === 0x4e && octets[3] === 0x47) return "image/png";
  if (String.fromCharCode(...octets.slice(0, 4)) === "RIFF" && String.fromCharCode(...octets.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

export const estPdf = (octets) => String.fromCharCode(...octets.slice(0, 5)) === "%PDF-";

// ─── Les documents de tout type (Greg, 10.12.2026) ───────────────
//
// Le panneau Documents d'un bien prend aussi des photos, des vidéos et des fichiers Office (gestion/pieces.mjs). Le
// type se reconnaît aux premiers octets, jamais à l'en-tête annoncé ; l'extension du nom d'origine départage seulement
// les fichiers Office, dont les octets ne disent que « zip » ou « OLE ». Tout le reste est refusé : HTML, SVG, JS,
// exécutables, zip quelconque.

/** Les types acceptés : extension du fichier rangé, et libellé (« genre ») pour l'écran. */
export const TYPES_DOCUMENT = {
  "application/pdf": { ext: "pdf", genre: "PDF" },
  "image/jpeg": { ext: "jpg", genre: "Photo" },
  "image/png": { ext: "png", genre: "Photo" },
  "image/webp": { ext: "webp", genre: "Photo" },
  "image/heic": { ext: "heic", genre: "Photo" },
  "image/heif": { ext: "heif", genre: "Photo" },
  "video/mp4": { ext: "mp4", genre: "Vidéo" },
  "video/quicktime": { ext: "mov", genre: "Vidéo" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { ext: "docx", genre: "Word" },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { ext: "xlsx", genre: "Excel" },
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": { ext: "pptx", genre: "PowerPoint" },
  "application/msword": { ext: "doc", genre: "Word" },
  "application/vnd.ms-excel": { ext: "xls", genre: "Excel" },
  "application/vnd.ms-powerpoint": { ext: "ppt", genre: "PowerPoint" },
};
// Tout va sur le site (annonce.documents), sauf une vidéo, qui passe par le panneau Vidéos (Julien, 10.12.2026).
export const surLeSite = (type) => !!TYPES_DOCUMENT[type] && TYPES_DOCUMENT[type].genre !== "Vidéo";

/** Le type MIME d'un document rangé, d'après son extension (le nom suit toujours le type reconnu à l'envoi). */
export function typeDuFichier(fichier) {
  const ext = (/\.([a-z0-9]{1,5})$/i.exec(String(fichier || ""))?.[1] || "").toLowerCase();
  if (ext === "jpeg") return "image/jpeg";
  return Object.keys(TYPES_DOCUMENT).find((t) => TYPES_DOCUMENT[t].ext === ext) || null;
}

/** Le libellé d'un document pour l'écran (« PDF », « Photo », « Word »…), d'après son extension. */
export const genreDuFichier = (fichier) => TYPES_DOCUMENT[typeDuFichier(fichier)]?.genre || "Document";

/** Ce qu'un navigateur affiche lui-même : un PDF, une photo JPEG, PNG ou WebP, une vidéo. Le reste se télécharge. */
export const sAffiche = (type) => /^(application\/pdf|image\/(jpeg|png|webp)|video\/)/.test(type || "");
const OFFICE_ZIP = { docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };
const OFFICE_OLE = { doc: "application/msword", xls: "application/vnd.ms-excel", ppt: "application/vnd.ms-powerpoint" };
const MARQUES_HEIF = { heic: "image/heic", heix: "image/heic", mif1: "image/heif", msf1: "image/heif" };
const MARQUE_VIDEO = /^(isom|iso[2-9]|mp4[12v]|avc1|M4V[ HP]?|qt  )$/;

const ascii = (octets, debut, fin) => String.fromCharCode(...octets.slice(debut, fin));
const commence = (octets, debut) => debut.every((o, i) => octets[i] === o);

/** Le type MIME d'un document d'après ses premiers octets (et l'extension du nom d'origine pour Office), ou null. */
export function typeDocument(octets, nomOrigine) {
  if (estPdf(octets)) return "application/pdf";
  const photo = typePhoto(octets);
  if (photo) return photo;
  if (ascii(octets, 4, 8) === "ftyp") {
    const marque = ascii(octets, 8, 12);
    if (MARQUES_HEIF[marque]) return MARQUES_HEIF[marque];
    if (MARQUE_VIDEO.test(marque)) return marque === "qt  " ? "video/quicktime" : "video/mp4";
    return null;
  }
  const ext = (/\.([a-z0-9]{1,5})$/i.exec(String(nomOrigine || "").trim())?.[1] || "").toLowerCase();
  if (commence(octets, [0x50, 0x4b, 0x03, 0x04])) return OFFICE_ZIP[ext] || null;
  if (commence(octets, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return OFFICE_OLE[ext] || null;
  return null;
}

/** Le titre tiré d'un nom de fichier : sans dossier ni extension, « _ » et « - » en espaces, majuscule initiale. */
export function titreDuNom(nomOrigine) {
  const nom = String(nomOrigine || "").split(/[\\/]/).pop().replace(/\.[a-z0-9]{1,5}$/i, "");
  const t = nom.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120).trim();
  return t ? t[0].toUpperCase() + t.slice(1) : "Document";
}

const hasard = () => Math.random().toString(36).slice(2, 6).padEnd(4, "0");

/** Le nom de fichier d'une nouvelle photo : jamais celui d'un fichier existant. */
export function nomPhoto(annonce, type, decalage = 0) {
  const n = String((annonce.photos || []).length + 1 + decalage).padStart(2, "0");
  return `${annonce.slug}-${n}-${hasard()}.${TYPES_PHOTO[type]}`;
}

/** Le nom de fichier d'un document, d'après le nom donné par le courtier : son extension suit le type reconnu. Il
 *  commence par le slug du bien : le worker des sites rattache ainsi le document à son bien (_worker.js, biensDuFichier). */
export function nomDocument(annonce, nomOrigine, ext = "pdf") {
  const base = slugifier(String(nomOrigine || "").replace(/\.[a-z0-9]{1,5}$/i, ""), 40) || "document";
  return `${annonce.slug}-${base}-${hasard()}.${ext}`;
}

/** Inscrit une photo dans l'annonce. La première devient aussi sa carte. */
export function ajouterPhoto(annonce, fichier, legende, legendeEn) {
  const n = (annonce.photos || []).length + 1;
  const fr = propre(legende, 200) || `${annonce.titre}, photo ${n}`;
  const anglais = propre(legendeEn, 200) || `${(annonce.en || {}).titre || annonce.titre}, photo ${n}`;
  annonce.photos = [...(annonce.photos || []), [fichier, fr]];
  annonce.en = annonce.en || {};
  annonce.en.photos = [...(annonce.en.photos || []), anglais];
  if (!annonce.carte) annonce.carte = fichier;
}

/** Inscrit un document dans l'annonce. */
export function ajouterDocument(annonce, fichier, titre, titreEn) {
  const fr = propre(titre, 120) || "Documentation";
  const anglais = propre(titreEn, 120) || fr;
  annonce.documents = [...(annonce.documents || []), [fichier, fr]];
  annonce.en = annonce.en || {};
  annonce.en.documents = [...(annonce.en.documents || []), anglais];
}

/** La liste des fichiers R2, augmentée ou diminuée, dans son ordre. */
export function listeR2(texte, ajouts = [], retraits = []) {
  const retire = new Set(retraits);
  const lignes = texte.replace(/\n+$/, "").split("\n").filter((l) => !retire.has(l.trim()));
  return [...lignes, ...ajouts].join("\n") + "\n";
}

// ─── Les phrases anglaises des facettes ──────────────────────────

const NOMBRES_EN = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen"];

/** La phrase anglaise d'une facette, jumelle de resume() dans myproperties-listings.py. */
export function resumeAnglais(facette, n) {
  const compte = n < NOMBRES_EN.length ? NOMBRES_EN[n] : String(n);
  const bien = n === 1 ? "property" : "properties";
  const nom = (facette.en || {}).nom || facette.nom;
  let quoi;
  if (facette.champ === "categorie_slug") {
    const categorie = nom.toLowerCase();
    quoi = `${compte} ${n === 1 ? categorie.replace(/s$/, "") : categorie}`;
  } else if (facette.champ === "transaction") {
    quoi = `${compte} ${bien} ${nom.toLowerCase()}`;
  } else {
    quoi = `${compte} ${bien} in ${nom}`;
  }
  return CLIENT.resume_facette_en.replace("{quoi}", () => quoi);
}

/** Réécrit la phrase anglaise de chaque facette d'après les biens publiés. */
export function resumesAnglais(donnees) {
  const publiques = donnees.annonces.filter((a) => !a.prive && (a.photos || []).length);
  for (const f of donnees.facettes) {
    if (!f.en || !f.en.resume) continue;
    f.en.resume = resumeAnglais(f, publiques.filter((a) => a[f.champ] === f.valeur).length);
  }
}

/** Ce qu'Alix et le formulaire de création ont besoin de connaître. */
export function choix(donnees) {
  return {
    communes: donnees.facettes.filter((f) => f.champ === "localite_slug").map((f) => ({ slug: f.valeur, nom: f.nom })),
    categories: Object.keys(CATEGORIES),
    equipements: EQUIPEMENTS,
    devises: ["CHF", "EUR", "AED"],
    periodes: PERIODES,
  };
}

export { formaterPrix };
