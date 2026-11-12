// La conversation d'un numéro (Durable Object) : « cloudflare:workers »
// n'existe pas sous Node, il est remplacé ici par une classe vide.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve: (specifier, context, suivant) =>
    specifier === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }", shortCircuit: true } : suivant(specifier, context),
});
const { Conversation } = await import("../src/conversation.js");

const ENV = {
  ANNONCES_COMPTES: JSON.stringify({ "+41791252627": "gl@fourseasonsgroup.ch" }),
  GESTION_ALIX_CLE: "k".repeat(40), GESTION_URL: "https://fourseasonsproperties.ch", META_TOKEN: "jeton", META_NUMERO_ID: "N1", GRAPH: "v26.0",
};
function stockage() {
  const m = new Map();
  return { m, get: async (k) => m.get(k), put: async (k, v) => m.set(k, structuredClone(v)), setAlarm: async () => {} };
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
  await c.alarm();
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
  await c.alarm();
  assert.deepEqual(envoyes.slice(1).map((e) => e.type), ["text", "text"]);
  assert.equal(envoyes[2].text.body, "Bonjour Jeanne.");
  assert.equal(s.m.get("session"), undefined);
});
