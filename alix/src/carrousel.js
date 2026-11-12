// Le carrousel des biens (Julien, 12.11.2026) : quand Greg demande ses biens
// ou qu'une recherche pour un client en trouve plusieurs, une carte par bien
// à faire défiler : la photo de couverture, le titre, la commune, le prix et
// les chiffres clés, et un bouton vers la fiche. Libre dans les 24 heures de
// WhatsApp (pas de modèle à faire approuver). Meta va chercher chaque photo par
// un lien signé du site (une heure, ce seul fichier), comme les vidéos.
// Seulement pour Greg et Julien ; pas dans une réponse vocale, sauf si la
// personne a demandé l'écrit.
import { court, gestion } from "./gestion.js";
import { envoyerCarrousel } from "./meta.js";
import { sansArtefacts } from "./typographie.js";
import { lienSigneDe } from "./videos.js";

const MAX = 10;
const milliers = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "’");

export const CONSIGNES_CARROUSEL = `

# Les cartes des biens
- Plusieurs biens à montrer (après lister_annonces ou chercher_biens, dès deux biens) : montrer_biens avec leurs slugs, les plus pertinents d'abord, dix au plus, et une phrase d'introduction courte. Il envoie une carte par bien (photo, titre, commune, prix, chambres et surface, bouton vers la fiche). Après, une phrase au plus, sans répéter la liste.
- Pas de cartes dans une réponse vocale, sauf si la personne demande l'écrit. Jamais pour un seul bien : décris-le simplement.`;

export const OUTIL_CARROUSEL = {
  name: "montrer_biens",
  description: "Envoie les biens choisis en cartes à faire défiler (photo, titre, commune, prix, chiffres clés, bouton vers la fiche), deux à dix.",
  parameters: {
    type: "object",
    additionalProperties: false,
    required: ["slugs", "introduction"],
    properties: {
      slugs: { type: "array", items: { type: "string" }, minItems: 2, maxItems: MAX, description: "Les slugs des biens, les plus pertinents d'abord." },
      introduction: { type: "string", description: "Une phrase courte au-dessus des cartes, ex. « Vos biens à Cologny »." },
    },
  },
};

/** Le texte d'une carte : titre, commune et prix, chambres et surface (160 caractères au plus, trois lignes). */
export function texteCarte(a) {
  const chiffres = [a.chambres ? `${a.chambres} chambre${a.chambres > 1 ? "s" : ""}` : "", a.surface ? `${milliers(a.surface)} m²` : ""].filter(Boolean).join(", ");
  return sansArtefacts([court(a.titre, 70), `${a.localite}, ${a.prix}`, chiffres].filter(Boolean).join("\n")).slice(0, 160);
}

/** L'outil montrer_biens ; `etat` : celui d'annonces.js (compte, numero, vocalSeul). */
export async function outilCarrousel(env, nom, e, etat) {
  if (nom !== OUTIL_CARROUSEL.name) return null;
  if (etat.vocalSeul) return "Pas de cartes dans une réponse vocale : résume les biens à l'oral, et propose de les envoyer par écrit.";
  const voulus = [...new Set((e.slugs || []).map(String))].slice(0, MAX);
  if (voulus.length < 2) return "Un seul bien : décris-le simplement, sans cartes.";
  const r = await gestion(env, etat.compte, "GET", "/resume");
  const parSlug = new Map((r.annonces || []).map((a) => [a.slug, a]));
  const biens = voulus.map((s) => parSlug.get(s)).filter((a) => a && a.enLigne && !a.masquee && a.couverture);
  const ecartes = voulus.filter((s) => !biens.some((a) => a.slug === s));
  if (biens.length < 2) return `Pas assez de biens en ligne avec une photo pour des cartes${ecartes.length ? ` (écartés : ${ecartes.join(", ")})` : ""} : décris-les simplement.`;
  const site = env.GESTION_URL.replace(/\/$/, "");
  const cartes = await Promise.all(biens.map(async (a) => ({
    image: await lienSigneDe(env, "photo", a.couverture),
    texte: texteCarte(a),
    bouton: "Voir la fiche",
    url: `${site}/property/${a.slug}`,
  })));
  await envoyerCarrousel(env, etat.numero, sansArtefacts(court(e.introduction, 300) || `${biens.length} biens`), cartes);
  return `${cartes.length} carte(s) envoyée(s)${ecartes.length ? ` ; écartés (pas en ligne, masqués ou sans photo) : ${ecartes.join(", ")}` : ""}. Termine en une phrase au plus, sans répéter la liste.`;
}
