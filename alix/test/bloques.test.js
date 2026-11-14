// Les numéros bloqués (Julien, 14.11.2026) : Greg bloque un numéro, Alix ne lit plus
// ni ne répond, un partenaire bloqué est retiré, Greg et Julien ne se bloquent pas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

import { espace } from "./bouchons/espaces.js";
import { Conversation } from "../src/conversation.js";
import { ConversationPartenaire } from "../src/partenaires/conversation.js";
import { Partenaires } from "../src/partenaires/registre.js";
import { outilBloques } from "../src/bloques.js";
import { recevoir } from "../src/entree.js";

const GREG = "+41791252627";
const JULIEN = "+41766080408";
const MARC = "+41795550101";
const POTE = "+33612345678";

function banc({ meta = 200 } = {}) {
  const env = {
    ANNONCES_COMPTES: JSON.stringify({ [GREG]: "gl@fourseasonsgroup.ch", [JULIEN]: "gl@fourseasonsgroup.ch" }),
    GESTION_ALIX_CLE: "k".repeat(40), GESTION_URL: "https://fourseasonsproperties.ch", META_TOKEN: "j", META_NUMERO_ID: "N1",
    META_APP_SECRET: "secret", GRAPH: "v26.0", NUMERO_DEDIE: "oui", MODELE: "deepseek-flash", DEEPSEEK_API_KEY: "d",
  };
  env.CONVERSATIONS = espace(Conversation, env);
  env.CONVERSATIONS_PARTENAIRES = espace(ConversationPartenaire, env);
  env.PARTENAIRES = espace(Partenaires, env);
  const b = { env, appels: [], envoyes: [] };
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    if (u.endsWith("/block_users")) {
      b.appels.push([o.method, JSON.parse(o.body)]);
      return meta === 200 ? Response.json({}) : new Response("user has not messaged recently", { status: meta });
    }
    if (u.startsWith("https://graph.facebook.com/")) {
      b.envoyes.push(JSON.parse(o.body));
      return Response.json({});
    }
    return Response.json({}, { status: 404 });
  };
  b.registre = env.PARTENAIRES.get("registre");
  return b;
}

let n = 0;
async function webhook(env, de, texte = "Bonjour") {
  const m = { from: de.replace("+", ""), id: `b${++n}`, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: texte } };
  const corps = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "N1" }, messages: [m] } }] }] });
  const signature = "sha256=" + createHmac("sha256", "secret").update(corps).digest("hex");
  return recevoir(new Request("https://fourseasons-alix/meta", { method: "POST", body: corps, headers: { "x-hub-signature-256": signature } }), env);
}

test("bloquer un numéro : dans la liste et chez Meta ; débloquer le rend", async () => {
  const b = banc();
  const dit = await outilBloques(b.env, "bloquer_numero", { qui: "+33 6 12 34 56 78", nom: "Un pote" }, { numero: GREG });
  assert.match(dit, /^Bloqué : Un pote, \+33612345678\./);
  assert.match(dit, /aussi bloqué chez Meta/);
  assert.deepEqual(b.appels[0], ["POST", { messaging_product: "whatsapp", block_users: [{ user: "33612345678" }] }]);
  assert.equal(await b.registre.estBloque(POTE), true);
  assert.match(await outilBloques(b.env, "bloquer_numero", { qui: POTE }, { numero: GREG }), /^Déjà bloqué/);
  assert.match(await outilBloques(b.env, "lister_bloques", {}, { numero: GREG }), /1 numéro\(s\) bloqué\(s\) : Un pote, \+33612345678/);
  assert.match(await outilBloques(b.env, "debloquer_numero", { qui: "Un pote" }, { numero: GREG }), /débloqué/);
  assert.equal(b.appels.at(-1)[0], "DELETE");
  assert.equal(await b.registre.estBloque(POTE), false);
  assert.match(await outilBloques(b.env, "debloquer_numero", { qui: POTE }, { numero: GREG }), /n'était pas bloqué/);
  assert.equal(await outilBloques(b.env, "lister_bloques", {}, { numero: GREG }), "Aucun numéro n'est bloqué.");
});

test("si Meta refuse, la liste d'Alix suffit, et Alix le dit", async () => {
  const b = banc({ meta: 400 });
  const dit = await outilBloques(b.env, "bloquer_numero", { qui: POTE }, { numero: GREG });
  assert.match(dit, /Chez Meta, le blocage n'a pas pu se faire/);
  assert.equal(await b.registre.estBloque(POTE), true);
});

test("un partenaire se bloque par son nom : il est retiré du registre", async () => {
  const b = banc();
  await b.registre.ajouter({ numero: MARC, nom: "Marc Dupont", agence: "Riviera", par: GREG });
  const dit = await outilBloques(b.env, "bloquer_numero", { qui: "Marc" }, { numero: GREG });
  assert.match(dit, /Bloqué : Marc Dupont, \+41795550101\. Il était partenaire : il est retiré/);
  assert.equal(await b.registre.partenaire(MARC), null);
  assert.equal(await b.registre.estBloque(MARC), true);
});

test("Greg et Julien ne se bloquent pas ; un nom inconnu, ou sans numéro, ne bloque rien", async () => {
  const b = banc();
  await assert.rejects(outilBloques(b.env, "bloquer_numero", { qui: GREG }, { numero: GREG }), /ne se bloque pas/);
  await assert.rejects(outilBloques(b.env, "bloquer_numero", { qui: JULIEN }, { numero: GREG }), /ne se bloque pas/);
  assert.match(await outilBloques(b.env, "bloquer_numero", { qui: "Un inconnu" }, { numero: GREG }), /demande le numéro en entier/);
  assert.match(await outilBloques(b.env, "bloquer_numero", { qui: "  " }, { numero: GREG }), /numéro en entier/);
  assert.equal(b.appels.length, 0);
  assert.deepEqual(await b.registre.listerBloques(), []);
});

test("un numéro bloqué n'est ni lu ni répondu ; débloqué, il l'est de nouveau", async () => {
  const b = banc();
  await b.registre.bloquer({ numero: POTE, nom: "Un pote", par: GREG });
  const r = await webhook(b.env, POTE);
  assert.equal(await r.text(), "reçu 0");
  assert.equal(b.envoyes.length, 0);
  await b.registre.debloquer(POTE);
  assert.equal(await (await webhook(b.env, POTE)).text(), "reçu 0");
  assert.equal(b.envoyes.length, 1);
});

test("un partenaire bloqué n'est plus servi, et Greg garde ses droits", async () => {
  const b = banc();
  await b.registre.ajouter({ numero: MARC, nom: "Marc Dupont", par: GREG });
  await outilBloques(b.env, "bloquer_numero", { qui: MARC }, { numero: GREG });
  assert.equal(await (await webhook(b.env, MARC)).text(), "reçu 0");
  assert.equal(await (await webhook(b.env, GREG)).text(), "reçu 1");
});
