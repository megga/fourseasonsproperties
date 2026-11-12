// La conversation d'un numéro : getAgentByName démarre l'agent (onStart)
// avant le premier appel, comme le veut le SDK.
import { getAgentByName } from "agents";

export const conversationDe = (env, numero) => getAgentByName(env.CONVERSATIONS, numero);
