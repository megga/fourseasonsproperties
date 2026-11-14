import { test } from "node:test";
import assert from "node:assert/strict";
import { CHARGE_ENVOI, ENVOIS_PAR_JOUR, numeroPropre, preparerEnvoi, sujetOuverture } from "../src/envoi-contact.js";

test("un numéro propre, ou rien", () => {
  assert.equal(numeroPropre("+41 79 786 13 26"), "+41797861326");
  assert.equal(numeroPropre("0797861326"), "+0797861326");
  assert.equal(numeroPropre("12"), null);
  assert.equal(numeroPropre("n'importe quoi"), null);
});

test("le sujet de l'ouverture : une annonce ou un message, dans la langue de la personne", () => {
  assert.equal(sujetOuverture({ slug: "x" }, "fr"), "une annonce");
  assert.equal(sujetOuverture({}, "fr"), "un message");
  assert.equal(sujetOuverture({ slug: "x" }, "en"), "a listing");
  assert.equal(sujetOuverture({}, "en"), "a message");
});

test("préparer un message libre : le texte exact est gardé pour la confirmation, rien ne part", async () => {
  const etat = { compte: "gl@x.ch", tour: 3 };
  const r = await preparerEnvoi({ ANNONCES_COMPTES: "{}" }, { numero: "+41 79 786 13 26", nom: "Stella Stella", langue: "fr", texte: "Bonjour Stella, Greg vous rappelle demain à 10 h." }, etat);
  assert.match(r, /À confirmer \(envoi à Stella Stella, \+41797861326\)/);
  assert.match(r, /Bonjour Stella, Greg vous rappelle demain à 10 h\./);
  assert.match(r, /confirmer_action \(slug « contact »\)/);
  assert.equal(etat.aConfirmer.envoi.texte, "Bonjour Stella, Greg vous rappelle demain à 10 h.");
  assert.equal(etat.aConfirmer.tour, 3);
  assert.equal(etat.aConfirmer.slug, "contact");
});

test("pas d'envoi à Greg, à un numéro illisible, sans texte, ni au-delà de la limite du jour", async () => {
  const env = { ANNONCES_COMPTES: JSON.stringify({ "+41791252627": "gl@x.ch" }) };
  await assert.rejects(preparerEnvoi(env, { numero: "+41 79 125 26 27", langue: "fr", texte: "x" }, { compte: "c", tour: 1 }), /numéro de Greg ou de Julien/);
  await assert.rejects(preparerEnvoi(env, { numero: "abc", langue: "fr", texte: "x" }, { compte: "c", tour: 1 }), /numéro illisible/);
  await assert.rejects(preparerEnvoi(env, { numero: "+41 79 786 13 26", langue: "fr" }, { compte: "c", tour: 1 }), /annonce \(slug\) ou un texte/);
  const jour = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Zurich" }).format(new Date());
  await assert.rejects(preparerEnvoi(env, { numero: "+41 79 786 13 26", langue: "fr", texte: "x" }, { compte: "c", tour: 1, envoisJour: { jour, n: ENVOIS_PAR_JOUR } }), /assez d'envois/);
});

test("le bouton du modèle d'ouverture porte une charge « envoi: »", () => {
  assert.equal(CHARGE_ENVOI, "envoi:");
});
