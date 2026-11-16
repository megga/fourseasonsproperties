// L'export des données d'Alix vers le socle de MEGGA (lot 7.7 de megga-agents,
// accord de Julien du 16.11.2026) : en lecture seule, rien ne s'écrit.
//
//   GET /export, Bearer EXPORT_CLE (32 caractères au moins ; sans elle, 404)
//
// Ce qui se reprend : pour chaque numéro d'ANNONCES_COMPTES, ses souvenirs, ses
// règles de travail, son fil, ses veilles et ses zones suivies ; le registre des
// partenaires (partenaires, règles, demandes et propositions, recherches gardées,
// numéros bloqués) ; le carnet du marché de chaque compte de gestion. Les
// conversations des visiteurs et des partenaires (leur historique) ne se
// reprennent pas : on ne peut pas les énumérer, et le socle a son propre fil.
import { carnetDe } from "./carnet-greg.js";
import { egal } from "./demandes.js";
import { conversationDe, registreDe } from "./joindre.js";

export { lireCles, lireTables } from "./export-lecture.js";

export const FORMAT = 1;

const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json; charset=utf-8" } });

/** GET /export. */
export async function routeExport(requete, env) {
  const cle = String(env.EXPORT_CLE || "");
  if (cle.length < 32) return new Response("introuvable", { status: 404 });
  if (requete.method !== "GET") return new Response("méthode", { status: 405 });
  const donnee = (requete.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!egal(donnee, cle)) return new Response("clé", { status: 401 });
  let comptes = {};
  try {
    comptes = JSON.parse(env.ANNONCES_COMPTES || "{}");
  } catch {
    return new Response("configuration", { status: 503 });
  }
  const gestionnaires = [];
  for (const [numero, compte] of Object.entries(comptes)) {
    gestionnaires.push({ numero, compte, ...(await (await conversationDe(env, numero)).exporter()) });
  }
  const registre = env.PARTENAIRES ? await (await registreDe(env)).exporter() : null;
  const carnets = {};
  if (env.MARCHE) for (const compte of new Set(Object.values(comptes))) carnets[compte] = await (await carnetDe(env, compte)).exporter();
  return json({ format: FORMAT, cree: Date.now(), gestionnaires, registre, carnets });
}
