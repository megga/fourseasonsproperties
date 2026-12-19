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
// La même garde ferme la table alix_actions (lot 2, gestion/alix-actions.mjs) : Alix n'y écrit que pour un compte dont
// le panneau est ouvert (panneauOuvertAuCompte), et seulement pendant un tour du panneau.
//
// Importé par serveur.mjs et gestion/alix-actions.mjs, jamais servi.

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
 * Le panneau est ouvert à ce courtier : module allumé, courtier dans la liste, porté par un seul compte de
 * GESTION_COMPTES, et ce compte admin. Si deux comptes partagent le courtier, aucun ne passe : le verrou se ferme
 * plutôt que de deviner. C'est aussi la garde de la table alix_actions (gestion/alix-actions.mjs) : Alix n'y écrit que
 * pour un compte dont le panneau est ouvert.
 */
export async function panneauOuvertAuCompte(env, config, courtier) {
  if (!config?.modules?.has(MODULE_PANNEAU) || !courtier) return false;
  const comptes = (config.comptes || []).filter((c) => c?.courtier === courtier);
  if (comptes.length !== 1 || comptes[0].role !== "admin") return false;
  return (await comptesDuPanneau(env)).has(courtier);
}

/**
 * Le panneau est ouvert à cette session : session par cookie (ni Alix, ni le jeton du fichier des annonces), rôle
 * admin, et le panneau ouvert à son courtier (panneauOuvertAuCompte).
 */
export async function panneauOuvert(env, config, session) {
  if (!config?.modules?.has(MODULE_PANNEAU)) return false;
  if (!session || session.via || session.role !== "admin") return false;
  return panneauOuvertAuCompte(env, config, session.courtier);
}

/** La relecture du fil par le panneau, toutes les 30 s (lot 5, décision 6) : GET /alix/conversation?relire=1 ne prolonge
 *  pas la session (gestion/serveur.mjs), comme la relecture des notes. */
export function estUneRelectureDuPanneau(request, route) {
  return request.method === "GET" && route === "/alix/conversation" && new URL(request.url).searchParams.get("relire") === "1";
}
