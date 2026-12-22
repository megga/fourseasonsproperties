// Les envois (module envois), second verrou : la liste des comptes, comme pour le panneau d'Alix (alix-panneau.mjs).
//
// Le module peut être allumé dans client.json pendant l'essai : il n'est ouvert qu'aux comptes de cette liste. Pour tous
// les autres, la gestion répond comme si le module était éteint (serveur.mjs, gestion()) : ni l'onglet, ni ses fichiers,
// ni ses routes. Une relance ne se pose que pour une recherche d'un compte de la liste, quel que soit le compte qui
// agit (envois.mjs) : un admin de la liste voit les clients des autres courtiers sans leur créer de relance.
//
// La liste est rangée dans R2 (seau PHOTOS), sous acces/, qu'aucune route publique ne sert :
//   acces/envois-comptes.json   {"comptes": ["<courtier>", …]}
// Relue sans cache : ajouter ou retirer un compte prend effet à la requête suivante, sans redéploiement. Absente,
// illisible ou mal formée : liste vide, module fermé à tous.
//
// Importé par serveur.mjs et gestion/envois.mjs, jamais servi.

import { MODULES } from "./modules.mjs";

export const CLE_COMPTES_ENVOIS = "acces/envois-comptes.json";
/** Les routes de l'API qui dépendent de la liste ; les autres ne la lisent pas (et n'ont pas le module). */
export const ROUTES_DE_LA_LISTE = /^\/(?:donnees|clients|alix\/a-traiter)(?:$|\/)/;
export const MODULE_ENVOIS = "envois";
/** Les fichiers du module, introuvables pour qui ne l'a pas. */
export const FICHIERS_DES_ENVOIS = [...MODULES.envois.scripts, ...MODULES.envois.styles].map((f) => "/gestion/" + f);

/** Les courtiers de la liste ; un ensemble vide si elle est absente, illisible ou mal formée. */
export async function comptesDesEnvois(env) {
  try {
    const objet = await env?.PHOTOS?.get(CLE_COMPTES_ENVOIS);
    const lu = objet ? JSON.parse(await objet.text()) : null;
    return new Set((Array.isArray(lu?.comptes) ? lu.comptes : []).filter((c) => typeof c === "string" && c));
  } catch (e) {
    console.error("envois : liste des comptes illisible, module fermé à tous", e?.name ?? "");
    return new Set();
  }
}

/** Les relances de ce courtier se posent : le module est allumé et ouvert à son compte (config.comptesEnvois, posé par
 *  gestion() ; absent, rien n'est ouvert). */
export function relancesOuvertes(config, courtier) {
  return !!config.comptesEnvois?.has(courtier);
}
