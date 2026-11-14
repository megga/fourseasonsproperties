import { test } from "node:test";
import assert from "node:assert/strict";
import { repondreA } from "../src/invites.js";
import { CONSIGNE_REACTION, CONSIGNE_REACTION_INVITE, choisirReaction } from "../src/reaction.js";

const ENV = { META_TOKEN: "t", META_NUMERO_ID: "1", GRAPH: "v26.0" };

async function avecFetch(fn) {
  const appels = [];
  const avant = globalThis.fetch;
  globalThis.fetch = async (u, o) => {
    appels.push({ u: String(u), corps: o?.body && typeof o.body === "string" ? JSON.parse(o.body) : null });
    return Response.json({ messages: [{ id: "x" }] });
  };
  try { await fn(); } finally { globalThis.fetch = avant; }
  return appels;
}

test("un message écrit : la réponse part par écrit", async () => {
  const appels = await avecFetch(() => repondreA(ENV, "+34600000000", { reponse: "Bonjour", ecrit: "Bonjour", attente: [{ id: "a", texte: "Hola" }], auditeur: "" }));
  assert.equal(appels.length, 1);
  assert.equal(appels[0].corps.type, "text");
});

test("un vocal sans voix configurée : l'écrit, comme avant", async () => {
  const appels = await avecFetch(() => repondreA(ENV, "+34600000000", { reponse: "Hola", ecrit: "Hola", attente: [{ id: "a", vocal: "m", transcrit: true, texte: "Hola" }], auditeur: "" }));
  assert.deepEqual(appels.map((a) => a.corps?.type), ["text"]);
});

test("la réaction d'un visiteur ou d'un partenaire suit sa propre consigne, plus sobre", async () => {
  let recu;
  const envoi = async (u, o) => ((recu = JSON.parse(o.body)), Response.json({ candidates: [{ content: { parts: [{ text: '{"reaction":"🙏"}' }] } }] }));
  const emoji = await choisirReaction({ GEMINI_API_KEY: "g" }, { texte: "Merci infiniment pour la visite !", invite: true }, envoi);
  assert.equal(emoji, "🙏");
  assert.equal(recu.systemInstruction.parts[0].text, CONSIGNE_REACTION_INVITE);
  assert.match(recu.contents[0].parts[0].text, /^Message de la personne/);
  await choisirReaction({ GEMINI_API_KEY: "g" }, { texte: "On a vendu Cologny !" }, envoi);
  assert.equal(recu.systemInstruction.parts[0].text, CONSIGNE_REACTION);
});
