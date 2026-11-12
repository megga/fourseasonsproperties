// La réécriture d'une réponse pour l'oral.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CONSIGNES_ORAL, pourLaVoix } from "../src/oral.js";

test("la réponse écrite est réécrite pour l'oral par DeepSeek, avec ses consignes", async () => {
  let recu;
  const envoi = async (url, o) => ((recu = JSON.parse(o.body)), Response.json({ choices: [{ message: { content: "« C'est fait, Greg. La villa de Cologny passe à quatre millions deux cent mille francs. »" } }] }));
  const dit = await pourLaVoix({ DEEPSEEK_API_KEY: "k", MODELE: "deepseek-chat" }, "C'est fait : CHF 4’200’000.-", envoi);
  assert.equal(dit, "C'est fait, Greg. La villa de Cologny passe à quatre millions deux cent mille francs.");
  assert.equal(recu.messages[0].content, CONSIGNES_ORAL);
  assert.equal(recu.messages[1].content, "Écrit : « C'est fait : CHF 4’200’000.- »");
});

test("ce que la personne a dit accompagne la réponse, pour qu'Alix y réagisse", async () => {
  let recu;
  const envoi = async (url, o) => ((recu = JSON.parse(o.body)), Response.json({ choices: [{ message: { content: "Douze en ce moment." } }] }));
  await pourLaVoix({ DEEPSEEK_API_KEY: "k" }, "Vous avez 12 annonces.", envoi, "Combien j'ai d'annonces ?");
  assert.equal(recu.messages[1].content, "La personne : « Combien j'ai d'annonces ? »\nÉcrit : « Vous avez 12 annonces. »");
});

test("sans DeepSeek, ou s'il échoue, la réponse écrite est dite telle quelle", async () => {
  assert.equal(await pourLaVoix({}, "Bonjour."), "Bonjour.");
  assert.equal(await pourLaVoix({ DEEPSEEK_API_KEY: "k" }, "Bonjour.", async () => new Response("panne", { status: 500 })), "Bonjour.");
  assert.equal(await pourLaVoix({ DEEPSEEK_API_KEY: "k" }, "Bonjour.", async () => Response.json({ choices: [{ message: { content: "" } }] })), "Bonjour.");
});

test("les consignes de l'oral : nombres en toutes lettres, pas de service client, mêmes faits", () => {
  assert.match(CONSIGNES_ORAL, /quatre millions deux cent mille francs/);
  assert.match(CONSIGNES_ORAL, /n'hésitez pas/);
  assert.match(CONSIGNES_ORAL, /exactement les mêmes faits/);
  assert.match(CONSIGNES_ORAL, /Relis chaque accord/);
  assert.match(CONSIGNES_ORAL, /quatre-vingts/);
});
