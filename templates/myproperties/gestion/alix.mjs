// La page « Alix » de la gestion (Greg, 16.11.2026) : qui a écrit à Alix, son nom WhatsApp, son numéro, ce qu'il a
// écrit, pour pouvoir le recontacter. Alix vit sur le socle MEGGA : la gestion lit son journal par la porte,
//   GET <SOCLE_URL>/site/<SOCLE_CLIENT>/journal?jours=&qui=     (clé du site, SOCLE_SITE_CLE)
// et ne garde rien (ni R2, ni cache). Réservée à un admin connecté à la gestion : jamais à Alix elle-même, jamais
// à un courtier (ce sont les contacts de toute l'agence).
//
//   GET /api/gestion/alix/journal[?jours=1|7|30&qui=…]
//
// La conversation du panneau (module alix-panneau, plan du 18.12.2026, lot 1) : le compte connecté écrit à Alix et lit
// son fil. La garde du module et de la liste de comptes est faite avant, dans gestion() (gestion/alix-panneau.mjs).
//   POST /api/gestion/alix/conversation   {texte, pieces?}   → {reponse, id, quand, cartes, actions, pieces, messages}
//   GET  /api/gestion/alix/conversation   ?avant=   → {messages: [{id, de: "greg"|"alix", texte, quand, actions?, cartes?,
//                                                     pieces?, liste?, voir?, echec?}], suite, en_cours?}
//                                         ?relire=1 → la dernière page, comme sans `avant` ; ne prolonge pas la session
//                                                     (la relecture du panneau toutes les 30 s, lot 5, alix-panneau.mjs)
// relayées à la porte, POST {texte, tour} et GET ?avant= sur <SOCLE_URL>/site/<client>/conversation, avec la clé du
// site. Le tour (lot 2) : 32 hexadécimaux tirés à chaque POST, rangés avec le compte de la session dans alix_tours
// (ouvrirTour) avant l'appel à la porte ; le noyau le renvoie à la gestion dans l'en-tête x-alix-tour de chaque appel
// d'Alix pendant cette réponse, et ses gestes sur un bien s'écrivent sous ce tour (gestion/alix-actions.mjs).
// Un noyau qui ne connaît pas encore `tour` (avant megga-agents#636) refuse {texte, tour} en 400 : la gestion renvoie
// alors une seule fois {texte}, sans tour, avec un compte signé neuf. Un 400 dit que le noyau a refusé le corps avant
// tout tour, donc sans risque de message en double ; aucun autre statut ne relance. Cette réponse vient sans actions.
// Les gestes, leurs cartes, le Suivi d'un bien et « Annuler » : plus bas, « Les gestes d'Alix ».
//   GET  /api/gestion/alix/actions?bien=<slug>   → {lignes: [{id, quand, texte}]}
//   POST /api/gestion/alix/actions/<id>/annuler  → {action, message: {id, texte, quand}}
// « À traiter » (lot 3), au-dessus du fil : gestion/alix-traiter.mjs.
//   GET  /api/gestion/alix/a-traiter             → {lignes, total}
//   POST /api/gestion/alix/a-traiter/<id>        {geste, nom?} → {lignes, total, trace}
// Les pièces (lot 4) : un PDF ou une photo déposé, ce qu'Alix rend pendant un tour, gestion/alix-pieces.mjs.
//   POST /api/gestion/alix/pieces                les octets, le nom dans X-Nom-Fichier → 201 {piece}
//   GET  /api/gestion/alix/pieces/<id>           les octets ; Alix y lit un dépôt (la seule route du module qu'elle lit)
// Le tour du panneau en tâche de fond (lot 4, tâche 4) : plus bas, « Le tour relu, ses pièces ».
//   POST /api/gestion/alix/conversation          {texte, pieces?: [<id>], bien?, vu?} → la réponse finie, ou 202 {en_cours: true, tour}
// Les traces de Contacts (lot 5) : gestion/alix-traces.mjs.
//   GET  /api/gestion/alix/traces?cible=<recherche> → {traces: [{genre, texte, quand}]}
//   GET  /api/gestion/alix/conversation/tour     ?tour=  → {en_cours: true, etapes} ou la réponse finie
//   POST /api/gestion/alix/conversation/arreter  {tour}  → {arrete}
// Le compte n'est ni dans l'adresse ni dans le corps : il part signé dans l'en-tête X-Gestion-Compte, car la clé du
// site est aussi posée sur les sites publics (PUBLIC, modules.mjs). Le compte est le courtier de la session, jamais une
// valeur de la requête ; le noyau vérifie la signature, puis le relie à sa personne gestionnaire.
//   X-Gestion-Compte: v3:<compte>:<exp>:<signature>
//     exp        secondes Unix, maintenant + 120 (le noyau refuse au-delà, et à plus de 300 s dans le futur)
//     signature  HMAC-SHA256 hexadécimal, clé GESTION_PANNEAU_CLE (SITE_PANNEAU_CLE au noyau, la même valeur), de
//                "v3\n<compte>\n<exp>\n<GET|POST>\n<route>\n<empreinte>\n<requête>", route = celle du socle sans paramètres
//                (/site/conversation, /site/conversation/trace, /site/rappels), empreinte = SHA-256 hexadécimal du
//                texte envoyé pour un POST (le texte seul, sans le tour), vide pour un GET, requête = les paramètres mis
//                dans l'adresse (avant=, tour=, n=), en requeteCanonique (gestion/signature.mjs), vide sans paramètre
//     Le noyau accepte encore v2 (sans la ligne requête) pendant la transition (lot 5, décision 11) ; la gestion n'émet
//     plus que v3.
// Sans GESTION_PANNEAU_CLE valable (32 caractères au moins, autre que SOCLE_SITE_CLE), 503 comme sans socle. La porte
// attend Alix jusqu'à 90 s (endormie, elle met 20 à 60 s à se réveiller) : la gestion ne coupe pas avant elle.

// serveur.mjs d'abord, comme avant le lot 2 : il charge actions.mjs et ses modules dans l'ordre qu'ils attendent.
import { ecrireAnnonce, json, peutModifier } from "./serveur.mjs";
import { ecrireVisibilite } from "./actions.mjs";
import { CHEMIN_DONNEES, lire } from "./depot.mjs";
import { trouverAnnonce, typeDocument } from "./annonces.mjs";
import { lireUne } from "./recherches-d1.mjs";
import { hmacHex, maintenant, requeteCanonique, sha256Hex } from "./signature.mjs";
import { socle } from "./socle.mjs";
import { deNom, majuscule, nomDuBien } from "./alix-noms.mjs";
import {
  actionDuCompte, actionsDesMessages, actionsDuBien, actionsDuTour, dernieresSurLesBiens, lierMessage, lignesDuSuivi, marquerAnnulee,
  demarquerAnnulee, montantAffiche, ouvrirTour, poserVisibilite, prixAffiche, prixRange, vueAction,
} from "./alix-actions.mjs";
import { relevantDuTraiter, traiterRoute } from "./alix-traiter.mjs";
import {
  clore, depotsDuCompte, lierPieces, noterDepotsDuTour, piecesDesMessages, piecesRoute, rangerPieceDAlix, relevantDesPiecesDAlix, reserverFinDuTour,
  toursAReprendre, TYPES_PIECE,
} from "./alix-pieces.mjs";
import { baseActions, TOUR } from "./alix-actions.mjs";
import { cartesDesMessages, rangerCartes } from "./alix-cartes.mjs";
import { relevantDesTraces, tracesRoute } from "./alix-traces.mjs";


const ROUTE_CONVERSATION = "/alix/conversation";
const ROUTE_ACTIONS = "/alix/actions";
const ANNULER = /^\/alix\/actions\/(a[0-9a-f]{12})\/annuler$/;
const ROUTE_TOUR = "/alix/conversation/tour";
const ROUTE_ARRETER = "/alix/conversation/arreter";
const ROUTES_DU_TOUR = [ROUTE_TOUR, ROUTE_ARRETER];

export const relevantDAlix = (route) => route === "/alix/journal" || route === ROUTE_CONVERSATION || route === ROUTE_ACTIONS || ANNULER.test(route)
  || relevantDuTraiter(route) || relevantDesPiecesDAlix(route) || ROUTES_DU_TOUR.includes(route) || relevantDesTraces(route);
const ADMIN_SEUL = "Réservé à l'administrateur de l'agence.";
const SANS_REPONSE = "Alix ne répond pas. Réessayez dans un instant.";
const COMPTE_NON_RELIE = "Ce compte n'est pas relié à Alix (réglage de MEGGA).";
// Un message, en caractères (comme le socle, qui compte en points de code) ; le corps de la requête, en octets.
export const TEXTE_MAX = 4000;
const CORPS_MAX = 64 * 1024;
// Ce qu'on garde d'une réponse du socle : un texte, un identifiant, une date, 100 messages par page.
const REPONSE_MAX = 20000;
const PAGE_MAX = 100;
// `vu` (23.12.2026) : un message écrit pendant qu'Alix répondait part après sa réponse. Il porte l'heure (le `quand` du
// noyau, en secondes) du dernier message d'Alix à l'écran quand il a été écrit, 0 s'il n'y en avait pas ; le noyau n'y lit
// pas un oui à ce qu'il a préparé depuis.
const VU_MAX = 1e11;

// Un instant du fil, en secondes, à décimales comme time.time() au noyau : la même forme que la porte accepte pour
// `avant` (AVANT_PANNEAU, porte/src/index.js de megga-agents). `suite` repart telle quelle dans `avant`.
const INSTANT = /^[0-9]{1,12}(\.[0-9]{1,17})?$/;
// Le compte signé : sa forme (celle de SITE_COMPTES au noyau, sans « : »), la durée de la signature, la clé qui signe.
export const COMPTE_SIGNE = /^[a-z0-9][a-z0-9._-]{0,79}$/;
export const SIGNATURE_S = 120;
const CLE_PANNEAU_MIN = 32;

/** La clé qui signe le compte, ou null : absente, trop courte, ou la clé du site (qui est aussi sur les sites publics). */
export function cleDuPanneau(env, cleDuSite) {
  const cle = String(env.GESTION_PANNEAU_CLE || "");
  return cle.length >= CLE_PANNEAU_MIN && cle !== cleDuSite ? cle : null;
}

/** L'en-tête X-Gestion-Compte : le compte, l'échéance et la signature de la requête, liée à sa route du socle
 *  (`/site/conversation`, `/site/conversation/trace`, `/site/rappels`) pour qu'elle ne vaille pour aucune autre
 *  (relecture du 18.12.2026) ; texte pour un POST, null pour un GET ; `params` : ceux mis dans l'adresse (URLSearchParams
 *  ou objet), signés eux aussi (v3, lot 5) pour qu'une signature ne vaille pas pour un autre tour ou une autre page. */
export async function compteSigne(cle, compte, methode, chemin, texte, params = null) {
  const exp = maintenant() + SIGNATURE_S;
  const empreinte = texte === null ? "" : await sha256Hex(texte);
  const message = `v3\n${compte}\n${exp}\n${methode}\n${chemin}\n${empreinte}\n${requeteCanonique(params)}`;
  return `v3:${compte}:${exp}:${await hmacHex(message, cle)}`;
}

/** `contexte` : {config, github} de la gestion, pour lire les annonces et écrire une annulation (gestion/actions.mjs). */
export async function alixRoute(request, env, route, session, appeler = fetch, contexte = {}) {
  if (route === ROUTE_CONVERSATION) return conversation(request, env, session, appeler, contexte);
  if (route === ROUTE_ACTIONS || ANNULER.test(route)) return actionsRoute(request, env, route, session, contexte, appeler);
  // « À traiter », au-dessus du fil (lot 3) : gestion/alix-traiter.mjs.
  if (relevantDuTraiter(route)) return traiterRoute(request, env, route, session, appeler, contexte);
  // Les pièces du panneau (lot 4) : gestion/alix-pieces.mjs.
  if (relevantDesPiecesDAlix(route)) return piecesRoute(request, env, route, session, contexte);
  if (ROUTES_DU_TOUR.includes(route)) return tourRoute(request, env, route, session, appeler, contexte);
  // Les traces de Contacts (lot 5) : gestion/alix-traces.mjs.
  if (relevantDesTraces(route)) return tracesRoute(request, env, route, session);
  if (request.method !== "GET") return json({ erreur: "Introuvable." }, 404);
  if (session.via === "alix" || session.role !== "admin") return json({ erreur: "Réservé à l'administrateur de l'agence." }, 403);
  const s = socle(env);
  if (!s) return json({ erreur: "Le journal d'Alix n'est pas encore relié à la gestion (réglage de MEGGA)." }, 503);
  const { base, cle, client } = s;
  const url = new URL(request.url);
  const jours = ["1", "7", "30"].includes(url.searchParams.get("jours")) ? url.searchParams.get("jours") : "1";
  const qui = String(url.searchParams.get("qui") || "").slice(0, 80);
  let r;
  // reessayer : le socle injoignable ou en panne (Alix endormie met 20 à 60 s à se réveiller) ; la page réessaie seule
  // (app/vues.js, chargerJournal). Une clé refusée ne se règle pas en attendant.
  try {
    r = await appeler(`${base}/site/${client}/journal?${new URLSearchParams({ jours, qui })}`, {
      headers: { authorization: `Bearer ${cle}` },
      redirect: "manual", // la clé ne suit jamais une redirection
    });
  } catch {
    return json({ erreur: "Alix ne répond pas. Réessayez dans un instant.", reessayer: true }, 502);
  }
  if (!r.ok) return json({ erreur: r.status === 401 ? "La clé du journal d'Alix est refusée (réglage de MEGGA)." : "Alix ne répond pas. Réessayez dans un instant.", reessayer: r.status >= 500 }, 502);
  const j = await r.json().catch(() => null);
  if (!j || !Array.isArray(j.personnes)) return json({ erreur: "Le journal d'Alix est illisible." }, 502);
  const texte = (v, n) => String(v ?? "").slice(0, n);
  return new Response(JSON.stringify({
    periode: texte(j.periode, 40), total: Number(j.total) || 0,
    personnes: j.personnes.slice(0, 200).map((p) => ({
      personne: texte(p.personne, 24), nom: texte(p.nom, 80), role: texte(p.role, 20), dernier: Number(p.dernier) || 0,
      messages: Number(p.messages) || 0,
      extraits: (Array.isArray(p.extraits) ? p.extraits : []).slice(0, 16).map((m) => ({ quand: Number(m.quand) || 0, sens: m.sens === "envoye" ? "envoye" : "recu", texte: texte(m.texte, 300) })),
    })),
  }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}

// ─── La conversation du panneau ──────────────────────────────────

const borne = (v, n) => String(v ?? "").slice(0, n);
/** Une date telle que le socle la donne : un nombre, sinon un texte court. */
const date = (v) => (typeof v === "number" && Number.isFinite(v) ? v : borne(v, 40));
/** Un identifiant : un nombre, sinon un texte court. */
const ident = (v) => (typeof v === "number" && Number.isFinite(v) ? v : borne(v, 80));

/** Le socle, la clé du panneau et le compte de la session, ou la réponse qui refuse (403, 503, 502). */
function relaisDuPanneau(env, session) {
  // Le panneau est à l'admin connecté par cookie : ni Alix, ni le jeton du fichier des annonces, ni un courtier.
  if (session.via || session.role !== "admin") return { refus: json({ erreur: ADMIN_SEUL }, 403) };
  const s = socle(env);
  const clePanneau = s && cleDuPanneau(env, s.cle);
  if (!s || !clePanneau) return { refus: json({ erreur: "Alix n'est pas reliée à cette gestion (réglage de MEGGA)." }, 503) };
  // Un courtier hors de la forme que le noyau connaît ne sera jamais relié : la même réponse qu'un compte refusé.
  if (!COMPTE_SIGNE.test(String(session.courtier ?? ""))) return { refus: json({ erreur: COMPTE_NON_RELIE }, 502) };
  return { s, clePanneau };
}

/** Un refus de la porte, rendu au panneau ; null si la réponse est bonne (2xx). */
async function refusDeLaPorte(r) {
  if (r.status === 429) {
    const j = await r.json().catch(() => null);
    const attente = Math.max(0, Math.min(3600, Math.round(Number(j?.attente)) || 0));
    return json({ erreur: SANS_REPONSE, attente }, 429);
  }
  // 401 : la clé du site refusée ; 403 : la signature refusée, ou ce compte relié à aucune personne gestionnaire. Rien
  // de cela ne se règle en attendant. Une redirection (la clé ne la suit pas) non plus.
  if (r.status === 401) return json({ erreur: "La clé d'Alix est refusée (réglage de MEGGA)." }, 502);
  if (r.status === 403) return json({ erreur: COMPTE_NON_RELIE }, 502);
  if (!r.ok) return json({ erreur: SANS_REPONSE, reessayer: r.status >= 500 }, 502);
  return null;
}
const illisible = () => json({ erreur: "La réponse d'Alix est illisible." }, 502);

async function conversation(request, env, session, appeler, contexte) {
  if (request.method !== "GET" && request.method !== "POST") return json({ erreur: "Introuvable." }, 404);
  const { s, clePanneau, refus } = relaisDuPanneau(env, session);
  if (refus) return refus;
  const { base, cle, client } = s;
  const adresse = `${base}/site/${client}/conversation`;

  let corps = null;
  if (request.method === "POST") {
    const brut = await request.text().catch(() => null);
    if (brut === null || brut.length > CORPS_MAX) return json({ erreur: "Message trop long." }, 400);
    let lu;
    try {
      lu = JSON.parse(brut);
    } catch {
      return json({ erreur: "Requête illisible." }, 400);
    }
    // Bien formé (un demi-caractère isolé devient U+FFFD) : l'empreinte signée ici est celle du texte que lit le noyau.
    const texte = typeof lu?.texte === "string" ? lu.texte.trim().toWellFormed() : "";
    if (!texte) return json({ erreur: "Message vide." }, 400);
    if ([...texte].length > TEXTE_MAX) return json({ erreur: "Message trop long." }, 400);
    // Le texte et le tour : le compte part signé dans l'en-tête, celui de la session, quoi que dise le corps. Le tour
    // marque les gestes d'Alix pendant cette réponse (gestion/alix-actions.mjs) ; la signature porte sur le texte seul.
    corps = { texte, tour: nouveauTour() };
    // Les pièces déposées (lot 4) : des dépôts de ce compte, quatre au plus, sans doublon ; sinon 400, rien n'est appelé.
    if (lu.pieces !== undefined && lu.pieces !== null) {
      const ids = Array.isArray(lu.pieces) ? lu.pieces : null;
      if (!ids || ids.length > PIECES_MAX || ids.some((x) => typeof x !== "string") || new Set(ids).size !== ids.length) {
        return json({ erreur: "Requête illisible." }, 400);
      }
      if (ids.length) {
        let depots;
        try {
          depots = await depotsDuCompte(env, session.courtier, ids);
        } catch (e) {
          if (e.statut) return json({ erreur: e.message }, e.statut);
          throw e;
        }
        if (depots.length !== ids.length) return json({ erreur: "Requête illisible." }, 400);
        corps.pieces = depots.map((d) => ({ cle: d.id, nom: d.nom, type: d.type }));
      }
    }
    // Le bien choisi sous « Lequel ? » (lot 5, décision 9) : une annonce qui existe et que la session peut modifier, son
    // slug d'aujourd'hui transmis au socle ; sinon 400, rien n'est appelé. La signature porte toujours sur le texte seul.
    if (lu.bien !== undefined && lu.bien !== null) {
      let annonce;
      try {
        annonce = await bienDeLaSession(session, contexte, lu.bien);
      } catch (e) {
        // Les annonces ne se lisent pas : un refus propre, rien n'est appelé.
        console.error("panneau : bien choisi non vérifié", e?.message ?? e);
        return json({ erreur: "Alix ne répond pas. Réessayez dans un instant." }, 502);
      }
      if (!annonce) return json({ erreur: "Requête illisible." }, 400);
      corps.bien = annonce.slug;
    }
    if (typeof lu.vu === "number" && lu.vu >= 0 && lu.vu <= VU_MAX) corps.vu = lu.vu;
  }
  const q = new URL(request.url).searchParams;
  // La relecture (lot 5) : la dernière page, `avant` ignoré.
  const avant = q.get("relire") === "1" ? "" : q.get("avant") || "";
  // Les paramètres mis dans l'adresse, signés tels quels (v3).
  const params = INSTANT.test(avant) ? new URLSearchParams({ avant }) : null;
  const parametres = params ? `?${params}` : "";
  // Le tour, lié au compte de la session avant l'appel : seul un tour ouvert ici écrit des gestes et se relit. Une panne
  // de la table ne fait pas échouer la conversation : la réponse vient sans actions.
  if (corps && env.RECHERCHES) {
    try {
      await ouvrirTour(env, session.courtier, corps.tour);
    } catch (e) {
      console.error("alix_tours : tour non ouvert", e?.message ?? e);
    }
    // Chaque tour, dépôts ou non : sa fin se prend une fois, au POST, à la relecture, ou au chargement du fil.
    try {
      await noterDepotsDuTour(env, session.courtier, corps.tour, (corps.pieces || []).map((p) => p.cle));
    } catch (e) {
      console.error("alix_tours_pieces : tour non noté", e?.message ?? e);
    }
  }
  // Le fil se charge (la première page) : les tours de ce compte que personne n'a relus jusqu'au bout sont finis ici.
  // `en_cours` : l'un d'eux tourne encore ; un message que le fil ne porte pas est peut-être le sien.
  const enCours = !corps && !parametres && await reprendreLesTours(env, session, contexte, s, clePanneau, appeler);

  // Pas de délai plus court que celui de la porte (90 s) : un tour coupé ici pourrait avoir eu lieu, et un second
  // essai ferait un message en double.
  const envoyer = async (c) => appeler(c ? adresse : `${adresse}${parametres}`, {
    method: c ? "POST" : "GET",
    headers: {
      authorization: `Bearer ${cle}`,
      "x-gestion-compte": await compteSigne(clePanneau, session.courtier, c ? "POST" : "GET", "/site/conversation", c ? c.texte : null, c ? null : params),
      ...(c ? { "content-type": "application/json" } : {}),
    },
    ...(c ? { body: JSON.stringify(c) } : {}),
    redirect: "manual", // la clé ne suit jamais une redirection
  });
  let r;
  try {
    r = await envoyer(corps);
    // Un noyau d'avant `vu` refuse lui aussi le corps avant tout tour : renvoyé sans lui, le reste gardé.
    if (corps && r.status === 400 && corps.vu !== undefined) {
      delete corps.vu;
      r = await envoyer(corps);
    }
    // Un noyau d'avant `tour` refuse le corps en 400, avant tout tour : un seul renvoi, sans tour (voir l'en-tête). Avec
    // des pièces ou un bien, jamais : ils ne partiraient pas, et le 400 peut être leur refus.
    if (corps && r.status === 400 && !corps.pieces && !corps.bien) {
      corps = { texte: corps.texte };
      r = await envoyer(corps);
    }
  } catch {
    return json({ erreur: SANS_REPONSE, reessayer: true }, 502);
  }
  const refusPorte = await refusDeLaPorte(r);
  if (refusPorte) return refusPorte;
  const j = await r.json().catch(() => null);
  if (!j || typeof j !== "object") return illisible();

  if (corps) {
    // Le tour tourne encore (lot 4) : le panneau le relit par GET /alix/conversation/tour.
    if (r.status === 202 && corps.tour) return json({ en_cours: true, tour: corps.tour }, 202);
    if (typeof j.reponse !== "string") return illisible();
    return json(await finDuTour(env, session, contexte, s, clePanneau, appeler, corps.tour ?? null, j));
  }
  if (!Array.isArray(j.messages)) return illisible();
  // Un même id une seule fois (la relecture des 30 s qui croise un tour, lot 5) : le dernier rendu par le socle.
  const ids = new Set();
  const messages = j.messages
    .filter((m) => m && (m.de === "greg" || m.de === "alix") && typeof m.texte === "string")
    .slice(-PAGE_MAX)
    // `echec` : l'excuse d'un tour en échec, marquée par le socle ; le panneau laisse « Réessayer » sous le message de Greg.
    .map((m) => ({ id: ident(m.id), de: m.de, texte: borne(m.texte, REPONSE_MAX), quand: date(m.quand), ...(m.de === "alix" && m.echec === true ? { echec: true } : {}) }))
    .reverse().filter((m) => m.id === "" || (!ids.has(String(m.id)) && ids.add(String(m.id)))).reverse();
  const suite = typeof j.suite === "number" && Number.isFinite(j.suite) ? j.suite
    : typeof j.suite === "string" && INSTANT.test(j.suite) ? j.suite : null;
  await gestesDesMessages(env, session, contexte, messages);
  await cartesDeLHistorique(env, session, contexte, messages);
  await piecesDeLHistorique(env, session, messages);
  return json({ messages, suite, ...(enCours ? { en_cours: true } : {}) });
}

// ─── Le tour relu, ses pièces ────────────────────────────────────
//
// Le tour du panneau tourne en tâche de fond au socle (240 s au plus) ; le POST l'attend 20 s. Fini, la réponse ; sinon
// 202 {en_cours: true, tour}, et le panneau relit :
//   GET  /api/gestion/alix/conversation/tour?tour=  → {en_cours: true, etapes: [{code: photos|texte|page, n}]}, puis la
//        réponse finie {reponse, id, quand, cartes, actions, pieces, messages}
//   POST /api/gestion/alix/conversation/arreter {tour} → {arrete: true|false}
// Le tour doit être un tour ouvert par ce compte (alix_tours, ouvrirTour au POST) : sinon 404, sans appel au socle.
// Relayés à GET <socle>/site/<client>/conversation/tour et POST …/conversation/arreter, compte signé (chemin sans
// paramètres, `tour=` signé à part en v3 ; empreinte du corps brut pour l'arrêt). Un tour inconnu au socle (arrêté,
// oublié après 10 minutes) : 404.
//
// LA FIN D'UN TOUR (finDuTour), dans le POST ou à la relecture : ses gestes et ses cartes (gestesDuTour), puis ses pièces.
// La première fin lue (reserverFinDuTour) range chaque pièce rendue par le socle : document et image lus par GET
// …/conversation/piece?tour=&n= (le type reconnu aux octets doit être celui annoncé), un lien sans octets, tous rangés par
// rangerPieceDAlix sous l'id de la réponse ; les dépôts envoyés avec le tour sont rattachés à cette même réponse
// (lierPieces) : le socle ne rend pas l'id du message reçu, et le panneau les montre sous la bulle de Greg qui précède
// (origine « depot »). Une pièce qui ne se range pas (type refusé, panne) est retirée et notée en console.error. Une
// relecture suivante rend la même réponse, ses pièces relues dans D1, sans rien ranger de nouveau.
// `pieces` : [{id, nom, type, taille, genre, origine: depot|alix, legende, lien?}]. `messages` : les textes gardés par le
// socle pendant le tour (mots de passe compris), rendus tels quels, rangés nulle part (décision 2).

const PIECES_MAX = 4;
const PIECES_DU_TOUR_MAX = 20;
const MESSAGES_MAX = 20;
const ETAPES = new Set(["photos", "texte", "page"]);

/** La réponse finie d'un tour : gestes, cartes, pièces rangées une fois, messages. Ne lève pas. */
async function finDuTour(env, session, contexte, s, clePanneau, appeler, tour, j) {
  const id = ident(j.id);
  const { cartes, actions } = await gestesDuTour(env, session, contexte, tour, id, j.cartes);
  const { liste, voir } = await listeDuTour(env, session, contexte, id, j.liste);
  const messages = (Array.isArray(j.messages) ? j.messages : []).filter((m) => typeof m === "string").slice(0, MESSAGES_MAX).map((m) => borne(m, REPONSE_MAX));
  let pieces = [];
  if (tour && env.RECHERCHES && env.PHOTOS && id !== "") {
    try {
      const { reserve, depots } = await reserverFinDuTour(env, session.courtier, tour);
      if (reserve) {
        await rangerLesPieces(env, session, s, clePanneau, appeler, tour, id, j.pieces);
        if (depots.length) await lierPieces(env, session.courtier, depots, id);
      }
      pieces = (await piecesDesMessages(env, session.courtier, [id])).get(String(id)) || [];
    } catch (e) {
      console.error("alix_pieces : pièces du tour non rangées", e?.message ?? e);
    }
  }
  return { reponse: borne(j.reponse, REPONSE_MAX), id, quand: date(j.quand), cartes: sansDoublonDeLaListe(cartes, liste, actions), actions, liste, voir, pieces, messages };
}

/** Un bien de la liste ne revient pas en carte simple sous la même réponse, sauf s'il porte un geste (prix barré, Annuler). */
function sansDoublonDeLaListe(cartes, liste, actions) {
  if (!Array.isArray(cartes) || !liste?.length) return cartes;
  const dansLaListe = new Set(liste.map((c) => String(c.ref)));
  const avecGeste = new Set((actions || []).map((a) => String(a.bien)));
  return cartes.filter((c) => c.genre !== "bien" || !dansLaListe.has(String(c.ref)) || avecGeste.has(String(c.ref)));
}

/** Les pièces rendues par le socle, rangées sous la réponse `message`, une à une ; une pièce refusée est passée. */
async function rangerLesPieces(env, session, s, clePanneau, appeler, tour, message, brutes) {
  for (const p of (Array.isArray(brutes) ? brutes : []).slice(0, PIECES_DU_TOUR_MAX)) {
    try {
      if (!p || typeof p !== "object") throw new Error("pièce illisible");
      const commun = { message, genre: p.genre, nom: borne(p.nom, 200), type: p.type, legende: p.legende ?? null };
      if (p.genre === "lien") {
        await rangerPieceDAlix(env, session.courtier, { ...commun, lien: p.lien });
        continue;
      }
      if (!["document", "image"].includes(p.genre) || !TYPES_PIECE[p.type] || !Number.isInteger(p.n) || p.n < 1 || p.n > 999) throw new Error("pièce hors forme");
      const params = new URLSearchParams({ tour, n: String(p.n) });
      const r = await appeler(`${s.base}/site/${s.client}/conversation/piece?${params}`, {
        headers: {
          authorization: `Bearer ${s.cle}`,
          "x-gestion-compte": await compteSigne(clePanneau, session.courtier, "GET", "/site/conversation/piece", null, params),
        },
        redirect: "manual",
      });
      if (!r.ok) throw new Error(`pièce non lue : ${r.status}`);
      const octets = new Uint8Array(await r.arrayBuffer());
      if (typeDocument(octets.slice(0, 64), "") !== p.type) throw new Error("type refusé");
      await rangerPieceDAlix(env, session.courtier, { ...commun, octets });
    } catch (e) {
      console.error("alix_pieces : pièce d'Alix non rangée", e?.message ?? e);
    }
  }
}

/** L'historique : chaque message qui a des pièces de ce compte les porte. Ne lève pas. */
async function piecesDeLHistorique(env, session, messages) {
  if (!env.RECHERCHES || !messages.length) return;
  try {
    const parMessage = await piecesDesMessages(env, session.courtier, messages.map((m) => m.id));
    for (const m of messages) {
      const pieces = parMessage.get(String(m.id));
      if (pieces?.length) m.pieces = pieces;
    }
  } catch (e) {
    console.error("alix_pieces : historique non relu", e?.message ?? e);
  }
}

/** Ce tour a été ouvert par ce compte (alix_tours). Faux sans la base, ou sur une panne. */
async function tourDuCompte(env, compte, tour) {
  if (!env.RECHERCHES || !TOUR.test(String(tour ?? ""))) return false;
  try {
    const db = await baseActions(env);
    const l = await db.prepare("SELECT compte FROM alix_tours WHERE tour = ?").bind(tour).first();
    return l?.compte === compte;
  } catch (e) {
    console.error("alix_tours : tour non relu", e?.message ?? e);
    return false;
  }
}

/** GET <socle>/site/<client>/conversation/tour?tour=, compte signé. Lève si le socle est injoignable. */
async function lireTourAuSocle(s, clePanneau, session, appeler, tour) {
  const params = new URLSearchParams({ tour });
  return appeler(`${s.base}/site/${s.client}/conversation/tour?${params}`, {
    method: "GET",
    headers: {
      authorization: `Bearer ${s.cle}`,
      "x-gestion-compte": await compteSigne(clePanneau, session.courtier, "GET", "/site/conversation/tour", null, params),
    },
    redirect: "manual", // la clé ne suit jamais une redirection
  });
}

// LA REPRISE. Seuls le POST et la relecture du panneau finissaient un tour : un navigateur qui cesse de relire (502
// passager, page rechargée, onglet fermé) perdait la fiche d'un tour long. Au chargement du fil (GET sans `avant`), les
// tours de ce compte encore sans fin rendue (alix_tours_pieces), ouverts depuis moins de 10 minutes (le socle oublie un
// tour fini après 10 minutes), trois au plus, sont relus au socle : fini, finDuTour range ses pièces avant que le fil se
// lise ; en cours, rien. Inconnu au socle (arrêté, oublié, conteneur redémarré) et ouvert depuis plus de 2 minutes (le POST
// a eu le temps de le lancer), sa fin est close. Rien de ceci ne fait échouer le fil. Rend vrai si l'un d'eux tourne encore, ou
// si la porte ne dit rien de lui.
const REPRISE_MAX = 3;
const REPRISE_MS = 10 * 60000;
const INCONNU_MS = 2 * 60000;

async function reprendreLesTours(env, session, contexte, s, clePanneau, appeler) {
  if (!env.RECHERCHES) return false;
  let tours;
  try {
    tours = await toursAReprendre(env, session.courtier, Date.now() - REPRISE_MS, REPRISE_MAX);
  } catch (e) {
    console.error("alix_tours_pieces : tours à reprendre non lus", e?.message ?? e);
    return false;
  }
  return (await Promise.all(tours.map(async ({ tour, quand }) => {
    try {
      const r = await lireTourAuSocle(s, clePanneau, session, appeler, tour);
      if (r.status === 404) {
        if (Date.now() - quand > INCONNU_MS) await clore(env, session.courtier, tour);
        return false;
      }
      const j = await r.json().catch(() => null);
      // Fini en échec (son excuse), ou refusé : plus rien ne tourne.
      if (!r.ok) return r.status >= 500 && typeof j?.reponse !== "string";
      if (!j || j.en_cours === true || typeof j.reponse !== "string") return true;
      await finDuTour(env, session, contexte, s, clePanneau, appeler, tour, j);
      return false;
    } catch (e) {
      console.error("alix : tour non repris", e?.message ?? e);
      return true;
    }
  }))).includes(true);
}

async function tourRoute(request, env, route, session, appeler, contexte) {
  const relire = route === ROUTE_TOUR;
  if (request.method !== (relire ? "GET" : "POST")) return json({ erreur: "Introuvable." }, 404);
  const { s, clePanneau, refus } = relaisDuPanneau(env, session);
  if (refus) return refus;
  let tour;
  if (relire) {
    tour = new URL(request.url).searchParams.get("tour") || "";
  } else {
    const brut = await request.text().catch(() => null);
    let lu = null;
    try { lu = brut !== null && brut.length <= 4096 ? JSON.parse(brut) : null; } catch {}
    if (!lu || typeof lu !== "object") return json({ erreur: "Requête illisible." }, 400);
    tour = typeof lu.tour === "string" ? lu.tour : "";
  }
  if (!(await tourDuCompte(env, session.courtier, tour))) return json({ erreur: "Introuvable." }, 404);

  const corps = relire ? null : JSON.stringify({ tour });
  let r;
  try {
    r = relire ? await lireTourAuSocle(s, clePanneau, session, appeler, tour) : await appeler(`${s.base}/site/${s.client}/conversation/arreter`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${s.cle}`,
        "x-gestion-compte": await compteSigne(clePanneau, session.courtier, "POST", "/site/conversation/arreter", corps),
        "content-type": "application/json",
      },
      body: corps,
      redirect: "manual", // la clé ne suit jamais une redirection
    });
  } catch {
    return json({ erreur: SANS_REPONSE, reessayer: true }, 502);
  }
  // Inconnu au socle : arrêté, oublié (10 minutes), ou le conteneur a redémarré.
  if (r.status === 404) return json({ erreur: "Introuvable." }, 404);
  const refusPorte = await refusDeLaPorte(r);
  if (refusPorte) return refusPorte;
  const j = await r.json().catch(() => null);
  if (!j || typeof j !== "object") return illisible();
  if (!relire) return json({ arrete: j.arrete === true });
  if (j.en_cours === true) {
    const etapes = (Array.isArray(j.etapes) ? j.etapes : []).filter((e) => e && ETAPES.has(e.code)).slice(0, 20)
      .map((e) => ({ code: e.code, n: Number.isInteger(e.n) && e.n >= 0 && e.n <= 999 ? e.n : 0 }));
    return json({ en_cours: true, etapes });
  }
  if (typeof j.reponse !== "string") return illisible();
  return json(await finDuTour(env, session, contexte, s, clePanneau, appeler, tour, j));
}

// ─── Les gestes d'Alix : cartes, actions, Suivi, Annuler ─────────
//
// Pendant un tour du panneau, Alix écrit dans la gestion avec l'en-tête x-alix-tour ; chaque geste sur un bien laisse
// une ligne dans alix_actions (gestion/alix-actions.mjs). La réponse du POST relit les lignes de son tour ; l'historique
// rattache à chaque réponse d'Alix celles de son message.
//   POST /api/gestion/alix/conversation   → {reponse, id, quand, cartes, actions}
//   GET  /api/gestion/alix/conversation   → chaque message qui a des actions porte {actions, cartes}
//     cartes   bien   {genre, ref, titre, commune, reference (ou null), prix, vignette, masquee, archivee} (prix tel que la gestion l'affiche,
//                     vignette : une image de la gestion, ou null ; jamais l'adresse)
//              client {genre, ref, nom, budget} (budget : le maximum de la recherche, affiché comme un prix, ou null)
//              Une carte inconnue ou illisible est retirée ; le bien de chaque action a toujours la sienne.
//     actions  [{id, genre, bien, avant, apres, avantTexte, apresTexte, quand, annulable, annulee}]
//   GET  /api/gestion/alix/actions?bien=<slug>   → {lignes: [{id, quand, texte}]} : le Suivi du bien, les gestes de ce
//                                                  compte et leurs annulations, le plus récent d'abord
//   POST /api/gestion/alix/actions/<id>/annuler  → {action, message} ; message : la trace d'Alix (plus bas, « La trace de
//                                                  l'annulation ») ; 404 hors de ce compte ; 409 {erreur} : déjà annulée, une
//                                                  action plus récente sur le bien, ou le bien changé depuis (pour un
//                                                  prix : le français ou l'anglais). `annulee` se pose avant l'écriture
//                                                  du bien (une seule de deux annulations simultanées passe) et revient
//                                                  à NULL si l'écriture est refusée ou échoue.
// Le module et la liste de comptes sont gardés avant (gestion()) ; Alix elle-même reçoit 403. Rien de ceci ne fait
// échouer une réponse d'Alix : une panne de la table ou des annonces se note en console.error, sans cartes ni actions.

const SLUG = /^[a-z0-9-]{1,120}$/;
const RECHERCHE = /^r[0-9a-f]{10}$/;
const CARTES_MAX = 4;

/** Un tour du panneau : 32 hexadécimaux, tiré au hasard à chaque POST. */
const nouveauTour = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (o) => o.toString(16).padStart(2, "0")).join("");

/** Les cartes rendues par le noyau, lisibles : [{genre, ref}], sans doublon. */
function cartesLues(brutes) {
  const vues = new Set();
  return (Array.isArray(brutes) ? brutes : []).filter((c) => c && typeof c === "object"
    && ((c.genre === "bien" && SLUG.test(String(c.ref))) || (c.genre === "client" && RECHERCHE.test(String(c.ref))))
    && !vues.has(`${c.genre}:${c.ref}`) && vues.add(`${c.genre}:${c.ref}`)).slice(0, CARTES_MAX).map((c) => ({ genre: c.genre, ref: String(c.ref) }));
}

/** Les cartes complétées depuis les annonces et les recherches ; une carte inconnue, ou hors des droits, est retirée. */
/** Un autre bien, non archivé, a le même type dans la même commune. */
function homonyme(donnees, annonce) {
  const toutes = [...(Array.isArray(donnees?.annonces) ? donnees.annonces : []), ...(Array.isArray(donnees?.masquees) ? donnees.masquees : [])];
  return toutes.some((a) => a && a.slug !== annonce.slug && !a.archivee && a.categorie === annonce.categorie && a.localite === annonce.localite);
}

async function completerCartes(env, session, contexte, cartes, { noms = false } = {}) {
  if (!cartes.length) return [];
  let donnees = null;
  if (cartes.some((c) => c.genre === "bien") && contexte.config) {
    const { textes } = await lire(contexte.config, contexte.github);
    donnees = JSON.parse(textes[CHEMIN_DONNEES]);
  }
  const sortie = [];
  for (const c of cartes) {
    if (c.genre === "bien") {
      const { annonce, masquee } = donnees ? trouverAnnonce(donnees, c.ref) : { annonce: null };
      if (!annonce || !peutModifier(session, annonce)) continue;
      const image = annonce.carte || annonce.photos?.[0]?.[0] || null;
      sortie.push({
        genre: "bien", ref: annonce.slug, titre: String(annonce.titre || ""), commune: String(annonce.localite || ""),
        reference: annonce.reference ? String(annonce.reference) : null, prix: prixAffiche(annonce.prix),
        vignette: image ? `/gestion/images/${encodeURIComponent(image)}` : null, masquee: !!masquee, archivee: !!annonce.archivee,
        // Pour nommer le bien dans une phrase d'Alix (alix-noms.mjs), jamais rendus au panneau.
        ...(noms ? { categorie: String(annonce.categorie || ""), homonyme: homonyme(donnees, annonce) } : {}),
      });
    } else {
      const r = env.RECHERCHES ? await lireUne(env.RECHERCHES, c.ref).catch(() => null) : null;
      if (!r || !(session.role === "admin" || r.courtier === session.courtier)) continue;
      const max = r.criteres?.budgetMax;
      sortie.push({
        genre: "client", ref: r.id, nom: [r.client?.prenom, r.client?.nom].filter(Boolean).join(" "),
        budget: max ? montantAffiche(max, r.criteres?.devise || "CHF", r.criteres?.transaction === "location" ? r.criteres?.periode : null) : null,
      });
    }
  }
  return sortie;
}

/** Les actions vues par le panneau, et les cartes avec le bien de chacune. */
async function avecLesBiens(env, session, contexte, actions, cartes) {
  const dernieres = await dernieresSurLesBiens(env, actions.map((a) => a.bien));
  const manquent = [...new Set(actions.map((a) => a.bien))].filter((b) => !cartes.some((c) => c.genre === "bien" && c.ref === b)).map((ref) => ({ genre: "bien", ref }));
  return { actions: actions.map((a) => vueAction(a, dernieres)), cartes: await completerCartes(env, session, contexte, [...cartes, ...manquent]) };
}

/** Après un tour : ses actions liées au message d'Alix, ses cartes complétées. Ne lève pas. */
async function gestesDuTour(env, session, contexte, tour, message, brutes) {
  const cartes = cartesLues(brutes);
  let actions = [];
  if (env.RECHERCHES) {
    try {
      await lierMessage(env, session.courtier, tour, message);
      actions = await actionsDuTour(env, session.courtier, tour);
    } catch (e) {
      console.error("alix_actions : tour non relu", e?.message ?? e);
    }
  }
  try {
    return await avecLesBiens(env, session, contexte, actions, cartes);
  } catch (e) {
    console.error("panneau : cartes non complétées", e?.message ?? e);
    return { cartes: [], actions: [] };
  }
}

/** L'historique : chaque message qui a des actions de ce compte les porte, avec la carte de leur bien. Ne lève pas. */
async function gestesDesMessages(env, session, contexte, messages) {
  if (!env.RECHERCHES || !messages.length) return;
  try {
    const parMessage = await actionsDesMessages(env, session.courtier, messages.map((m) => m.id));
    if (!parMessage.size) return;
    // Une seule lecture des annonces et des dernières actions pour toute la page.
    const toutes = await avecLesBiens(env, session, contexte, [...parMessage.values()].flat(), []);
    const vues = new Map(toutes.actions.map((a) => [a.id, a]));
    for (const m of messages) {
      const actions = parMessage.get(String(m.id));
      if (!actions?.length) continue;
      const biens = new Set(actions.map((a) => a.bien));
      Object.assign(m, { actions: actions.map((a) => vues.get(a.id)), cartes: toutes.cartes.filter((c) => biens.has(c.ref)) });
    }
  } catch (e) {
    console.error("alix_actions : historique non relu", e?.message ?? e);
  }
}

// LA LISTE D'UNE RÉPONSE (lot 5, décisions 9 et 10). Le socle rend `liste: [slug…]` (1 à 25, venus de montrer_biens) : la
// réponse finie porte `liste`, les cartes de ces biens complétées comme les autres (sans ceux hors des droits), et `voir`
// {type, commune} : le type (categorie) et la commune communs à tous les biens de la liste, null s'ils diffèrent (« Voir
// les N » du panneau ouvre le portefeuille sur eux). Les slugs sont rangés avec le message (alix-cartes.mjs) : GET
// /alix/conversation les rend sous lui, comme ses actions ; la carte du client d'une trace de la gestion (« … est à
// relancer aujourd’hui. ») aussi, dans `cartes`. Rien de ceci ne fait échouer une réponse.
const LISTE_MAX = 25;

/** L'annonce de ce slug, si elle existe et que la session la modifie ; null sinon. */
async function bienDeLaSession(session, contexte, slug) {
  if (typeof slug !== "string" || !SLUG.test(slug) || !contexte.config) return null;
  const { textes } = await lire(contexte.config, contexte.github);
  const { annonce } = trouverAnnonce(JSON.parse(textes[CHEMIN_DONNEES]), slug);
  return annonce && peutModifier(session, annonce) ? annonce : null;
}

/** Les slugs de la liste rendue par le socle, lisibles, sans doublon, 25 au plus. */
function listeLue(brutes) {
  const vus = new Set();
  return (Array.isArray(brutes) ? brutes : []).filter((x) => typeof x === "string" && SLUG.test(x) && !vus.has(x) && vus.add(x)).slice(0, LISTE_MAX);
}

/** Les cartes complétées avec { noms: true } : {liste (sans categorie ni homonyme), voir}. */
function listeVue(cartes) {
  const [a] = cartes;
  const commun = a && a.categorie && a.commune && cartes.every((c) => c.categorie === a.categorie && c.commune === a.commune);
  return { liste: cartes.map(({ categorie, homonyme, ...c }) => c), voir: commun ? { type: a.categorie, commune: a.commune } : null };
}

/** La liste d'un tour : rangée avec le message, complétée. Ne lève pas. */
async function listeDuTour(env, session, contexte, message, brutes) {
  const slugs = listeLue(brutes);
  if (!slugs.length) return { liste: [], voir: null };
  const refs = slugs.map((ref) => ({ genre: "bien", ref }));
  if (env.RECHERCHES && message !== "") {
    try {
      await rangerCartes(env, session.courtier, message, "liste", refs);
    } catch (e) {
      console.error("alix_cartes : liste non rangée", e?.message ?? e);
    }
  }
  try {
    return listeVue(await completerCartes(env, session, contexte, refs, { noms: true }));
  } catch (e) {
    console.error("panneau : liste non complétée", e?.message ?? e);
    return { liste: [], voir: null };
  }
}

/** L'historique : la liste et les cartes rangées sous chaque message (alix_cartes), complétées en une fois. Ne lève pas. */
async function cartesDeLHistorique(env, session, contexte, messages) {
  if (!env.RECHERCHES || !messages.length) return;
  try {
    const parMessage = await cartesDesMessages(env, session.courtier, messages.map((m) => m.id));
    if (!parMessage.size) return;
    const lisible = (c) => c && ((c.genre === "bien" && SLUG.test(String(c.ref))) || (c.genre === "client" && RECHERCHE.test(String(c.ref))));
    const cle = (c) => `${c.genre}:${c.ref}`;
    const toutes = new Map();
    for (const r of parMessage.values()) for (const c of [...(r.liste || []), ...(r.cartes || [])]) if (lisible(c)) toutes.set(cle(c), { genre: c.genre, ref: String(c.ref) });
    const parRef = new Map((await completerCartes(env, session, contexte, [...toutes.values()], { noms: true })).map((c) => [cle(c), c]));
    const completees = (refs) => (refs || []).filter(lisible).map((c) => parRef.get(cle(c))).filter(Boolean);
    for (const m of messages) {
      const r = parMessage.get(String(m.id));
      if (!r) continue;
      const liste = completees(r.liste);
      if (liste.length) Object.assign(m, listeVue(liste));
      const cartes = completees(r.cartes).map(({ categorie, homonyme, ...c }) => c);
      const deja = m.cartes || [];
      const neuves = cartes.filter((c) => !deja.some((d) => cle(d) === cle(c)));
      if (neuves.length) m.cartes = [...deja, ...neuves];
      if (m.liste?.length && m.cartes) m.cartes = sansDoublonDeLaListe(m.cartes, m.liste, m.actions);
    }
  } catch (e) {
    console.error("alix_cartes : historique non relu", e?.message ?? e);
  }
}

const REFUS = {
  annulee: "Cette action est déjà annulée.",
  recente: "Seule la dernière action sur ce bien s'annule.",
  prix: "Le prix a changé depuis. Rien n'est annulé.",
  bien: "Le bien a changé depuis. Rien n'est annulé.",
};
const memeEtat = (a, b) => !!a?.masquee === !!b?.masquee && !!a?.archivee === !!b?.archivee;

async function actionsRoute(request, env, route, session, contexte, appeler = fetch) {
  // Le panneau est à l'admin connecté par cookie (la garde du module est passée avant) : jamais à Alix elle-même.
  if (session.via || session.role !== "admin") return json({ erreur: ADMIN_SEUL }, 403);
  if (route === ROUTE_ACTIONS) {
    if (request.method !== "GET") return json({ erreur: "Introuvable." }, 404);
    const bien = new URL(request.url).searchParams.get("bien") || "";
    if (!SLUG.test(bien) || !env.RECHERCHES) return json({ lignes: [] });
    return json({ lignes: lignesDuSuivi(await actionsDuBien(env, session.courtier, bien)) });
  }
  if (request.method !== "POST") return json({ erreur: "Introuvable." }, 404);
  const id = ANNULER.exec(route)[1];
  const action = env.RECHERCHES ? await actionDuCompte(env, session.courtier, id) : null;
  if (!action) return json({ erreur: "Introuvable." }, 404);
  if (action.annulee) return json({ erreur: REFUS.annulee }, 409);
  if ((await dernieresSurLesBiens(env, [action.bien])).get(action.bien) !== action.id) return json({ erreur: REFUS.recente }, 409);
  const { config, github } = contexte;
  if (!config) return json({ erreur: "Introuvable." }, 404);

  // `annulee` d'abord : de deux annulations simultanées, seule celle qui le pose écrit le bien.
  const quand = Date.now();
  let marquee;
  try {
    marquee = await marquerAnnulee(env, action.id, quand);
  } catch (e) {
    console.error("alix_actions : annulation non notée", action.id, e?.message ?? e);
    return json({ erreur: "L'enregistrement a échoué." }, 502);
  }
  if (!marquee) return json({ erreur: REFUS.annulee }, 409);
  // L'écriture refusée ou en échec : `annulee` revient à NULL, l'action s'annule de nouveau.
  const demarquer = async () => {
    try {
      await demarquerAnnulee(env, action.id, quand);
    } catch (e) {
      console.error("alix_actions : annulation non retirée après un échec", action.id, e?.message ?? e);
    }
  };

  // Le champ de l'action se juge sur la donnée relue, dans l'écriture même (modifierDepot) : s'il n'est plus `apres`,
  // il a été changé ailleurs depuis, et rien n'est écrit. Pour un prix, le français et l'anglais.
  let r;
  try {
    r = await ecrireAnnulation(env, config, github, session, action);
  } catch (e) {
    await demarquer();
    throw e;
  }
  if (r.erreur) {
    await demarquer();
    return json({ erreur: r.erreur }, r.statut);
  }
  const message = await traceDeLAnnulation(env, session, contexte, appeler, action);
  return json({ action: vueAction({ ...action, annulee: quand }, new Map()), message });
}

// LA TRACE DE L'ANNULATION (lot 5, décision 3). L'annulation faite, la gestion écrit au fil du compte la phrase d'Alix
// (POST <socle>/site/<client>/conversation/trace {texte}, compte signé v3, comme les traces de « À traiter ») : Alix la
// relit au tour suivant, et le panneau la montre comme un message d'Alix, sans carte : celle du bien est déjà sous le
// message annulé, et la phrase le nomme (Julien, 23.12.2026).
//   message  {id, texte, quand}   id et quand : ceux que le socle rend, null s'il refuse, dort ou n'est pas relié
//            (l'annulation reste faite, console.error) ; texte : toujours.
// Le nom du bien : alix-noms.mjs (« la villa de Cologny », le titre en plus quand un autre bien a le même type dans la
// même commune). Les états s'accordent au genre du type.

/** La phrase d'Alix après l'annulation d'une action : le prix ou l'état d'avant, revenus (note « textes »). */
export function phraseDAnnulation(action, carte) {
  const n = nomDuBien(carte || {});
  if (action.genre === "prix") {
    const prix = prixAffiche(action.avant?.prix);
    const montant = prix === "Prix sur demande" ? "sur demande" : prix;
    return `Le prix ${deNom(n)} est de nouveau ${montant}.`;
  }
  const v = action.avant || {};
  const e = n.feminin ? "e" : "";
  const etat = v.archivee ? `archivé${e}` : v.masquee ? `masqué${e}` : "en ligne";
  return `${majuscule(n.groupe)} est de nouveau ${etat}.`;
}

/** La trace de l'annulation, écrite au fil du compte : {id, texte, quand}. Ne lève pas. */
async function traceDeLAnnulation(env, session, contexte, appeler, action) {
  let bien;
  try {
    [bien] = await completerCartes(env, session, contexte, [{ genre: "bien", ref: action.bien }], { noms: true });
  } catch (e) {
    console.error("panneau : bien de l'annulation non lu", e?.message ?? e);
  }
  const message = { id: null, texte: phraseDAnnulation(action, bien), quand: null };
  const s = socle(env);
  const clePanneau = s && cleDuPanneau(env, s.cle);
  if (!clePanneau || !COMPTE_SIGNE.test(String(session.courtier ?? ""))) {
    console.error("alix_actions : trace de l'annulation non écrite, panneau non relié");
    return message;
  }
  // Le bien est déjà remis : la réponse n'attend pas un socle qui dort (jusqu'à 90 s). Passé TRACE_MAX_MS, la phrase
  // part sans id et la trace finit après la réponse (config.attendre) ; la relecture du panneau lui donne son id.
  const ecriture = ecrireLaTrace(session, appeler, s, clePanneau, message);
  let minuterie;
  const delai = new Promise((resolu) => { minuterie = setTimeout(() => resolu(null), TRACE_MAX_MS); });
  const ecrit = await Promise.race([ecriture, delai]);
  clearTimeout(minuterie);
  if (ecrit) return ecrit;
  contexte.config?.attendre?.(ecriture);
  return message;
}

const TRACE_MAX_MS = 4000;

/** POST de la trace au socle. Rend le message écrit, ou `message` (sans id). Ne lève pas. */
async function ecrireLaTrace(session, appeler, s, clePanneau, message) {
  const { texte } = message;
  try {
    const r = await appeler(`${s.base}/site/${s.client}/conversation/trace`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${s.cle}`,
        "x-gestion-compte": await compteSigne(clePanneau, session.courtier, "POST", "/site/conversation/trace", texte),
        "content-type": "application/json",
      },
      body: JSON.stringify({ texte }),
      redirect: "manual", // la clé ne suit jamais une redirection
    });
    const j = r.ok ? await r.json().catch(() => null) : null;
    if (!j || j.id === undefined || j.id === null) {
      console.error("alix_actions : trace de l'annulation refusée", r.status);
      return message;
    }
    return { ...message, id: ident(j.id), quand: date(j.quand) };
  } catch (e) {
    console.error("alix_actions : trace de l'annulation non envoyée", e?.message ?? e);
    return message;
  }
}

/** Remet le bien comme avant l'action, par les écritures de la gestion : {r} de modifierDepot. */
async function ecrireAnnulation(env, config, github, session, action) {
  let r;
  if (action.genre === "prix") {
    ({ r } = await ecrireAnnonce(config, github, session, action.bien, {
      message: "remise au prix d'avant (annulation d'un geste d'Alix)",
      changer: (donnees, annonce) => {
        const range = prixRange(annonce);
        if (range.prix !== action.apres?.prix || range.en !== (action.apres?.en ?? null)) return { statut: 409, erreur: REFUS.prix };
        annonce.prix = action.avant.prix;
        const en = (annonce.en = annonce.en || {});
        if (action.avant.en) en.prix = action.avant.en;
        else delete en.prix;
        return null;
      },
    }));
  } else {
    ({ r } = await ecrireVisibilite(env, config, github, session, action.bien, "remise comme avant (annulation d'un geste d'Alix)", (donnees, annonce, etat) => {
      if (!memeEtat(etat, action.apres)) return { statut: 409, erreur: REFUS.bien };
      poserVisibilite(donnees, annonce, action.avant);
      return null;
    }));
  }
  return r;
}
