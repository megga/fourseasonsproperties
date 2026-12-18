// Alix en panneau dans la gestion (plan du 18.12.2026, lot 1, tâche 1) : le second verrou, la liste des comptes.
//
// Le module alix-panneau (gestion/modules.mjs) peut être allumé dans client.json pendant tout le chantier : seuls les
// comptes de cette liste le voient. Pour tous les autres, la gestion répond comme si le module était éteint
// (serveur.mjs, gestion()) : index.html sans la ligne de app/alix.js, /donnees et gestion/client.json sans le module,
// app/alix.js et app/alix.css introuvables, ses routes en 404 « Introuvable. », sans prolonger la session.
//
// La liste est rangée dans R2 (seau PHOTOS), sous acces/, qu'aucune route publique ne sert :
//   acces/alix-panneau-comptes.json   {"comptes": ["<courtier>", …]}
// Relue à chaque requête qui en dépend, sans cache : retirer un compte prend effet à la requête suivante, sans
// redéploiement. Absente, illisible ou mal formée : liste vide, personne ne voit le panneau.
//
// Importé par serveur.mjs, jamais servi.

export const CLE_COMPTES = "acces/alix-panneau-comptes.json";
export const MODULE_PANNEAU = "alix-panneau";
/** Les fichiers du panneau, introuvables pour qui ne l'a pas (app/alix.js charge lui-même app/alix.css). */
export const FICHIERS_DU_PANNEAU = ["/gestion/app/alix.js", "/gestion/app/alix.css"];

/** Les courtiers de la liste ; un ensemble vide si elle est absente, illisible ou mal formée. */
export async function comptesDuPanneau(env) {
  try {
    const objet = await env?.PHOTOS?.get(CLE_COMPTES);
    if (!objet) return new Set();
    const lu = JSON.parse(await objet.text());
    if (!lu || typeof lu !== "object" || Array.isArray(lu) || !Array.isArray(lu.comptes)) return new Set();
    return new Set(lu.comptes.filter((c) => typeof c === "string" && c));
  } catch {
    return new Set();
  }
}

/**
 * Le panneau est ouvert à cette session : module allumé, session par cookie (ni Alix, ni le jeton du fichier des
 * annonces), rôle admin, courtier dans la liste et porté par un seul compte de GESTION_COMPTES. Le cookie ne porte que
 * le courtier : si deux comptes le partagent, aucun ne passe, le verrou se ferme plutôt que de deviner.
 */
export async function panneauOuvert(env, config, session) {
  if (!config?.modules?.has(MODULE_PANNEAU)) return false;
  if (!session || session.via || session.role !== "admin") return false;
  if ((config.comptes || []).filter((c) => c?.courtier === session.courtier).length !== 1) return false;
  return (await comptesDuPanneau(env)).has(session.courtier);
}
