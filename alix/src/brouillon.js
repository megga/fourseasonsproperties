// Le brouillon d'une annonce, avant qu'elle n'existe (Julien, 12.11.2026,
// après « Annières, Greg, Julien ») : Alix ne crée plus une annonce d'un
// seul geste. preparer_annonce rassemble les faits, fait rédiger les textes
// par Gemini d'après les mots de Greg et ses photos (redaction.js), les passe
// aux garde-fous (garde.js) et rend le brouillon, que Greg voit. Ce n'est
// qu'à son message suivant, s'il dit oui, que creer_annonce le crée : le
// code l'impose, comme pour masquer ou supprimer. Une correction (« change
// le titre en … ») refait le brouillon.
//
// reecrire_annonce fait de même pour une annonce déjà en ligne : nouvelle
// rédaction d'après ses faits et ses photos, appliquée par confirmer_action
// au oui de Greg.
import { court, gestion } from "./gestion.js";
import { octetsMedia } from "./photos-pdf.js";
import { photoDuSite } from "./fiche/site.js";
import { rediger } from "./redaction.js";
import { verifierTextes } from "./garde.js";

export const CATEGORIES = ["Villa", "Maison", "Maison individuelle", "Maison de ville", "Château", "Propriété de campagne", "Appartement", "Appartement terrasse", "Duplex", "Studio", "Attique", "Duplex en attique", "Terrain", "Bureau"];
const EQUIPEMENTS = ["air-conditioner", "cable-tv", "chimney", "dish-washer", "elevator", "fire-extinguisher", "garage", "garden", "grill", "gym", "heater", "internet", "iron", "kids-zone", "kitchen", "laundry", "lockpad", "microwave", "pet-friendly", "pool", "refrigerator", "security-cameras", "smoking-area", "sports-fields"];
/** Marbella et Dubaï : leur site montre le quartier d'un bien, jamais son adresse. */
export const siteAQuartier = (commune) => /^(marbella|duba[iï])$/i.test(String(commune ?? "").trim());

const TEXTES = ["titre", "titre_en", "accroche", "accroche_en", "description", "description_en"];
const PHOTOS_REDACTION = 6;

export const OUTILS_BROUILLON = [
  {
    name: "preparer_annonce",
    description: "Prépare le brouillon d'une nouvelle annonce, sans rien créer : les faits, les photos reçues, et ce que la personne a dit du bien (notes). Les textes sont rédigés d'après ses mots et ses photos, sauf ceux qu'elle dicte. Rend le brouillon à lui montrer. Rappelé avec une correction, refait le brouillon.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        commune: { type: "string", description: "Une commune du site (son slug, lister_annonces les rappelle) ou n'importe quelle commune de Suisse par son nom officiel : elle est créée sur le site avec l'annonce." },
        hors_suisse: { type: "boolean", description: "Seulement pour une commune hors de Suisse, et après l'accord explicite de la personne : elle est créée telle qu'écrite." },
        categorie: { type: "string", enum: CATEGORIES },
        transaction: { type: "string", enum: ["vente", "location"] },
        adresse: { type: "string", description: "L'adresse affichée, ex. « 1223 Cologny, Genève »." },
        quartier: { type: "string", description: "Le quartier, la résidence ou la communauté, tel que la personne le dit (« Nueva Andalucía », « Dubai Marina »). Obligatoire pour Marbella et Dubaï : leur site montre le quartier, jamais l'adresse." },
        prix: {
          type: "object",
          additionalProperties: false,
          properties: {
            montant: { type: "integer" }, devise: { type: "string", enum: ["CHF", "EUR", "AED"] },
            periode: { type: "string", enum: ["mois", "semaine", "jour", "an"], description: "Pour un loyer seulement." }, sur_demande: { type: "boolean" },
          },
        },
        surface: { type: "integer" }, terrain: { type: "integer" }, pieces: { type: "integer" }, chambres: { type: "integer" }, sdb: { type: "integer" }, parkings: { type: "integer" },
        equipements: { type: "array", items: { type: "string", enum: EQUIPEMENTS } },
        reference: { type: "string" },
        medias: { type: "array", maxItems: 40, items: { type: "integer" }, description: "Les photos reçues pour ce bien, par numéro de média, la couverture d'abord (celles sorties d'un PDF par photos_du_pdf aussi)." },
        pdf: { type: "integer", description: "La plaquette PDF reçue pour ce bien, par son numéro de média : rangée avec l'annonce comme document, à la création." },
        notes: { type: "string", description: "Ce que la personne a dit du bien, avec ses mots (le vocal transcrit), pour la rédaction." },
        titre: { type: "string", description: "Seulement si la personne dicte son titre." }, titre_en: { type: "string" },
        accroche: { type: "string", description: "Seulement si la personne la dicte." }, accroche_en: { type: "string" },
        description: { type: "string", description: "Seulement si la personne la dicte." }, description_en: { type: "string" },
        rediger: { type: "boolean", description: "Refaire les textes non dictés (« réécris la description »)." },
      },
    },
  },
  {
    name: "creer_annonce",
    description: "Crée l'annonce du brouillon montré, seulement au message suivant, après le oui explicite de la personne. Elle sera en ligne avec sa première photo.",
    parameters: { type: "object", additionalProperties: false, properties: {} },
  },
  {
    name: "reecrire_annonce",
    description: "Propose une nouvelle rédaction (titre, accroche, description, en français et en anglais) d'une annonce du site, d'après ses faits, ses photos et ce que la personne en dit. Ne change rien : la personne confirme au message suivant (confirmer_action).",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["slug"],
      properties: { slug: { type: "string" }, notes: { type: "string", description: "Ce que la personne en dit, avec ses mots." } },
    },
  },
];
export const NOMS_BROUILLON = new Set(OUTILS_BROUILLON.map((o) => o.name));

const apercu = (t) => court(String(t ?? "").replace(/\n+/g, " "), 600);
const prixDit = (p = {}) => (p.sur_demande ? "prix sur demande" : p.montant ? `${p.devise || "CHF"} ${String(p.montant).replace(/\B(?=(\d{3})+(?!\d))/g, "’")}${p.periode ? ` par ${p.periode}` : ""}` : "prix manquant");

/** Le brouillon : faits fusionnés, textes rédigés ou dictés, garde-fous passés. */
export async function preparerAnnonce(env, e, etat, { photosRecues }) {
  const avant = etat.brouillon?.champs ?? {};
  const champs = { ...avant };
  for (const [k, v] of Object.entries(e)) if (v !== undefined && v !== null && v !== "" && k !== "rediger") champs[k] = v;
  // Une correction d'un fait ne refait pas les textes ; « réécris » les refait, sauf ceux dictés à l'instant.
  if (e.rediger) for (const k of TEXTES) if (!e[k]) delete champs[k];
  const manque = ["commune", "categorie", "transaction", "adresse", "prix"].filter((k) => !champs[k]);
  // Marbella et Dubaï ont leur propre site, qui place le bien par son quartier.
  if (siteAQuartier(champs.commune) && !court(champs.quartier, 80)) manque.push("quartier");
  if (manque.length) throw new Error(`il manque : ${manque.join(", ")}. Demande-le en une question, sans l'inventer.`);
  const photos = champs.medias?.length ? photosRecues(champs.medias, etat) : [];
  if (TEXTES.some((k) => !court(champs[k], 5000))) {
    const octets = [];
    for (const m of photos.slice(0, PHOTOS_REDACTION)) octets.push(await octetsMedia(env, m, 15_000_000).catch(() => null));
    const faits = {
      commune: champs.commune, quartier: champs.quartier, type: champs.categorie, transaction: champs.transaction, adresse: champs.adresse,
      surface: champs.surface, terrain: champs.terrain, pieces: champs.pieces, chambres: champs.chambres, sdb: champs.sdb, parkings: champs.parkings,
      equipements: champs.equipements,
    };
    let r;
    try {
      r = await rediger(env, { faits, notes: champs.notes, photos: octets.filter(Boolean) });
    } catch (x) {
      throw new Error(`la rédaction n'a pas répondu (${court(x.message, 120)}) : rédige toi-même titre, accroche et description en français et en anglais, avec ses mots seulement, et rappelle preparer_annonce avec ces textes.`);
    }
    for (const k of TEXTES) if (!court(champs[k], 5000)) champs[k] = r[k];
    if (!champs.adresse_en) champs.adresse_en = r.adresse_en || champs.adresse;
  }
  if (!champs.adresse_en) champs.adresse_en = String(champs.adresse).replace(/Genève/g, "Geneva");
  verifierTextes(champs);
  etat.brouillon = { champs, tour: etat.tour };
  const chiffres = [champs.surface && `${champs.surface} m²`, champs.terrain && `terrain ${champs.terrain} m²`, champs.chambres && `${champs.chambres} chambres`, champs.pieces && `${champs.pieces} pièces`].filter(Boolean).join(", ");
  return [
    "Brouillon prêt, rien n'est encore créé. Montre-le à la personne tel quel, en peu de lignes :",
    `Titre : ${champs.titre}`,
    `Accroche : ${champs.accroche}`,
    `Description : ${apercu(champs.description)}`,
    `${champs.categorie}, ${champs.transaction === "location" ? "à louer" : "à vendre"}, ${champs.adresse}, ${prixDit(champs.prix)}${chiffres ? `, ${chiffres}` : ""}, ${photos.length} photo(s)${champs.pdf ? ", la plaquette PDF en document" : ""}, avec sa version anglaise.`,
    "Demande son accord. creer_annonce seulement à son oui, au message suivant ; pour une correction, preparer_annonce avec le seul changement.",
  ].join("\n");
}

/** La création, au oui de la personne : le brouillon montré, et rien d'autre. */
export async function creerDepuisBrouillon(env, etat, creer) {
  const b = etat.brouillon;
  if (!b) throw new Error("aucun brouillon : appelle d'abord preparer_annonce, et montre-le à la personne");
  if (b.tour === etat.tour) throw new Error("la personne n'a pas encore vu le brouillon : montre-le et attends son oui");
  etat.brouillon = null;
  const { notes, ...champs } = b.champs;
  return creer(champs);
}

/** Une nouvelle rédaction d'une annonce du site, à confirmer. */
export async function reecrireAnnonce(env, e, etat, { depuisTexte }) {
  const { annonce: a } = await gestion(env, etat.compte, "GET", `/annonces/${encodeURIComponent(e.slug)}`);
  const octets = [];
  for (const [fichier] of (a.photos || []).slice(0, PHOTOS_REDACTION)) {
    octets.push(await photoDuSite(env, etat.compte, `/gestion/images/${encodeURIComponent(fichier)}`).catch(() => null));
  }
  const faits = { commune: a.localite, type: a.categorie, transaction: a.transaction, details: (a.details || []).map(([l, v]) => `${l} : ${v}`), equipements: a.equipements };
  const r = await rediger(env, { faits, notes: e.notes, photos: octets.filter(Boolean) });
  verifierTextes(r);
  const forme = (blocs) => blocs.map((b) => (typeof b === "string" ? "p" : b[0] === "titre" ? "t" : `l${b[1].length}`)).join(",");
  const description = depuisTexte(r.description);
  const descriptionEn = depuisTexte(r.description_en);
  if (forme(description) !== forme(descriptionEn)) throw new Error("la rédaction anglaise n'a pas la forme de la française : rappelle reecrire_annonce");
  etat.aConfirmer = {
    action: "réécrire", slug: a.slug, tour: etat.tour,
    reecrire: { titre: r.titre, accroche: r.accroche, description, en: { titre: r.titre_en, accroche: r.accroche_en, description: descriptionEn } },
  };
  return [
    `Nouvelle rédaction proposée pour « ${a.titre} », ${a.localite} ; rien n'est changé. Montre-la à la personne :`,
    `Titre : ${r.titre}`, `Accroche : ${r.accroche}`, `Description : ${apercu(r.description)}`,
    "Avec sa version anglaise. Demande son accord ; confirmer_action seulement à son oui, au message suivant.",
  ].join("\n");
}
