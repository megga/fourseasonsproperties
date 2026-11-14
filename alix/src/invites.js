// Ce que les visiteurs et les partenaires reçoivent comme Greg (Julien,
// 14.11.2026 : « les mêmes fonctions ») :
//   le vocal      à un message vocal, un vocal, dans la langue de la personne,
//                 vouvoyée en français ; une réponse qui porte des liens (les
//                 biens, leur fiche) part aussi par écrit, pour les ouvrir ;
//   la réaction   le coup d'œil 👀 quand un tour traîne, et parfois un émoji,
//                 avec plus de retenue qu'avec Greg (reaction.js).
// Sans voix configurée, ou si la voix échoue, la réponse part par écrit.
import { envoyerAudio, envoyerTexte, televerserMedia } from "./meta.js";
import { pourLaVoix } from "./oral.js";
import { OEIL, choisirReaction, reactionsDuTour } from "./reaction.js";
import { dire, sePrete, voixDisponible } from "./voix.js";

/** Le vocal d'Alix : true s'il est parti. */
export async function parlerA(env, vers, ecrit, entendu, auditeur) {
  if (!voixDisponible(env)) return false;
  try {
    const orale = await pourLaVoix(env, ecrit, fetch, entendu, null, auditeur);
    if (!sePrete(orale)) return false;
    const { audio, ogg, type } = await dire(env, orale);
    const id = await televerserMedia(env, audio, type, ogg ? "alix.ogg" : "alix.mp3");
    await envoyerAudio(env, vers, id, ogg);
    return true;
  } catch (e) {
    console.error("voix", e.message);
    return false;
  }
}

/** La réponse : un vocal pour un vocal, et l'écrit s'il n'y a pas eu de vocal ou s'il porte des liens. */
export async function repondreA(env, numero, { reponse, ecrit, attente, auditeur }) {
  const vocal = attente.some((a) => a.vocal);
  const entendu = attente.filter((a) => a.transcrit).map((a) => a.texte).join(" ");
  const parle = vocal && reponse && (await parlerA(env, numero, reponse, entendu, auditeur));
  if (!parle || /https?:\/\/|www\./i.test(ecrit)) await envoyerTexte(env, numero, ecrit).catch((e) => console.error("WhatsApp", e.message));
}

/** Les réactions du tour : armées avant la réponse, finies après. */
export function reactionsInvite(env, numero, attente, texte) {
  const dernier = env.REACTIONS === "oui" ? attente.findLast((a) => a.id)?.id : null;
  const r = reactionsDuTour(env, numero, dernier, { delai: Number(env.REACTION_DELAI) || OEIL });
  r.armer();
  const humeur = dernier ? choisirReaction(env, { texte, invite: true }).then((emoji) => r.humeur(emoji)) : Promise.resolve();
  return { finir: async () => (await humeur, r.finir()) };
}
