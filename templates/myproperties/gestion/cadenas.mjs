// VERROUILLER SUR LE SITE, DÉVERROUILLER DANS LA GESTION (Greg, 16.11.2026) : le
// cadenas du site ne fait plus que verrouiller ; le bien disparaît de la grille,
// qui se recompose. Il se déverrouille dans la gestion, page « Biens bloqués ».
// L'API refuse donc « verrouille: false », et la session ne reçoit plus les
// cartes des biens masqués.
//
// Le cadenas des annonces (Greg, 15.11.2026) : « un petit cadenas tout en bas à
// droite de l'annonce de chaque bien ; en cliquant pour le locker et en cliquant
// de nouveau pour le délocker. Avec mot de passe que je peux modifier depuis le
// compte gestion. »
//
// LE MÊME ÉTAT QUE « MASQUÉE ». Verrouiller une carte, c'est masquer l'annonce
// (gestion/annonces.mjs, masquerAnnonce) : un commit de la donnée, au nom du
// premier compte admin, et le site se refait en quelques minutes. Pour que le
// visiteur ne la voie plus tout de suite, la liste des slugs masqués est aussi
// écrite dans R2 (« acces/caches.json ») après chaque commit, par le cadenas, la
// gestion ou Alix. Le worker des trois sites la lit (10 secondes de cache) : il
// retire ces cartes de l'accueil et répond 404 sur leurs fiches. Déverrouiller
// remet l'annonce dans la donnée : elle revient pour le visiteur au
// redéploiement, Greg la voit tout de suite.
//
// LE MOT DE PASSE. Rangé chiffré avec les autres (gestion/acces.mjs,
// « cadenas »), changé dans la gestion (Réglages, administrateurs). Il n'est
// vérifié qu'ici, sur le .ch, qui a GESTION_SECRET : les sites Marbella et Dubaï
// relaient le clic à l'API du .ch (cadenasSite plus bas), sans rien savoir du
// mot de passe. Juste, il ouvre une session : un jeton signé (12 heures au
// plus, lié au mot de passe du moment) que le site garde dans un cookie
// httpOnly, sans durée, effacé à la fermeture du navigateur. Changer le mot de
// passe ferme les sessions ouvertes.
//
// LES ESSAIS, par visiteur (Julien, 15.11.2026). Dix mauvais mots de passe en
// quinze minutes ferment le cadenas pour cette adresse IP seulement : un inconnu
// ne bloque plus Greg. L'adresse est celle que Cloudflare donne au .ch
// (CF-Connecting-IP) ; les clics relayés par Marbella et Dubaï arrivent tous de
// la même adresse, alors le relais joint celle du visiteur, signée avec la clé
// partagée GESTION_ALIX_CLE (en-tête X-Cadenas-Visiteur) : le .ch ne la croit
// que si la signature tient. En plus, cinquante échecs en quinze minutes, toutes
// adresses confondues, ferment le cadenas pour tout le monde (plusieurs adresses
// à la fois). Les adresses ne sont gardées que hachées.
//
// UN MANDAT HORS MARCHÉ n'a pas de carte et ne passe jamais par le cadenas :
// l'API refuse de le verrouiller comme de le déverrouiller, et déverrouiller
// une annonce ne touche jamais à « prive » ni à son mot de passe de mandat.
//
//   POST /api/gestion/cadenas/entrer     {motDePasse}            → {jeton, verrouilles}
//   POST /api/gestion/cadenas/etat       {jeton}                 → {verrouilles}
//   POST /api/gestion/cadenas/basculer   {jeton, slug, verrouille} → {slug, verrouille}

import { CHEMIN_DONNEES, modifierDepot, versJson } from "./depot.mjs";
import { masquerAnnonce, trouverAnnonce } from "./annonces.mjs";
import { empreinte, lireAcces } from "./acces.mjs";
import { egal, maintenant, signer, verifierSignature } from "./signature.mjs";
import { auteurDe, json } from "./serveur.mjs";
import { CLIENT } from "../site.mjs";

export const ROUTE_CADENAS = "/api/gestion/cadenas/";
const CLE_CACHES = "acces/caches.json";
const CLE_ESSAIS = "acces/cadenas-essais.json";
const ESSAIS = 10; // par adresse
const ESSAIS_TOUS = 50; // toutes adresses confondues
const ENTETE_VISITEUR = "X-Cadenas-Visiteur";
const DUREE_VISITEUR = 60;
const MAX_ADRESSES = 500;
const FENETRE = 15 * 60;
const DUREE_JETON = 12 * 3600;
const DUREE_CACHE = 10 * 1000;
const SLUG = /^[a-z0-9-]{1,120}$/;

// ─── La liste des biens cachés (R2) ──────────────────────────────

let cache = { expire: 0, valeur: new Set() };

/** Les slugs masqués, lus dans R2 : vide si rien n'a encore été écrit. */
export async function lireCaches(env) {
  if (cache.expire > Date.now()) return cache.valeur;
  let valeur = new Set();
  if (env.PHOTOS) {
    try {
      const objet = await env.PHOTOS.get(CLE_CACHES);
      if (objet) {
        const lu = JSON.parse(new TextDecoder().decode(await new Response(objet.body).arrayBuffer()));
        valeur = new Set((Array.isArray(lu.slugs) ? lu.slugs : []).filter((s) => SLUG.test(String(s))));
      }
    } catch (e) {
      console.error("caches", e.message);
    }
  }
  cache = { expire: Date.now() + DUREE_CACHE, valeur };
  return valeur;
}

/** Après un commit : la liste des masquées de la donnée, telle quelle, et les biens qu'on vient d'effacer (`effaces`),
 *  dont la carte et la fiche restent sur les sites jusqu'au redéploiement. */
export async function ecrireCaches(env, donnees, effaces = []) {
  if (!env.PHOTOS) return;
  // Un bien archivé (vendu, retiré) ne se remontre jamais par le cadenas.
  const slugs = [...(donnees.masquees || []).filter((a) => !a.archivee).map((a) => a.slug), ...effaces];
  await env.PHOTOS.put(CLE_CACHES, new TextEncoder().encode(JSON.stringify({ slugs })),
    { httpMetadata: { contentType: "application/json" } });
  cache = { expire: Date.now() + DUREE_CACHE, valeur: new Set(slugs) };
}

/** Pour les tests : oublier ce qui a été lu. */
export function oublierCaches() {
  cache = { expire: 0, valeur: new Set() };
}

// ─── L'API, sur le .ch ───────────────────────────────────────────

const cleJeton = (config) => "cadenas:" + config.secret;
const marque = async (motDePasse) => (await empreinte("cadenas:" + motDePasse)).slice(0, 16);

const enCours = (v) => !!v && Number.isInteger(v.debut) && Number.isInteger(v.echecs) && v.debut + FENETRE > maintenant();

/** Les échecs de la fenêtre en cours : tous confondus, et par adresse (hachée). */
async function lireEssais(env) {
  let lu = null;
  try {
    const objet = await env.PHOTOS.get(CLE_ESSAIS);
    lu = objet ? JSON.parse(new TextDecoder().decode(await new Response(objet.body).arrayBuffer())) : null;
  } catch (e) {
    console.error("cadenas", e.message);
  }
  const adresses = {};
  for (const [h, v] of Object.entries((lu && typeof lu.adresses === "object" && lu.adresses) || {})) {
    if (enCours(v)) adresses[h] = { debut: v.debut, echecs: v.echecs };
  }
  return enCours(lu) ? { debut: lu.debut, echecs: lu.echecs, adresses } : { debut: maintenant(), echecs: 0, adresses };
}

async function noterEchec(env, essais, h) {
  const a = essais.adresses[h] || { debut: maintenant(), echecs: 0 };
  const adresses = { ...essais.adresses, [h]: { debut: a.debut, echecs: a.echecs + 1 } };
  const gardees = Object.entries(adresses).sort((x, y) => y[1].debut - x[1].debut).slice(0, MAX_ADRESSES);
  const apres = { debut: essais.debut, echecs: essais.echecs + 1, adresses: Object.fromEntries(gardees) };
  await env.PHOTOS.put(CLE_ESSAIS, new TextEncoder().encode(JSON.stringify(apres)));
}

const cleRelais = (cleAlix) => "cadenas-relais:" + cleAlix;

/** L'adresse du visiteur : celle signée par un relais (Marbella, Dubaï), sinon celle que voit Cloudflare. */
async function adresseVisiteur(request, config) {
  const signee = request.headers.get(ENTETE_VISITEUR);
  if (signee && config.cleAlix && signee.length < 1000) {
    const charge = await verifierSignature(signee, cleRelais(config.cleAlix));
    if (charge && charge.k === "visiteur" && Number.isInteger(charge.exp) && charge.exp > maintenant()
      && typeof charge.ip === "string" && charge.ip) return charge.ip.slice(0, 64);
  }
  return request.headers.get("CF-Connecting-IP") || "inconnue";
}

/** Pour le relais : l'adresse du visiteur, signée avec la clé partagée, valable une minute. */
async function visiteurSigne(request, env) {
  const cle = String(env.GESTION_ALIX_CLE || "");
  const ip = request.headers.get("CF-Connecting-IP");
  if (cle.length < 32 || !ip) return null;
  return signer({ k: "visiteur", ip: ip.slice(0, 64), exp: maintenant() + DUREE_VISITEUR }, cleRelais(cle));
}

async function sessionValide(env, config, jeton) {
  const motDePasse = (await lireAcces(env)).cadenas;
  if (!motDePasse || typeof jeton !== "string" || jeton.length > 1000) return false;
  const charge = await verifierSignature(jeton, cleJeton(config));
  return !!charge && charge.k === "cadenas" && charge.exp > maintenant() && egal(charge.m, await marque(motDePasse));
}

export async function cadenasRoute(request, env, config, github) {
  const action = new URL(request.url).pathname.slice(ROUTE_CADENAS.length);
  if (request.method !== "POST") return json({ erreur: "Introuvable." }, 404);
  if (!env.PHOTOS) return json({ erreur: "Le cadenas n'est pas configuré." }, 503);
  const corps = await request.json().catch(() => null);
  if (!corps || typeof corps !== "object") return json({ erreur: "Requête illisible." }, 400);

  if (action === "entrer") {
    const essais = await lireEssais(env);
    const h = (await empreinte("visiteur:" + await adresseVisiteur(request, config))).slice(0, 24);
    if (essais.echecs >= ESSAIS_TOUS || (essais.adresses[h]?.echecs || 0) >= ESSAIS) {
      return json({ erreur: "Trop d'essais. Réessayez plus tard." }, 429);
    }
    const motDePasse = (await lireAcces(env)).cadenas;
    if (!motDePasse) return json({ erreur: "Le cadenas n'a pas encore de mot de passe." }, 503);
    if (typeof corps.motDePasse !== "string" || !egal(corps.motDePasse, motDePasse)) {
      await noterEchec(env, essais, h);
      return json({ erreur: "Mot de passe incorrect." }, 401);
    }
    const jeton = await signer({ k: "cadenas", m: await marque(motDePasse), exp: maintenant() + DUREE_JETON }, cleJeton(config));
    return json({ jeton, verrouilles: [...await lireCaches(env)] });
  }

  if (!await sessionValide(env, config, corps.jeton)) return json({ erreur: "Session expirée." }, 401);
  if (action === "etat") return json({ verrouilles: [...await lireCaches(env)] });
  if (action !== "basculer") return json({ erreur: "Introuvable." }, 404);

  const slug = String(corps.slug || "");
  if (!SLUG.test(slug) || typeof corps.verrouille !== "boolean") return json({ erreur: "Requête illisible." }, 400);
  if (!corps.verrouille) return json({ erreur: "Un bien se déverrouille dans la gestion, page Biens bloqués." }, 403);
  const admin = config.comptes.find((c) => c.role === "admin") || config.comptes[0];
  let apres = null;
  let deja = false;
  const r = await modifierDepot(config, github, {
    modifier: (textes) => {
      const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
      const { annonce } = trouverAnnonce(donnees, slug);
      if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
      // Un mandat hors marché ne passe jamais par le cadenas, dans un sens ni dans l'autre.
      if (annonce.prive) return { statut: 403, erreur: "Un mandat hors marché se gère dans la gestion." };
      if (annonce.archivee) return { statut: 403, erreur: "Un bien archivé se gère dans la gestion." };
      apres = donnees;
      if (!masquerAnnonce(donnees, annonce, corps.verrouille)) {
        deja = true;
        return { statut: 200, erreur: "deja" };
      }
      return {
        auteur: auteurDe(donnees, { courtier: admin.courtier }),
        fichiers: { [CHEMIN_DONNEES]: versJson(donnees) },
        message: `Annonce ${slug} ${corps.verrouille ? "masquée" : "affichée de nouveau"} par le cadenas du site`,
      };
    },
  });
  if (r.erreur && !deja) return json({ erreur: r.erreur }, r.statut);
  await ecrireCaches(env, apres);
  return json({ slug, verrouille: corps.verrouille });
}

// ─── Sur chacun des trois sites ──────────────────────────────────
//
// GET  /__cadenas          → {session, verrouilles} ; sans cookie, {session: false}
// POST /__cadenas          {motDePasse} : ouvre la session (cookie mp_cadenas)
//                          {slug, verrouille: true} : verrouille (déverrouiller : la gestion)
//
// Les cartes des biens déjà masqués ne sont pas dans la grille publique : la
// chaîne les range dans cadenas/cartes.json (scripts/myproperties-site-marbella.py),
// que le worker ne sert jamais tel quel, seulement ici, à une session ouverte.

export const CHEMIN_CADENAS = "/__cadenas";
export const DOSSIER_CARTES = "/cadenas/";
const COOKIE = "mp_cadenas";
const GESTION = "https://" + CLIENT.gestion.hote;

function cookie(request) {
  for (const morceau of (request.headers.get("Cookie") || "").split(";")) {
    const [cle, ...reste] = morceau.trim().split("=");
    if (cle === COOKIE) return reste.join("=");
  }
  return "";
}

/** `gestionLocale` : la gestion du .ch, appelée sur place ; sinon, l'API du .ch par le réseau. */
export async function cadenasSite(request, env, { admis, gestionLocale }) {
  const url = new URL(request.url);
  if (!await admis()) return json({ erreur: "Accès refusé." }, 401);
  const appeler = async (action, corps) => {
    const base = String(env.CADENAS_API || GESTION).replace(/\/$/, "");
    const entetes = { "Content-Type": "application/json" };
    if (action === "entrer") {
      // L'adresse du visiteur, pour compter ses essais : telle quelle sur place, signée par le relais.
      const ip = request.headers.get("CF-Connecting-IP");
      if (gestionLocale && ip) entetes["CF-Connecting-IP"] = ip;
      const signee = gestionLocale ? null : await visiteurSigne(request, env);
      if (signee) entetes[ENTETE_VISITEUR] = signee;
    }
    const requete = new Request(base + ROUTE_CADENAS + action, {
      method: "POST", headers: entetes, body: JSON.stringify(corps),
    });
    try {
      const r = gestionLocale ? await gestionLocale(requete) : await fetch(requete);
      return { status: r.status, corps: await r.json().catch(() => ({})) };
    } catch (e) {
      console.error("cadenas", e.message);
      return { status: 502, corps: { erreur: "Le cadenas ne répond pas." } };
    }
  };
  const effacer = `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
  const jeton = cookie(request);

  if (request.method === "GET") {
    if (!jeton) return json({ session: false });
    const r = await appeler("etat", { jeton });
    if (r.status !== 200) return avecCookie(json({ session: false }), effacer);
    return json({ session: true, verrouilles: r.corps.verrouilles || [] });
  }
  if (request.method !== "POST") return json({ erreur: "Introuvable." }, 404);
  const origine = request.headers.get("Origin");
  if (origine && origine !== url.origin) return json({ erreur: "Origine refusée." }, 403);
  const corps = await request.json().catch(() => null);
  if (!corps || typeof corps !== "object") return json({ erreur: "Requête illisible." }, 400);

  if ("motDePasse" in corps) {
    const r = await appeler("entrer", { motDePasse: String(corps.motDePasse || "").slice(0, 200) });
    if (r.status !== 200 || !r.corps.jeton) return json({ erreur: r.corps.erreur || "Mot de passe incorrect." }, r.status === 200 ? 502 : r.status);
    return avecCookie(json({ session: true, verrouilles: r.corps.verrouilles || [] }),
      `${COOKIE}=${r.corps.jeton}; Path=/; HttpOnly; Secure; SameSite=Strict`);
  }
  if (!jeton) return json({ erreur: "Session expirée." }, 401);
  const r = await appeler("basculer", { jeton, slug: corps.slug, verrouille: corps.verrouille });
  const reponse = json(r.corps, r.status);
  return r.status === 401 ? avecCookie(reponse, effacer) : reponse;
}

function avecCookie(reponse, valeur) {
  reponse.headers.append("Set-Cookie", valeur);
  return reponse;
}

// ─── Ce que voit le visiteur ─────────────────────────────────────

const ACCUEILS = new Set(["/", "/index", "/index.html", "/en", "/en/", "/en/index", "/en/index.html"]);

/** Le slug de la fiche demandée, dans l'une ou l'autre langue, ou null. */
export function ficheDe(chemin) {
  const m = /^(?:\/en)?\/property\/([a-z0-9-]+?)(?:\.html)?\/?$/.exec(chemin);
  return m ? m[1] : null;
}

/** La page, sans les cartes des biens cachés si c'est un accueil. lire : la lecture de leur liste (lireCaches), que le
 *  worker minute. */
export async function sansBiensCaches(reponse, env, url, lire = () => lireCaches(env)) {
  if (!ACCUEILS.has(url.pathname) || reponse.status !== 200 || !(reponse.headers.get("Content-Type") || "").includes("text/html")) return reponse;
  const caches = await lire();
  // Jamais d'empreinte (ETag) sur l'accueil, même sans bien caché (relecture du 17.11.2026) : sinon le navigateur
  // garde l'accueil d'avant, et la carte d'un bien qu'on vient de cacher revient par un « pas modifié » (304).
  const entetes = new Headers(reponse.headers);
  entetes.delete("ETag");
  entetes.delete("Last-Modified");
  entetes.set("Cache-Control", "no-cache");
  if (!caches.size) return new Response(reponse.body, { status: 200, headers: entetes });
  const html = (await reponse.text()).replace(
    /<a\b[^>]*\bclass="mb-carte\b[^"]*"[^>]*\bhref="property\/([a-z0-9-]+)"[^>]*>[\s\S]*?<\/a>/g,
    (carte, slug) => (caches.has(slug) ? "" : carte));
  entetes.delete("Content-Length");
  return new Response(html, { status: 200, headers: entetes });
}
