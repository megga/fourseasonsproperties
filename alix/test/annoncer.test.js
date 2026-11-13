// Un message texte qui attend hors des 24 heures (src/annoncer.js) : « Lire le message », sinon le modèle des rappels.
import assert from "node:assert/strict";
import { test } from "node:test";

import { annoncerMessage } from "../src/annoncer.js";

const ENV = { META_TOKEN: "t", META_NUMERO_ID: "n", MODELE_RAPPEL: "fsp_rappel", MODELE_LANGUE: "fr" };
async function avec(reponse, f) {
  const envois = [];
  const vrai = globalThis.fetch;
  globalThis.fetch = async (url, o) => {
    const corps = JSON.parse(o.body);
    envois.push(corps);
    return reponse(corps);
  };
  try {
    return [await f(), envois];
  } finally {
    globalThis.fetch = vrai;
  }
}
const ok = () => Response.json({ messages: [{ id: "w" }] });

test("le modèle « Lire le message », avec Alix et le bouton", async () => {
  const [r, envois] = await avec(ok, () => annoncerMessage({ ...ENV, MODELE_MESSAGE: "fsp_message" }, "+41791252627", "un bien, répondez"));
  assert.equal(r, "message");
  assert.equal(envois.length, 1);
  assert.equal(envois[0].template.name, "fsp_message");
  assert.deepEqual(envois[0].template.components[0].parameters, [{ type: "text", text: "Alix" }]);
  assert.equal(envois[0].template.components[1].parameters[0].payload, "message");
});

test("refusé ou absent : le modèle des rappels, avec la phrase de l'appelant ; sans phrase, rien", async () => {
  const refus = (c) => (c.template.name === "fsp_message" ? Response.json({ error: { message: "non" } }, { status: 404 }) : ok());
  const [r, envois] = await avec(refus, () => annoncerMessage({ ...ENV, MODELE_MESSAGE: "fsp_message" }, "+41791252627", "un bien, répondez"));
  assert.equal(r, "rappel");
  assert.deepEqual(envois.map((e) => e.template.name), ["fsp_message", "fsp_rappel"]);
  assert.deepEqual(envois[1].template.components[0].parameters, [{ type: "text", text: "un bien, répondez" }]);
  const [r2, envois2] = await avec(ok, () => annoncerMessage(ENV, "+41791252627", null));
  assert.equal(r2, null);
  assert.equal(envois2.length, 0);
});
