// Un vocal dit par Alix à la demande de Julien (entree.js /vocal, conversation.js vocal) : en vocal seulement.
import assert from "node:assert/strict";
import { test } from "node:test";

import { Conversation } from "../src/conversation.js";
import { recevoir } from "../src/entree.js";
import { espace } from "./bouchons/espaces.js";

const GREG = "+41791252627";
const CLE = "v".repeat(40);
function banc() {
  const env = { VOCAL_CLE: CLE, ANNONCES_COMPTES: JSON.stringify({ [GREG]: "gl@fourseasonsgroup.ch" }), GESTION_ALIX_CLE: "k".repeat(40), GESTION_URL: "https://x", ELEVENLABS_API_KEY: "e", ELEVENLABS_VOIX: "v", META_TOKEN: "t", META_NUMERO_ID: "n", MODELE_RAPPEL: "fsp_rappel", MODELE_LANGUE: "fr" };
  env.CONVERSATIONS = espace(Conversation, env);
  const greg = env.CONVERSATIONS.get(GREG);
  const dits = [];
  greg.parler = async (vers, t) => (dits.push([vers, t]), true);
  return { env, greg, dits };
}
const appel = (env, corps, cle = CLE) => recevoir(new Request("https://alix/vocal", { method: "POST", headers: { authorization: `Bearer ${cle}` }, body: JSON.stringify(corps) }), env);

test("sans la bonne clé, vers un numéro inconnu, sans texte : rien", async () => {
  const { env, dits } = banc();
  assert.equal((await appel(env, { numero: GREG, texte: "Bonsoir" }, "x".repeat(40))).status, 401);
  assert.equal((await appel({ ...env, VOCAL_CLE: "" }, { numero: GREG, texte: "Bonsoir" }, "")).status, 401);
  assert.equal((await appel(env, { numero: "+41780000000", texte: "Bonsoir" })).status, 400);
  assert.equal((await appel(env, { numero: GREG, texte: " " })).status, 400);
  assert.equal(dits.length, 0);
});

test("dans les 24 heures : le vocal part, et rejoint la conversation", async () => {
  const { env, greg, dits } = banc();
  await greg.ctx.storage.put("entrant", Date.now() - 3600_000);
  const r = await appel(env, { numero: GREG, texte: "Excusez-moi de vous déranger, bonsoir Grégory." });
  assert.equal(await r.text(), "parti");
  assert.deepEqual(dits, [[GREG, "Excusez-moi de vous déranger, bonsoir Grégory."]]);
  const h = (await greg.ctx.storage.get("session")).historique;
  assert.equal(h.at(-1).content, "[Message vocal envoyé :] Excusez-moi de vous déranger, bonsoir Grégory.");
});

test("hors des 24 heures : le vocal attend, le modèle des rappels l'annonce, aucun texte ne part", async () => {
  const { env, greg, dits } = banc();
  const envois = [];
  const vraiFetch = globalThis.fetch;
  globalThis.fetch = async (url, o) => (envois.push(JSON.parse(o.body)), Response.json({ messages: [{ id: "w" }] }));
  try {
    const r = await appel(env, { numero: GREG, texte: "Bonsoir Grégory." });
    assert.equal(await r.text(), "attente");
    assert.equal(dits.length, 0);
    assert.deepEqual(await greg.ctx.storage.get("vocauxDus"), ["Bonsoir Grégory."]);
    assert.equal(envois.length, 1);
    assert.equal(envois[0].type, "template");
    assert.equal(envois[0].template.name, "fsp_rappel");
    assert.ok(!envois.some((e) => e.type === "text"));
  } finally {
    globalThis.fetch = vraiFetch;
  }
});

test("avec le modèle fsp_vocal : son bouton, puis le vocal part et rien d'autre", async () => {
  const { env, greg, dits } = banc();
  env.MODELE_VOCAL = "fsp_vocal";
  const envois = [];
  const vraiFetch = globalThis.fetch;
  globalThis.fetch = async (url, o) => (envois.push(JSON.parse(o.body)), Response.json({ messages: [{ id: "w" }] }));
  try {
    assert.equal(await (await appel(env, { numero: GREG, texte: "Bonsoir Grégory." })).text(), "attente");
    assert.equal(envois.length, 1);
    assert.equal(envois[0].template.name, "fsp_vocal");
    assert.deepEqual(envois[0].template.components[0].parameters, [{ type: "text", text: "Alix" }]);
    assert.equal(envois[0].template.components[1].parameters[0].payload, "vocal");
  } finally {
    globalThis.fetch = vraiFetch;
  }
});

test("fsp_vocal refusé : le modèle des rappels prend le relais", async () => {
  const { env } = banc();
  env.MODELE_VOCAL = "fsp_vocal";
  const envois = [];
  const vraiFetch = globalThis.fetch;
  globalThis.fetch = async (url, o) => {
    const corps = JSON.parse(o.body);
    envois.push(corps.template.name);
    return corps.template.name === "fsp_vocal" ? Response.json({ error: { message: "pas approuvé" } }, { status: 404 }) : Response.json({ messages: [{ id: "w" }] });
  };
  try {
    assert.equal(await (await appel(env, { numero: GREG, texte: "Bonsoir." })).text(), "attente");
    assert.deepEqual(envois, ["fsp_vocal", "fsp_rappel"]);
  } finally {
    globalThis.fetch = vraiFetch;
  }
});
