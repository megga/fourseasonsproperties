// Chargé avant chaque fichier de test (« node --import ») : remplace le paquet
// « agents » par son bouchon, et « cloudflare:workers » par une classe vide.
import { registerHooks } from "node:module";

const AGENTS = new URL("./agents.js", import.meta.url).href;
const WORKERS = "data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }";

registerHooks({
  resolve: (specifier, context, suivant) => {
    if (specifier === "agents") return { url: AGENTS, shortCircuit: true };
    if (specifier === "cloudflare:workers") return { url: WORKERS, shortCircuit: true };
    return suivant(specifier, context);
  },
});
