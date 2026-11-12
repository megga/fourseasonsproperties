// Les réactions d'Alix (src/reaction.js) : le coup d'œil quand un tour
// traîne, et de temps en temps une réaction d'humeur jugée par Gemini.
import { test } from "node:test";
import assert from "node:assert/strict";

import { COUP_D_OEIL, CONSIGNE_REACTION, choisirReaction, lireReaction, reactionsDuTour } from "../src/reaction.js";
import { Conversation } from "../src/conversation.js";

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const ENV_META = { META_TOKEN: "jeton", META_NUMERO_ID: "N1", GRAPH: "v26.0" };

/** Un faux réseau : Meta garde les réactions et les messages ; Gemini rend `gemini` ; DeepSeek, `reponse` après `lenteur` ms. */
function reseau({ gemini = "", reponse = "C'est noté.", lenteur = 0 } = {}) {
  const meta = [];
  const geminiRecu = [];
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    if (u.startsWith("https://graph.facebook.com/")) {
      const corps = JSON.parse(o.body);
      if (!corps.status) meta.push(corps);
      return Response.json({});
    }
    if (u.startsWith("https://generativelanguage.googleapis.com/")) {
      geminiRecu.push(JSON.parse(o.body));
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ reaction: gemini }) }] } }] });
    }
    if (u.includes("deepseek")) {
      await attendre(lenteur);
      return Response.json({ choices: [{ message: { content: reponse } }] });
    }
    return Response.json({}, { status: 404 });
  };
  return { meta, geminiRecu, reactions: () => meta.filter((m) => m.type === "reaction").map((m) => [m.reaction.message_id, m.reaction.emoji]) };
}

test("lireReaction : seulement un émoji permis, avec ou sans sélecteur de variante", () => {
  assert.equal(lireReaction('{"reaction": "🎉"}'), "🎉");
  assert.equal(lireReaction('```json\n{"reaction": "❤"}\n```'), "❤️");
  assert.equal(lireReaction('{"reaction": ""}'), "");
  assert.equal(lireReaction('{"reaction": "🤡"}'), "", "hors de la liste");
  assert.equal(lireReaction("pas du JSON"), "");
});

test("choisirReaction : le message et l'humeur partent à Gemini ; sans clé ou sans texte, rien", async () => {
  const { geminiRecu } = reseau({ gemini: "💪" });
  assert.equal(await choisirReaction({ GEMINI_API_KEY: "g" }, { texte: "Journée épuisante, trois visites ratées.", humeur: { humeur: "fatigué", intensite: 2 } }), "💪");
  const envoye = geminiRecu[0];
  assert.equal(envoye.systemInstruction.parts[0].text, CONSIGNE_REACTION);
  assert.match(envoye.contents[0].parts[0].text, /Journée épuisante/);
  assert.match(envoye.contents[0].parts[0].text, /Humeur entendue dans sa voix : fatigué \(nettement\)/);
  assert.equal(await choisirReaction({}, { texte: "Vendu !" }), "");
  assert.equal(await choisirReaction({ GEMINI_API_KEY: "g" }, { texte: "  " }), "");
  assert.match(CONSIGNE_REACTION, /Dans le doute, aucune réaction/);
});

test("le coup d'œil : posé si le tour traîne, retiré à la fin ; une réaction d'humeur le remplace", async () => {
  let r = reseau();
  let t = reactionsDuTour(ENV_META, "+41791252627", "wamid.1", { delai: 10 });
  t.armer();
  await attendre(30);
  assert.equal(await t.finir(), false);
  assert.deepEqual(r.reactions(), [["wamid.1", COUP_D_OEIL], ["wamid.1", ""]]);

  r = reseau();
  t = reactionsDuTour(ENV_META, "+41791252627", "wamid.2", { delai: 10 });
  t.armer();
  await attendre(30);
  await t.humeur("🎉");
  assert.equal(await t.finir(), true);
  assert.deepEqual(r.reactions(), [["wamid.2", COUP_D_OEIL], ["wamid.2", "🎉"]], "l'humeur remplace le coup d'œil, qui n'est pas retiré ensuite");

  r = reseau();
  t = reactionsDuTour(ENV_META, "+41791252627", "wamid.3", { delai: 50 });
  t.armer();
  await t.finir();
  await attendre(70);
  assert.deepEqual(r.reactions(), [], "un tour rapide : aucun coup d'œil");
});

// Une conversation de Greg, réactions en service.
const ENV = {
  ANNONCES_COMPTES: JSON.stringify({ "+41791252627": "gl@fourseasonsgroup.ch" }),
  GESTION_ALIX_CLE: "k".repeat(40), GESTION_URL: "https://fourseasonsproperties.ch", ...ENV_META,
  DEEPSEEK_API_KEY: "d", GEMINI_API_KEY: "g", REACTIONS: "oui", REACTION_DELAI: "20",
};
function conversation(env) {
  const m = new Map();
  return new Conversation({ storage: { get: async (k) => m.get(k), put: async (k, v) => m.set(k, structuredClone(v)) } }, env);
}
async function ecrit(c, id, texte) {
  await c.deposer({ id, de: "+41791252627", envoye: Date.now(), texte });
  await c.lancer();
}

test("une bonne nouvelle : 🎉 sur son message ; pas deux réactions d'humeur de suite", async () => {
  const r = reseau({ gemini: "🎉" });
  const c = conversation(ENV);
  await ecrit(c, "wamid.a", "On a signé la vente de Cologny !");
  assert.deepEqual(r.reactions(), [["wamid.a", "🎉"]]);
  assert.equal(r.geminiRecu.length, 1);
  await ecrit(c, "wamid.b", "Et Vandœuvres aussi !");
  assert.equal(r.geminiRecu.length, 1, "Gemini n'est pas consulté juste après une réaction");
  assert.deepEqual(r.reactions(), [["wamid.a", "🎉"]]);
});

test("un tour lent : 👀 puis retiré ; une demande ordinaire, aucune réaction d'humeur ; sans REACTIONS, rien", async () => {
  let r = reseau({ gemini: "", lenteur: 60 });
  await ecrit(conversation(ENV), "wamid.c", "Fais-moi la fiche de la villa de Cologny.");
  assert.deepEqual(r.reactions(), [["wamid.c", COUP_D_OEIL], ["wamid.c", ""]]);
  r = reseau({ gemini: "🎉", lenteur: 60 });
  await ecrit(conversation({ ...ENV, REACTIONS: "" }), "wamid.d", "On a signé !");
  assert.deepEqual(r.reactions(), []);
  assert.equal(r.geminiRecu.length, 0);
});
