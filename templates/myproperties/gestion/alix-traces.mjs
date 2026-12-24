// Les traces d'Alix dans Contacts (plan du 18.12.2026, lot 5, décision 7) : ce qu'un geste de « À traiter » a fait sur
// une recherche, posé par app/alix.js dans la fiche du client, sous « Suivi », avec « Par Alix ».
//   GET /api/gestion/alix/traces?cible=<id de recherche>   → {traces: [{genre, texte, quand}]}, les 20 plus récentes d'abord
// genre : relance (« Relancé le 19.12. »), report (« Relance reportée au 20.12. »), visite ; quand en ms. Une cible hors
// de la forme d'une recherche : 400. Chaque compte ne lit que ses traces.
//
// LA TABLE. alix_traces, dans la base des recherches (liaison RECHERCHES) comme alix_traites, créée au premier appel.
// Écrite par les gestes de gestion/alix-traiter.mjs (ecrireTrace, qui ne lève pas).
//
// La garde du module et de la liste de comptes est faite avant, dans gestion() (gestion/alix-panneau.mjs) ; ici, comme
// les autres routes du panneau, l'admin par cookie seulement : Alix et un courtier reçoivent 403.
//
// Importé par gestion/alix.mjs et gestion/alix-traiter.mjs, jamais servi.

import { json } from "./serveur.mjs";

const ROUTE = "/alix/traces";
export const relevantDesTraces = (route) => route === ROUTE;
const RECHERCHE = /^r[0-9a-f]{10}$/;
const GENRES = new Set(["relance", "report", "visite"]);
const TRACES_MAX = 20;
const TEXTE_MAX = 300;

const TABLES = [
  `CREATE TABLE IF NOT EXISTS alix_traces (
    id TEXT PRIMARY KEY,
    compte TEXT NOT NULL,
    cible TEXT NOT NULL,
    genre TEXT NOT NULL,
    texte TEXT NOT NULL,
    quand INTEGER NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS alix_traces_cible ON alix_traces (compte, cible, quand)",
];

let prete = false;
export const oublierBaseTraces = () => { prete = false; };

async function baseTraces(env) {
  const db = env?.RECHERCHES;
  if (!db) throw Object.assign(new Error("La base des traces n'est pas branchée."), { statut: 503 });
  if (prete) return db;
  await db.batch(TABLES.map((t) => db.prepare(t)));
  prete = true;
  return db;
}

const nouvelId = () => "t" + Array.from(crypto.getRandomValues(new Uint8Array(8)), (o) => o.toString(16).padStart(2, "0")).join("");

/** Une trace sur une recherche ; vrai si elle est écrite. Ne lève pas : une panne se note en console.error. */
export async function ecrireTrace(env, compte, cible, genre, texte) {
  try {
    if (!RECHERCHE.test(String(cible ?? "")) || !GENRES.has(genre)) throw new Error("trace hors forme");
    const db = await baseTraces(env);
    await db.prepare("INSERT INTO alix_traces (id, compte, cible, genre, texte, quand) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(nouvelId(), compte, cible, genre, String(texte).slice(0, TEXTE_MAX), Date.now()).run();
    return true;
  } catch (e) {
    console.error("alix_traces : trace non écrite", e?.message ?? e);
    return false;
  }
}

/** Les traces de ce compte sur cette recherche, les 20 plus récentes d'abord : [{genre, texte, quand}]. */
export async function tracesDe(env, compte, cible) {
  const db = await baseTraces(env);
  const { results } = await db.prepare("SELECT genre, texte, quand FROM alix_traces WHERE compte = ? AND cible = ? ORDER BY quand DESC, rowid DESC LIMIT ?")
    .bind(compte, cible, TRACES_MAX).all();
  return results.map((l) => ({ genre: l.genre, texte: l.texte, quand: l.quand }));
}

/** Une recherche effacée : ses traces partent avec elle, quel que soit le compte. Lève. */
export async function oublierTraces(env, cible) {
  const db = await baseTraces(env);
  await db.prepare("DELETE FROM alix_traces WHERE cible = ?").bind(cible).run();
}

export async function tracesRoute(request, env, route, session) {
  if (session.via || session.role !== "admin") return json({ erreur: "Réservé à l'administrateur de l'agence." }, 403);
  if (request.method !== "GET") return json({ erreur: "Introuvable." }, 404);
  const cible = new URL(request.url).searchParams.get("cible") || "";
  if (!RECHERCHE.test(cible)) return json({ erreur: "Requête illisible." }, 400);
  try {
    return json({ traces: await tracesDe(env, session.courtier, cible) });
  } catch (e) {
    if (e.statut) return json({ erreur: e.message }, e.statut);
    throw e;
  }
}
