// L'envoi depuis Match (module envoi-match), second verrou : la liste des comptes, comme pour les envois
// (gestion/envois-comptes.mjs) et le panneau d'Alix (gestion/alix-panneau.mjs).
//
// Allumé dans client.json, le module n'est ouvert qu'aux comptes de cette liste. Pour tous les autres, la gestion répond
// comme s'il était éteint (serveur.mjs, gestion()) : ses routes en 404, le module absent de /donnees et de
// gestion/client.json, l'accord du client absent des réponses. Une requête d'Alix suit la liste au nom du compte.
//
// La liste est rangée dans R2 (seau PHOTOS), sous acces/, qu'aucune route publique ne sert :
//   acces/envoi-match-comptes.json   {"comptes": ["<courtier>", …]}
// Relue sans cache. Absente, illisible ou mal formée : liste vide, module fermé à tous. Elle est à part de celle des
// envois : l'un peut être ouvert sans l'autre (gestion/envoi-match.mjs).
//
// Importé par serveur.mjs, jamais servi.

import { MODULES } from "./modules.mjs";
import { comptesDeLaListe } from "./envois-comptes.mjs";

export const CLE_COMPTES_ENVOI_MATCH = "acces/envoi-match-comptes.json";
export const MODULE_ENVOI_MATCH = "envoi-match";
/** Les fichiers du module, introuvables pour qui ne l'a pas. */
export const FICHIERS_DE_L_ENVOI_MATCH = [...MODULES[MODULE_ENVOI_MATCH].scripts, ...(MODULES[MODULE_ENVOI_MATCH].styles || [])].map((f) => "/gestion/" + f);

/** Les courtiers de la liste ; un ensemble vide si elle est absente, illisible ou mal formée. */
export const comptesDeLEnvoiMatch = (env) => comptesDeLaListe(env, CLE_COMPTES_ENVOI_MATCH, "envoi depuis Match");
