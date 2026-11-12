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

import { CHEMIN_DONNEES, lire, modifierDepot, versJson } from "./depot.mjs";
import { actions, imageGestion } from "./actions.mjs";
import { choix } from "./annonces.mjs";

export const PREFIXE_GESTION = "/gestion";
export const PREFIXE_API = "/api/gestion";
const COOKIE = "mp_gestion";
const DUREE_SESSION = 60 * 60 * 12; // 12 heures
const ITERATIONS = 100000; // le plafond de PBKDF2 dans un Worker

// ─── Aiguillage ──────────────────────────────────────────────────

export function relevantDeLaGestion(chemin) {
  return (
    chemin === PREFIXE_GESTION ||
    chemin.startsWith(PREFIXE_GESTION + "/") ||
    chemin.startsWith(PREFIXE_API + "/")
  );
}

export async function gestion(request, env, { github = appelGithub } = {}) {
  const url = new URL(request.url);
  const chemin = url.pathname;

  // Le code serveur et le marqueur de la chaîne ne se servent pas.
  if (/\.mjs$/.test(chemin) || chemin.endsWith("/.autonome")) {
    return new Response("Introuvable", { status: 404 });
  }

  const config = configuration(env);
  if (!config) {
    return texte("La gestion n'est pas encore configurée.", 503);
  }

  // Les polices et la page de connexion se servent sans session.
  if (chemin.startsWith(PREFIXE_GESTION + "/polices/")) {
    return env.ASSETS.fetch(request);
  }
  if (chemin === PREFIXE_GESTION + "/connexion") {
    return request.method === "POST"
      ? connexion(request, env, config)
      : pagePrivee(await env.ASSETS.fetch(new Request(new URL(PREFIXE_GESTION + "/connexion.html", url))));
  }
  if (chemin === PREFIXE_GESTION + "/deconnexion") {
    return new Response(null, {
      status: 303,
      headers: {
        Location: PREFIXE_GESTION + "/connexion",
        "Set-Cookie": `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`,
        "Cache-Control": "no-store",
      },
    });
  }

  const session = await lireSession(request, config);
  if (!session) {
    if (chemin.startsWith(PREFIXE_API + "/")) return json({ erreur: "Session expirée." }, 401);
    return new Response(null, {
      status: 303,
      headers: { Location: PREFIXE_GESTION + "/connexion", "Cache-Control": "no-store" },
    });
  }

  if (chemin.startsWith(PREFIXE_API + "/")) {
    return api(request, env, config, session, github);
  }

  // Les photos du site, sous le chemin relatif qu'emploie l'application.
  if (chemin.startsWith(PREFIXE_GESTION + "/images/")) {
    return imageGestion(env, new Request(new URL(chemin.slice(PREFIXE_GESTION.length), url)));
  }
  if (chemin === PREFIXE_GESTION) {
    return new Response(null, { status: 308, headers: { Location: PREFIXE_GESTION + "/" } });
  }
  return pagePrivee(await env.ASSETS.fetch(request));
}

function configuration(env) {
  let comptes;
  try {
    comptes = JSON.parse(env.GESTION_COMPTES || "null");
  } catch {
    return null;
  }
  const secret = env.GESTION_SECRET || "";
  if (!Array.isArray(comptes) || !comptes.length || secret.length < 32) return null;
  return {
    comptes,
    secret,
    jeton: env.GESTION_GITHUB_TOKEN || "",
    depot: env.GESTION_DEPOT || "megga/fourseasonsproperties",
    branche: env.GESTION_BRANCHE || "main",
    apiGithub: env.GESTION_GITHUB_API || "https://api.github.com",
    cleAlix: String(env.GESTION_ALIX_CLE || "").length >= 32 ? String(env.GESTION_ALIX_CLE) : "",
    comptesAlix: String(env.GESTION_ALIX_COMPTES || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean),
  };
}

// ─── Connexion ───────────────────────────────────────────────────

async function connexion(request, env, config) {
  const form = await request.formData();
  const email = String(form.get("email") || "").trim().toLowerCase();
  const motDePasse = String(form.get("pass") || "");
  const compte = config.comptes.find((c) => String(c.email || "").toLowerCase() === email);

  // On vérifie même sans compte, contre une empreinte factice : la durée de
  // la réponse ne doit pas dire si l'adresse existe.
  const ok = await verifierMotDePasse(
    motDePasse,
    compte ? compte.hash : "pbkdf2-sha256$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
  if (!compte || !ok) {
    return new Response(null, {
      status: 303,
      headers: { Location: PREFIXE_GESTION + "/connexion?erreur=1", "Cache-Control": "no-store" },
    });
  }
  const jeton = await signer({ c: compte.courtier, exp: maintenant() + DUREE_SESSION }, config.secret);
  return new Response(null, {
    status: 303,
    headers: {
      Location: PREFIXE_GESTION + "/",
      "Set-Cookie": `${COOKIE}=${jeton}; Path=/; Max-Age=${DUREE_SESSION}; HttpOnly; Secure; SameSite=Strict`,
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

async function api(request, env, config, session, github) {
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
      annonces: donnees.annonces.map(annoncePublique),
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
    let modifiee;
    const r = await modifierDepot(config, github, {
      attendu: corps.sha,
      modifier: (textes) => {
        const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
        const annonce = donnees.annonces.find((a) => a.slug === m[1]);
        if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
        if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
        const erreurs = appliquer(annonce, corps.champs || {});
        if (erreurs.length) return { statut: 400, erreur: erreurs.join(" ") };
        modifiee = annonce;
        return {
          auteur: auteurDe(donnees, session),
          fichiers: { [CHEMIN_DONNEES]: versJson(donnees) },
          message: `Annonce ${annonce.slug} modifiée ${provenance(session)}`,
        };
      },
    });
    if (r.erreur) return json({ erreur: r.erreur }, r.statut);
    return json({ sha: r.sha, annonce: annoncePublique(modifiee) });
  }

  return actions(request, env, route, config, session, github);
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
  return { name: c.nom || session.courtier, email: c.email || "gestion@fourseasonsproperties.ch" };
}

/** Ce qu'une annonce montre à la gestion : tout, sauf la clé d'accès d'un
 *  mandat confidentiel, qui ne regarde que le worker. */
export function annoncePublique(a) {
  const { cle_acces, ...reste } = a;
  return reste;
}

// ─── Les champs modifiables ──────────────────────────────────────
//
// Une liste fermée. La description est une suite de blocs : un paragraphe
// (une chaîne), un intertitre (["titre", texte]) ou une liste (["liste",
// [éléments]]). Le français et l'anglais doivent garder la même forme — mêmes
// blocs, dans le même ordre, listes de même longueur — sans quoi la chaîne de
// génération s'arrête sur l'appariement.

const LONGUEURS = { titre: 140, accroche: 1000, paragraphe: 3000, intertitre: 140, element: 500 };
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

/** La forme d'une description : « p », « t », « l3 »… pour comparer les langues. */
function forme(description) {
  return (description || []).map((b) => (typeof b === "string" ? "p" : b[0] === "titre" ? "t" : "l" + b[1].length)).join(",");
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
      if (!v || v.length > LONGUEURS.accroche) erreurs.push(`L'accroche${suffixe} doit faire 1 à ${LONGUEURS.accroche} caractères.`);
      else cible.accroche = v;
    }
    if ("description" in source) {
      const blocs = Array.isArray(source.description) ? source.description.map(bloc) : [];
      if (!blocs.length || blocs.includes(null)) {
        erreurs.push(`La description${suffixe} est vide ou contient un bloc trop long.`);
      } else cible.description = blocs;
    }
  }
  if (forme(annonce.description) !== forme(enAvant.description)) {
    erreurs.push("La description française et l'anglaise doivent avoir les mêmes blocs, dans le même ordre (paragraphes, intertitres, listes de même longueur).");
  }

  if ("prix" in champs) {
    const p = formaterPrix(champs.prix, annonce.transaction, periodeDe(annonce.prix));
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
// porte déjà : changer le montant ne la change pas.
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

// ─── Mots de passe et sessions ───────────────────────────────────

export async function empreinte(motDePasse, sel, iterations = ITERATIONS) {
  const cle = await crypto.subtle.importKey("raw", new TextEncoder().encode(motDePasse), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sel, iterations }, cle, 256);
  return new Uint8Array(bits);
}

export async function fabriquerHash(motDePasse) {
  const sel = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2-sha256$${ITERATIONS}$${b64url(sel)}$${b64url(await empreinte(motDePasse, sel))}`;
}

async function verifierMotDePasse(motDePasse, hash) {
  const [algo, iter, sel, attendu] = String(hash || "").split("$");
  const n = Number(iter);
  if (algo !== "pbkdf2-sha256" || !(n > 0 && n <= ITERATIONS) || !sel || !attendu) return false;
  const calcule = b64url(await empreinte(motDePasse, deb64url(sel), n));
  return egal(calcule, attendu);
}

async function cleHmac(secret) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

export async function signer(charge, secret) {
  const corps = b64url(new TextEncoder().encode(JSON.stringify(charge)));
  const sig = await crypto.subtle.sign("HMAC", await cleHmac(secret), new TextEncoder().encode(corps));
  return `${corps}.${b64url(new Uint8Array(sig))}`;
}

async function verifierSignature(jeton, secret) {
  const [corps, sig] = String(jeton).split(".");
  if (!corps || !sig) return null;
  const attendu = await crypto.subtle.sign("HMAC", await cleHmac(secret), new TextEncoder().encode(corps));
  if (!egal(b64url(new Uint8Array(attendu)), sig)) return null;
  try {
    return JSON.parse(new TextDecoder().decode(deb64url(corps)));
  } catch {
    return null;
  }
}

// ─── Outils ──────────────────────────────────────────────────────

function egal(a, b) {
  a = String(a);
  b = String(b);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

const maintenant = () => Math.floor(Date.now() / 1000);

function b64url(octets) {
  let s = "";
  for (const o of octets) s += String.fromCharCode(o);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function deb64url(s) {
  const b = atob(String(s).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}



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
  return new Response(reponse.body, { status: reponse.status, headers: entetes });
}
