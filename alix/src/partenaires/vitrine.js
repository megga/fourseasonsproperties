// La vitrine des partenaires, vue d'Alix : la recherche d'un partenaire de
// Greg passe par GET /api/gestion/vitrine (gestion/vitrine.mjs du site), qui
// filtre côté serveur. Prix, adresse, lien, titre et texte n'arrivent jamais
// jusqu'ici, ni donc jusqu'à DeepSeek.
import { gestion } from "../gestion.js";

const TYPES = ["maison", "appartement", "terrain", "bureau"];
const milliers = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "’");
// Une commune telle qu'un partenaire l'écrit : des lettres, des espaces, des traits d'union.
const commune = (c) => String(c ?? "").normalize("NFC").replace(/[^\p{L}\s'’-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 40);
const entier = (n) => (Number.isInteger(n) && n > 0 && n < 1e10 ? n : null);

/** Le seul outil de la conversation d'un partenaire. */
export const OUTIL_PARTENAIRE = {
  name: "chercher_biens",
  description: "Cherche dans les biens de Greg ceux qui correspondent plus ou moins à la recherche du client d'un partenaire, ou un bien par sa référence. Rend des références, des types, des communes et des chiffres ; jamais de prix ni d'adresse.",
  parameters: {
    type: "object",
    additionalProperties: false,
    properties: {
      reference: { type: "string", description: "La référence d'un bien, si le partenaire en donne une (ex. G8LR-2DW8)." },
      transaction: { type: "string", enum: ["vente", "location"] },
      type: { type: "string", enum: TYPES, description: "maison : villa, maison, château, propriété ; appartement : appartement, attique, duplex, studio." },
      communes: { type: "array", items: { type: "string" }, maxItems: 12, description: "La commune demandée et ses voisines ; pour une région (rive gauche, Costa del Sol), ses communes." },
      budget: { type: "integer", description: "Le budget du client, en nombre (5 millions = 5000000) : un prix ou un loyer." },
      devise: { type: "string", enum: ["CHF", "EUR", "AED"], description: "La devise du budget : CHF à Genève, EUR à Marbella, AED à Dubaï." },
      periode: { type: "string", enum: ["mois", "semaine", "jour", "an"], description: "Pour un loyer : par mois, semaine, jour ou an." },
      chambres: { type: "integer", description: "Le nombre de chambres voulu." },
      surface: { type: "integer", description: "La surface habitable voulue, en m²." },
      vue_lac: { type: "boolean", description: "Vrai si la personne veut la vue sur le lac : seuls les biens qui l'ont reviennent." },
    },
  },
};

/** Les critères de l'outil, nettoyés : rien d'autre ne part vers le site. */
export function criteresDe(e = {}) {
  return {
    reference: String(e.reference ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 40) || null,
    transaction: ["vente", "location"].includes(e.transaction) ? e.transaction : null,
    type: TYPES.includes(e.type) ? e.type : null,
    communes: [...new Set((Array.isArray(e.communes) ? e.communes : []).map(commune).filter(Boolean))].slice(0, 12),
    budget: entier(e.budget),
    devise: ["CHF", "EUR", "AED"].includes(e.devise) ? e.devise : null,
    periode: ["mois", "semaine", "jour", "an"].includes(e.periode) ? e.periode : null,
    chambres: entier(e.chambres),
    surface: entier(e.surface),
    vueLac: e.vue_lac === true,
  };
}

/** Les critères dans les noms de la vitrine du site : {reference, transaction, budget, …, types, communes}. */
export function parametresVitrine(c) {
  const p = {};
  if (c.reference) p.reference = c.reference;
  for (const k of ["transaction", "budget", "devise", "periode", "chambres", "surface"]) if (c[k]) p[k] = String(c[k]);
  if (c.type) p.types = c.type;
  if (c.communes?.length) p.communes = c.communes.join(",");
  if (c.vueLac) p.vue = "lac";
  return p;
}

/** La vitrine, filtrée par le site : {courtier, communes, total, biens}. */
export async function lireVitrine(env, compte, c) {
  const q = new URLSearchParams(parametresVitrine(c));
  return gestion(env, compte, "GET", `/vitrine${q.size ? `?${q}` : ""}`);
}

/**
 * Une recherche assez précise pour être gardée : deux critères au moins
 * parmi le type, les communes, le budget, les chambres et la surface. « Un
 * bien à vendre » ne se garde pas : tout bien entrant y répondrait.
 */
export const retenable = (c) => !c.reference && [c.type, c.communes?.length, c.budget, c.chambres, c.surface].filter(Boolean).length >= 2;

/** Une référence telle qu'on l'écrit : « G8LR2DW8 » redevient « G8LR-2DW8 ». */
export const afficherReference = (r) => (/^[0-9A-Z]{8}$/.test(r) ? `${r.slice(0, 4)}-${r.slice(4)}` : r);

/** La recherche, en une phrase, pour Greg : « villa à vendre, Cologny ou Vandœuvres, budget CHF 5’000’000, 5 chambres ». */
export function resumeRecherche(c) {
  if (c.reference) return `la référence ${afficherReference(c.reference)}`;
  const quoi = { maison: "une maison", appartement: "un appartement", terrain: "un terrain", bureau: "un bureau" }[c.type] || "un bien";
  return [
    `${quoi}${c.transaction === "location" ? " à louer" : c.transaction === "vente" ? " à vendre" : ""}`,
    c.communes.length ? c.communes.join(" ou ") : "",
    c.budget ? `budget ${c.devise || "CHF"} ${milliers(c.budget)}${c.transaction === "location" ? ` par ${c.periode || "mois"}` : ""}` : "",
    c.chambres ? `${c.chambres} chambres` : "",
    c.surface ? `${milliers(c.surface)} m²` : "",
  ].filter(Boolean).join(", ");
}

const TYPE_MINUSCULE = (t) => String(t || "bien").charAt(0).toLowerCase() + String(t || "bien").slice(1);

/** Un bien de la vitrine en une ligne : « Villa à vendre, Cologny, 6 chambres, 960 m², terrain 3’000 m², off-market ». */
export function decrireBien(b, { majuscule = true } = {}) {
  const type = majuscule ? String(b.type || "Bien") : TYPE_MINUSCULE(b.type);
  return [
    `${type} ${b.transaction === "location" ? `à louer${b.periode && b.periode !== "mois" ? ` (à la ${b.periode === "an" ? "année" : b.periode === "jour" ? "journée" : "semaine"})` : ""}` : "à vendre"}`,
    b.commune,
    b.chambres ? `${b.chambres} chambre${b.chambres > 1 ? "s" : ""}` : "",
    b.surface ? `${milliers(b.surface)} m²` : "",
    b.terrain ? `terrain ${milliers(b.terrain)} m²` : "",
    b.offMarket ? "off-market" : "",
  ].filter(Boolean).join(", ");
}

/** « Quelques lignes » sur un bien, pour un partenaire : sans prix, sans adresse, sans lien (la référence les précède). */
export function lignesBien(b) {
  const surfaces = [b.surface ? `${milliers(b.surface)} m² habitables` : "", b.terrain ? `terrain de ${milliers(b.terrain)} m²` : ""].filter(Boolean).join(", ");
  const pieces = [b.chambres ? `${b.chambres} chambre${b.chambres > 1 ? "s" : ""}` : "", b.pieces ? `${b.pieces} pièces` : ""].filter(Boolean).join(", ");
  const atouts = (b.atouts || []).map((x, i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x)).join(", ");
  return [
    `${b.type} ${b.transaction === "location" ? "à louer" : "à vendre"}, ${b.commune}${b.offMarket ? " (off-market)" : ""}`,
    surfaces ? surfaces.charAt(0).toUpperCase() + surfaces.slice(1) : "",
    pieces ? pieces.charAt(0).toUpperCase() + pieces.slice(1) : "",
    atouts,
  ].filter(Boolean).join("\n");
}
