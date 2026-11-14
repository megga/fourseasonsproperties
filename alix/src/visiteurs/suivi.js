// Le visiteur prévenu quand Greg tarde (Julien, 14.11.2026 : « pour qu'il ne
// se sente pas abandonné »). Six heures après une question posée à Greg
// (demander_a_greg), si Greg n'a ni répondu ni dit qu'il s'en chargeait,
// Alix écrit au visiteur que Greg a bien reçu sa demande et revient vers lui
// le lendemain. Une seule fois par question, et jamais la nuit : entre 20 h et
// 9 h (heure de Genève), le message attend 9 h.
//
// Dans les 24 heures de WhatsApp, un message libre ; au-delà, le modèle
// MODELE_SUIVI_VISITEUR (« fsp_suivi_visiteur », utilitaire, en français et
// en anglais), dont la variable est le sujet de la demande.
import { FENETRE } from "../demandes.js";
import { envoyerModele, envoyerTexte } from "../meta.js";

export const DELAI_SUIVI = 6 * 3600; // secondes
const DEBUT = 9;
const FIN = 20;

/** L'heure de Genève d'un instant. */
function heureGeneve(t) {
  return Number(new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", hour: "numeric", hourCycle: "h23" }).format(new Date(t)));
}

/** Dans combien de secondes prévenir : six heures, repoussées à 9 h si elles tombent la nuit. */
export function delaiSuivi(maintenant = Date.now()) {
  let t = maintenant + DELAI_SUIVI * 1000;
  for (let i = 0; i < 14 && (heureGeneve(t) >= FIN || heureGeneve(t) < DEBUT); i++) t += 3600_000;
  return Math.round((t - maintenant) / 1000);
}

export const sujetDe = (sujet, langue) => String(sujet || "").trim().slice(0, 120) || (langue === "en" ? "your enquiry" : "votre recherche");

/** Le message libre, dans la langue de la personne (français ou anglais). */
export function texteSuivi(langue, sujet) {
  const quoi = sujetDe(sujet, langue);
  return langue === "en"
    ? `Greg has received your request about ${quoi}. He will get back to you personally tomorrow.`
    : `Greg a bien reçu votre demande concernant ${quoi}. Il reviendra vers vous personnellement demain.`;
}

/** Prévient le visiteur ; rend « libre », « modele » ou null si rien n'a pu partir. */
export async function prevenirVisiteur(env, { numero, entrant, langue, sujet }, maintenant = Date.now()) {
  if (maintenant - (entrant ?? 0) < FENETRE) {
    await envoyerTexte(env, numero, texteSuivi(langue, sujet));
    return "libre";
  }
  if (!env.MODELE_SUIVI_VISITEUR) return null;
  await envoyerModele(env, numero, env.MODELE_SUIVI_VISITEUR, langue === "en" ? "en" : "fr", [sujetDe(sujet, langue)]);
  return "modele";
}
