// Un message d'Alix qui attend, hors des 24 heures (Julien, 13.11.2026 : « un
// modèle pour un message texte aussi, dans n'importe quel scénario ») : le
// message est gardé, et le modèle « Lire le message » (fsp_message) prévient la
// personne ; son bouton rouvre les 24 heures, et tout ce qui attendait part
// aussitôt (conversation.js, traiter). Sans ce modèle (pas encore approuvé,
// refusé), le modèle des rappels prend le relais avec la phrase de l'appelant.
import { envoyerModele } from "./meta.js";
import { sansArtefacts } from "./typographie.js";

export const CHARGE_MESSAGE = "message";

/** Annonce un message qui attend ; `repli` : la phrase du modèle des rappels, à défaut. Ne lève jamais. */
export async function annoncerMessage(env, numero, repli) {
  const langue = env.MODELE_LANGUE || "fr";
  if (env.MODELE_MESSAGE) {
    try {
      await envoyerModele(env, numero, env.MODELE_MESSAGE, langue, ["Alix"], CHARGE_MESSAGE);
      return "message";
    } catch (e) {
      console.error("annonce, modèle fsp_message refusé", e.message);
    }
  }
  if (env.MODELE_RAPPEL && repli) {
    try {
      await envoyerModele(env, numero, env.MODELE_RAPPEL, langue, [sansArtefacts(repli)]);
      return "rappel";
    } catch (e) {
      console.error("annonce, modèle des rappels refusé", e.message);
    }
  }
  return null;
}
