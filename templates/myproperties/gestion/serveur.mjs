// La gestion des annonces — connexion des courtiers et enregistrement.
//
// Importé par _worker.js, jamais servi : le worker refuse tout chemin
// /gestion/*.mjs.
//
// LA DONNÉE. La source unique reste config/myproperties-objets.json, dans le
// dépôt GitHub du site. La gestion la lit et l'écrit par l'API GitHub : chaque
// enregistrement est un commit signé du nom du courtier. Le déploiement
// (.github/workflows/deploy-myproperties.yml) régénère alors le site et le
// republie. Rien n'est stocké ailleurs : pas de base à synchroniser, et
// l'historique des annonces est celui du dépôt.
//
// LES COMPTES. Variable GESTION_COMPTES, un tableau JSON :
//   [{"courtier":"gregory-lyonnet","email":"gregory@…","role":"admin",
//     "hash":"pbkdf2-sha256$100000$<sel>$<empreinte>"}]
// Le hash se fabrique avec scripts/gestion-compte.mjs. Un courtier modifie
// ses annonces ; un compte « admin » modifie toutes les annonces.
// GESTION_COMPTES_EQUIPE, même forme, facultative : les comptes de l'équipe
// MEGGA, ajoutés sans réécrire GESTION_COMPTES (voir comptesEquipe).
//
// LES AUTRES VARIABLES (Cloudflare Pages → Settings → Environment variables,
// en cochant « Encrypt ») :
//   GESTION_SECRET        clé de signature des sessions, au moins 32 caractères
//   GESTION_GITHUB_TOKEN  jeton GitHub à grain fin, « Contents: read and write »
//                         sur le seul dépôt du site
//   GESTION_DEPOT         facultatif, « megga/fourseasonsproperties » par défaut
//   GESTION_BRANCHE       facultatif, « main » par défaut
//   GESTION_GITHUB_API    facultatif, pour les essais locaux contre une fausse API
//   ANNONCES_SOURCE       facultatif, « git » par défaut ; « d1 » lit et écrit la
//                         base liée sous ANNONCES (gestion/depot.mjs)
//   ANNONCES_EXPORT_GIT   « 1 » : en D1, chaque écriture est suivie d'un commit
//                         de l'état complet, pendant la transition
//
// ALIX. L'agente WhatsApp (Worker fourseasons-alix, dossier alix/) agit au nom d'un courtier
// sans cookie : elle présente une clé, « Authorization: Bearer <clé> », et
// l'adresse du compte au nom duquel elle agit, « X-Gestion-Compte: <e-mail> ».
//   GESTION_ALIX_CLE      la clé partagée avec Alix, au moins 32 caractères
//   GESTION_ALIX_COMPTES  les adresses des comptes au nom desquels Alix peut
//                         agir, séparées par des virgules ; chacune doit aussi
//                         figurer dans GESTION_COMPTES
// Sans ces deux variables, aucune clé n'ouvre la gestion. Alix a ensuite les
// droits du compte : un courtier, ses annonces ; un admin, toutes.
// Pendant un tour du panneau de la gestion, le noyau ajoute « x-alix-tour: <32 hexadécimaux> » : un prix changé
// (PUT /annonces/<slug>, ecrireAnnonce) ou une visibilité changée par Alix est alors noté dans alix_actions
// (gestion/alix-actions.mjs). Sans cet en-tête (WhatsApp), rien de neuf n'est écrit et la réponse ne change pas.
//
// LE FICHIER DES ANNONCES. scripts/annonces.mjs le tire de D1 et le repousse (tâche 15), avec un jeton,
// « Authorization: Jeton <jeton> », et l'adresse d'un compte administrateur, « X-Gestion-Compte: <e-mail> ».
//   GESTION_JETON         le jeton du script, au moins 32 caractères, ni la clé d'Alix ni GESTION_SECRET ;
//                         il n'ouvre que GET et PUT /api/gestion/annonces/fichier, et ces deux routes
//                         n'acceptent que lui
//
// LES FICHIERS. Photos et PDF vont dans le bucket R2 lié au projet sous le
// nom PHOTOS (cf. gestion/actions.mjs) ; sans cette liaison, leur dépôt
// répond 503.
//
// Sans GESTION_COMPTES ni GESTION_SECRET, la gestion répond 503 : une
// configuration incomplète ne doit jamais ouvrir la porte.

import { CHANGEE, CHEMIN_DONNEES, CHEMINS_D1, SITES, exporterVersGit, lire, modifierDepot, noterImport, versJson } from "./depot.mjs";
import { RESTE, chargerD1, conflitsDepuis, lireD1, preparer, versionDuJeton } from "./annonces-d1.mjs";
import { actions, documentGestion, imageGestion, videoGestion } from "./actions.mjs";
import { SLUGS_RESERVES, choix, genreDuFichier, resumesAnglais, trouverAnnonce } from "./annonces.mjs";
import { nomsSuisses } from "./communes.mjs";
import { changerReference } from "./references.mjs";
import { appliquerBien } from "./bien.mjs";
import { completerAnglais, ecrireOrigine, TITRE_MAX } from "./traduction.mjs";
import { ROUTE_CADENAS, cadenasRoute } from "./cadenas.mjs";
import { estUneRelecture } from "./notes.mjs";
import { egal, maintenant, signer, verifierMotDePasse, verifierSignature } from "./signature.mjs";
import { allumes, indexAvecModules, moduleDe } from "./modules.mjs";
import { estUneRelectureDuPanneau, FICHIERS_DU_PANNEAU, MODULE_PANNEAU, panneauOuvert } from "./alix-panneau.mjs";
import { comptesDesEnvois, FICHIERS_DES_ENVOIS, MODULE_ENVOIS, ROUTES_DE_LA_LISTE } from "./envois-comptes.mjs";
import { comptesDeLEnvoiMatch, FICHIERS_DE_L_ENVOI_MATCH, MODULE_ENVOI_MATCH } from "./envoi-match-comptes.mjs";
import { TOUR, noterAction, prixRange } from "./alix-actions.mjs";
import { alixLitUnDepot } from "./alix-pieces.mjs";
import { libererEssai, reserverEssai } from "./essais.mjs";
import { CLIENT } from "../site.mjs";
export { empreinte, fabriquerHash, signer } from "./signature.mjs";

export const PREFIXE_GESTION = "/gestion";
export const PREFIXE_API = "/api/gestion";
const COOKIE = "mp_gestion";
// Fermée après 15 minutes sans activité (Greg, 15.11.2026 ; 15 minutes au lieu
// de 5 depuis le 09.12.2026) : chaque requête de la session la prolonge de
// 15 minutes (un nouveau cookie) ; l'application signale l'activité de la page
// (clavier, souris) par /gestion/session, et se renvoie elle-même à la
// connexion au bout de 15 minutes d'inactivité.
export const DUREE_SESSION = 15 * 60;
// Greg n'est plus déconnecté pour inactivité (Julien, 14.12.2026) : sa session dure 30 jours, prolongée de même à
// chaque requête. Les autres comptes gardent les 15 minutes.
export const DUREE_SANS_FIN = 30 * 24 * 3600;
const SANS_DECONNEXION = new Set(["gregory-lyonnet"]);
export const dureeSession = (courtier) => (SANS_DECONNEXION.has(courtier) ? DUREE_SANS_FIN : DUREE_SESSION);

// ─── Aiguillage ──────────────────────────────────────────────────

export function relevantDeLaGestion(chemin) {
  return (
    chemin === PREFIXE_GESTION ||
    chemin.startsWith(PREFIXE_GESTION + "/") ||
    chemin.startsWith(PREFIXE_API + "/")
  );
}

export async function gestion(request, env, { github = appelGithub, attendre, modules } = {}) {
  const url = new URL(request.url);
  const chemin = url.pathname;

  // Le code serveur et le marqueur de la chaîne ne se servent pas.
  if (/\.mjs$/.test(chemin) || chemin.endsWith("/.autonome")) {
    return new Response("Introuvable", { status: 404 });
  }

  const config = configuration(env, modules);
  if (!config) {
    return texte("La gestion n'est pas encore configurée.", 503);
  }
  // L'export vers Git part après la réponse quand l'appelant fournit `attendre` ; sinon
  // (le cadenas du site), modifierDepot l'attend avant de rendre (gestion/depot.mjs).
  if (attendre) config.attendre = attendre;
  else attendre = () => {};

  // Les polices, la page de connexion et de quoi poser la gestion sur l'écran d'accueil (icônes, manifeste) se servent
  // sans session : le téléphone les lit avant toute connexion. decor/ : le dessin et la vidéo de la page de connexion.
  if (chemin.startsWith(PREFIXE_GESTION + "/polices/") || chemin.startsWith(PREFIXE_GESTION + "/icones/") || chemin === PREFIXE_GESTION + "/manifest.webmanifest") {
    return env.ASSETS.fetch(request);
  }
  if (chemin.startsWith(PREFIXE_GESTION + "/decor/")) return decor(request, env);
  if (chemin === PREFIXE_GESTION + "/connexion") {
    return request.method === "POST"
      ? connexion(request, env, config)
      : pagePrivee(await env.ASSETS.fetch(new Request(new URL(PREFIXE_GESTION + "/connexion.html", url))));
  }
  // La fenêtre de connexion du site demande si la session est ouverte, pour
  // dire « Vous êtes connecté » plutôt que redemander le mot de passe.
  if (chemin === PREFIXE_GESTION + "/session") {
    const ouverte = await lireSession(request, config);
    const connecte = Boolean(ouverte && ouverte.via !== "alix");
    // La durée dit à l'application quand se renvoyer à la connexion (app/api.js).
    return connecte ? prolonger(json({ connecte, duree: dureeSession(ouverte.courtier) }), ouverte, config) : json({ connecte });
  }
  // « Se déconnecter » poste (la gestion, les pages publiques) : le serveur efface aussi les brouillons de ce
  // navigateur (app/brouillons.js), un poste partagé ne garde aucun client. « storage » laisse les cookies ; sur
  // l'adresse de la gestion, l'application ne garde rien d'autre dans le stockage. La fin pour inactivité arrive en GET (app/api.js)
  // et garde les brouillons.
  if (chemin === PREFIXE_GESTION + "/deconnexion") {
    return new Response(null, {
      status: 303,
      headers: {
        Location: PREFIXE_GESTION + "/connexion",
        "Set-Cookie": `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`,
        "Cache-Control": "no-store",
        ...(request.method === "POST" ? { "Clear-Site-Data": '"storage"' } : {}),
      },
    });
  }

  // La route d'un module éteint (gestion/modules.mjs) : 404, comme une route inconnue, avant le cadenas, la session et
  // la lecture du corps (décision 11b.4).
  if (chemin.startsWith(PREFIXE_API + "/")) {
    const duModule = moduleDe(chemin.slice(PREFIXE_API.length));
    if (duModule && !config.modules.has(duModule)) return json({ erreur: "Introuvable." }, 404);
  }

  // Le cadenas des annonces (gestion/cadenas.mjs) : son propre mot de passe, sans session.
  if (chemin.startsWith(ROUTE_CADENAS)) return cadenasRoute(request, env, config, github);

  const session = await lireSession(request, config);
  if (!session) {
    if (chemin.startsWith(PREFIXE_API + "/")) return json({ erreur: "Session expirée." }, 401);
    return new Response(null, {
      status: 303,
      headers: { Location: PREFIXE_GESTION + "/connexion", "Cache-Control": "no-store" },
    });
  }

  // Le module envois allumé ne s'ouvre qu'aux comptes de sa liste (gestion/envois-comptes.mjs) : pour les autres, il
  // quitte les modules de cette requête, et tout ce qui suit répond comme s'il était éteint. La liste ne se lit que
  // pour les routes et les fichiers qui en dépendent.
  if (config.modules.has(MODULE_ENVOIS)) {
    const route = chemin.startsWith(PREFIXE_API + "/") ? chemin.slice(PREFIXE_API.length) : null;
    const utile = route ? ROUTES_DE_LA_LISTE.test(route)
      : PAGES_DES_MODULES.includes(chemin) || FICHIERS_DES_ENVOIS.includes(chemin);
    config.comptesEnvois = utile ? await comptesDesEnvois(env) : new Set();
    if (!config.comptesEnvois.has(session.courtier)) {
      config.modules = new Set([...config.modules].filter((m) => m !== MODULE_ENVOIS));
      config.envoisFermes = true;
      if (route && moduleDe(route) === MODULE_ENVOIS) return json({ erreur: "Introuvable." }, 404);
    }
  }

  // L'envoi depuis Match (gestion/envoi-match-comptes.mjs) : le même verrou, avec sa propre liste.
  if (config.modules.has(MODULE_ENVOI_MATCH)) {
    const route = chemin.startsWith(PREFIXE_API + "/") ? chemin.slice(PREFIXE_API.length) : null;
    const utile = route ? ROUTES_DE_LA_LISTE.test(route)
      : PAGES_DES_MODULES.includes(chemin) || FICHIERS_DE_L_ENVOI_MATCH.includes(chemin);
    if (!utile || !(await comptesDeLEnvoiMatch(env)).has(session.courtier)) {
      config.modules = new Set([...config.modules].filter((m) => m !== MODULE_ENVOI_MATCH));
      config.envoiMatchFerme = true;
      if (route && moduleDe(route) === MODULE_ENVOI_MATCH) return json({ erreur: "Introuvable." }, 404);
    }
  }

  // Le module alix-panneau allumé ne s'ouvre qu'aux comptes de sa liste (gestion/alix-panneau.mjs) : pour les autres,
  // sa route répond comme celle d'un module éteint, plus haut, sans prolonger la session. Une seule exception : Alix lit
  // un dépôt du panneau (GET /alix/pieces/<id>) au nom d'un compte dont le panneau est ouvert (gestion/alix-pieces.mjs).
  if (chemin.startsWith(PREFIXE_API + "/") && moduleDe(chemin.slice(PREFIXE_API.length)) === MODULE_PANNEAU
    && !(await panneauOuvert(env, config, session)) && !(await alixLitUnDepot(request, env, config, session, chemin.slice(PREFIXE_API.length)))) {
    return json({ erreur: "Introuvable." }, 404);
  }

  if (chemin.startsWith(PREFIXE_API + "/")) {
    const reponse = await api(request, env, config, session, github, attendre);
    // La relecture des notes, chaque seconde tant que l'écran est visible, ne prolonge pas la session (gestion/notes.mjs),
    // ni celle du fil d'Alix par le panneau, toutes les 30 s (gestion/alix-panneau.mjs).
    const route = chemin.slice(PREFIXE_API.length);
    return estUneRelecture(request, route) || estUneRelectureDuPanneau(request, route) ? reponse : prolonger(reponse, session, config);
  }

  // Les photos du site, sous le chemin relatif qu'emploie l'application.
  if (chemin.startsWith(PREFIXE_GESTION + "/images/")) {
    return imageGestion(env, new Request(new URL(chemin.slice(PREFIXE_GESTION.length), url)));
  }
  // Les PDF des annonces, pour les voir avant de les envoyer.
  if (chemin.startsWith(PREFIXE_GESTION + "/documents/")) {
    let nom = "";
    try { nom = decodeURIComponent(chemin.slice(PREFIXE_GESTION.length + "/documents/".length)); } catch {}
    return documentGestion(env, nom);
  }
  // Les vidéos déposées, pour leur vignette et leur aperçu, par morceaux (Range) comme sur le site.
  if (chemin.startsWith(PREFIXE_GESTION + "/videos/")) {
    let nom = "";
    try { nom = decodeURIComponent(chemin.slice(PREFIXE_GESTION.length + "/videos/".length)); } catch {}
    return videoGestion(env, request, nom);
  }
  if (chemin === PREFIXE_GESTION) {
    return new Response(null, { status: 308, headers: { Location: PREFIXE_GESTION + "/" } });
  }
  // Le panneau d'Alix fermé à ce compte, ou éteint : ses fichiers sont introuvables, et la page, gestion/client.json
  // répondent comme le déploiement du module éteint (gestion/alix-panneau.mjs).
  // La liste n'est lue que pour ces chemins, pas pour chaque script de app/. Les envois fermés à ce compte : de même.
  const fermeEnvois = config.envoisFermes === true, fermeEnvoiMatch = config.envoiMatchFerme === true;
  const fermePanneau = (FICHIERS_DU_PANNEAU.includes(chemin) || (config.modules.has(MODULE_PANNEAU) && PAGES_DES_MODULES.includes(chemin)))
    && !(await panneauOuvert(env, config, session));
  if ((fermePanneau && FICHIERS_DU_PANNEAU.includes(chemin)) || (fermeEnvois && FICHIERS_DES_ENVOIS.includes(chemin))
    || (fermeEnvoiMatch && FICHIERS_DE_L_ENVOI_MATCH.includes(chemin))) {
    return new Response("Introuvable", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const page = pagePrivee(fermePanneau || ((fermeEnvois || fermeEnvoiMatch) && PAGES_DES_MODULES.includes(chemin))
    ? await sansModules(request, env, config, chemin,
      [...(fermePanneau ? [MODULE_PANNEAU] : []), ...(fermeEnvois ? [MODULE_ENVOIS] : []), ...(fermeEnvoiMatch ? [MODULE_ENVOI_MATCH] : [])])
    : await env.ASSETS.fetch(request));
  // Les scripts et styles de app/ se gardent, mais le navigateur redemande s'ils ont changé (un 304 sans
  // corps sinon) : environ 250 Ko de moins à chaque ouverture (audit du 17.12.2026). Les pages, jamais.
  if (chemin.startsWith(PREFIXE_GESTION + "/app/")) page.headers.set("Cache-Control", "private, no-cache");
  return prolonger(page, session, config);
}

/** Ce qu'un module fermé à un compte (alix-panneau, envois, envoi-match) change, hors de ses fichiers : la page et gestion/client.json. */
const PAGES_DES_MODULES = [PREFIXE_GESTION + "/", PREFIXE_GESTION + "/index.html", PREFIXE_GESTION + "/client.json"];

/** La réponse du déploiement telle que ces modules éteints la donneraient : la page HTML sans leurs lignes
 *  (indexAvecModules, comme scripts/site-config.mjs), gestion/client.json sans eux, écrit comme
 *  site-config.mjs l'écrit. Sans les en-têtes conditionnels : un 304 rendrait la page gardée d'un compte de la liste. */
async function sansModules(request, env, config, chemin, fermes) {
  const entetes = new Headers(request.headers);
  for (const e of ["If-None-Match", "If-Modified-Since"]) entetes.delete(e);
  const reponse = await env.ASSETS.fetch(new Request(request, { headers: entetes }));
  const html = (reponse.headers.get("Content-Type") || "").includes("text/html");
  const client = chemin === PREFIXE_GESTION + "/client.json";
  if (reponse.status !== 200 || (!html && !client)) return reponse;
  let corps = await reponse.text();
  if (html) corps = indexAvecModules(corps, [...config.modules].filter((m) => !fermes.includes(m)));
  else {
    try {
      const lu = JSON.parse(corps);
      if (Array.isArray(lu?.modules)) lu.modules = lu.modules.filter((m) => !fermes.includes(m));
      corps = JSON.stringify(lu, null, 2) + "\n";
    } catch {}
  }
  const sortie = new Headers(reponse.headers);
  for (const e of ["Content-Length", "ETag", "Last-Modified"]) sortie.delete(e);
  return new Response(corps, { status: 200, headers: sortie });
}

/** Le cookie d'une session ouverte : valable DUREE_SESSION secondes (DUREE_SANS_FIN pour Greg). */
async function cookieSession(courtier, config) {
  const duree = dureeSession(courtier);
  const jeton = await signer({ c: courtier, exp: maintenant() + duree }, config.secret);
  return `${COOKIE}=${jeton}; Path=/; Max-Age=${duree}; HttpOnly; Secure; SameSite=Strict`;
}

/** Une requête de la session la prolonge (pas celles d'Alix ni du script des annonces, qui n'ont pas de cookie). */
async function prolonger(reponse, session, config) {
  if (!session || session.via) return reponse;
  const r = new Response(reponse.body, reponse);
  r.headers.append("Set-Cookie", await cookieSession(session.courtier, config));
  return r;
}

/** GESTION_JETON s'il fait 32 caractères au moins et ne vaut ni la clé d'Alix ni GESTION_SECRET, sinon "" : un
 *  secret réemployé ouvrirait le fichier des annonces à qui détient l'autre. */
function jetonDuFichier(env) {
  const jeton = String(env.GESTION_JETON || "");
  if (jeton.length < 32 || jeton === String(env.GESTION_ALIX_CLE || "") || jeton === String(env.GESTION_SECRET || "")) return "";
  return jeton;
}

/** GESTION_COMPTES_EQUIPE : les comptes de l'équipe MEGGA (Julien), même forme que GESTION_COMPTES, ajoutés à ceux du
 * client sans réécrire son secret, qui ne se relit pas (18.12.2026). Absente, illisible ou mal formée : aucun compte de
 * plus, et ceux de GESTION_COMPTES gardent la main. Une entrée sans courtier, e-mail ou empreinte est écartée, comme
 * celle qui reprend le courtier ou l'e-mail d'un compte du client : elle ne parle jamais à sa place. */
function comptesEquipe(env, duClient) {
  let equipe;
  try {
    equipe = JSON.parse(env.GESTION_COMPTES_EQUIPE || "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(equipe)) return [];
  const courtiers = new Set(duClient.map((c) => c?.courtier));
  const emails = new Set(duClient.map((c) => String(c?.email || "").toLowerCase()));
  return equipe.filter((c) => c && typeof c === "object" && typeof c.courtier === "string" && c.courtier
    && typeof c.email === "string" && c.email && typeof c.hash === "string" && c.hash
    && !courtiers.has(c.courtier) && !emails.has(c.email.toLowerCase()));
}

/** `modules` : les modules allumés, ceux de site.mjs par défaut ; un test passe les siens (décision 11b.7). */
function configuration(env, modules = CLIENT.modules) {
  let comptes;
  try {
    comptes = JSON.parse(env.GESTION_COMPTES || "null");
  } catch {
    return null;
  }
  const secret = env.GESTION_SECRET || "";
  if (!Array.isArray(comptes) || !comptes.length || secret.length < 32) return null;
  comptes = [...comptes, ...comptesEquipe(env, comptes)];
  // Absente ou vide, « git » ou « d1 », rien d'autre : une valeur mal écrite (« D1 », une espace)
  // ferme la porte plutôt que de lire Git en silence.
  const valeur = env.ANNONCES_SOURCE ?? "";
  if (!["", "git", "d1"].includes(valeur)) return null;
  const source = valeur === "d1" ? "d1" : "git";
  // D1 demandé sans base liée : la porte reste fermée plutôt que de lire Git en silence.
  if (source === "d1" && !env.ANNONCES) return null;
  return {
    comptes,
    secret,
    jeton: env.GESTION_GITHUB_TOKEN || "",
    depot: env.GESTION_DEPOT || CLIENT.depot,
    branche: env.GESTION_BRANCHE || "main",
    apiGithub: env.GESTION_GITHUB_API || "https://api.github.com",
    cleAlix: String(env.GESTION_ALIX_CLE || "").length >= 32 ? String(env.GESTION_ALIX_CLE) : "",
    comptesAlix: String(env.GESTION_ALIX_COMPTES || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean),
    jetonFichier: jetonDuFichier(env),
    source,
    db: env.ANNONCES || null,
    exportGit: env.ANNONCES_EXPORT_GIT === "1",
    sites: SITES,
    modules: allumes({ modules }),
  };
}

// ─── Connexion ───────────────────────────────────────────────────

async function connexion(request, env, config) {
  const form = await request.formData();
  const email = String(form.get("email") || "").trim().toLowerCase();
  const motDePasse = String(form.get("pass") || "");
  const compte = config.comptes.find((c) => String(c.email || "").toLowerCase() === email);
  // La fenêtre de connexion du site poste en arrière-plan et attend du JSON,
  // pour afficher « Connexion en cours », puis « Vous êtes connecté ». Le
  // formulaire de /gestion/connexion, sans JavaScript, garde ses redirections.
  const enJson = (request.headers.get("Accept") || "").includes("application/json");

  // L'essai est compté avant d'être vérifié (gestion/essais.mjs) : cinq échecs en quinze minutes sur un compte depuis
  // une adresse, ou dix depuis une adresse, ferment la connexion à cette adresse. Jamais à un compte entier : un tiers
  // ne ferme pas la gestion à Greg.
  const essai = await reserverEssai(request, env, "gestion", { qui: email });
  if (!essai) {
    if (enJson) return json({ erreur: "Trop d'essais. Réessayez plus tard." }, 429);
    return new Response(null, {
      status: 303,
      headers: { Location: PREFIXE_GESTION + "/connexion?erreur=1", "Cache-Control": "no-store" },
    });
  }

  // On vérifie même sans compte, contre une empreinte factice : la durée de
  // la réponse ne doit pas dire si l'adresse existe.
  const ok = await verifierMotDePasse(
    motDePasse,
    compte ? compte.hash : "pbkdf2-sha256$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
  if (!compte || !ok) {
    if (enJson) return json({ erreur: "Adresse ou mot de passe incorrect." }, 401);
    return new Response(null, {
      status: 303,
      headers: { Location: PREFIXE_GESTION + "/connexion?erreur=1", "Cache-Control": "no-store" },
    });
  }
  await libererEssai(env, essai);
  const cookie = await cookieSession(compte.courtier, config);
  if (enJson) {
    const r = json({ ok: true, suite: PREFIXE_GESTION + "/" });
    r.headers.set("Set-Cookie", cookie);
    return r;
  }
  return new Response(null, {
    status: 303,
    headers: {
      Location: PREFIXE_GESTION + "/",
      "Set-Cookie": cookie,
      "Cache-Control": "no-store",
    },
  });
}

async function lireSession(request, config) {
  const autorisation = request.headers.get("Authorization") || "";
  if (autorisation.startsWith("Bearer ")) return sessionAlix(request, config, autorisation.slice(7).trim());
  if (autorisation.startsWith("Jeton ")) return sessionJeton(request, config, autorisation.slice(6).trim());
  const entete = request.headers.get("Cookie") || "";
  for (const morceau of entete.split(";")) {
    const [cle, ...reste] = morceau.trim().split("=");
    if (cle !== COOKIE) continue;
    const charge = await verifierSignature(reste.join("="), config.secret);
    if (!charge || !(charge.exp > maintenant())) return null;
    const compte = config.comptes.find((c) => c.courtier === charge.c);
    return compte ? { courtier: compte.courtier, role: compte.role === "admin" ? "admin" : "courtier" } : null;
  }
  return null;
}

/** Alix, au nom d'un compte de GESTION_ALIX_COMPTES : la clé ET l'adresse. */
function sessionAlix(request, config, cle) {
  if (!config.cleAlix || !egal(cle, config.cleAlix)) return null;
  const email = String(request.headers.get("X-Gestion-Compte") || "").trim().toLowerCase();
  if (!email || !config.comptesAlix.includes(email)) return null;
  const compte = config.comptes.find((c) => String(c.email || "").toLowerCase() === email);
  if (!compte) return null;
  const session = { courtier: compte.courtier, role: compte.role === "admin" ? "admin" : "courtier", via: "alix" };
  // Le tour du panneau (x-alix-tour, envoyé par le noyau pendant un tour de /site/conversation) : il ne sert qu'à
  // marquer les gestes d'Alix (gestion/alix-actions.mjs). Non énumérable : `moi` de /donnees et /resume reste tel quel.
  const tour = request.headers.get("x-alix-tour");
  if (tour !== null && TOUR.test(tour)) Object.defineProperty(session, "tour", { value: tour, enumerable: false });
  return session;
}

/** scripts/annonces.mjs, au nom d'un compte de GESTION_COMPTES : le jeton ET l'adresse, pour le seul fichier des
 *  annonces, en GET et en PUT. La route refuse ensuite un compte qui n'est pas administrateur. */
function sessionJeton(request, config, jeton) {
  if (!config.jetonFichier || !egal(jeton, config.jetonFichier)) return null;
  if (new URL(request.url).pathname !== PREFIXE_API + ROUTE_FICHIER || !["GET", "PUT"].includes(request.method)) return null;
  const email = String(request.headers.get("X-Gestion-Compte") || "").trim().toLowerCase();
  const compte = email && config.comptes.find((c) => String(c.email || "").toLowerCase() === email);
  return compte ? { courtier: compte.courtier, role: compte.role === "admin" ? "admin" : "courtier", via: "jeton" } : null;
}

// ─── API ─────────────────────────────────────────────────────────

async function api(request, env, config, session, github, attendre) {
  const url = new URL(request.url);
  const route = url.pathname.slice(PREFIXE_API.length);

  // Contre une requête forgée depuis un autre site : le cookie est déjà
  // SameSite=Strict, on exige en plus une origine identique pour toute
  // écriture. Alix, elle, n'a pas de cookie : sa clé suffit.
  if (request.method !== "GET" && session.via !== "alix") {
    const origine = request.headers.get("Origin");
    if (origine && origine !== url.origin) return json({ erreur: "Origine refusée." }, 403);
  }

  if (route === "/donnees" && request.method === "GET") {
    const { textes, shas } = await lire(config, github);
    const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
    return json({
      moi: session,
      sha: shas[CHEMIN_DONNEES],
      courtiers: donnees.courtiers,
      choix: choix(donnees),
      // Pour la saisie d'une commune : toutes celles de Suisse, pas seulement celles du site.
      communesSuisses: nomsSuisses(),
      // Les masquées aussi : la gestion les montre, pour les afficher de nouveau ou les supprimer.
      annonces: [...donnees.annonces.map(annoncePublique), ...(donnees.masquees || []).map((a) => ({ ...annoncePublique(a), masquee: true }))],
      // Le client et l'adresse de ses sites (site.mjs) : les liens « Voir sur le site » et les domaines de Réglages.
      // alix-panneau seulement pour un compte de sa liste (gestion/alix-panneau.mjs) : l'ordre des autres ne bouge pas.
      client: { nom: CLIENT.nom, sites: CLIENT.sites.map(({ localites, ...site }) => site),
        modules: (await panneauOuvert(env, config, session)) ? [...config.modules] : [...config.modules].filter((m) => m !== MODULE_PANNEAU) },
    });
  }

  // Le fichier des annonces (scripts/annonces.mjs), avant PUT /annonces/<slug>, qui lirait « fichier » comme un slug.
  // Le jeton d'un administrateur seulement : ni Alix, ni le cookie de la gestion, qu'une faille de script dans une page
  // suffirait à employer pour lire toutes les clés d'accès. Seulement en source d1, comme l'export : la version d<n>
  // n'existe que là.
  if (route === ROUTE_FICHIER && (request.method === "GET" || request.method === "PUT")) {
    if (session.via !== "jeton" || session.role !== "admin") return json({ erreur: "Réservé à l'administrateur de l'agence." }, 403);
    if (config.source !== "d1") return json({ erreur: `Source ${config.source} : refusé.` }, 409);
    if (request.method === "PUT") return pousserFichier(request, url, config, session, github);
    const { tete, textes } = await lire(config, github, [CHEMIN_DONNEES]);
    return new Response(textes[CHEMIN_DONNEES], {
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "x-version": tete },
    });
  }

  const m = route.match(/^\/annonces\/([a-z0-9-]+)$/);
  if (m && request.method === "PUT") {
    let corps;
    try {
      corps = await request.json();
    } catch {
      return json({ erreur: "Requête illisible." }, 400);
    }
    if (!corps.sha) return json({ erreur: "Il manque la version de la donnée (sha)." }, 400);
    let avertissement, prixAvant;
    const { r, annonce: modifiee, masquee } = await ecrireAnnonce(config, github, session, m[1], {
      attendu: corps.sha,
      changer: async (donnees, annonce) => {
        prixAvant = prixRange(annonce);
        const champs = corps.champs && typeof corps.champs === "object" ? corps.champs : {};
        const trop = tropDeBlocs(champs);
        if (trop) return { statut: 400, erreur: trop };
        // L'anglais suit l'origine de chaque passage (traduction.mjs) : l'« auto » se retraduit quand le français change,
        // le « main » (écrit par Greg ou Alix, reçu en `en`) est gardé et signalé à revoir.
        const anglais = await completerAnglais(env, champs, annonce);
        if (anglais.erreur) return { statut: 502, erreur: anglais.erreur };
        // Le bien (chiffres, type, transaction, adresse, commune ou quartier) avant le prix, qui suit la transaction.
        const erreurs = [...("reference" in champs ? changerReference(donnees, annonce, champs.reference) : []), ...appliquerBien(donnees, annonce, champs)];
        if (!erreurs.length) erreurs.push(...appliquer(annonce, champs));
        if (erreurs.length) return { statut: 400, erreur: erreurs.join(" ") };
        ecrireOrigine(annonce, anglais.origine, anglais.revoir);
        avertissement = anglais.avertissement;
        return null;
      },
    });
    if (r.erreur) return json({ erreur: r.erreur }, r.statut);
    // Un prix changé par Alix pendant un tour du panneau : la ligne de son geste, le prix seul (gestion/alix-actions.mjs).
    // Hors de ce tour, rien n'est écrit et la réponse est celle d'avant.
    if (session.tour && prixAvant.prix !== modifiee.prix) {
      await noterAction(env, config, session, { bien: modifiee.slug, genre: "prix", avant: prixAvant, apres: prixRange(modifiee) });
    }
    return json({ sha: r.sha, annonce: { ...annoncePublique(modifiee), ...(masquee ? { masquee: true } : {}) }, ...(avertissement ? { avertissement } : {}) });
  }

  // La transition vers D1 (administrateur, depuis la gestion). L'import charge Git dans la base et
  // vérifie l'identité octet pour octet : seulement en source git, sinon il effacerait ce que Git
  // n'a pas reçu. L'export écrit la base dans Git : seulement en source d1, sinon il effacerait
  // de Git les enregistrements faits depuis l'import. Refusés en 409, sans rien écrire.
  if ((route === "/annonces/importer" || route === "/export") && request.method === "POST") {
    if (session.via === "alix" || session.role !== "admin") return json({ erreur: "Réservé à l'administrateur de l'agence." }, 403);
    if (!config.db) return json({ erreur: "Aucune base liée." }, 503);
    if (config.source !== (route === "/export" ? "d1" : "git")) return json({ erreur: `Source ${config.source} : refusé.` }, 409);
    if (route === "/export") {
      const { ok } = await exporterVersGit(config, github);
      return json({ ok }, ok ? 200 : 502);
    }
    // Une base qui a déjà reçu des enregistrements (le journal n'est jamais vidé) ne se recharge
    // qu'avec sa version courante en confirmation : ?ecraser=<version>.
    await preparer(config.db);
    const [journal, etat] = await config.db.batch([
      config.db.prepare("SELECT COUNT(*) AS n FROM journal"),
      config.db.prepare("SELECT valeur FROM etat WHERE cle = 'version'"),
    ]);
    const version = etat.results[0]?.valeur ?? "0";
    if (journal.results[0].n > 0 && url.searchParams.get("ecraser") !== version) {
      return json({ erreur: "Base déjà en service.", version }, 409);
    }
    const { textes, shas } = await lire({ ...config, source: "git" }, github, CHEMINS_D1);
    const { annonces } = await chargerD1(config.db, textes, config.sites);
    await noterImport(config.db, shas);
    const relu = await lireD1(config.db, CHEMINS_D1);
    const different = CHEMINS_D1.find((c) => relu.textes[c] !== textes[c]);
    if (different) return json({ identique: false, erreur: `${different} diffère après l'import.`, chemin: different }, 500);
    return json({ identique: true, annonces });
  }

  return actions(request, env, route, config, session, github, attendre);
}

/**
 * Écrit une annonce, affichée ou masquée, par modifierDepot : relue, 404 si elle n'existe pas, 403 si elle n'est pas à
 * la session, puis `changer(donnees, annonce)`, qui la modifie et rend null, ou {statut, erreur} pour refuser sans rien
 * écrire. Le jugement se fait sur la donnée relue, dans modifierDepot : aucune écriture ne passe entre les deux.
 * PUT /annonces/<slug> et l'annulation d'un prix (gestion/alix.mjs) passent par elle. Rend {r, annonce, masquee}.
 */
export async function ecrireAnnonce(config, github, session, slug, { attendu, changer, message }) {
  let annonce, masquee;
  const r = await modifierDepot(config, github, {
    attendu,
    modifier: async (textes) => {
      const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
      // Affichée ou masquée : une annonce masquée se retouche avant de revenir (nouvelle gestion, 20.11.2026).
      ({ annonce, masquee } = trouverAnnonce(donnees, slug));
      if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
      if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
      const refus = await changer(donnees, annonce);
      if (refus) return refus;
      return {
        auteur: auteurDe(donnees, session),
        fichiers: { [CHEMIN_DONNEES]: versJson(donnees) },
        message: `Annonce ${annonce.slug} ${message || "modifiée"} ${provenance(session)}`,
      };
    },
  });
  return { r, annonce, masquee };
}

/** Un courtier modifie ses annonces ; un compte admin, toutes. */
export function peutModifier(session, annonce) {
  return session.role === "admin" || annonce.courtier === session.courtier;
}

/** D'où vient l'enregistrement, pour le message du commit. */
export function provenance(session) {
  if (session.via === "jeton") return "par scripts/annonces.mjs";
  return session.via === "alix" ? "par Alix (WhatsApp)" : "depuis la gestion";
}

/** L'auteur du commit : le courtier au nom duquel on écrit, tel que le site le connaît. */
export function auteurDe(donnees, session) {
  const c = donnees.courtiers.find((x) => x.slug === session.courtier) || {};
  return { name: c.nom || session.courtier, email: c.email || CLIENT.courriel_gestion };
}

/** Ce qu'une annonce montre à la gestion : tout, sauf la clé d'accès d'un
 *  mandat confidentiel, qui ne regarde que le worker, et la fiche enregistrée,
 *  qui ne se lit que par sa route (GET …/fiche, gestion/fiche.mjs). Chaque document public
 *  porte en plus son libellé, d'après son extension : [fichier, titre, genre]
 *  (« PDF », « Photo », « Word »…, Greg, 10.12.2026). Jamais écrit dans la donnée. */
export function annoncePublique(a) {
  const { cle_acces, fiche, ...reste } = a;
  if (Array.isArray(a.documents)) reste.documents = a.documents.map(([f, t]) => [f, t, genreDuFichier(f)]);
  return reste;
}

// ─── Le fichier des annonces (scripts/annonces.mjs) ──────────────
//
// GET rend le fichier tel que la base le rassemble, et sa version (x-version: d<n>). Le script garde les deux, avec une
// copie du tirage, et ne pousse que ce qui diffère de cette copie (décision 15.7). Le corps d'un PUT :
//   annonces, masquees  les slugs du fichier, dans son ordre ; une chaîne : l'annonce telle qu'au tirage ; un objet :
//                       l'annonce changée, ajoutée ou passée de l'une à l'autre liste
//   retirees, ajoutees  les slugs tirés absents du fichier, et ceux du fichier absents du tirage
//   reste               le fichier, ses deux listes à null, seulement si le reste (courtiers, facettes) a changé
//   ordre               les listes dont le fichier change l'ordre, comparé à celui du tirage
// Le serveur juge annonce par annonce : telle qu'au tirage, elle garde l'état de la base, y compris un enregistrement
// de la gestion fait depuis ; changée, elle s'écrit si sa version n'a pas avancé depuis x-version, sinon elle est en
// conflit. Une annonce changée dans le fichier et effacée depuis par la gestion est en conflit. Le reste se juge comme
// une annonce de plus (15.8). Un ordre changé depuis le tirage s'écrit ; sinon, la base garde le sien, et les annonces
// ajoutées par le fichier ou par la gestion se placent après leur voisine. ?essai=1 n'écrit rien et rend
// {changements, conflits}. Une écriture refusée rend 409 {erreur, slugs}.

const ROUTE_FICHIER = "/annonces/fichier";
const LISTES = ["annonces", "masquees"];
// Un corps de PUT de 16 Mo au plus : le fichier entier en pèse près de 3 (décembre 2026), et le script n'envoie que ce
// qui a changé.
const CORPS_FICHIER = 16 * 1024 * 1024;
const SLUG = /^[a-z0-9-]+$/;
const TITRES_ORDRE = { annonces: "Ordre des annonces", masquees: "Ordre des biens masqués" };
const slugDe = (e) => (typeof e === "string" ? e : e?.slug);
const objet = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const sansListes = (d) => Object.fromEntries(Object.entries(d).filter(([cle]) => !LISTES.includes(cle)));

async function pousserFichier(request, url, config, session, github) {
  const depuis = versionDuJeton(request.headers.get("x-version"));
  if (depuis === null) return json({ erreur: "Il manque la version du fichier (x-version)." }, 400);
  const lu = await lireCorpsBorne(request, CORPS_FICHIER);
  if (lu.erreur) return json({ erreur: lu.erreur }, lu.statut);
  const corps = lu.corps;
  const refus = refusDuFichier(corps);
  if (refus) return json({ erreur: refus }, 400);

  if (url.searchParams.get("essai") === "1") {
    const { changements, conflits } = jugerFichier(await lire(config, github, [CHEMIN_DONNEES]), corps, depuis, config.sites);
    return json({ changements, conflits });
  }
  let conflits = [];
  const r = await modifierDepot(config, github, {
    attendu: `d${depuis}`,
    modifier: async (textes) => {
      // `modifier` ne reçoit que les textes : les versions de chaque annonce se relisent. Une base qui a avancé entre les
      // deux lectures ne fait au pire qu'un conflit de plus, et ecrireD1 garde ses lignes par les versions de la première.
      const { tete, versions } = await lire(config, github, [CHEMIN_DONNEES]);
      const jugement = jugerFichier({ tete, versions, textes }, corps, depuis, config.sites);
      conflits = jugement.conflits;
      if (conflits.length) return { statut: 409, erreur: CHANGEE };
      return {
        auteur: auteurDe(jugement.donnees, session),
        fichiers: { [CHEMIN_DONNEES]: jugement.texte },
        message: `Fichier des annonces ${provenance(session)}`,
      };
    },
  });
  if (r.statut === 409) {
    // Un 409 de modifierDepot lui-même (la base a bougé pendant l'écriture) : les slugs se relisent.
    if (!conflits.length) conflits = jugerFichier(await lire(config, github, [CHEMIN_DONNEES]), corps, depuis, config.sites).conflits;
    return json({ erreur: r.erreur, slugs: conflits }, 409);
  }
  if (r.erreur) return json({ erreur: r.erreur }, r.statut);
  return json({ version: r.sha });
}

/** Le JSON d'un corps de `max` octets au plus : {corps}, ou {statut, erreur}. La longueur annoncée d'abord, puis celle
 *  lue : la lecture s'arrête au-delà (comme lireJsonBorne, gestion/actions.mjs). */
async function lireCorpsBorne(request, max) {
  const TROP = { statut: 413, erreur: "Le fichier est trop lourd." };
  const annoncee = request.headers.get("Content-Length");
  if (annoncee != null && Number(annoncee) > max) return TROP;
  if (!request.body) return { statut: 400, erreur: "Requête illisible." };
  const lecteur = request.body.getReader();
  const morceaux = [];
  let lus = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    lus += value.byteLength;
    if (lus > max) {
      await lecteur.cancel().catch(() => {});
      return TROP;
    }
    morceaux.push(value);
  }
  const octets = new Uint8Array(lus);
  let i = 0;
  for (const m of morceaux) octets.set(m, (i += m.byteLength) - m.byteLength);
  try {
    return { corps: JSON.parse(new TextDecoder().decode(octets)) };
  } catch {
    return { statut: 400, erreur: "Requête illisible." };
  }
}

/** Le refus d'un corps de PUT …/fichier, ou null : un tableau `annonces`, un slug par annonce, aucun en double. */
function refusDuFichier(corps) {
  if (!objet(corps) || !Array.isArray(corps.annonces)) return "Le fichier n'a pas de tableau « annonces ».";
  const tableaux = ["masquees", "retirees", "ajoutees"];
  if (tableaux.some((cle) => corps[cle] != null && !Array.isArray(corps[cle])) || (corps.reste != null && !objet(corps.reste))) {
    return "Requête illisible.";
  }
  const entrees = [...corps.annonces, ...(corps.masquees || [])];
  if (!entrees.every((e) => typeof e === "string" || (objet(e) && typeof e.slug === "string")) || entrees.some((e) => !slugDe(e))) {
    return "Une annonce n'a pas de slug.";
  }
  if (![...(corps.retirees || []), ...(corps.ajoutees || [])].every((s) => typeof s === "string")) return "Requête illisible.";
  if (corps.ordre != null && !(Array.isArray(corps.ordre) && corps.ordre.every((t) => LISTES.includes(t)))) return "Requête illisible.";
  // Un slug écrit devient une adresse et une route : celui que la gestion fabriquerait, jamais « fichier » ni « importer ».
  const refuse = entrees.filter(objet).map(slugDe).find((slug) => !SLUG.test(slug) || SLUGS_RESERVES.includes(slug));
  if (refuse) return `Slug refusé : ${refuse}.`;
  const vus = new Set();
  for (const slug of [...entrees.map(slugDe), ...(corps.retirees || [])]) {
    if (vus.has(slug)) return `Slug en double : ${slug}.`;
    vus.add(slug);
  }
  return null;
}

/**
 * Le fichier poussé, fondu dans l'état lu (`etat`, ce que lireD1 rend) : {donnees, texte, conflits, changements}.
 * `conflits` : les slugs en conflit, et RESTE pour le reste ; `changements` : ce que l'écriture changerait dans la base.
 */
function jugerFichier(etat, corps, depuis, sites) {
  const frais = JSON.parse(etat.textes[CHEMIN_DONNEES]);
  const { donnees, perdues, reordonnees } = fusionnerFichier(frais, corps);
  // Les phrases anglaises qui comptent les biens, comme après chaque changement de la gestion (gestion/annonces.mjs).
  resumesAnglais(donnees);
  const texte = versJson(donnees);
  const conflits = [...perdues, ...conflitsDepuis(etat, { [CHEMIN_DONNEES]: texte }, depuis, sites, { reste: Boolean(corps.reste) })];
  return { donnees, texte, conflits, changements: changementsEntre(frais, donnees, reordonnees) };
}

/** `frais` (la donnée lue) et le corps d'un PUT …/fichier en une donnée : {donnees, perdues, reordonnees}. */
function fusionnerFichier(frais, corps) {
  const lues = new Map();
  for (const t of LISTES) for (const a of frais[t] || []) lues.set(a.slug, { t, a });
  const ajoutees = new Set(corps.ajoutees || []);
  const nommes = new Set(corps.retirees || []);
  const places = new Map();
  const perdues = [];
  for (const t of LISTES) {
    for (const e of corps[t] || []) {
      const slug = slugDe(e);
      nommes.add(slug);
      if (typeof e === "string") {
        // Telle qu'au tirage : l'état de la base, même déplacée ou effacée par la gestion depuis.
        if (lues.has(slug)) places.set(slug, lues.get(slug));
        continue;
      }
      if (!lues.has(slug) && !ajoutees.has(slug)) perdues.push(slug);
      places.set(slug, { t, a: e });
    }
  }
  // Ajoutées par la gestion depuis le tirage : gardées.
  for (const [slug, l] of lues) if (!nommes.has(slug)) places.set(slug, l);

  const listes = {};
  const reordonnees = [];
  for (const t of LISTES) {
    const ici = (slug) => places.get(slug)?.t === t;
    const deLaBase = (frais[t] || []).map((a) => a.slug).filter(ici);
    const duFichier = (corps[t] || []).map(slugDe).filter(ici);
    // L'ordre du fichier ne s'écrit que s'il diffère de celui du tirage (le script le dit dans `ordre`) : une annonce
    // masquée puis affichée de nouveau par la gestion depuis garde sa place nouvelle.
    const autreOrdre = (corps.ordre || []).includes(t);
    if (autreOrdre) reordonnees.push(t);
    listes[t] = intercaler(autreOrdre ? duFichier : deLaBase, autreOrdre ? deLaBase : duFichier).map((slug) => places.get(slug).a);
  }

  const modele = objet(corps.reste) ? corps.reste : frais;
  // Object.fromEntries : une clé « __proto__ » du fichier reste une clé, elle ne change pas le prototype.
  const donnees = Object.fromEntries(Object.entries(modele).map(([cle, valeur]) => [cle, LISTES.includes(cle) ? listes[cle] : valeur]));
  if (!("annonces" in donnees)) donnees.annonces = listes.annonces;
  if (listes.masquees.length && !("masquees" in donnees)) donnees.masquees = listes.masquees;
  return { donnees, perdues, reordonnees };
}

/** `principal`, dans son ordre, et les slugs d'`autre` qui lui manquent, chacun après sa voisine d'`autre`. */
function intercaler(principal, autre) {
  const liste = [...principal];
  const pris = new Set(liste);
  autre.forEach((slug, i) => {
    if (pris.has(slug)) return;
    let j = i - 1;
    while (j >= 0 && !pris.has(autre[j])) j--;
    liste.splice(j < 0 ? 0 : liste.indexOf(autre[j]) + 1, 0, slug);
    pris.add(slug);
  });
  return liste;
}

const differe = (x, y) => (cle) => JSON.stringify(x[cle]) !== JSON.stringify(y[cle]);
const clesUnies = (x, y) => [...new Set([...Object.keys(x), ...Object.keys(y)])].sort();

/** Les clés de premier niveau qui diffèrent, triées, puis celles de `en`, triées, en « en.<clé> » (décision 15.10). */
function champsChanges(a, b) {
  const enA = objet(a.en) ? a.en : {};
  const enB = objet(b.en) ? b.en : {};
  return [...clesUnies(a, b).filter((cle) => cle !== "en" && differe(a, b)(cle)), ...clesUnies(enA, enB).filter(differe(enA, enB)).map((cle) => `en.${cle}`)];
}

/** Ce qui change de `frais` à `donnees` : une ligne par annonce, puis le reste et les ordres changés, sous leur nom. */
function changementsEntre(frais, donnees, reordonnees) {
  const parSlug = (d) => new Map(LISTES.flatMap((t) => (d[t] || []).map((a) => [a.slug, { t, a }])));
  const avant = parSlug(frais);
  const apres = parSlug(donnees);
  const changements = [];
  for (const [slug, n] of apres) {
    const a = avant.get(slug);
    if (!a) changements.push({ slug, titre: n.a.titre, genre: "ajoutee", champs: [] });
    else if (a.t !== n.t) changements.push({ slug, titre: n.a.titre, genre: "deplacee", champs: champsChanges(a.a, n.a) });
    else if (JSON.stringify(a.a) !== JSON.stringify(n.a)) changements.push({ slug, titre: n.a.titre, genre: "modifiee", champs: champsChanges(a.a, n.a) });
  }
  for (const [slug, a] of avant) if (!apres.has(slug)) changements.push({ slug, titre: a.a.titre, genre: "retiree", champs: [] });
  const resteAvant = sansListes(frais);
  const resteApres = sansListes(donnees);
  const champsDuReste = clesUnies(resteAvant, resteApres).filter(differe(resteAvant, resteApres));
  if (champsDuReste.length) changements.push({ slug: RESTE, titre: "Reste du fichier", genre: "modifiee", champs: champsDuReste });
  for (const t of reordonnees) changements.push({ slug: `ordre:${t}`, titre: TITRES_ORDRE[t], genre: "modifiee", champs: [] });
  return changements;
}

// ─── Les champs modifiables ──────────────────────────────────────
//
// Une liste fermée. La description est une suite de blocs : un paragraphe
// (une chaîne), un intertitre (["titre", texte]) ou une liste (["liste",
// [éléments]]). L'anglais peut avoir son propre découpage (Greg, 13.12.2026) :
// le site pose chaque description telle quelle (scripts/myproperties-anglais.py).

// L'accroche et la description sans plafond (Julien, 17.11.2026 : « à l'infini », Greg bloqué à 1000) ; les titres
// restent courts, ils tiennent sur une carte.
// Au plus 200 blocs : de quoi écrire la plus longue annonce, sans laisser passer une requête démesurée vers la traduction.
const LONGUEURS = { titre: TITRE_MAX, accroche: Infinity, paragraphe: Infinity, intertitre: 140, element: Infinity, blocs: 200 };
const TROP_DE_BLOCS = `La description ne peut pas dépasser ${LONGUEURS.blocs} blocs.`;

/** Le refus d'une description trop longue (française ou anglaise), ou null : vérifié avant toute traduction. */
export function tropDeBlocs(champs) {
  const n = (d) => (Array.isArray(d) ? d.length : 0);
  return Math.max(n(champs?.description), n(champs?.en?.description)) > LONGUEURS.blocs ? TROP_DE_BLOCS : null;
}
const propre = (v) => String(v == null ? "" : v).replace(/\s+/g, " ").trim();

/** Un bloc de description valide et nettoyé, ou null. */
function bloc(b) {
  if (typeof b === "string") {
    const v = propre(b);
    return v && v.length <= LONGUEURS.paragraphe ? v : null;
  }
  if (Array.isArray(b) && b[0] === "titre") {
    const v = propre(b[1]);
    return v && v.length <= LONGUEURS.intertitre ? ["titre", v] : null;
  }
  if (Array.isArray(b) && b[0] === "liste" && Array.isArray(b[1]) && b[1].length) {
    const items = b[1].map(propre);
    return items.every((i) => i && i.length <= LONGUEURS.element) ? ["liste", items] : null;
  }
  return null;
}

export function appliquer(annonce, champs) {
  const erreurs = [];
  const enAvant = annonce.en || {};

  for (const langue of ["fr", "en"]) {
    const source = langue === "fr" ? champs : champs.en || {};
    const cible = langue === "fr" ? annonce : enAvant;
    const suffixe = langue === "en" ? " (anglais)" : "";

    if ("titre" in source) {
      const v = propre(source.titre);
      if (!v || v.length > LONGUEURS.titre) erreurs.push(`Le titre${suffixe} doit faire 1 à ${LONGUEURS.titre} caractères.`);
      else cible.titre = v;
    }
    if ("accroche" in source) {
      const v = propre(source.accroche);
      if (!v || v.length > LONGUEURS.accroche) erreurs.push(`L'accroche${suffixe} ne peut pas être vide.`);
      else cible.accroche = v;
    }
    if ("description" in source) {
      const blocs = Array.isArray(source.description) ? source.description.map(bloc) : [];
      if (blocs.length > LONGUEURS.blocs) erreurs.push(TROP_DE_BLOCS);
      else if (!blocs.length || blocs.includes(null)) {
        erreurs.push(`La description${suffixe} est vide ou contient un bloc trop long.`);
      } else cible.description = blocs;
    }
  }

  if ("prix" in champs) {
    // La période d'un loyer : celle qu'on donne, sinon celle qu'il porte déjà.
    const periode = ["mois", "semaine", "jour", "an"].includes(champs.prix?.periode) ? champs.prix.periode : periodeDe(annonce.prix);
    const p = formaterPrix(champs.prix, annonce.transaction, periode);
    if (!p) erreurs.push("Le prix est invalide.");
    else {
      annonce.prix = p.fr;
      // « Prix sur demande » se traduit par le châssis ; un montant a sa
      // version anglaise dans l'annonce même.
      if (p.en) enAvant.prix = p.en;
      else delete enAvant.prix;
    }
  }
  annonce.en = enAvant;
  return erreurs;
}

// Un loyer se dit au mois à Genève, à la semaine ou au jour pour les
// locations saisonnières de Marbella, à l'année à Dubaï. La période d'un loyer est celle qu'il
// porte déjà, sauf si la gestion en donne une autre (prix.periode) : changer le montant seul ne la change pas.
const PERIODES = {
  mois: ["/mois", " / month"],
  semaine: ["/semaine", " / week"],
  jour: ["/jour", " / day"],
  an: ["/an", " / year"],
};

/** La période d'un loyer, lue sur son prix affiché ; « mois » par défaut. */
export function periodeDe(prixAffiche) {
  const m = /\/(mois|semaine|jour|an)$/.exec(prixAffiche || "");
  return m ? m[1] : "mois";
}

/** {surDemande} ou {montant, devise} → les deux formes qu'emploie le site :
 *  fr « CHF 4’500’000.- », en « CHF 4,500,000 » ; à louer, « CHF 30’000.-/mois »
 *  et « CHF 30,000 / month » (ou /semaine, /jour selon la période).
 *  Sur demande : fr « Prix sur demande », pas d'en. */
export function formaterPrix(prix, transaction, periode = "mois") {
  if (!prix || typeof prix !== "object") return null;
  if (prix.surDemande) return { fr: "Prix sur demande", en: null };
  const devise = ["CHF", "EUR", "AED"].includes(prix.devise) ? prix.devise : null;
  const montant = Number(prix.montant);
  if (!devise || !Number.isInteger(montant) || montant <= 0 || montant > 1e10) return null;
  const groupes = (sep) => String(montant).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  const [suffixeFr, suffixeEn] = transaction === "location"
    ? (PERIODES[periode] || PERIODES.mois) : ["", ""];
  return {
    fr: `${devise} ${groupes("’")}.-` + suffixeFr,
    en: `${devise} ${groupes(",")}` + suffixeEn,
  };
}

// ─── GitHub ──────────────────────────────────────────────────────

async function appelGithub(config, methode, chemin, corps) {
  if (!config.jeton) return { ok: false, status: 503, corps: null };
  const r = await fetch(`${config.apiGithub}/repos/${config.depot}/${chemin}`, {
    method: methode,
    headers: {
      Authorization: `Bearer ${config.jeton}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "gestion-annonces",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(corps ? { "Content-Type": "application/json" } : {}),
    },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  return { ok: r.ok, status: r.status, corps: r.ok ? await r.json() : null };
}

// ─── Outils ──────────────────────────────────────────────────────

export function json(objet, statut = 200) {
  return new Response(JSON.stringify(objet), {
    status: statut,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function texte(message, statut) {
  return new Response(message, { status: statut, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}

/** Un fichier de decor/. Safari ne lit une vidéo que par morceaux (Range, 206), que les fichiers du déploiement ne
 *  donnent pas : elle est coupée ici (1 Mo, lue en entier). Une plage illisible rend le fichier entier. */
async function decor(request, env) {
  const plage = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") || "");
  if (request.method !== "GET" || !plage || !(plage[1] || plage[2])) return env.ASSETS.fetch(request);
  const entier = await env.ASSETS.fetch(new Request(request.url));
  if (entier.status !== 200) return entier;
  const octets = await entier.arrayBuffer(), poids = octets.byteLength;
  const debut = plage[1] ? Number(plage[1]) : Math.max(0, poids - Number(plage[2]));
  const fin = plage[1] && plage[2] ? Math.min(Number(plage[2]), poids - 1) : poids - 1;
  const entetes = new Headers(entier.headers);
  entetes.set("Accept-Ranges", "bytes");
  entetes.delete("Content-Length");
  if (debut > fin) {
    entetes.set("Content-Range", `bytes */${poids}`);
    return new Response(null, { status: 416, headers: entetes });
  }
  entetes.set("Content-Range", `bytes ${debut}-${fin}/${poids}`);
  return new Response(octets.slice(debut, fin + 1), { status: 206, headers: entetes });
}

function pagePrivee(reponse) {
  const entetes = new Headers(reponse.headers);
  entetes.set("Cache-Control", "private, no-store");
  entetes.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  entetes.set("X-Frame-Options", "DENY");
  // Le micro, pour la dictée en direct (gestion/dictee.mjs) : la gestion seule, jamais un cadre d'ailleurs.
  entetes.set("Permissions-Policy", "microphone=(self)");
  return new Response(reponse.body, { status: reponse.status, headers: entetes });
}
