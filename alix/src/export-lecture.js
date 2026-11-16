// Lire les données d'un agent pour l'export (export.js), sans rien écrire. Sans import :
// les classes des agents s'en servent sans créer de cycle de modules.

/** Les lignes de ces tables, seulement celles qui existent (aucune n'est créée). */
export function lireTables(agent, noms) {
  const existent = new Set(agent.sql`SELECT name FROM sqlite_master WHERE type = 'table'`.map((t) => t.name));
  const sortie = {};
  for (const nom of noms) {
    if (!/^[a-z_]+$/.test(nom)) throw new Error("table");
    // Le nom vient de la liste ci-dessus, jamais d'une requête : il peut entrer dans le SQL.
    sortie[nom] = existent.has(nom) ? agent.sql([`SELECT * FROM ${nom}`]) : [];
  }
  return sortie;
}

/** Ces clés du stockage clé-valeur, telles quelles (absentes : null). */
export async function lireCles(agent, cles) {
  const sortie = {};
  for (const k of cles) sortie[k] = (await agent.ctx.storage.get(k)) ?? null;
  return sortie;
}
