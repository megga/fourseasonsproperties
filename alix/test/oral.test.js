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
  assert.equal(recu.messages[1].content, "C'est fait : CHF 4’200’000.-");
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
});
