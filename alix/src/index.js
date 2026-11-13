// Le point d'entrée du Worker fourseasons-alix ; la logique est dans entree.js.
import { recevoir } from "./entree.js";

export { Conversation } from "./conversation.js";
export { ConversationPartenaire } from "./partenaires/conversation.js";
export { Partenaires } from "./partenaires/registre.js";
export { ConversationVisiteur } from "./visiteurs/conversation.js";

export default { fetch: recevoir };
