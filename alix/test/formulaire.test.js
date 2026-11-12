// Le formulaire « Nouvelle annonce » (src/formulaire.js) : le Flow, sa lecture
// au retour, ce qu'Alix en lit, et son envoi.
import { test } from "node:test";
import assert from "node:assert/strict";

import { ECRAN, flowAnnonce, lireReponseFormulaire, outilFormulaire, texteFormulaire } from "../src/formulaire.js";
import { lireEntrants } from "../src/meta.js";
import { composerMessage } from "../src/message.js";

const CHOIX = {
  communes: [{ slug: "cologny", nom: "Cologny" }, { slug: "chene-bougeries", nom: "Chêne-Bougeries" }],
  categories: ["Villa", "Maison individuelle", "Appartement"],
};

test("le Flow : version 7.3, un écran, des libellés de 20 caractères au plus, tous les champs rendus à l'envoi", () => {
  const f = flowAnnonce(CHOIX);
  assert.equal(f.version, "7.3");
  const [ecran] = f.screens;
  assert.equal(ecran.id, ECRAN);
  assert.equal(ecran.terminal, true);
  const champs = ecran.layout.children;
  assert.ok(champs.every((c) => !c.label || c.label.length <= 20), champs.map((c) => c.label).join(", "));
  assert.deepEqual(champs[0]["data-source"].map((o) => o.id), ["cologny", "chene_bougeries", "autre"]);
  assert.deepEqual(champs.find((c) => c.name === "categorie")["data-source"].map((o) => o.id), ["villa", "maison_individuelle", "appartement"]);
  assert.equal(champs[1].name, "autre_commune", "une commune hors de la liste s'écrit juste sous la liste");
  assert.deepEqual(champs.filter((c) => c.required).map((c) => c.name), ["commune", "categorie", "transaction", "adresse"]);
  const envoi = champs.at(-1);
  assert.equal(envoi.type, "Footer");
  assert.equal(envoi["on-click-action"].name, "complete");
  const noms = champs.filter((c) => c.name).map((c) => c.name);
  assert.deepEqual(Object.keys(envoi["on-click-action"].payload).sort(), noms.sort());
  assert.equal(envoi["on-click-action"].payload.commune, "${form.commune}");
});

test("la réponse : les identifiants redeviennent ceux du site, le jeton et les champs vides tombent", () => {
  const f = lireReponseFormulaire(JSON.stringify({ flow_token: "annonce:1", commune: "chene_bougeries", categorie: "maison_individuelle", transaction: "vente", prix: "4500000", devise: "CHF", adresse: "1224 Chêne-Bougeries", chambres: "5", terrain: "${form.terrain}", notes: "Vue sur le Salève" }));
  assert.deepEqual(f, { commune: "chene-bougeries", categorie: "Maison individuelle", transaction: "vente", prix: "4500000", devise: "CHF", adresse: "1224 Chêne-Bougeries", chambres: "5", notes: "Vue sur le Salève" });
  assert.equal(lireReponseFormulaire(JSON.stringify({ commune: "autre", autre_commune: "Collonge-Bellerive", categorie: "villa" })).commune, "Collonge-Bellerive", "« Autre » et la commune écrite à côté");
  assert.equal(lireReponseFormulaire(JSON.stringify({ commune: "cologny", autre_commune: "x", categorie: "villa" })).commune, "cologny", "la liste l'emporte si une commune y est choisie");
  assert.equal(lireReponseFormulaire("pas du JSON"), null);
  assert.equal(lireReponseFormulaire(JSON.stringify({ flow_token: "x" })), null);
});

test("ce qu'Alix lit : les faits, ses mots, et la consigne de préparer le brouillon", () => {
  const t = texteFormulaire({ commune: "cologny", categorie: "Villa", transaction: "location", prix: "25000", devise: "CHF", adresse: "1223 Cologny", surface: "420", chambres: "5", notes: "Rénovée en 2024" });
  assert.match(t, /^\[Formulaire « Nouvelle annonce » rempli :\] commune : cologny ; type : Villa ; à louer ; prix : 25000 CHF par mois ; adresse affichée : 1223 Cologny ; surface habitable : 420 m² ; chambres : 5\./);
  assert.match(t, /Ce qu'elle dit du bien : « Rénovée en 2024 »/);
  assert.match(t, /preparer_annonce/);
  assert.match(texteFormulaire({ commune: "autre", categorie: "Villa", transaction: "vente", adresse: "x" }), /commune : à préciser .* prix : sur demande/);
});

test("le webhook d'un formulaire rempli arrive jusqu'au message qu'Alix lit", () => {
  const evenement = { object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "N1" }, messages: [{
    from: "41791252627", id: "wamid.f", timestamp: "1", type: "interactive",
    interactive: { type: "nfm_reply", nfm_reply: { name: "flow", body: "Sent", response_json: JSON.stringify({ flow_token: "annonce:1", commune: "cologny", categorie: "villa", transaction: "vente", adresse: "1223 Cologny" }) } },
  }] } }] }] };
  const [m] = lireEntrants(evenement, "N1");
  assert.ok(m.formulaire);
  const texte = composerMessage([{ id: m.id, texte: m.texte, formulaire: m.formulaire }], []);
  assert.match(texte, /commune : cologny ; type : Villa ; à vendre/);
});

test("l'outil : sans Flow publié, Alix demande par écrit ; sinon le bouton du formulaire part", async () => {
  const envoyes = [];
  globalThis.fetch = async (url, o = {}) => (envoyes.push(JSON.parse(o.body)), Response.json({}));
  const etat = { numero: "+41791252627" };
  const env = { META_TOKEN: "j", META_NUMERO_ID: "N1", GRAPH: "v26.0" };
  assert.match(await outilFormulaire(env, "formulaire_annonce", {}, etat), /pas encore publié/);
  assert.equal(envoyes.length, 0);
  assert.match(await outilFormulaire({ ...env, FLOW_ANNONCE: "123456" }, "formulaire_annonce", { introduction: "Remplissez ceci" }, etat), /Formulaire envoyé/);
  const { interactive } = envoyes[0];
  assert.equal(interactive.type, "flow");
  assert.equal(interactive.body.text, "Remplissez ceci");
  assert.deepEqual({ ...interactive.action.parameters, flow_token: "?" }, { flow_message_version: "3", flow_id: "123456", flow_cta: "Remplir", flow_token: "?", flow_action: "navigate", flow_action_payload: { screen: ECRAN } });
  assert.equal(await outilFormulaire(env, "voir_annonce", {}, etat), null);
});
