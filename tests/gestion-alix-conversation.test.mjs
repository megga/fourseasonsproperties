// Alix en panneau, lot 1, tâche 3 : la route de la conversation (gestion/alix.mjs), relayée à la porte du socle MEGGA.
// La garde du module et de la liste de comptes est essayée à part (tests/gestion-alix-panneau.test.mjs).
//
// Usage : node tests/gestion-alix-conversation.test.mjs

import { createHash, createHmac } from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const { alixRoute, relevantDAlix, TEXTE_MAX, SIGNATURE_S } = await import(pathToFileURL(path.join(ICI, "..", "templates", "myproperties", "gestion", "alix.mjs")));
const { requeteCanonique } = await import(pathToFileURL(path.join(ICI, "..", "templates", "myproperties", "gestion", "signature.mjs")));
const { piecesRoute } = await import(pathToFileURL(path.join(ICI, "..", "templates", "myproperties", "gestion", "alix-pieces.mjs")));
const { fauxD1, fauxR2 } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

let ok = 0, ko = 0;
function cas(nom, vrai) { if (vrai) { ok++; console.log("  ok   " + nom); } else { ko++; console.log("  ÉCHEC " + nom); } }

const CLE = "c".repeat(40);
const CLE_PANNEAU = "p".repeat(40);
const ENV = { SOCLE_URL: "https://porte.essai.workers.dev", SOCLE_SITE_CLE: CLE, SOCLE_CLIENT: "agence-essai", GESTION_PANNEAU_CLE: CLE_PANNEAU };
const ROUTE = "/alix/conversation";
const ADMIN = { courtier: "gregory-lyonnet", role: "admin" };
const PORTE = "https://porte.essai.workers.dev/site/agence-essai/conversation";
const poste = (corps) => new Request("https://gestion.essai.test/api/gestion/alix/conversation", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: typeof corps === "string" ? corps : JSON.stringify(corps),
});
const lit = (q = "") => new Request("https://gestion.essai.test/api/gestion/alix/conversation" + q);

/** Une fausse porte : note chaque appel, rend le statut et le corps donnés (ou lève). */
function porte(statut = 200, corps = { reponse: "Douze biens à Cologny.", id: "m42", quand: 1797580800 }) {
  const appels = [];
  const f = async (url, o = {}) => {
    appels.push({ url: String(url), methode: o.method || "GET", auth: o.headers?.authorization, compte: o.headers?.["x-gestion-compte"],
      brut: o.body ?? null, corps: o.body ? JSON.parse(o.body) : null, redirect: o.redirect, signal: o.signal });
    if (statut instanceof Error) throw statut;
    return new Response(typeof corps === "string" ? corps : JSON.stringify(corps), { status: statut, headers: statut >= 300 && statut < 400 ? { Location: "https://ailleurs.test/" } : {} });
  };
  f.appels = appels;
  return f;
}

/** Les paramètres de l'adresse reçue, comme le noyau les relit (requete_canonique) : encodés comme encodeURIComponent,
 *  triés par nom puis par valeur, joints par &. */
function requeteDe(url) {
  return [...new URL(url).searchParams].map(([n, v]) => [encodeURIComponent(n), encodeURIComponent(v)])
    .sort(([n1, v1], [n2, v2]) => (n1 === n2 ? (v1 < v2 ? -1 : v1 > v2 ? 1 : 0) : n1 < n2 ? -1 : 1))
    .map(([n, v]) => `${n}=${v}`).join("&");
}

/**
 * L'en-tête X-Gestion-Compte vérifié comme le noyau le vérifie : sa forme (v3), sa signature recalculée ici (clé du
 * panneau, méthode, route du socle, empreinte du texte reçu, paramètres de l'adresse reçue), son échéance à maintenant
 * + 120 s. Rend le compte signé, ou null.
 */
function compteVerifie(a, cle = CLE_PANNEAU) {
  const m = /^v3:([a-z0-9][a-z0-9._-]{0,79}):([1-9][0-9]{0,11}):([0-9a-f]{64})$/.exec(a.compte ?? "");
  if (!m) return null;
  const [, compte, exp, signature] = m;
  const empreinte = a.methode === "POST" ? createHash("sha256").update(JSON.parse(a.brut).texte, "utf8").digest("hex") : "";
  const attendu = createHmac("sha256", cle).update(`v3\n${compte}\n${exp}\n${a.methode}\n/site/conversation\n${empreinte}\n${requeteDe(a.url)}`, "utf8").digest("hex");
  const maintenant = Math.floor(Date.now() / 1000);
  if (attendu !== signature || Math.abs(Number(exp) - (maintenant + SIGNATURE_S)) > 2) return null;
  return compte;
}

console.log("La signature v3 : la ligne des paramètres");
// Les mêmes vecteurs que le noyau (tests/test_site_conversation.py de megga-agents, test_v3_ordre_indifferent et
// test_requete_canonique_du_noyau) : triés par nom puis par valeur, encodés comme encodeURIComponent.
cas("requeteCanonique : triée, encodée, vide sans paramètre", requeteCanonique(null) === "" && requeteCanonique(new URLSearchParams()) === ""
  && requeteCanonique(new URLSearchParams("tour=b&n=1&tour=a")) === "n=1&tour=a&tour=b"
  && requeteCanonique({ q: "é è+&=/ ~*'()!" }) === "q=%C3%A9%20%C3%A8%2B%26%3D%2F%20~*'()!"
  && requeteCanonique(new URLSearchParams("q=%C3%A9+%C3%A8%2B%26%3D%2F%20~*'()!")) === "q=%C3%A9%20%C3%A8%2B%26%3D%2F%20~*'()!"
  && requeteCanonique({ n: 1, tour: "0123456789abcdef0123456789abcdef" }) === "n=1&tour=0123456789abcdef0123456789abcdef");

console.log("La conversation du panneau");
cas("la route", relevantDAlix(ROUTE) && relevantDAlix("/alix/journal") && !relevantDAlix("/alix/conversation/x"));

// admin seul
{
  const p = porte();
  const courtier = await alixRoute(poste({ texte: "Bonjour" }), ENV, ROUTE, { courtier: "lea-essai", role: "courtier" }, p);
  const alix = await alixRoute(poste({ texte: "Bonjour" }), ENV, ROUTE, { ...ADMIN, via: "alix" }, p);
  const jeton = await alixRoute(lit(), ENV, ROUTE, { ...ADMIN, via: "jeton" }, p);
  cas("admin seul : un courtier 403, Alix 403, le jeton 403, rien n'est appelé",
    courtier.status === 403 && alix.status === 403 && jeton.status === 403 && p.appels.length === 0
    && (await courtier.json()).erreur === "Réservé à l'administrateur de l'agence.");
}

// 503 sans réglage
{
  const p = porte();
  const r = await alixRoute(poste({ texte: "Bonjour" }), {}, ROUTE, ADMIN, p);
  const http = await alixRoute(lit(), { ...ENV, SOCLE_URL: "http://porte" }, ROUTE, ADMIN, p);
  cas("503 sans réglage, rien n'est appelé", r.status === 503 && http.status === 503 && p.appels.length === 0);
  const { GESTION_PANNEAU_CLE: _, ...sansCle } = ENV;
  const reponses = [
    await alixRoute(poste({ texte: "Bonjour" }), sansCle, ROUTE, ADMIN, p),
    await alixRoute(lit(), sansCle, ROUTE, ADMIN, p),
    await alixRoute(poste({ texte: "Bonjour" }), { ...ENV, GESTION_PANNEAU_CLE: "p".repeat(31) }, ROUTE, ADMIN, p),
    await alixRoute(poste({ texte: "Bonjour" }), { ...ENV, GESTION_PANNEAU_CLE: CLE }, ROUTE, ADMIN, p),
    await alixRoute(lit(), { ...ENV, GESTION_PANNEAU_CLE: CLE }, ROUTE, ADMIN, p),
  ];
  cas("503 sans clé du panneau, trop courte ou égale à SOCLE_SITE_CLE ; rien n'est appelé",
    reponses.every((x) => x.status === 503) && p.appels.length === 0);
  const bizarre = await alixRoute(poste({ texte: "Bonjour" }), ENV, ROUTE, { courtier: "Grégory:x", role: "admin" }, p);
  cas("un courtier hors de la forme du socle : 502, rien n'est appelé", bizarre.status === 502 && p.appels.length === 0);
}

// le tour
{
  const p = porte();
  const r = await alixRoute(poste({ texte: "  Combien de biens à Cologny ?  ", compte: "autre", secret: "x" }), ENV, ROUTE, ADMIN, p);
  const j = await r.json();
  const a = p.appels[0];
  // Le tour du panneau (lot 2) part avec le texte : 32 hexadécimaux ; la signature porte toujours sur le texte seul.
  cas("le corps part avec le texte et le tour : ni compte, ni autre champ", a.url === PORTE && a.methode === "POST"
    && Object.keys(a.corps).sort().join() === "texte,tour" && /^[0-9a-f]{32}$/.test(a.corps.tour));
  cas("…le texte part tel quel, sans les espaces autour", a.corps.texte === "Combien de biens à Cologny ?");
  cas("le compte part signé dans X-Gestion-Compte : celui de la session, le corps disait « autre »", compteVerifie(a) === "gregory-lyonnet");
  cas("…signé avec la clé du panneau, pas avec celle du site", compteVerifie(a, CLE) === null);
  cas("…pour ce texte : un autre texte ne passe pas", compteVerifie({ ...a, brut: JSON.stringify({ texte: "Autre chose" }) }) === null);
  cas("…pour un POST : la même signature ne vaut pas pour un GET", compteVerifie({ ...a, methode: "GET" }) === null);
  const exp = Number(a.compte.split(":")[2]);
  const maintenant = Math.floor(Date.now() / 1000);
  cas("…échéance à maintenant + 120 s", exp >= maintenant + 119 && exp <= maintenant + 120);
  const p2 = porte();
  await alixRoute(poste('{"texte": "a\\ud800b"}'), ENV, ROUTE, ADMIN, p2);
  cas("…un demi-caractère isolé part en U+FFFD, l'empreinte signée est celle du texte envoyé",
    p2.appels[0].corps.texte === "a\uFFFDb" && compteVerifie(p2.appels[0]) === "gregory-lyonnet");
  cas("…avec la clé du site", a.auth === `Bearer ${CLE}`);
  cas("…la réponse rendue : {reponse, id, quand, cartes, actions, liste, voir, pieces, messages}, sans carte, action, pièce ni message ici", r.status === 200 && j.reponse === "Douze biens à Cologny." && j.id === "m42" && j.quand === 1797580800
    && Object.keys(j).sort().join() === "actions,cartes,id,liste,messages,pieces,quand,reponse,voir" && j.cartes.length === 0 && j.actions.length === 0
    && j.pieces.length === 0 && j.messages.length === 0);
  cas("clé jamais redirigée : redirect manual, sans délai plus court que la porte", a.redirect === "manual" && a.signal === undefined);
  cas("no-store", r.headers.get("cache-control") === "no-store");
}

// texte borné
{
  const p = porte();
  const juste = await alixRoute(poste({ texte: "a".repeat(TEXTE_MAX) }), ENV, ROUTE, ADMIN, p);
  const appelsApresJuste = p.appels.length;
  const trop = await alixRoute(poste({ texte: "a".repeat(TEXTE_MAX + 1) }), ENV, ROUTE, ADMIN, p);
  // 4 000 caractères hors du plan de base comptent pour 4 000, pas pour 8 000 unités UTF-16.
  const emojis = await alixRoute(poste({ texte: "🏠".repeat(TEXTE_MAX) }), ENV, ROUTE, ADMIN, p);
  const vide = await alixRoute(poste({ texte: "   " }), ENV, ROUTE, ADMIN, p);
  const sansTexte = await alixRoute(poste({ message: "Bonjour" }), ENV, ROUTE, ADMIN, p);
  const casse = await alixRoute(poste("{cassé"), ENV, ROUTE, ADMIN, p);
  const enorme = await alixRoute(poste({ texte: "Bonjour", bourrage: "x".repeat(70000) }), ENV, ROUTE, ADMIN, p);
  cas("texte borné : 4 000 passe", juste.status === 200 && appelsApresJuste === 1);
  cas("…4 001 rend 400, sans appel", trop.status === 400 && p.appels.length === 2);
  cas("…4 000 caractères hors du plan de base passent", emojis.status === 200);
  cas("…vide, absent, illisible ou trop lourd : 400, sans appel",
    [vide, sansTexte, casse, enorme].every((r) => r.status === 400) && p.appels.length === 2);
}

// 502 reessayer
{
  const reseau = await alixRoute(poste({ texte: "Bonjour" }), ENV, ROUTE, ADMIN, porte(new Error("réseau")));
  const rj = await reseau.json();
  const panne = await alixRoute(poste({ texte: "Bonjour" }), ENV, ROUTE, ADMIN, porte(503, { reponse: "Je reviens vers vous." }));
  const pj = await panne.json();
  const lecture = await alixRoute(lit(), ENV, ROUTE, ADMIN, porte(500, "oups"));
  cas("502 reessayer : exception réseau", reseau.status === 502 && rj.reessayer === true && rj.erreur === "Alix ne répond pas. Réessayez dans un instant.");
  cas("…503 de la porte (tour en échec)", panne.status === 502 && pj.reessayer === true && !("reponse" in pj));
  cas("…500 en lecture", lecture.status === 502 && (await lecture.json()).reessayer === true);
  const cle = await alixRoute(poste({ texte: "Bonjour" }), ENV, ROUTE, ADMIN, porte(401, { erreur: "clé refusée" }));
  const cj = await cle.json();
  cas("401 de la porte : 502 sans reessayer", cle.status === 502 && !cj.reessayer && /clé/.test(cj.erreur));
  const inconnu = await alixRoute(poste({ texte: "Bonjour" }), ENV, ROUTE, ADMIN, porte(403, { erreur: "compte inconnu" }));
  cas("403 de la porte (compte inconnu) : 502 sans reessayer", inconnu.status === 502 && !(await inconnu.json()).reessayer);
  const redirige = await alixRoute(poste({ texte: "Bonjour" }), ENV, ROUTE, ADMIN, porte(302, ""));
  cas("clé jamais redirigée : une 302 de la porte rend 502, sans reessayer", redirige.status === 502 && !(await redirige.json()).reessayer);
  const debit = await alixRoute(poste({ texte: "Bonjour" }), ENV, ROUTE, ADMIN, porte(429, { attente: 12 }));
  const dj = await debit.json();
  cas("429 relayé avec attente", debit.status === 429 && dj.attente === 12 && debit.headers.get("cache-control") === "no-store");
  const illisible = await alixRoute(poste({ texte: "Bonjour" }), ENV, ROUTE, ADMIN, porte(200, { autre: 1 }));
  cas("une réponse sans texte : 502", illisible.status === 502);
}

// un noyau d'avant `tour` (avant megga-agents#636)
{
  // Il refuse {texte, tour} en 400 ; {texte} seul passe.
  const appels = [];
  const ancien = async (url, o = {}) => {
    const a = { url: String(url), methode: o.method || "GET", compte: o.headers?.["x-gestion-compte"], brut: o.body ?? null, corps: o.body ? JSON.parse(o.body) : null };
    appels.push(a);
    if (a.corps && "tour" in a.corps) return new Response(JSON.stringify({ erreur: "champ inconnu" }), { status: 400 });
    return new Response(JSON.stringify({ reponse: "Douze biens à Cologny.", id: "m43", quand: 1797580800 }));
  };
  const r = await alixRoute(poste({ texte: "Combien à Cologny ?" }), ENV, ROUTE, ADMIN, ancien);
  const j = await r.json();
  cas("tour_refuse_400 : la réponse arrive, sans actions", r.status === 200 && j.reponse === "Douze biens à Cologny." && j.id === "m43" && j.actions.length === 0);
  cas("…deux envois : {texte, tour}, puis {texte} seul", appels.length === 2 && Object.keys(appels[0].corps).sort().join() === "texte,tour"
    && Object.keys(appels[1].corps).join() === "texte" && appels[1].corps.texte === "Combien à Cologny ?");
  cas("…le second avec un compte signé valable, celui de la session", compteVerifie(appels[1]) === "gregory-lyonnet");

  const deux = porte(400, { erreur: "illisible" });
  const r2 = await alixRoute(poste({ texte: "Bonjour" }), ENV, ROUTE, ADMIN, deux);
  cas("deux_400 : 502 comme avant, après deux envois seulement", r2.status === 502 && deux.appels.length === 2 && !(await r2.json()).reessayer);

  const panne = porte(503, { reponse: "Je reviens vers vous." });
  await alixRoute(poste({ texte: "Bonjour" }), ENV, ROUTE, ADMIN, panne);
  const lecture = porte(400, { erreur: "illisible" });
  await alixRoute(lit(), ENV, ROUTE, ADMIN, lecture);
  cas("un_503 : un seul appel ; un 400 en lecture non plus ne relance pas", panne.appels.length === 1 && lecture.appels.length === 1);
}

// `vu` : ce que la personne avait à l'écran quand elle a écrit un message qui a attendu
{
  const p = porte();
  await alixRoute(poste({ texte: "Oui", vu: 1797580800.125 }), ENV, ROUTE, ADMIN, p);
  cas("vu_transmis : l'heure du dernier message lu part avec le texte et le tour, la signature toujours sur le texte seul",
    p.appels[0].corps.vu === 1797580800.125 && Object.keys(p.appels[0].corps).sort().join() === "texte,tour,vu" && compteVerifie(p.appels[0]) === "gregory-lyonnet");
  const lus = [];
  for (const vu of [0, -1, "12", null, true, 1e12, [3]]) { const q = porte(); await alixRoute(poste({ texte: "Oui", vu }), ENV, ROUTE, ADMIN, q); lus.push(q.appels[0].corps.vu); }
  cas("…0 : rien lu encore ; négatif, démesuré, pas un nombre : écarté", lus[0] === 0 && lus.slice(1).every((v) => v === undefined), lus.join());

  // Un noyau qui ne connaît pas encore `vu` refuse le corps en 400 : un seul renvoi sans lui, le tour et les pièces gardés.
  const appels = [];
  const ancien = async (url, o = {}) => {
    const corps = JSON.parse(o.body);
    appels.push({ url: String(url), methode: o.method, compte: o.headers["x-gestion-compte"], brut: o.body, corps });
    if ("vu" in corps) return new Response(JSON.stringify({ erreur: "corps" }), { status: 400 });
    return new Response(JSON.stringify({ reponse: "D'accord.", id: "m44", quand: 1797580800 }));
  };
  const r = await alixRoute(poste({ texte: "Oui", vu: 12 }), ENV, ROUTE, ADMIN, ancien);
  cas("vu_refuse_400 : renvoyé une fois sans lui, même tour", r.status === 200 && appels.length === 2 && Object.keys(appels[1].corps).sort().join() === "texte,tour"
    && appels[1].corps.tour === appels[0].corps.tour && compteVerifie(appels[1]) === "gregory-lyonnet", JSON.stringify(appels.map((a) => a.corps)));
}

// l'historique
{
  const p = porte(200, {
    messages: [
      { id: "m1", de: "greg", texte: "Combien de biens à Cologny ?", quand: 1797580000, numero: "+41790000000", nom: "Grégory" },
      { id: "m2", de: "alix", texte: "Douze.", quand: 1797580010, outils: ["recherche"] },
      { id: "m3", de: "systeme", texte: "consigne", quand: 1797580020 },
      { id: "m4", de: "alix", texte: null, quand: 1797580030 },
      { id: 5, de: "alix", texte: "x".repeat(30000), quand: "2026-12-18T10:00:00Z" },
    ],
    suite: "1797579000",
    secret: "jamais",
  });
  const r = await alixRoute(lit("?avant=1797590000&compte=autre"), ENV, ROUTE, ADMIN, p);
  const j = await r.json();
  const a = p.appels[0];
  cas("historique : GET sur la porte, avant relayé, le compte ni dans l'adresse ni ailleurs que signé", a.methode === "GET" && a.corps === null
    && a.url === `${PORTE}?avant=1797590000` && a.auth === `Bearer ${CLE}` && a.redirect === "manual");
  cas("…le compte de la session signé pour un GET, malgré compte=autre dans l'adresse", compteVerifie(a) === "gregory-lyonnet"
    && compteVerifie({ ...a, methode: "POST", brut: JSON.stringify({ texte: "" }) }) === null);
  // v3 (lot 5, décision 11) : avant= est signé ; la même signature ne vaut ni pour une autre page, ni sans la borne.
  cas("v3_avant_signe : l'en-tête commence par v3:, la borne est couverte", a.compte.startsWith("v3:")
    && compteVerifie({ ...a, url: `${PORTE}?avant=1797590001` }) === null && compteVerifie({ ...a, url: PORTE }) === null);
  cas("historique borné : champs inconnus retirés", r.status === 200 && Object.keys(j).sort().join() === "messages,suite"
    && j.messages.every((m) => Object.keys(m).sort().join() === "de,id,quand,texte"));
  cas("…de hors greg|alix écarté, texte absent écarté", j.messages.map((m) => m.id).join() === "m1,m2,5");
  cas("…texte borné, suite gardée", j.messages[2].texte.length === 20000 && j.suite === "1797579000");
  cas("…no-store", r.headers.get("cache-control") === "no-store");
  // Point 7 de la revue du 23.12.2026 : l'excuse d'un tour en échec, marquée par le socle, laisse « Réessayer » dans le panneau.
  const excuse = porte(200, { messages: [{ id: "g1", de: "greg", texte: "Un", quand: 1, echec: true }, { id: "a1", de: "alix", texte: "Réessaie dans un instant.", quand: 2, echec: true },
    { id: "a2", de: "alix", texte: "Douze.", quand: 3, echec: "oui" }], suite: null });
  const lus = (await (await alixRoute(lit(), ENV, ROUTE, ADMIN, excuse)).json()).messages;
  cas("…l'excuse d'Alix garde sa marque `echec` ; un message de Greg ou une autre valeur, non", lus.map((m) => ("echec" in m ? `${m.id}:${m.echec}` : m.id)).join() === "g1,a1:true,a2");
  const p2 = porte(200, { messages: [], suite: "demain" });
  const r2 = await alixRoute(lit("?avant=hier"), ENV, ROUTE, ADMIN, p2);
  cas("…avant numérique seulement ; suite non numérique : null",
    p2.appels[0].url === PORTE && (await r2.json()).suite === null);
  // Le noyau rend `suite` en secondes à décimales (time.time()) : elle repart telle quelle dans `avant` (relecture du lot 1).
  const p4 = porte(200, { messages: [], suite: 1797579000.1234567 });
  const r4 = await alixRoute(lit(), ENV, ROUTE, ADMIN, p4);
  const suite4 = (await r4.json()).suite;
  const p5 = porte(200, { messages: [], suite: null });
  await alixRoute(lit(`?avant=${suite4}`), ENV, ROUTE, ADMIN, p5);
  cas("…une suite à décimales est gardée et repart dans avant", suite4 === 1797579000.1234567
    && p5.appels[0].url === `${PORTE}?avant=1797579000.1234567`);
  const p6 = porte(200, { messages: [], suite: "1797579000.5" });
  await alixRoute(lit("?avant=1.2.3"), ENV, ROUTE, ADMIN, p6);
  cas("…suite à décimales en texte gardée ; avant mal formé écarté",
    (await (await alixRoute(lit(), ENV, ROUTE, ADMIN, porte(200, { messages: [], suite: "1797579000.5" }))).json()).suite === "1797579000.5"
    && p6.appels[0].url === PORTE);
  const r3 = await alixRoute(lit(), ENV, ROUTE, ADMIN, porte(200, { messages: "rien" }));
  cas("…messages illisibles : 502", r3.status === 502);
}

cas("une autre méthode : 404", (await alixRoute(new Request("https://g/api/gestion/alix/conversation", { method: "DELETE" }), ENV, ROUTE, ADMIN, porte())).status === 404);

// ── Lot 4, tâche 4 : le tour relu, ses pièces, l'arrêt ─────────
//
// Une base et un seau d'essai ; une fausse porte qui sert les routes du tour. Comptes d'essai seulement.

console.log("\nLe tour relu et ses pièces (lot 4)");
const db = await fauxD1();
const R2 = fauxR2();
const ENV4 = { ...ENV, RECHERCHES: db, PHOTOS: R2 };
const JULIEN = { courtier: "julien-essai", role: "admin" };
const ROUTE_TOUR = "/alix/conversation/tour";
const ROUTE_ARRETER = "/alix/conversation/arreter";
const GREG = { courtier: "gregory-lyonnet", role: "admin" };
const enc = (t) => new TextEncoder().encode(t);
const PDF = enc("%PDF-1.7\n%fiche d'essai\n" + "x".repeat(200));
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, ...new Array(200).fill(7)]);
const HTML = enc("<!doctype html><script>alert(1)</script>" + " ".repeat(60));
const SECRET = "Mot de passe : essai-secret-42";

/** La signature du compte, vérifiée pour une route du socle, l'empreinte donnée (texte d'un POST, corps brut, ou "") et
 *  les paramètres de l'adresse appelée (v3). */
function signeePour(a, chemin, empreinteDe) {
  const m = /^v3:([a-z0-9][a-z0-9._-]{0,79}):([1-9][0-9]{0,11}):([0-9a-f]{64})$/.exec(a.compte ?? "");
  if (!m) return null;
  const empreinte = empreinteDe === "" ? "" : createHash("sha256").update(empreinteDe, "utf8").digest("hex");
  const attendu = createHmac("sha256", CLE_PANNEAU).update(`v3\n${m[1]}\n${m[2]}\n${a.methode}\n${chemin}\n${empreinte}\n${requeteDe(a.url)}`, "utf8").digest("hex");
  return attendu === m[3] ? m[1] : null;
}

/** La fausse porte du lot 4 : l'état de chaque tour réglable, les pièces servies par numéro. */
function porte4() {
  const etat = { conversation: null, tours: new Map(), pieces: new Map(), historique: [], arrete: true };
  const appels = [];
  const f = async (url, o = {}) => {
    const u = new URL(String(url));
    const a = { url: String(url), chemin: u.pathname, methode: o.method || "GET", auth: o.headers?.authorization, compte: o.headers?.["x-gestion-compte"],
      brut: o.body ?? null, corps: o.body ? JSON.parse(o.body) : null, redirect: o.redirect };
    appels.push(a);
    const rendre = (statut, corps) => new Response(JSON.stringify(corps), { status: statut });
    if (a.chemin.endsWith("/conversation") && a.methode === "POST") return rendre(...etat.conversation(a));
    if (a.chemin.endsWith("/conversation") && a.methode === "GET") return rendre(200, { messages: etat.historique, suite: null });
    if (a.chemin.endsWith("/conversation/tour")) {
      const t = etat.tours.get(u.searchParams.get("tour"));
      return t ? rendre(...t) : rendre(404, { erreur: "tour inconnu" });
    }
    if (a.chemin.endsWith("/conversation/piece")) {
      const octets = etat.pieces.get(`${u.searchParams.get("tour")}:${u.searchParams.get("n")}`);
      return octets ? new Response(octets, { headers: { "content-type": "application/octet-stream" } }) : rendre(404, { erreur: "pièce inconnue" });
    }
    if (a.chemin.endsWith("/conversation/arreter")) return rendre(200, { arrete: etat.arrete });
    return rendre(404, {});
  };
  f.etat = etat;
  f.appels = appels;
  return f;
}
const poste4 = (corps) => new Request("https://gestion.essai.test/api/gestion/alix/conversation", { method: "POST", body: JSON.stringify(corps) });
const relis = (tour) => new Request(`https://gestion.essai.test/api/gestion/alix/conversation/tour?tour=${tour}`);
const arrete = (corps) => new Request("https://gestion.essai.test/api/gestion/alix/conversation/arreter", { method: "POST", body: typeof corps === "string" ? corps : JSON.stringify(corps) });
const lu = async (r) => ({ status: r.status, json: await r.json().catch(() => null) });
const clesPieces = (compte) => [...R2.objets.keys()].filter((k) => k.startsWith(`alix/pieces/${compte}/`)).sort();
const lignes = () => { try { return db.sqlite.prepare("SELECT * FROM alix_pieces ORDER BY rowid").all(); } catch { return []; } };
const egal = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
async function deposer(octets, nom, session = JULIEN) {
  const r = await piecesRoute(new Request(`https://gestion.essai.test/api/gestion/alix/pieces?nom=${encodeURIComponent(nom)}`, { method: "POST", body: octets }), ENV4, "/alix/pieces", session);
  return (await r.json()).piece;
}

// rapide
{
  const p = porte4();
  p.etat.conversation = () => [200, { reponse: "Douze biens.", id: "m100", quand: 1797580800, cartes: [], pieces: [], messages: [] }];
  const r = await lu(await alixRoute(poste4({ texte: "Combien ?" }), ENV4, ROUTE, JULIEN, p));
  cas("rapide : fini en 20 s, 200 {reponse, id, quand, cartes, actions, pieces, messages}", r.status === 200 && r.json.reponse === "Douze biens."
    && Object.keys(r.json).sort().join() === "actions,cartes,id,liste,messages,pieces,quand,reponse,voir" && r.json.pieces.length === 0 && r.json.messages.length === 0,
    JSON.stringify(r.json));
  cas("…aucune pièce lue au socle", p.appels.length === 1);
}

// long_puis_relu
let LONG = null;
{
  const p = porte4();
  p.etat.conversation = (a) => [202, { en_cours: true }];
  const r = await lu(await alixRoute(poste4({ texte: "Fais une fiche de ce bien." }), ENV4, ROUTE, JULIEN, p));
  const tour = p.appels[0].corps.tour;
  LONG = tour;
  cas("long_puis_relu : 202 {en_cours: true, tour}, le tour envoyé au socle", r.status === 202 && r.json.en_cours === true && r.json.tour === tour
    && /^[0-9a-f]{32}$/.test(tour) && Object.keys(r.json).sort().join() === "en_cours,tour", JSON.stringify(r.json));
  p.etat.tours.set(tour, [200, { en_cours: true, etapes: [{ code: "photos", n: 2 }, { code: "texte", n: 0 }, { code: "secret", n: 1 }, { code: "page", n: "x" }] }]);
  const encours = await lu(await alixRoute(relis(tour), ENV4, ROUTE_TOUR, JULIEN, p));
  const a = p.appels.at(-1);
  cas("…relu en cours : {en_cours, etapes}, codes connus seulement", encours.status === 200 && encours.json.en_cours === true
    && JSON.stringify(encours.json.etapes) === JSON.stringify([{ code: "photos", n: 2 }, { code: "texte", n: 0 }, { code: "page", n: 0 }]), JSON.stringify(encours.json));
  cas("…GET …/conversation/tour?tour=, clé du site, compte signé sur /site/conversation/tour sans empreinte",
    a.url === `${PORTE}/tour?tour=${tour}` && a.methode === "GET" && a.auth === `Bearer ${CLE}` && a.redirect === "manual"
    && signeePour(a, "/site/conversation/tour", "") === "julien-essai", a.url);

  p.etat.tours.set(tour, [200, {
    reponse: "La voici.", id: "m200", quand: 1797580900, cartes: [], messages: ["Le mot de passe du bien :", SECRET],
    pieces: [
      { n: 1, genre: "document", nom: "Fiche essai.pdf", type: "application/pdf", taille: PDF.length, legende: "Fiche du bien d'essai" },
      { n: 2, genre: "image", nom: "Photo 1.jpg", type: "image/jpeg", taille: JPEG.length, legende: null },
      { n: 3, genre: "lien", nom: "Visite", type: "text/uri-list", taille: 0, legende: null, lien: "https://videos.essai.test/v1" },
      { n: 4, genre: "document", nom: "Pas un PDF.pdf", type: "application/pdf", taille: HTML.length, legende: null },
      { n: 5, genre: "image", nom: "Absente.jpg", type: "image/jpeg", taille: 10, legende: null },
    ],
  }]);
  p.etat.pieces.set(`${tour}:1`, PDF);
  p.etat.pieces.set(`${tour}:2`, JPEG);
  p.etat.pieces.set(`${tour}:4`, HTML);
  const erreurs = [];
  const errConsole = console.error;
  console.error = (...x) => erreurs.push(x.join(" "));
  const fini = await lu(await alixRoute(relis(tour), ENV4, ROUTE_TOUR, JULIEN, p));
  console.error = errConsole;
  const pieces = fini.json?.pieces || [];
  cas("…puis fini : la réponse, ses messages tels quels", fini.status === 200 && fini.json.reponse === "La voici." && fini.json.id === "m200"
    && JSON.stringify(fini.json.messages) === JSON.stringify(["Le mot de passe du bien :", SECRET])
    && Object.keys(fini.json).sort().join() === "actions,cartes,id,liste,messages,pieces,quand,reponse,voir", JSON.stringify(fini.json));
  cas("…trois pièces rangées (PDF, photo, lien), origine alix ; celle aux octets d'un autre type et l'absente retirées",
    pieces.map((x) => `${x.genre}:${x.nom}:${x.origine}`).join() === "document:Fiche essai.pdf:alix,image:Photo 1.jpg:alix,lien:Visite:alix"
    && pieces[0].legende === "Fiche du bien d'essai" && pieces[2].lien === "https://videos.essai.test/v1", JSON.stringify(pieces));
  cas("…les refus notés en console.error", erreurs.filter((e) => /pièce d'Alix non rangée/.test(e)).length === 2, erreurs.join(" | "));
  const cles = clesPieces("julien-essai");
  cas("…R2 sous alix/pieces/<courtier>/<id>.<ext>, mêmes octets ; le lien jamais dans R2", cles.length === 2
    && egal(R2.objets.get(`alix/pieces/julien-essai/${pieces[0].id}.pdf`)?.octets ?? [], PDF)
    && egal(R2.objets.get(`alix/pieces/julien-essai/${pieces[1].id}.jpg`)?.octets ?? [], JPEG), cles.join());
  const ds = lignes().filter((l) => l.origine === "alix");
  cas("…D1 : trois lignes rattachées à la réponse m200", ds.length === 3 && ds.every((l) => l.message === "m200" && l.compte === "julien-essai"), JSON.stringify(ds));
  const lectures = p.appels.filter((x) => x.chemin.endsWith("/conversation/piece"));
  cas("…pièces lues par GET …/conversation/piece?tour=&n=, signées sur /site/conversation/piece",
    lectures.length === 4 && lectures.every((x) => signeePour(x, "/site/conversation/piece", "") === "julien-essai" && x.url.includes(`tour=${tour}`)), lectures.map((x) => x.url).join());
  const avant = p.appels.length;
  const encore = await lu(await alixRoute(relis(tour), ENV4, ROUTE_TOUR, JULIEN, p));
  cas("…une seconde relecture : la même réponse, les pièces relues dans D1, rien de rangé ni de relu en plus",
    encore.status === 200 && JSON.stringify(encore.json) === JSON.stringify(fini.json) && clesPieces("julien-essai").length === 2
    && lignes().filter((l) => l.origine === "alix").length === 3 && p.appels.length === avant + 1, JSON.stringify(encore.json?.pieces));
  p.etat.tours.delete(tour);
  const oublie = await lu(await alixRoute(relis(tour), ENV4, ROUTE_TOUR, JULIEN, p));
  cas("…oublié au socle (10 minutes) : 404", oublie.status === 404 && oublie.json.erreur === "Introuvable.");
  p.etat.tours.set(tour, [503, { erreur: "l'agent n'a pas pu répondre", reponse: "Je reviens vers vous." }]);
  const echec = await lu(await alixRoute(relis(tour), ENV4, ROUTE_TOUR, JULIEN, p));
  cas("…fini en échec (503) : 502 comme le POST", echec.status === 502 && echec.json.reessayer === true);
}

// pieces_deposees_envoyees
{
  const doc = await deposer(PDF, "Plaquette essai.pdf");
  const photo = await deposer(JPEG, "Salon essai.jpg");
  const deGreg = await deposer(PDF, "De Greg.pdf", GREG);
  const p = porte4();
  p.etat.conversation = () => [200, { reponse: "Le PDF parle d'une villa.", id: "m300", quand: 1797581000, cartes: [], pieces: [], messages: [] }];
  const r = await lu(await alixRoute(poste4({ texte: "Que dit ce PDF ?", pieces: [doc.id, photo.id] }), ENV4, ROUTE, JULIEN, p));
  const a = p.appels[0];
  cas("pieces_deposees_envoyees : le corps au socle {texte, tour, pieces: [{cle, nom, type}]}", Object.keys(a.corps).sort().join() === "pieces,texte,tour"
    && JSON.stringify(a.corps.pieces) === JSON.stringify([{ cle: doc.id, nom: "Plaquette essai.pdf", type: "application/pdf" }, { cle: photo.id, nom: "Salon essai.jpg", type: "image/jpeg" }]),
    JSON.stringify(a.corps));
  cas("…la signature porte toujours sur le texte seul", signeePour(a, "/site/conversation", "Que dit ce PDF ?") === "julien-essai");
  cas("…rendus avec la réponse, origine depot, rattachés à m300 dans D1", r.status === 200
    && r.json.pieces.map((x) => `${x.id}:${x.origine}`).join() === `${doc.id}:depot,${photo.id}:depot`
    && lignes().filter((l) => l.origine === "depot" && l.message === "m300").length === 2, JSON.stringify(r.json?.pieces));
  const refus = [
    await alixRoute(poste4({ texte: "x", pieces: [deGreg.id] }), ENV4, ROUTE, JULIEN, p),
    await alixRoute(poste4({ texte: "x", pieces: ["p" + "0".repeat(24)] }), ENV4, ROUTE, JULIEN, p),
    await alixRoute(poste4({ texte: "x", pieces: [doc.id, doc.id] }), ENV4, ROUTE, JULIEN, p),
    await alixRoute(poste4({ texte: "x", pieces: [doc.id, photo.id, doc.id + "0", "a", "b"] }), ENV4, ROUTE, JULIEN, p),
    await alixRoute(poste4({ texte: "x", pieces: "p0" }), ENV4, ROUTE, JULIEN, p),
    await alixRoute(poste4({ texte: "x", pieces: [3] }), ENV4, ROUTE, JULIEN, p),
  ];
  cas("…un dépôt d'un autre compte, inconnu, en double, cinq, hors forme : 400, aucun appel",
    refus.every((x) => x.status === 400) && p.appels.length === 1, refus.map((x) => x.status).join());
  const lie = db.sqlite.prepare("SELECT message FROM alix_pieces WHERE id = ?").get(deGreg.id);
  cas("…le dépôt de l'autre compte reste sans message", lie.message === null);
  // Un tour long avec dépôts : rattachés à la réponse lue à la relecture.
  const depot3 = await deposer(JPEG, "Cuisine essai.jpg");
  p.etat.conversation = () => [202, { en_cours: true }];
  const long = await lu(await alixRoute(poste4({ texte: "Fais une fiche.", pieces: [depot3.id] }), ENV4, ROUTE, JULIEN, p));
  p.etat.tours.set(long.json.tour, [200, { reponse: "La voici.", id: "m301", quand: 1797581100, cartes: [], pieces: [], messages: [] }]);
  const relu = await lu(await alixRoute(relis(long.json.tour), ENV4, ROUTE_TOUR, JULIEN, p));
  cas("…tour long : les dépôts rattachés à la réponse relue", relu.status === 200 && relu.json.pieces.map((x) => x.id).join() === depot3.id
    && db.sqlite.prepare("SELECT message FROM alix_pieces WHERE id = ?").get(depot3.id).message === "m301", JSON.stringify(relu.json));
}

// tour_d_un_autre_404
{
  const p = porte4();
  p.etat.tours.set(LONG, [200, { en_cours: true, etapes: [] }]);
  const greg = await alixRoute(relis(LONG), ENV4, ROUTE_TOUR, GREG, p);
  const inconnu = await alixRoute(relis("f".repeat(32)), ENV4, ROUTE_TOUR, JULIEN, p);
  const horsForme = await alixRoute(relis("x"), ENV4, ROUTE_TOUR, JULIEN, p);
  const arretGreg = await alixRoute(arrete({ tour: LONG }), ENV4, ROUTE_ARRETER, GREG, p);
  cas("tour_d_un_autre_404 : relu ou arrêté par un autre compte, inconnu, hors forme : 404, aucun appel au socle",
    [greg, inconnu, horsForme, arretGreg].every((x) => x.status === 404) && p.appels.length === 0, [greg, inconnu, horsForme, arretGreg].map((x) => x.status).join());
  const sansBase = await alixRoute(relis(LONG), ENV, ROUTE_TOUR, JULIEN, p);
  const parAlix = await alixRoute(relis(LONG), ENV4, ROUTE_TOUR, { ...JULIEN, via: "alix" }, p);
  const methode = await alixRoute(new Request(`https://g/api/gestion/alix/conversation/tour?tour=${LONG}`, { method: "POST", body: "{}" }), ENV4, ROUTE_TOUR, JULIEN, p);
  cas("…sans base : 404 ; Alix : 403 ; POST sur la relecture : 404", sansBase.status === 404 && parAlix.status === 403 && methode.status === 404 && p.appels.length === 0);
}

// arreter
{
  const p = porte4();
  const r = await lu(await alixRoute(arrete({ tour: LONG, autre: 1 }), ENV4, ROUTE_ARRETER, JULIEN, p));
  const a = p.appels[0];
  cas("arreter : {arrete: true}, POST …/conversation/arreter {tour}, signé sur le corps brut envoyé", r.status === 200 && r.json.arrete === true
    && Object.keys(r.json).join() === "arrete" && a?.url === `${PORTE}/arreter` && a.methode === "POST" && a.brut === JSON.stringify({ tour: LONG })
    && signeePour(a, "/site/conversation/arreter", a.brut) === "julien-essai", JSON.stringify(a));
  p.etat.arrete = false;
  const deja = await lu(await alixRoute(arrete({ tour: LONG }), ENV4, ROUTE_ARRETER, JULIEN, p));
  cas("…un tour déjà fini : {arrete: false}", deja.status === 200 && deja.json.arrete === false);
  const casse = await alixRoute(arrete("{cassé"), ENV4, ROUTE_ARRETER, JULIEN, p);
  const get = await alixRoute(new Request("https://g/api/gestion/alix/conversation/arreter"), ENV4, ROUTE_ARRETER, JULIEN, p);
  cas("…corps illisible : 400 ; GET : 404 ; sans appel", casse.status === 400 && get.status === 404 && p.appels.length === 2);
}

// historique_avec_pieces
{
  const p = porte4();
  p.etat.historique = [
    { id: "m199", de: "greg", texte: "Fais une fiche de ce bien.", quand: 1797580890 },
    { id: "m200", de: "alix", texte: "La voici.", quand: 1797580900 },
    { id: "m201", de: "alix", texte: "Autre chose ?", quand: 1797580910 },
  ];
  const r = await lu(await alixRoute(lit(), ENV4, ROUTE, JULIEN, p));
  const m200 = r.json.messages.find((m) => m.id === "m200");
  cas("historique_avec_pieces : la réponse porte ses pièces, les autres messages sans champ pieces",
    m200?.pieces?.map((x) => x.genre).join() === "document,image,lien" && r.json.messages.filter((m) => "pieces" in m).length === 1, JSON.stringify(r.json));
  const greg = await lu(await alixRoute(lit(), ENV4, ROUTE, GREG, p));
  cas("…un autre compte ne voit pas ces pièces", greg.json.messages.every((m) => !("pieces" in m)));
}

// tour_perdu_repris : le navigateur a cessé de relire (502 passager, page rechargée, onglet fermé) ; au chargement du
// fil, la gestion finit elle-même les tours de ce compte encore sans fin rendue, ouverts depuis moins de 10 minutes.
{
  const p = porte4();
  p.etat.conversation = () => [202, { en_cours: true }];
  const ouvert = await lu(await alixRoute(poste4({ texte: "Fais une fiche de la villa d'essai." }), ENV4, ROUTE, JULIEN, p));
  const tour = ouvert.json.tour;
  const ligneTour = (t) => db.sqlite.prepare("SELECT * FROM alix_tours_pieces WHERE tour = ?").get(t);
  cas("tour_note : un tour sans dépôt est noté lui aussi, sans fin rendue", ouvert.status === 202 && ligneTour(tour)?.rendu === null
    && ligneTour(tour)?.compte === "julien-essai" && ligneTour(tour)?.depots === "[]", JSON.stringify(ligneTour(tour)));

  // Encore en cours au socle : rien de rangé, la fin reste à prendre.
  p.etat.tours.set(tour, [200, { en_cours: true, etapes: [{ code: "texte", n: 0 }] }]);
  p.etat.historique = [{ id: "m399", de: "greg", texte: "Fais une fiche de la villa d'essai.", quand: 1797590000 }];
  const avant = p.appels.length;
  const r1 = await lu(await alixRoute(lit(), ENV4, ROUTE, JULIEN, p));
  const lus1 = p.appels.slice(avant);
  cas("…en cours au socle : le fil se charge, le tour est relu une fois, rien n'est pris", r1.status === 200
    && lus1.filter((a) => a.chemin.endsWith("/conversation/tour") && a.url.includes(tour)).length === 1 && ligneTour(tour).rendu === null,
    lus1.map((a) => a.url).join());

  // Fini au socle, jamais relu par le panneau : la fiche est rangée au chargement du fil, sous sa réponse.
  p.etat.tours.set(tour, [200, { reponse: "La voici.", id: "m400", quand: 1797590100, cartes: [], messages: [],
    pieces: [{ n: 1, genre: "document", nom: "Fiche perdue.pdf", type: "application/pdf", taille: PDF.length, legende: "Villa d'essai" }] }]);
  p.etat.pieces.set(`${tour}:1`, PDF);
  p.etat.historique.push({ id: "m400", de: "alix", texte: "La voici.", quand: 1797590100 });
  const avant2 = p.appels.length;
  const r2 = await lu(await alixRoute(lit(), ENV4, ROUTE, JULIEN, p));
  const lus2 = p.appels.slice(avant2);
  const m400 = r2.json?.messages?.find((m) => m.id === "m400");
  const iTour = lus2.findIndex((a) => a.chemin.endsWith("/conversation/tour")), iFil = lus2.findIndex((a) => a.chemin.endsWith("/conversation") && a.methode === "GET");
  cas("tour_perdu_repris : fini au socle, la fiche rangée au chargement du fil et rendue sous sa réponse", r2.status === 200
    && m400?.pieces?.map((x) => `${x.genre}:${x.nom}`).join() === "document:Fiche perdue.pdf" && ligneTour(tour).rendu !== null
    && clesPieces("julien-essai").some((k) => k.endsWith(`${m400.pieces[0].id}.pdf`)), JSON.stringify(r2.json));
  cas("…le tour relu au socle avant le fil, signé ; la pièce lue par …/conversation/piece", iTour >= 0 && iFil > iTour
    && signeePour(lus2[iTour], "/site/conversation/tour", "") === "julien-essai" && lus2.some((a) => a.chemin.endsWith("/conversation/piece")), lus2.map((a) => a.url).join());
  const avant3 = p.appels.length;
  await alixRoute(lit(), ENV4, ROUTE, JULIEN, p);
  cas("…un second chargement ne relit plus ce tour", !p.appels.slice(avant3).some((a) => a.chemin.endsWith("/conversation/tour")));
  // Le panneau qui relit ensuite : la même réponse, rien de rangé deux fois.
  const relu = await lu(await alixRoute(relis(tour), ENV4, ROUTE_TOUR, JULIEN, p));
  cas("…relu ensuite par le panneau : la même fiche, rangée une seule fois", relu.status === 200 && relu.json.pieces.length === 1
    && lignes().filter((l) => l.nom === "Fiche perdue.pdf").length === 1, JSON.stringify(relu.json?.pieces));

  // Ni un tour de plus de 10 minutes, ni celui d'un autre compte, ni une page plus ancienne (?avant=).
  const vieux = "a".repeat(32), autre = "b".repeat(32), recent = "c".repeat(32), oublie = "d".repeat(32);
  const ins = db.sqlite.prepare("INSERT INTO alix_tours_pieces (tour, compte, depots, rendu, quand) VALUES (?, ?, '[]', NULL, ?)");
  ins.run(vieux, "julien-essai", Date.now() - 11 * 60000);
  ins.run(autre, "gregory-lyonnet", Date.now() - 60000);
  ins.run(recent, "julien-essai", Date.now() - 30000);
  ins.run(oublie, "julien-essai", Date.now() - 3 * 60000);
  const avant4 = p.appels.length;
  const r4 = await lu(await alixRoute(lit(), ENV4, ROUTE, JULIEN, p));
  const relus4 = p.appels.slice(avant4).filter((a) => a.chemin.endsWith("/conversation/tour")).map((a) => new URL(a.url).searchParams.get("tour")).sort();
  cas("…ni un tour de plus de 10 minutes, ni celui d'un autre compte", r4.status === 200 && JSON.stringify(relus4) === JSON.stringify([recent, oublie].sort()), relus4.join());
  cas("…inconnu au socle depuis plus de 2 minutes : sa fin est close ; depuis 30 s (le POST peut l'ouvrir encore) : gardée",
    ligneTour(oublie).rendu !== null && ligneTour(recent).rendu === null);
  const avant5 = p.appels.length;
  await alixRoute(lit("?avant=1797590000"), ENV4, ROUTE, JULIEN, p);
  cas("…une page plus ancienne (?avant=) ne relit aucun tour", !p.appels.slice(avant5).some((a) => a.chemin.endsWith("/conversation/tour")));
  // Ce que le panneau lit avant de renvoyer un message que le fil ne porte pas encore : un tour de ce compte peut le porter.
  const enCours = async (f = p) => (await lu(await alixRoute(lit(), ENV4, ROUTE, JULIEN, f))).json.en_cours;
  p.etat.tours.set(recent, [200, { en_cours: true, etapes: [] }]);
  cas("fil_en_cours : un tour qui tourne au socle : en_cours", await enCours() === true);
  p.etat.tours.set(recent, [503, { erreur: "l'agent n'a pas pu répondre", reponse: "Je reviens vers vous." }]);
  cas("…fini en échec, ou refusé (429) : rien ne tourne", await enCours() === undefined);
  p.etat.tours.set(recent, [429, { erreur: "trop", attente: 5 }]);
  cas("…429", await enCours() === undefined);
  p.etat.tours.delete(recent);
  cas("…que le socle ne connaît pas : le message n'y est jamais arrivé, rien ne tourne", r4.json.en_cours === undefined && await enCours() === undefined);
  // Le socle injoignable pendant la reprise : le fil se charge quand même.
  const panne = async (url, o = {}) => (new URL(String(url)).pathname.endsWith("/conversation/tour") ? Promise.reject(new TypeError("réseau (essai)")) : p(url, o));
  const r6 = await lu(await alixRoute(lit(), ENV4, ROUTE, JULIEN, panne));
  cas("…socle injoignable pendant la reprise : le fil se charge quand même", r6.status === 200 && Array.isArray(r6.json.messages) && ligneTour(recent).rendu === null);
  cas("…ce que le socle ne dit pas compte comme en cours", r6.json.en_cours === true);
  db.sqlite.prepare("UPDATE alix_tours_pieces SET rendu = 1 WHERE compte = 'julien-essai'").run();
  cas("…aucun tour ouvert : pas de champ en_cours", r1.json.en_cours === true && await enCours() === undefined);
}

// messages_jamais_ranges
{
  const tables = db.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name);
  const dansD1 = tables.some((t) => JSON.stringify(db.sqlite.prepare(`SELECT * FROM "${t}"`).all()).includes("essai-secret-42"));
  const dansR2 = [...R2.objets.values()].some((o) => new TextDecoder().decode(o.octets).includes("essai-secret-42"));
  cas("messages_jamais_ranges : le mot de passe rendu au panneau n'est ni dans D1 ni dans R2", !dansD1 && !dansR2 && tables.includes("alix_pieces"), tables.join());
}

// ── Le lot 5 : le bien choisi, la liste, la relecture ──────────
//
// Par la gestion entière (gestion()), un dépôt d'essai et une fausse porte : le bien choisi sous « Lequel ? », la liste
// d'une réponse et son « Voir les N », la liste relue sous son message, la relecture des 30 s qui ne prolonge pas la
// session et ne double aucun message. Comptes d'essai seulement.

console.log("\nLe lot 5 : bien choisi, liste, relecture");
{
  const RACINE5 = path.join(ICI, "..");
  const { gestion, signer, fabriquerHash } = await import(pathToFileURL(path.join(RACINE5, "templates", "myproperties", "gestion", "serveur.mjs")));
  const { CLE_COMPTES } = await import(pathToFileURL(path.join(RACINE5, "templates", "myproperties", "gestion", "alix-panneau.mjs")));
  const { lireClient } = await import(pathToFileURL(path.join(RACINE5, "scripts", "site-config.mjs")));
  const { BIEN_ESSAI, fauxGithub } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));
  const SECRET5 = "s".repeat(40);
  const hash5 = await fabriquerHash("mot-de-passe-de-test");
  const MODULES5 = lireClient("fourseasons").modules;
  await R2.put(CLE_COMPTES, JSON.stringify({ comptes: ["julien-essai"] }));
  const depot5 = fauxGithub(RACINE5);
  const porte5 = { repondre: null, appels: [] };
  const github5 = globalThis.fetch;
  globalThis.fetch = async (url, o = {}) => {
    if (!String(url).startsWith(ENV.SOCLE_URL)) return github5(url, o);
    porte5.appels.push({ url: String(url), methode: o.method || "GET", compte: o.headers?.["x-gestion-compte"], brut: o.body ?? null, corps: o.body ? JSON.parse(o.body) : null });
    return porte5.repondre(String(url), o);
  };
  const env5 = {
    ...ENV4, GESTION_COMPTES: JSON.stringify([{ courtier: "julien-essai", email: "julien@essai.test", role: "admin", hash: hash5 }]),
    GESTION_SECRET: SECRET5, GESTION_GITHUB_TOKEN: "jeton", ASSETS: { fetch: async () => new Response("absent", { status: 404 }) },
  };
  const appel5 = async (methode, chemin, corps) => {
    const r = await gestion(new Request("https://gestion.essai.test" + chemin, {
      method: methode,
      headers: { Cookie: `mp_gestion=${await signer({ c: "julien-essai", exp: Math.floor(Date.now() / 1000) + 600 }, SECRET5)}`, Origin: "https://gestion.essai.test", "Content-Type": "application/json" },
      body: corps === undefined ? undefined : JSON.stringify(corps),
    }), env5, { modules: MODULES5 });
    const texte = await r.text();
    let json = null;
    try { json = JSON.parse(texte); } catch {}
    return { status: r.status, json, corps: texte, cookie: r.headers.has("Set-Cookie") };
  };
  const rendre = (corps, statut = 200) => new Response(JSON.stringify(corps), { status: statut });
  const d = depot5.donnees();
  const BIEN = BIEN_ESSAI.slug;
  const essai = d.annonces.find((a) => a.slug === BIEN);
  const jumeau = d.annonces.find((a) => a.slug !== BIEN && !a.archivee && a.categorie === essai.categorie && a.localite === essai.localite);
  const ailleurs = d.annonces.find((a) => a.localite !== essai.localite && a.categorie);

  // bien_transmis
  porte5.appels = [];
  porte5.repondre = async () => rendre({ reponse: "Voici.", id: "m500", quand: 1797581000, cartes: [] });
  const choisi = await appel5("POST", "/api/gestion/alix/conversation", { texte: "Baisse le prix de 5 %.", bien: BIEN });
  const a = porte5.appels[0];
  cas("bien_transmis : le slug part au socle avec le texte et le tour, la signature toujours sur le texte seul", choisi.status === 200
    && a?.corps?.bien === BIEN && Object.keys(a.corps).sort().join() === "bien,texte,tour" && a.corps.texte === "Baisse le prix de 5 %."
    && compteVerifie(a) === "julien-essai");

  // bien_inconnu_400
  porte5.appels = [];
  const inconnus = [
    await appel5("POST", "/api/gestion/alix/conversation", { texte: "Celui-ci.", bien: "bien-inconnu-essai" }),
    await appel5("POST", "/api/gestion/alix/conversation", { texte: "Celui-ci.", bien: "../annonces" }),
    await appel5("POST", "/api/gestion/alix/conversation", { texte: "Celui-ci.", bien: 12 }),
  ];
  cas("bien_inconnu_400 : un slug inconnu, hors forme ou pas un texte : 400, rien n'est appelé", inconnus.every((r) => r.status === 400) && porte5.appels.length === 0,
    inconnus.map((r) => r.status).join());

  // liste_completee
  porte5.repondre = async () => rendre({ reponse: "Lequel ?", id: "m501", quand: 1797581100, cartes: [], liste: [BIEN, jumeau.slug, "bien-inconnu-essai", BIEN, "../x"] });
  const lequel = await appel5("POST", "/api/gestion/alix/conversation", { texte: "Baisse le prix de la villa de Cologny." });
  const l = lequel.json?.liste || [];
  cas("liste_completee : les biens connus, dans l'ordre, sans doublon ; complétés comme les cartes, sans categorie ni homonyme",
    lequel.status === 200 && l.map((c) => c.ref).join() === `${BIEN},${jumeau.slug}` && l[0].genre === "bien" && l[0].titre === essai.titre
    && l[0].commune === "Cologny" && "prix" in l[0] && "vignette" in l[0] && l.every((c) => !("categorie" in c) && !("homonyme" in c)) && !/adresse|Chemin d'essai/.test(lequel.corps),
    lequel.corps);
  cas("…voir : le type et la commune communs à la liste", JSON.stringify(lequel.json?.voir) === JSON.stringify({ type: essai.categorie, commune: "Cologny" }),
    JSON.stringify(lequel.json?.voir));
  porte5.repondre = async () => rendre({ reponse: "Deux biens.", id: "m502", quand: 1797581200, cartes: [], liste: [BIEN, ailleurs.slug] });
  const deux = await appel5("POST", "/api/gestion/alix/conversation", { texte: "Montre-moi deux biens." });
  cas("…voir null si les communes diffèrent", deux.json?.liste?.length === 2 && deux.json.voir === null, JSON.stringify(deux.json?.voir));
  porte5.repondre = async () => rendre({ reponse: "Deux villas à Cologny.", id: "m503", quand: 1797581220,
    cartes: [{ genre: "bien", ref: BIEN }, { genre: "bien", ref: ailleurs.slug }], liste: [BIEN, jumeau.slug] });
  const double = await appel5("POST", "/api/gestion/alix/conversation", { texte: "Mes villas à Cologny ?" });
  cas("cartes_sans_doublon : un bien de la liste ne revient pas en carte simple ; un bien hors de la liste reste",
    double.json?.cartes?.map((c) => c.ref).join() === ailleurs.slug && double.json?.liste?.map((c) => c.ref).join() === `${BIEN},${jumeau.slug}`,
    JSON.stringify(double.json?.cartes));
  porte5.repondre = async () => rendre({ reponse: "Rien.", id: "m504", quand: 1797581250, cartes: [] });
  const sans = await appel5("POST", "/api/gestion/alix/conversation", { texte: "Rien ?" });
  cas("…sans liste : liste [], voir null", JSON.stringify(sans.json?.liste) === "[]" && sans.json.voir === null);

  // liste_relue
  const fil = [
    { id: "m490", de: "greg", texte: "Baisse le prix de la villa de Cologny.", quand: 1797581050 },
    { id: "m501", de: "alix", texte: "Lequel ?", quand: 1797581100 },
    { id: "m502", de: "alix", texte: "Deux biens.", quand: 1797581200 },
  ];
  porte5.repondre = async (url) => (new URL(url).pathname.endsWith("/conversation") ? rendre({ messages: fil, suite: null }) : rendre({ erreur: "inconnu" }, 404));
  const relue = await appel5("GET", "/api/gestion/alix/conversation");
  const m501 = relue.json?.messages?.find((m) => m.id === "m501");
  const m502 = relue.json?.messages?.find((m) => m.id === "m502");
  cas("liste_relue : GET rend la liste sous son message, avec voir", relue.status === 200 && m501?.liste?.map((c) => c.ref).join() === `${BIEN},${jumeau.slug}`
    && JSON.stringify(m501.voir) === JSON.stringify({ type: essai.categorie, commune: "Cologny" }) && m502?.liste?.length === 2 && m502.voir === null
    && !("liste" in relue.json.messages.find((m) => m.id === "m490")), JSON.stringify(relue.json?.messages));
  cas("…les cartes relues comme celles du tour", JSON.stringify(m501?.liste) === JSON.stringify(l));

  // relire_ne_prolonge_pas
  porte5.appels = [];
  const relire = await appel5("GET", "/api/gestion/alix/conversation?relire=1&avant=1797581150");
  const ordinaire = await appel5("GET", "/api/gestion/alix/conversation");
  const lecture = porte5.appels.find((x) => x.methode === "GET" && new URL(x.url).pathname.endsWith("/conversation"));
  cas("relire_ne_prolonge_pas : ?relire=1 : 200, pas de Set-Cookie ; sans lui, la session se prolonge", relire.status === 200 && !relire.cookie
    && ordinaire.status === 200 && ordinaire.cookie);
  cas("…la dernière page : `avant` ignoré, rien dans l'adresse du socle, signée sans paramètre", lecture?.url === `${ENV.SOCLE_URL}/site/agence-essai/conversation`
    && compteVerifie(lecture) === "julien-essai" && relire.json?.messages?.length === 3, lecture?.url);

  // relecture pendant un tour : aucun message en double
  porte5.repondre = async (url, o = {}) => {
    const chemin = new URL(url).pathname;
    if (chemin.endsWith("/conversation") && o.method === "POST") return rendre({ en_cours: true }, 202);
    if (chemin.endsWith("/conversation/tour")) return rendre({ reponse: "C'est fait.", id: "m503", quand: 1797581300, cartes: [] });
    return rendre({
      messages: [...fil, { id: "m495", de: "greg", texte: "Fais une fiche.", quand: 1797581290 }, { id: "m503", de: "alix", texte: "C'est fait.", quand: 1797581300 },
        { id: "m503", de: "alix", texte: "C'est fait.", quand: 1797581300 }],
      suite: null,
    });
  };
  const lance = await appel5("POST", "/api/gestion/alix/conversation", { texte: "Fais une fiche." });
  const pendant = await appel5("GET", "/api/gestion/alix/conversation?relire=1");
  const fini = await appel5("GET", `/api/gestion/alix/conversation/tour?tour=${lance.json?.tour}`);
  const ids = (pendant.json?.messages || []).map((m) => String(m.id));
  cas("relecture pendant un tour : chaque id une fois, la réponse du tour sous le même id", lance.status === 202 && pendant.status === 200
    && ids.length === new Set(ids).size && ids.filter((x) => x === "m503").length === 1 && fini.json?.id === "m503", `${ids.join()} / ${fini.json?.id}`);
  globalThis.fetch = github5;
}

console.log(`\n${ok} réussis, ${ko} échoués`);
if (ko) process.exit(1);
