// Les agents d'Alix : getAgentByName démarre l'agent (onStart) avant le
// premier appel, comme le veut le SDK.
//   CONVERSATIONS              une conversation par numéro de Greg et de Julien (ANNONCES_COMPTES)
//   CONVERSATIONS_PARTENAIRES  une conversation par partenaire de Greg (partenaires/conversation.js)
//   PARTENAIRES                le registre des partenaires, un seul (partenaires/registre.js)
//   CONVERSATIONS_VISITEURS    une conversation par visiteur, ni Greg ni partenaire (visiteurs/conversation.js)
import { getAgentByName } from "agents";

export const conversationDe = (env, numero) => getAgentByName(env.CONVERSATIONS, numero);
export const conversationPartenaireDe = (env, numero) => getAgentByName(env.CONVERSATIONS_PARTENAIRES, numero);
export const conversationVisiteurDe = (env, numero) => getAgentByName(env.CONVERSATIONS_VISITEURS, numero);
export const registreDe = (env) => getAgentByName(env.PARTENAIRES, "registre");
