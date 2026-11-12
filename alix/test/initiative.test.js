// L'initiative à la demande : rappels planifiés (schedule du SDK, bouchon) et
// le point. La fenêtre de 24 heures de WhatsApp décide de la façon d'envoyer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Agent } from "agents";
import { Conversation } from "../src/conversation.js";
import { Memoire } from "../src/memoire.js";
import { depuisGeneve, point, rappeler, texteRappel } from "../src/initiative.js";

const NUMERO = "+41791252627";
const ENV = {
  ANNONCES_COMPTES: JSON.stringify({ [NUMERO]: "gl@fourseasonsgroup.ch" }),
  GESTION_ALIX_CLE: "k".repeat(40), GESTION_URL: "https://fourseasonsproperties.ch", META_TOKEN: "j", META_NUMERO_ID: "N1", GRAPH: "v26.0",
};
const RESUME = {
  moi: { courtier: "gregory-lyonnet" },
  annonces: [
    { slug: "cologny-villa", titre: "Villa", localite: "Cologny", courtier: "gregory-lyonnet", photos: 8 },
    { slug: "vandoeuvres-maison", titre: "Maison", localite: "Vandœuvres", courtier: "gregory-lyonnet", photos: 0 },
    { slug: "carouge-studio", titre: "Studio", localite: "Carouge", courtier: "gregory-lyonnet", photos: 3, masquee: true },
    { slug: "autre-bien", titre: "Autre", localite: "Genève", courtier: "julien", photos: 0 },
  ],
};
function reseau({ libre = true } = {}) {
  const envoyes = [];
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    if (u.startsWith("https://graph.facebook.com/")) {
      const corps = JSON.parse(o.body);
      if (corps.status) return Response.json({});
      if (corps.type === "text" && !libre) return Response.json({ error: { message: "hors fenêtre" } }, { status: 400 });
      envoyes.push(corps);
      return Response.json({});
    }
    if (u.endsWith("/api/gestion/resume")) return Response.json(RESUME);
    if (u.includes("deepseek")) return Response.json({ choices: [{ message: { content: "Voilà." } }] });
    return Response.json({}, { status: 404 });
  };
  return envoyes;
}
const conversation = (env = ENV) => {
  const m = new Map();
  return { c: new Conversation({ storage: { get: async (k) => m.get(k), put: async (k, v) => m.set(k, structuredClone(v)) } }, env), m };
};

test("l'heure de Genève, hiver comme été", () => {
  assert.equal(depuisGeneve("2026-11-19T09:00").toISOString(), "2026-11-19T08:00:00.000Z");
  assert.equal(depuisGeneve("2027-07-01T14:30").toISOString(), "2027-07-01T12:30:00.000Z");
  assert.equal(depuisGeneve("2026-11-19").toISOString(), "2026-11-19T08:00:00.000Z");
  assert.throws(() => depuisGeneve("jeudi"), /illisible/);
});

test("rappeler : une tâche planifiée ; ni passé, ni plus d'un an", async () => {
  const a = new Agent({}, {});
  const maintenant = Date.parse("2026-11-12T10:00:00Z");
  assert.match(await rappeler(a, { quand: "2026-11-19T09:00", quoi: "relancer M. Martin" }, maintenant), /^Rappel prévu jeudi 19 novembre 2026, 9 h 00 \(id t\d+\) : « relancer M\. Martin »\.$/);
  assert.equal(a.taches[0].callback, "rappel");
  assert.deepEqual(a.taches[0].payload, { quoi: "relancer M. Martin" });
  await assert.rejects(rappeler(a, { quand: "2026-11-01T09:00", quoi: "x y z" }, maintenant), /passée/);
  await assert.rejects(rappeler(a, { quand: "2028-11-01T09:00", quoi: "x y z" }, maintenant), /un an/);
  assert.equal(texteRappel("relancer M. Martin."), "Rappel, comme vous me l'aviez demandé : relancer M. Martin.");
});

test("un rappel dans les 24 heures part en message libre", async () => {
  const envoyes = reseau();
  const { c, m } = conversation();
  m.set("numero", NUMERO);
  m.set("entrant", Date.now() - 3600_000);
  await c.rappel({ quoi: "relancer M. Martin" });
  assert.deepEqual(envoyes.map((e) => e.text.body), ["Rappel, comme vous me l'aviez demandé : relancer M. Martin."]);
});

test("au-delà de 24 heures : le modèle Meta s'il existe, sinon au prochain message", async () => {
  let envoyes = reseau({ libre: false });
  let { c, m } = conversation({ ...ENV, MODELE_RAPPEL: "fsp_rappel" });
  m.set("numero", NUMERO);
  await c.rappel({ quoi: "relancer M. Martin" });
  assert.equal(envoyes[0].template.name, "fsp_rappel");
  assert.deepEqual(envoyes[0].template.components[0].parameters, [{ type: "text", text: "relancer M. Martin" }]);

  envoyes = reseau({ libre: false });
  ({ c, m } = conversation());
  m.set("numero", NUMERO);
  await c.rappel({ quoi: "relancer M. Martin" });
  assert.equal(envoyes.length, 0);
  assert.deepEqual(m.get("rappelsDus"), ["relancer M. Martin"]);
  envoyes = reseau();
  await c.deposer({ id: "m1", de: NUMERO, texte: "Bonjour", envoye: Date.now() });
  await c.lancer();
  assert.deepEqual(envoyes.map((e) => e.text.body), ["Rappel, comme vous me l'aviez demandé : relancer M. Martin.", "Voilà."]);
  assert.deepEqual(m.get("rappelsDus"), []);
});

test("les rappels prévus figurent dans le Contexte", async () => {
  reseau();
  const { c, m } = conversation();
  await c.schedule(new Date(Date.now() + 86_400_000), "rappel", { quoi: "appeler le notaire" });
  await c.deposer({ id: "m1", de: NUMERO, texte: "Bonjour", envoye: Date.now() });
  await c.lireAttente();
  assert.match(m.get("session").historique[1].content, /Rappels prévus : [^\n]*appeler le notaire \(id t\d+\)/);
});

test("le point : demandes, annonces à reprendre, affaires en cours, rappels, clients", async () => {
  reseau();
  const a = new Agent({}, {});
  const memoire = new Memoire(a.sql.bind(a), {});
  await memoire.retenir("Signature chez le notaire pour Cologny à caler.", "en cours");
  await memoire.retenir("M. Smith cherche une villa vue lac, 8 millions.", "client");
  const maintenant = Date.parse("2026-11-12T10:00:00Z");
  const demandes = [
    { nom: "Jeanne Martin", bien: "« Villa », Cologny", recue: "2026-11-10T09:00:00Z", livree: true },
    { nom: "Paul", bien: "", recue: "2026-11-11T09:00:00Z", livree: false },
    { nom: "Ancienne", bien: "", recue: "2026-10-01T09:00:00Z", livree: true },
  ];
  const taches = [{ id: "t9", callback: "rappel", time: maintenant / 1000 + 86_400, payload: { quoi: "relancer M. Smith" } }];
  const p = await point({ env: ENV, compte: "gl@fourseasonsgroup.ch", demandes, memoire, taches, maintenant });
  assert.match(p, /7 derniers jours \(2\) :\n- mardi 10 novembre, Jeanne Martin, « Villa », Cologny\n- mercredi 11 novembre, Paul, le site \(pas encore transmise\)/);
  assert.match(p, /Annonces \(3, les siennes\) : sans photo, donc pas en ligne : Maison, Vandœuvres \(vandoeuvres-maison\)\. Masquées : Studio, Carouge \(carouge-studio\)\./);
  assert.match(p, /Affaires en cours \(mémoire\) :\n- Signature chez le notaire/);
  assert.match(p, /Rappels prévus : [^\n]*relancer M\. Smith \(id t9\)/);
  assert.match(p, /Clients en mémoire \(1\) :\n- M\. Smith/);
  assert.doesNotMatch(p, /Ancienne|Autre/);
});
