// Les essais de mot de passe, comptés avant d'être vérifiés (relecture de sécurité du 23.12.2026) : la fiche d'un bien
// (verrou des fiches, mandats hors marché), le mot de passe commun d'un site et la porte d'un site public, la
// connexion à la gestion, le cadenas des annonces ; et les demandes d'information d'un visiteur.
//
// Dans D1, par gestion/compteurs.mjs : une écriture atomique par essai, sans lecture avant. Mille essais envoyés
// ensemble ne passent jamais sous le plafond, ce que le compteur rangé dans R2 (« acces/biens-essais.json », lu puis
// écrit) laissait faire. Un essai qui n'était pas un échec se rend (libererEssai) : seuls les échecs restent comptés.
// Les adresses ne sont gardées que hachées (en HMAC avec ACCES_SECRET quand il est réglé), une adresse IPv6 par son
// /64, d'où qu'elle vienne (CF-Connecting-IP ou le relais du cadenas).
//
// Sans la liaison COMPTEURS, ou si D1 ne répond pas : le repli en mémoire de compteurs.mjs, par isolat. Sauf pour les
// biens, dont les mots de passe sont courts : si la base liée ne répond pas, leur porte se ferme (elle n'est jamais
// ouverte en silence, sans plafond commun).
// Importé par _worker.js, serveur.mjs, cadenas.mjs et demandes.mjs, jamais servi.

import { ajouter, retirer } from "./compteurs.mjs";
import { adresseDe, normaliserAdresse } from "./personnes.mjs";
import { hmacHex } from "./signature.mjs";

const QUART_D_HEURE = 15 * 60;
const HEURE = 3600;
// Par genre : la fenêtre (secondes) et les plafonds. « adresse » : cette adresse seule ; « paire » : ce compte depuis
// cette adresse ; « tous » : toutes adresses confondues, la porte se ferme alors à tout le monde le temps de la fenêtre.
const GENRES = {
  // Un mot de passe de bien est court (un mot et quatre chiffres).
  bien: { fenetre: QUART_D_HEURE, adresse: 10, tous: 200, strict: true },
  // Le mot de passe commun d'un site, la porte d'un site public.
  site: { fenetre: QUART_D_HEURE, adresse: 10 },
  // La connexion à la gestion : jamais de plafond pour tous, ni par compte seul, qui fermerait la gestion à Greg.
  gestion: { fenetre: QUART_D_HEURE, adresse: 10, paire: 5 },
  cadenas: { fenetre: QUART_D_HEURE, adresse: 10, tous: 50 },
  // Les demandes d'information : chacune écrit dans R2. Pas de plafond pour tous, qui refuserait un vrai visiteur
  // pendant qu'un tiers insiste : c'est l'avis à Greg qui est borné (avisDeDemandePermis).
  demande: { fenetre: HEURE, adresse: 5 },
};
// Les avis de demande à Greg (WhatsApp, par Alix), tous sites confondus : cent par heure. Au-delà, les demandes
// restent rangées dans R2 et lisibles dans la gestion, sans avis.
const AVIS_DE_DEMANDE = 100;

async function hache(env, texte) {
  const secret = String(env.ACCES_SECRET || "");
  if (secret.length >= 32) return (await hmacHex("essai:" + texte, secret)).slice(0, 24);
  const octets = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("essai:" + texte));
  return Array.from(new Uint8Array(octets)).slice(0, 12).map((o) => o.toString(16).padStart(2, "0")).join("");
}

/** Un essai de plus, compté avant la vérification : rend la réservation (à rendre par libererEssai si l'essai n'était
 *  pas un échec), ou null si la porte est fermée à ce visiteur. `adresse` : celle du visiteur quand elle ne vient pas
 *  de CF-Connecting-IP (le relais du cadenas) ; `qui` : le compte visé, pour le plafond par paire.
 *  L'adresse est comptée d'abord : une adresse déjà fermée n'écrit ni le compteur de la paire (une ligne de plus par
 *  compte essayé), ni celui de tous, et ne ferme donc pas la porte aux autres en insistant. */
export async function reserverEssai(request, env, genre, { adresse, qui = "" } = {}) {
  const g = GENRES[genre];
  const options = { strict: !!g.strict };
  const ha = await hache(env, adresse === undefined ? adresseDe(request) : normaliserAdresse(adresse));
  const cles = [`e:${genre}:a:${ha}`];
  const parAdresse = await ajouter(env, cles, g.fenetre, options);
  if (!parAdresse || parAdresse[0] > g.adresse) return null;
  if (g.paire) {
    const paire = `e:${genre}:p:${await hache(env, `${String(qui).toLowerCase()}|${ha}`)}`;
    const [n] = await ajouter(env, [paire], g.fenetre);
    cles.push(paire);
    if (n > g.paire) return null;
  }
  if (g.tous) {
    const tous = `e:${genre}:t`;
    const n = await ajouter(env, [tous], g.fenetre, options);
    // Fermée à tous : cet essai n'a pas été vérifié, il ne compte pas contre son adresse.
    if (!n || n[0] > g.tous) {
      await retirer(env, cles, g.fenetre);
      return null;
    }
    cles.push(tous);
  }
  return { cles, fenetre: g.fenetre };
}

/** L'essai réservé n'était pas un échec : il ne compte plus. */
export async function libererEssai(env, essai) {
  if (!essai?.cles?.length) return;
  await retirer(env, essai.cles, essai.fenetre);
}

/** Une demande de plus à annoncer à Greg : false au-delà de cent par heure, tous sites confondus. */
export async function avisDeDemandePermis(env) {
  const [n] = await ajouter(env, ["e:demande:avis"], HEURE);
  if (n === AVIS_DE_DEMANDE + 1) console.error("demandes : plus de cent en une heure, les suivantes sont rangées sans avis");
  return n <= AVIS_DE_DEMANDE;
}
