// La conversation d'un numéro : un agent du SDK, remplacé sous Node par son
// bouchon (test/bouchons/agents.js, chargé par « npm test »).
import { test } from "node:test";
import assert from "node:assert/strict";

import { Conversation } from "../src/conversation.js";

const ENV = {
  ANNONCES_COMPTES: JSON.stringify({ "+41791252627": "gl@fourseasonsgroup.ch" }),
  GESTION_ALIX_CLE: "k".repeat(40), GESTION_URL: "https://fourseasonsproperties.ch", META_TOKEN: "jeton", META_NUMERO_ID: "N1", GRAPH: "v26.0",
};
function stockage() {
  const m = new Map();
  return { m, get: async (k) => m.get(k), put: async (k, v) => m.set(k, structuredClone(v)) };
}
const conversation = (env = ENV) => {
  const s = stockage();
  return { c: new Conversation({ storage: s }, env), s };
};
function reseau() {
  const envoyes = [];
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    if (u.startsWith("https://graph.facebook.com/")) {
      const corps = JSON.parse(o.body);
      if (!corps.status) envoyes.push(corps);
      return Response.json({});
    }
    if (u.includes("deepseek")) return Response.json({ choices: [{ message: { content: "Bien noté." } }] });
    return Response.json({}, { status: 404 });
  };
  return envoyes;
}
const ITEM = { id: "d1", numero: "+41791252627", nom: "Jeanne Martin", email: "jeanne@exemple.ch", telephone: "", langue: "fr", recue: new Date().toISOString(), bien: "« Villa », Cologny", reponse: "Bonjour Jeanne." };

test("courtier silencieux depuis plus de 24 heures, sans modèle : la demande attend son prochain message", async () => {
  const envoyes = reseau();
  const { c, s } = conversation();
  assert.equal(await c.demande(ITEM), "attente");
  assert.equal(envoyes.length, 0);
  assert.equal(await c.demande(ITEM), "deja");
  // Il écrit : la demande part d'abord, puis Alix répond à son message.
  await c.deposer({ id: "m1", de: "+41791252627", texte: "Bonjour", envoye: Date.now() });
  await c.lancer();
  assert.match(envoyes[0].text.body, /^Demande d'information sur « Villa », Cologny\./);
  assert.equal(envoyes[1].text.body, "Bonjour Jeanne.");
  assert.equal(envoyes[2].text.body, "Bien noté.");
  assert.equal(s.m.get("demandes")[0].livree, true);
});

test("courtier qui a écrit dans les 24 heures : la demande part tout de suite, en messages libres", async () => {
  const envoyes = reseau();
  const { c } = conversation();
  await c.deposer({ id: "m1", de: "+41791252627", texte: "Bonjour", envoye: Date.now() });
  assert.equal(await c.demande(ITEM), "livree");
  assert.equal(envoyes.length, 2);
});

test("le bouton « Voir la réponse » renvoie la réponse, sans faire parler Alix", async () => {
  const envoyes = reseau();
  const { c, s } = conversation({ ...ENV, MODELE_DEMANDE: "fsp_demande_information" });
  assert.equal(await c.demande(ITEM), "modele");
  assert.equal(envoyes[0].type, "template");
  await c.deposer({ id: "b1", de: "+41791252627", texte: "Voir la réponse", bouton: "demande:d1", envoye: Date.now() });
  await c.lancer();
  assert.deepEqual(envoyes.slice(1).map((e) => e.type), ["text", "text"]);
  assert.equal(envoyes[2].text.body, "Bonjour Jeanne.");
  assert.equal(s.m.get("session"), undefined);
});

test("les messages reçus coup sur coup sont lus en un seul tour", async () => {
  const envoyes = reseau();
  const { c, s } = conversation();
  await c.deposer({ id: "m1", de: "+41791252627", texte: "Bonjour", envoye: Date.now() });
  await c.deposer({ id: "m2", de: "+41791252627", texte: "Une question", envoye: Date.now() });
  assert.equal(await c.deposer({ id: "m2", de: "+41791252627", texte: "Une question", envoye: Date.now() }), false);
  // Une seule tâche planifiée : la seconde a remplacé la première.
  assert.deepEqual(c.taches.map((t) => t.callback), ["lireAttente"]);
  assert.equal(s.m.get("regroupement"), c.taches[0].id);
  await c.lancer();
  assert.deepEqual(envoyes.map((e) => e.text.body), ["Bien noté."]);
  assert.match(s.m.get("session").historique[0].content, /Bonjour[\s\S]*Une question/);
});

test("au réveil, des messages restés en attente sans tâche sont lus", async () => {
  reseau();
  const { c, s } = conversation();
  s.m.set("attente", [{ id: "m1", texte: "Bonjour" }]);
  s.m.set("numero", "+41791252627");
  await c.onStart();
  assert.deepEqual(c.taches.map((t) => t.callback), ["lireAttente"]);
  await c.onStart();
  assert.equal(c.taches.length, 1);
});

test("ce qu'Alix sait faire : la liste suit la configuration réelle, sans rien promettre de plus", async () => {
  const { consignesCapacites } = await import("../src/capacites.js");
  const aujourdhui = consignesCapacites({ FLOW_ANNONCE: "", NUMERO_DEDIE: "" });
  assert.match(aujourdhui, /trois sites \(Genève, Dubaï, Marbella\)/);
  assert.doesNotMatch(aujourdhui, /formulaire WhatsApp/);
  assert.match(aujourdhui, /ne peuvent pas encore écrire eux-mêmes/);
  assert.match(aujourdhui, /propose d'approfondir/);
  assert.match(aujourdhui, /dis franchement que tu ne sais pas encore le faire/);
  assert.match(aujourdhui, /fermer le site de Dubaï ou de Marbella/);
  assert.match(aujourdhui, /le cadenas de chaque carte cache aussi un bien/);
  const plusTard = consignesCapacites({ FLOW_ANNONCE: "961670366722073", NUMERO_DEDIE: "oui" });
  assert.match(plusTard, /formulaire WhatsApp « Nouvelle annonce »/);
  assert.doesNotMatch(plusTard, /ne peuvent pas encore écrire/);
  assert.doesNotMatch(aujourdhui + plusTard, /[—–·]/);
});
