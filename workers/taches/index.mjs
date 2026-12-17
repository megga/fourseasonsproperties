// Le Worker des tâches d'un client : la sauvegarde de nuit de sa base des annonces dans R2, et le taux de la BCE relu
// chaque jour ouvré (gestion/sauvegarde.mjs). Il n'a pas d'adresse : seuls les crons de wrangler.jsonc le lancent.
//
// Les crons tournent en UTC. 3 h à Genève tombe à 1 h UTC l'été et à 2 h UTC l'hiver : les deux crons de nuit
// tournent, et seul celui où il est 3 h à Genève sauvegarde. Le taux, à 15 h 30 UTC du lundi au vendredi.
//
// La sauvegarde part toujours : elle n'écrit rien dans D1. Le taux, lui, attend l'import (export:shas dans etat,
// gestion/depot.mjs) chez un client en bascule : écrit avant, il remplirait le journal, et l'import refuserait la base
// comme « déjà en service ». Un nouveau client ne reçoit jamais d'import : scripts/nouveau-client.mjs pose alors
// TAUX_SANS_IMPORT=oui, qui lève cette garde.
//
// Liaisons, posées par scripts/nouveau-client.mjs : ANNONCES (la base des annonces du client), PHOTOS (son espace
// des photos, où vont les sauvegardes). Variable : TAUX_SANS_IMPORT, hors bascule.

import { relireTaux, sauvegarder, aGeneve } from "../../templates/myproperties/gestion/sauvegarde.mjs";
import { ETAT_SHAS } from "../../templates/myproperties/gestion/depot.mjs";

/** Les crons de wrangler.jsonc. */
export const CRONS = { nuitEte: "0 1 * * *", nuitHiver: "0 2 * * *", taux: "30 15 * * 1-5" };
const HEURE_DE_LA_SAUVEGARDE = 3;

/** Vrai quand la base a reçu un import (gestion/serveur.mjs, noterImport). */
async function importee(db) {
  return (await db.prepare("SELECT 1 FROM etat WHERE cle = ?").bind(ETAT_SHAS).first()) !== null;
}

/**
 * Ce qu'un cron demande, à l'instant prévu `quand`. Rend ce qui a été fait : {sauvegarde}, {taux}, ou null.
 * lire : fetch, ou sa doublure dans les tests.
 */
export async function tache(cron, quand, env, lire) {
  const nuit = cron === CRONS.nuitEte || cron === CRONS.nuitHiver;
  if (!nuit && cron !== CRONS.taux) throw new Error(`tâches : cron inconnu (${cron})`);
  if (nuit && aGeneve(quand).heure !== HEURE_DE_LA_SAUVEGARDE) return null;
  if (nuit) {
    const sauvegarde = await sauvegarder(env.ANNONCES, env.PHOTOS, quand);
    console.log(`tâches : sauvegarde ${sauvegarde.cle}, ${sauvegarde.octets} octets, ${sauvegarde.effacees} effacée(s)`);
    return { sauvegarde };
  }
  if (env.TAUX_SANS_IMPORT !== "oui" && !(await importee(env.ANNONCES))) {
    console.log("tâches : la base n'a pas reçu d'import, le taux attend");
    return null;
  }
  return { taux: await relireTaux(env.ANNONCES, lire) };
}

export default {
  async scheduled(controller, env) {
    await tache(controller.cron, new Date(controller.scheduledTime), env);
  },
};
