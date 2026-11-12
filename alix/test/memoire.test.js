// La mémoire durable : une vraie SQLite (le bouchon du SDK), et un faux
// Workers AI dont le « sens » ne connaît que trois idées.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Agent } from "agents";
import { Memoire, parMots } from "../src/memoire.js";
import { Conversation } from "../src/conversation.js";

const IDEES = [/anglais|britannique|english/i, /lac|l[ée]man|lake/i, /jardin|garden/i];
const AI = { appels: 0, run: async (modele, { text }) => (AI.appels++, { shape: [text.length, 3], data: text.map((t) => IDEES.map((r) => (r.test(t) ? 1 : 0))) }) };
const memoire = (env = { AI }) => {
  const a = new Agent({}, env);
  return new Memoire(a.sql.bind(a), env);
};

test("retenir, retrouver par le sens, oublier", async () => {
  const m = memoire();
  assert.equal(await m.retenir("M. Smith, client anglais, cherche une villa avec vue lac, budget 8 millions.", "client"), "Retenu (souvenir 1).");
  await m.retenir("Greg préfère les prix arrondis au million.", "préférence");
  await m.retenir("Mme Rossi veut un jardin à Cologny.", "client");
  // Aucun mot commun, le même sens.
  const [s] = await m.chercher("le britannique au bord du Léman");
  assert.equal(s.id, 1);
  assert.match(await m.outil("souvenirs", { recherche: "jardin" }), /^3\. \[client, \d\d\.\d\d\.\d{4}\] Mme Rossi/);
  assert.equal(await m.outil("souvenirs", { recherche: "piscine" }), "Aucun souvenir ne correspond.");
  assert.match(m.oublier(1), /^Oublié : « M\. Smith/);
  assert.equal(m.tous().length, 2);
  assert.throws(() => m.oublier(1), /pas de souvenir 1/);
});

test("sans Workers AI, la recherche se fait par les mots", async () => {
  const m = memoire({});
  await m.retenir("M. Smith, client anglais, vue lac.", "client");
  assert.equal((await m.chercher("une anglaise")).length, 1);
  assert.equal((await m.chercher("le britannique")).length, 0);
  assert.equal(parMots("villas Cologny", "Une villa à Cologny"), 1);
});

test("jamais de mot de passe, pas de doublon", async () => {
  const m = memoire();
  await assert.rejects(m.retenir("Le mot de passe de la villa est 1234", "bien"), /jamais/);
  await assert.rejects(m.retenir("password: abc", "autre"), /jamais/);
  await m.retenir("Greg part en vacances le 20 décembre.", "autre");
  assert.equal(await m.retenir("greg part en vacances le 20 décembre.", "en cours"), "Déjà retenu (souvenir 1).");
  assert.equal(m.tous()[0].sujet, "en cours");
  assert.equal(m.tous().length, 1);
});

test("le rappel : tout, tant qu'il y a peu de souvenirs ; sinon ce qui sert", async () => {
  const m = memoire();
  assert.equal(await m.rappel("Bonjour"), "");
  await m.retenir("Mme Rossi veut un jardin à Cologny.", "client");
  assert.match(await m.rappel("Bonjour"), /^# Tes souvenirs[^\n]*\n1\. \[client/);
  for (let i = 0; i < 45; i++) await m.retenir(`Client numéro ${i}, appartement à Carouge.`, "client");
  await m.retenir("Greg veut un point chaque vendredi.", "préférence");
  const r = await m.rappel("Et le jardin de Mme Rossi ?");
  assert.match(r, /Mme Rossi/);
  assert.match(r, /chaque vendredi/);
  assert.doesNotMatch(r, /Client numéro 3,/);
  assert.match(r, /Et \d+ autre\(s\) : souvenirs pour les chercher\./);
});

test("une conversation : DeepSeek retient, et le souvenir revient au tour suivant", async () => {
  const appels = [];
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    if (u.startsWith("https://graph.facebook.com/")) return Response.json({});
    if (u.includes("deepseek")) {
      const corps = JSON.parse(o.body);
      appels.push(corps);
      const dernier = corps.messages.at(-1);
      if (appels.length === 1) return Response.json({ choices: [{ message: { content: "", tool_calls: [{ id: "a1", type: "function", function: { name: "retenir", arguments: JSON.stringify({ texte: "M. Smith cherche une vue lac.", sujet: "client" }) } }] } }] });
      return Response.json({ choices: [{ message: { content: dernier.role === "tool" ? "Je le note." : "Oui, M. Smith." } }] });
    }
    return Response.json({}, { status: 404 });
  };
  const m = new Map();
  const env = { ANNONCES_COMPTES: JSON.stringify({ "+41791252627": "gl@fourseasonsgroup.ch" }), GESTION_ALIX_CLE: "k".repeat(40), GESTION_URL: "https://fourseasonsproperties.ch", META_TOKEN: "j", META_NUMERO_ID: "N1", GRAPH: "v26.0" };
  const c = new Conversation({ storage: { get: async (k) => m.get(k), put: async (k, v) => m.set(k, structuredClone(v)) } }, env);
  await c.deposer({ id: "m1", de: "+41791252627", texte: "Retiens : M. Smith cherche une vue lac.", envoye: Date.now() });
  await c.lancer();
  assert.deepEqual(["retenir", "rappeler", "point", "chercher_biens", "chercher_marche", "lire_annonce_marche", "clients_pour_bien"].filter((n) => !appels[0].tools.some((t) => t.function.name === n)), []);
  assert.equal(appels[1].messages.at(-1).content, "Retenu (souvenir 1).");
  // L'historique est effacé : le souvenir reste et revient dans les consignes.
  m.delete("session");
  await c.deposer({ id: "m2", de: "+41791252627", texte: "Qui voulait le lac ?", envoye: Date.now() });
  await c.lancer();
  assert.match(appels[2].messages[0].content, /# Tes souvenirs[\s\S]*1\. \[client, [^\]]+\] M\. Smith cherche une vue lac\./);
  assert.equal(appels[2].messages.filter((x) => /Tes souvenirs/.test(x.content)).length, 1);
});
