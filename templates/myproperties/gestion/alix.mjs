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
//   POST /api/gestion/alix/conversation   {texte}   → {reponse, id, quand}
//   GET  /api/gestion/alix/conversation   ?avant=   → {messages: [{id, de: "greg"|"alix", texte, quand}], suite}
// relayées à la porte, POST {texte} et GET ?avant= sur <SOCLE_URL>/site/<client>/conversation, avec la clé du site.
// Le compte n'est ni dans l'adresse ni dans le corps : il part signé dans l'en-tête X-Gestion-Compte, car la clé du
// site est aussi posée sur les sites publics (PUBLIC, modules.mjs). Le compte est le courtier de la session, jamais une
// valeur de la requête ; le noyau vérifie la signature, puis le relie à sa personne gestionnaire.
//   X-Gestion-Compte: v1:<compte>:<exp>:<signature>
//     exp        secondes Unix, maintenant + 120 (le noyau refuse au-delà, et à plus de 300 s dans le futur)
//     signature  HMAC-SHA256 hexadécimal, clé GESTION_PANNEAU_CLE (SITE_PANNEAU_CLE au noyau, la même valeur), de
//                "v1\n<compte>\n<exp>\n<GET|POST>\n<empreinte>", empreinte = SHA-256 hexadécimal du texte envoyé
//                pour un POST, vide pour un GET
// Sans GESTION_PANNEAU_CLE valable (32 caractères au moins, autre que SOCLE_SITE_CLE), 503 comme sans socle. La porte
// attend Alix jusqu'à 90 s (endormie, elle met 20 à 60 s à se réveiller) : la gestion ne coupe pas avant elle.

import { json } from "./serveur.mjs";
import { hmacHex, maintenant, sha256Hex } from "./signature.mjs";
import { socle } from "./socle.mjs";

export const relevantDAlix = (route) => route === "/alix/journal" || route === ROUTE_CONVERSATION;

const ROUTE_CONVERSATION = "/alix/conversation";
const ADMIN_SEUL = "Réservé à l'administrateur de l'agence.";
const SANS_REPONSE = "Alix ne répond pas. Réessayez dans un instant.";
const COMPTE_NON_RELIE = "Ce compte n'est pas relié à Alix (réglage de MEGGA).";
// Un message, en caractères (comme le socle, qui compte en points de code) ; le corps de la requête, en octets.
export const TEXTE_MAX = 4000;
const CORPS_MAX = 64 * 1024;
// Ce qu'on garde d'une réponse du socle : un texte, un identifiant, une date, 100 messages par page.
const REPONSE_MAX = 20000;
const PAGE_MAX = 100;

// Un instant du fil, en secondes, à décimales comme time.time() au noyau : la même forme que la porte accepte pour
// `avant` (AVANT_PANNEAU, porte/src/index.js de megga-agents). `suite` repart telle quelle dans `avant`.
const INSTANT = /^[0-9]{1,12}(\.[0-9]{1,17})?$/;
// Le compte signé : sa forme (celle de SITE_COMPTES au noyau, sans « : »), la durée de la signature, la clé qui signe.
const COMPTE_SIGNE = /^[a-z0-9][a-z0-9._-]{0,79}$/;
export const SIGNATURE_S = 120;
const CLE_PANNEAU_MIN = 32;

/** La clé qui signe le compte, ou null : absente, trop courte, ou la clé du site (qui est aussi sur les sites publics). */
function cleDuPanneau(env, cleDuSite) {
  const cle = String(env.GESTION_PANNEAU_CLE || "");
  return cle.length >= CLE_PANNEAU_MIN && cle !== cleDuSite ? cle : null;
}

/** L'en-tête X-Gestion-Compte : le compte, l'échéance et la signature de la requête (texte pour un POST, null pour un GET). */
export async function compteSigne(cle, compte, methode, texte) {
  const exp = maintenant() + SIGNATURE_S;
  const empreinte = texte === null ? "" : await sha256Hex(texte);
  return `v1:${compte}:${exp}:${await hmacHex(`v1\n${compte}\n${exp}\n${methode}\n${empreinte}`, cle)}`;
}

export async function alixRoute(request, env, route, session, appeler = fetch) {
  if (route === ROUTE_CONVERSATION) return conversation(request, env, session, appeler);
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

async function conversation(request, env, session, appeler) {
  if (request.method !== "GET" && request.method !== "POST") return json({ erreur: "Introuvable." }, 404);
  // Le panneau est à l'admin connecté par cookie : ni Alix, ni le jeton du fichier des annonces, ni un courtier.
  if (session.via || session.role !== "admin") return json({ erreur: ADMIN_SEUL }, 403);
  const s = socle(env);
  const clePanneau = s && cleDuPanneau(env, s.cle);
  if (!s || !clePanneau) return json({ erreur: "Alix n'est pas reliée à cette gestion (réglage de MEGGA)." }, 503);
  const { base, cle, client } = s;
  const adresse = `${base}/site/${client}/conversation`;
  // Un courtier hors de la forme que le noyau connaît ne sera jamais relié : la même réponse qu'un compte refusé.
  if (!COMPTE_SIGNE.test(String(session.courtier ?? ""))) return json({ erreur: COMPTE_NON_RELIE }, 502);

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
    // Le texte seul : le compte part signé dans l'en-tête, celui de la session, quoi que dise le corps.
    corps = { texte };
  }
  const avant = new URL(request.url).searchParams.get("avant") || "";
  const parametres = INSTANT.test(avant) ? `?${new URLSearchParams({ avant })}` : "";
  const signe = await compteSigne(clePanneau, session.courtier, corps ? "POST" : "GET", corps ? corps.texte : null);

  let r;
  // Pas de délai plus court que celui de la porte (90 s) : un tour coupé ici pourrait avoir eu lieu, et un second
  // essai ferait un message en double.
  try {
    r = await appeler(corps ? adresse : `${adresse}${parametres}`, {
      method: corps ? "POST" : "GET",
      headers: { authorization: `Bearer ${cle}`, "x-gestion-compte": signe, ...(corps ? { "content-type": "application/json" } : {}) },
      ...(corps ? { body: JSON.stringify(corps) } : {}),
      redirect: "manual", // la clé ne suit jamais une redirection
    });
  } catch {
    return json({ erreur: SANS_REPONSE, reessayer: true }, 502);
  }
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
  const j = await r.json().catch(() => null);
  const illisible = () => json({ erreur: "La réponse d'Alix est illisible." }, 502);
  if (!j || typeof j !== "object") return illisible();

  if (corps) {
    if (typeof j.reponse !== "string") return illisible();
    return json({ reponse: borne(j.reponse, REPONSE_MAX), id: ident(j.id), quand: date(j.quand) });
  }
  if (!Array.isArray(j.messages)) return illisible();
  const messages = j.messages
    .filter((m) => m && (m.de === "greg" || m.de === "alix") && typeof m.texte === "string")
    .slice(-PAGE_MAX)
    .map((m) => ({ id: ident(m.id), de: m.de, texte: borne(m.texte, REPONSE_MAX), quand: date(m.quand) }));
  const suite = typeof j.suite === "number" && Number.isFinite(j.suite) ? j.suite
    : typeof j.suite === "string" && INSTANT.test(j.suite) ? j.suite : null;
  return json({ messages, suite });
}
