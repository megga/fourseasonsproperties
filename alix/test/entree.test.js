import { test } from "node:test";
import assert from "node:assert/strict";
import { recevoir } from "../src/entree.js";
import { composerMessage, dateLongue } from "../src/message.js";
import { signatureValide } from "../src/meta.js";

const SECRET = "secret-de-test";
const ENV = (extra = {}) => ({
  META_NUMERO_ID: "N1", META_APP_SECRET: SECRET, GESTION_ALIX_CLE: "k".repeat(40), GESTION_URL: "https://fourseasonsproperties.ch",
  ANNONCES_COMPTES: JSON.stringify({ "+41791252627": "gl@fourseasonsgroup.ch" }),
  CONVERSATIONS: conversations(), ...extra,
});
function conversations() {
  const deposes = [];
  return { deposes, idFromName: (n) => n, get: (id) => ({ deposer: async (m) => deposes.push([id, m]) }) };
}
async function signer(corps, secret = SECRET) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return "sha256=" + [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(corps)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const webhook = (messages) => JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "N1" }, messages } }] }] });
const maintenant = () => String(Math.floor(Date.now() / 1000));
async function envoyer(corps, env, signature) {
  return recevoir(new Request("https://fourseasons-alix/meta", { method: "POST", headers: { "x-hub-signature-256": signature ?? (await signer(corps)) }, body: corps }), env);
}

test("la signature de Meta est revérifiée ici", async () => {
  const corps = webhook([{ from: "41791252627", id: "a", type: "text", text: { body: "Bonjour" }, timestamp: maintenant() }]);
  assert.equal((await envoyer(corps, ENV(), await signer(corps, "autre"))).status, 401);
  assert.equal((await envoyer(corps, ENV(), "sha256=00")).status, 401);
  assert.equal(await signatureValide(corps, await signer(corps), SECRET), true);
});

test("seuls les courtiers de Four Seasons sont gardés ; les autres restent au support MEGGA", async () => {
  const env = ENV();
  const corps = webhook([
    { from: "41791252627", id: "a", type: "text", text: { body: "Bonjour Alix" }, timestamp: maintenant() },
    { from: "41790000000", id: "b", type: "text", text: { body: "Un client" }, timestamp: maintenant() },
  ]);
  const r = await envoyer(corps, env);
  assert.equal(r.status, 200);
  assert.deepEqual(env.CONVERSATIONS.deposes.map(([id, m]) => [id, m.texte]), [["+41791252627", "Bonjour Alix"]]);
});

test("en pause, rien n'est traité ; un message ancien n'appelle pas de réponse", async () => {
  const corps = webhook([{ from: "41791252627", id: "a", type: "text", text: { body: "x" }, timestamp: maintenant() }]);
  const enPause = ENV({ PAUSE: "oui" });
  await envoyer(corps, enPause);
  assert.equal(enPause.CONVERSATIONS.deposes.length, 0);
  const env = ENV();
  await envoyer(webhook([{ from: "41791252627", id: "a", type: "text", text: { body: "x" }, timestamp: "1000" }]), env);
  assert.equal(env.CONVERSATIONS.deposes.length, 0);
});

test("sans configuration, aucune requête n'est acceptée", async () => {
  const corps = webhook([]);
  assert.equal((await envoyer(corps, ENV({ META_APP_SECRET: "" }))).status, 503);
  assert.equal((await recevoir(new Request("https://fourseasons-alix/autre"), ENV())).status, 404);
});

test("un tour de messages : texte, photos et PDF numérotés, vocal transcrit", () => {
  const medias = [{ n: 1 }];
  const texte = composerMessage([
    { texte: "Voici les photos de la villa" },
    { media: { id: "m1", genre: "image", type: "image/jpeg" } },
    { media: { id: "m2", genre: "document", type: "application/pdf", nom: "plans.pdf" } },
    { texte: "mets-les sur l'annonce de Cologny", transcrit: true, vocal: "v1" },
    { vocal: "v2" },
    { joint: "une vidéo" },
  ], medias);
  assert.equal(texte, [
    "Voici les photos de la villa",
    "[Photo reçue : média 2]",
    "[PDF reçu : média 3, « plans.pdf »]",
    "[Message vocal, transcrit automatiquement :] mets-les sur l'annonce de Cologny",
    "[Un message vocal, qui n'a pas pu être transcrit.]",
    "[La personne a envoyé une vidéo, que tu ne peux pas ouvrir.]",
  ].join("\n"));
  assert.equal(medias.length, 3);
});

test("la date se lit en français, à Genève", () => {
  assert.equal(dateLongue(new Date("2026-11-12T08:05:00Z")), "jeudi 12 novembre 2026, 9 h 05");
});
