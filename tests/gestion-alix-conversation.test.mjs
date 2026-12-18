// Alix en panneau, lot 1, tâche 3 : la route de la conversation (gestion/alix.mjs), relayée à la porte du socle MEGGA.
// La garde du module et de la liste de comptes est essayée à part (tests/gestion-alix-panneau.test.mjs).
//
// Usage : node tests/gestion-alix-conversation.test.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const { alixRoute, relevantDAlix, TEXTE_MAX } = await import(pathToFileURL(path.join(ICI, "..", "templates", "myproperties", "gestion", "alix.mjs")));

let ok = 0, ko = 0;
function cas(nom, vrai) { if (vrai) { ok++; console.log("  ok   " + nom); } else { ko++; console.log("  ÉCHEC " + nom); } }

const CLE = "c".repeat(40);
const ENV = { SOCLE_URL: "https://porte.essai.workers.dev", SOCLE_SITE_CLE: CLE, SOCLE_CLIENT: "agence-essai" };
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
    appels.push({ url: String(url), methode: o.method || "GET", auth: o.headers?.authorization, corps: o.body ? JSON.parse(o.body) : null, redirect: o.redirect, signal: o.signal });
    if (statut instanceof Error) throw statut;
    return new Response(typeof corps === "string" ? corps : JSON.stringify(corps), { status: statut, headers: statut >= 300 && statut < 400 ? { Location: "https://ailleurs.test/" } : {} });
  };
  f.appels = appels;
  return f;
}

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
}

// le tour
{
  const p = porte();
  const r = await alixRoute(poste({ texte: "  Combien de biens à Cologny ?  ", compte: "autre", secret: "x" }), ENV, ROUTE, ADMIN, p);
  const j = await r.json();
  const a = p.appels[0];
  cas("le compte vient de la session : le corps dit « autre », la porte reçoit gregory-lyonnet",
    a.url === PORTE && a.methode === "POST" && a.corps.compte === "gregory-lyonnet" && Object.keys(a.corps).sort().join() === "compte,texte");
  cas("…le texte part tel quel, sans les espaces autour", a.corps.texte === "Combien de biens à Cologny ?");
  cas("…avec la clé du site", a.auth === `Bearer ${CLE}`);
  cas("…la réponse rendue : {reponse, id, quand}", r.status === 200 && j.reponse === "Douze biens à Cologny." && j.id === "m42" && j.quand === 1797580800
    && Object.keys(j).sort().join() === "id,quand,reponse");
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
  cas("historique : GET sur la porte, le compte de la session, avant relayé", a.methode === "GET" && a.corps === null
    && a.url === `${PORTE}?compte=gregory-lyonnet&avant=1797590000` && a.auth === `Bearer ${CLE}` && a.redirect === "manual");
  cas("historique borné : champs inconnus retirés", r.status === 200 && Object.keys(j).sort().join() === "messages,suite"
    && j.messages.every((m) => Object.keys(m).sort().join() === "de,id,quand,texte"));
  cas("…de hors greg|alix écarté, texte absent écarté", j.messages.map((m) => m.id).join() === "m1,m2,5");
  cas("…texte borné, suite gardée", j.messages[2].texte.length === 20000 && j.suite === "1797579000");
  cas("…no-store", r.headers.get("cache-control") === "no-store");
  const p2 = porte(200, { messages: [], suite: "demain" });
  const r2 = await alixRoute(lit("?avant=hier"), ENV, ROUTE, ADMIN, p2);
  cas("…avant numérique seulement ; suite non numérique : null",
    p2.appels[0].url === `${PORTE}?compte=gregory-lyonnet` && (await r2.json()).suite === null);
  // Le noyau rend `suite` en secondes à décimales (time.time()) : elle repart telle quelle dans `avant` (relecture du lot 1).
  const p4 = porte(200, { messages: [], suite: 1797579000.1234567 });
  const r4 = await alixRoute(lit(), ENV, ROUTE, ADMIN, p4);
  const suite4 = (await r4.json()).suite;
  const p5 = porte(200, { messages: [], suite: null });
  await alixRoute(lit(`?avant=${suite4}`), ENV, ROUTE, ADMIN, p5);
  cas("…une suite à décimales est gardée et repart dans avant", suite4 === 1797579000.1234567
    && p5.appels[0].url === `${PORTE}?compte=gregory-lyonnet&avant=1797579000.1234567`);
  const p6 = porte(200, { messages: [], suite: "1797579000.5" });
  await alixRoute(lit("?avant=1.2.3"), ENV, ROUTE, ADMIN, p6);
  cas("…suite à décimales en texte gardée ; avant mal formé écarté",
    (await (await alixRoute(lit(), ENV, ROUTE, ADMIN, porte(200, { messages: [], suite: "1797579000.5" }))).json()).suite === "1797579000.5"
    && p6.appels[0].url === `${PORTE}?compte=gregory-lyonnet`);
  const r3 = await alixRoute(lit(), ENV, ROUTE, ADMIN, porte(200, { messages: "rien" }));
  cas("…messages illisibles : 502", r3.status === 502);
}

cas("une autre méthode : 404", (await alixRoute(new Request("https://g/api/gestion/alix/conversation", { method: "DELETE" }), ENV, ROUTE, ADMIN, porte())).status === 404);

console.log(`\n${ok} réussis, ${ko} échoués`);
if (ko) process.exit(1);
