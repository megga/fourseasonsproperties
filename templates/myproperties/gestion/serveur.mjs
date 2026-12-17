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
//
// LES FICHIERS. Photos et PDF vont dans le bucket R2 lié au projet sous le
// nom PHOTOS (cf. gestion/actions.mjs) ; sans cette liaison, leur dépôt
// répond 503.
//
// Sans GESTION_COMPTES ni GESTION_SECRET, la gestion répond 503 : une
// configuration incomplète ne doit jamais ouvrir la porte.

import { CHEMIN_DONNEES, CHEMINS_D1, SITES, exporterVersGit, lire, modifierDepot, noterImport, versJson } from "./depot.mjs";
import { chargerD1, lireD1, preparer } from "./annonces-d1.mjs";
import { actions, documentGestion, imageGestion, videoGestion } from "./actions.mjs";
import { choix, genreDuFichier, trouverAnnonce } from "./annonces.mjs";
import { nomsSuisses } from "./communes.mjs";
import { changerReference } from "./references.mjs";
import { appliquerBien } from "./bien.mjs";
import { completerAnglais, ecrireOrigine, TITRE_MAX } from "./traduction.mjs";
import { ROUTE_CADENAS, cadenasRoute } from "./cadenas.mjs";
import { estUneRelecture } from "./notes.mjs";
import { egal, maintenant, signer, verifierMotDePasse, verifierSignature } from "./signature.mjs";
import { allumes, moduleDe } from "./modules.mjs";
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
  // sans session : le téléphone les lit avant toute connexion. motion-mini.js fait flotter les bulles de la connexion.
  if (chemin.startsWith(PREFIXE_GESTION + "/polices/") || chemin.startsWith(PREFIXE_GESTION + "/icones/") || chemin === PREFIXE_GESTION + "/manifest.webmanifest" || chemin === PREFIXE_GESTION + "/motion-mini.js") {
    return env.ASSETS.fetch(request);
  }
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

  if (chemin.startsWith(PREFIXE_API + "/")) {
    const reponse = await api(request, env, config, session, github, attendre);
    // La relecture des notes, chaque seconde tant que l'écran est visible, ne prolonge pas la session (gestion/notes.mjs).
    return estUneRelecture(request, chemin.slice(PREFIXE_API.length)) ? reponse : prolonger(reponse, session, config);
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
  const page = pagePrivee(await env.ASSETS.fetch(request));
  // Les scripts et styles de app/ se gardent, mais le navigateur redemande s'ils ont changé (un 304 sans
  // corps sinon) : environ 250 Ko de moins à chaque ouverture (audit du 17.12.2026). Les pages, jamais.
  if (chemin.startsWith(PREFIXE_GESTION + "/app/")) page.headers.set("Cache-Control", "private, no-cache");
  return prolonger(page, session, config);
}

/** Le cookie d'une session ouverte : valable DUREE_SESSION secondes (DUREE_SANS_FIN pour Greg). */
async function cookieSession(courtier, config) {
  const duree = dureeSession(courtier);
  const jeton = await signer({ c: courtier, exp: maintenant() + duree }, config.secret);
  return `${COOKIE}=${jeton}; Path=/; Max-Age=${duree}; HttpOnly; Secure; SameSite=Strict`;
}

/** Une requête de la session la prolonge (pas celles d'Alix, qui n'a pas de cookie). */
async function prolonger(reponse, session, config) {
  if (!session || session.via === "alix") return reponse;
  const r = new Response(reponse.body, reponse);
  r.headers.append("Set-Cookie", await cookieSession(session.courtier, config));
  return r;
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
  return compte ? { courtier: compte.courtier, role: compte.role === "admin" ? "admin" : "courtier", via: "alix" } : null;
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
      client: { nom: CLIENT.nom, sites: CLIENT.sites.map(({ localites, ...site }) => site), modules: [...config.modules] },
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
    let modifiee, masquee, avertissement;
    const r = await modifierDepot(config, github, {
      attendu: corps.sha,
      modifier: async (textes) => {
        const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
        // Affichée ou masquée : une annonce masquée se retouche avant de revenir (nouvelle gestion, 20.11.2026).
        let annonce;
        ({ annonce, masquee } = trouverAnnonce(donnees, m[1]));
        if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
        if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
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
        modifiee = annonce;
        return {
          auteur: auteurDe(donnees, session),
          fichiers: { [CHEMIN_DONNEES]: versJson(donnees) },
          message: `Annonce ${annonce.slug} modifiée ${provenance(session)}`,
        };
      },
    });
    if (r.erreur) return json({ erreur: r.erreur }, r.statut);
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

/** Un courtier modifie ses annonces ; un compte admin, toutes. */
export function peutModifier(session, annonce) {
  return session.role === "admin" || annonce.courtier === session.courtier;
}

/** D'où vient l'enregistrement, pour le message du commit. */
export function provenance(session) {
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

function pagePrivee(reponse) {
  const entetes = new Headers(reponse.headers);
  entetes.set("Cache-Control", "private, no-store");
  entetes.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  entetes.set("X-Frame-Options", "DENY");
  // Le micro, pour la dictée en direct (gestion/dictee.mjs) : la gestion seule, jamais un cadre d'ailleurs.
  entetes.set("Permissions-Policy", "microphone=(self)");
  return new Response(reponse.body, { status: reponse.status, headers: entetes });
}
