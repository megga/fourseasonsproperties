// Des espaces de Durable Objects pour les tests : getAgentByName (bouchon
// d'« agents ») y prend toujours la même instance pour un même nom, avec son
// stockage clé-valeur en mémoire et sa base SQLite (bouchon d'Agent).
export function espace(Classe, env) {
  const instances = new Map();
  return {
    instances,
    idFromName: (nom) => nom,
    get(nom) {
      if (!instances.has(nom)) {
        const m = new Map();
        const storage = { m, get: async (k) => m.get(k), put: async (k, v) => m.set(k, structuredClone(v)), delete: async (k) => m.delete(k) };
        instances.set(nom, new Classe({ storage }, env));
      }
      return instances.get(nom);
    },
  };
}
