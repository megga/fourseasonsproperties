// Le rapprochement d'un bien qui arrive avec les clients en mémoire (src/rapprochement.js).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Agent } from "agents";

import { Memoire } from "../src/memoire.js";
import { contexteInitiatives, decrire, message, rapprocher, trier } from "../src/rapprochement.js";

const OLIE = {
  titre: "Villa Olie", localite: "Marbella", categorie: "Villa", transaction: "vente", prix: "EUR 2’195’000.-", reference: "EYDC-52Q9", slug: "marbella-villa-olie",
  details: [["Chambres", "5"], ["Surface habitable", "392 m²"], ["Surface du terrain", "1’046 m²"], ["Quartier", "Los Olivos del Paraiso, Estepona East"]],
};
const ENV = { ANTHROPIC_API_KEY: "k", MODELE_CONVERSATION: "claude-sonnet-5-5" };

function agent() {
  const a = new Agent({}, ENV);
  const m = new Map();
  a.ctx = { storage: { get: async (k) => m.get(k), put: async (k, v) => void m.set(k, v), delete: async (k) => m.delete(k) } };
  a.env = ENV;
  return { a, m, memoire: new Memoire(a.sql.bind(a), {}) };
}
const gestion = (annonces = [OLIE]) => async (env, compte, methode, chemin) => {
  if (chemin === "/resume") return { annonces: annonces.map((x) => ({ slug: x.slug, reference: x.reference, offMarket: Boolean(x.prive) })) };
  const slug = decodeURIComponent(chemin.split("/").pop());
  return { annonce: annonces.find((x) => x.slug === slug) ?? null };
};
const claude = (reponse, vu = {}) => async (url, o) => {
  vu.corps = JSON.parse(o.body);
  return Response.json({ content: [{ type: "text", text: reponse }] });
};

test("le bien en une phrase", () => {
  assert.equal(decrire(OLIE), "Villa Olie : Villa à vendre à Marbella, quartier Los Olivos del Paraiso, Estepona East, 5 chambres, 392 m² habitables, terrain 1’046 m², prix EUR 2’195’000.-.");
});

test("le tri ne garde que les souvenirs proposés, avec leur raison", async () => {
  const candidats = [{ id: 1, texte: "M. Keller cherche un attique à Genève, 4 M CHF." }, { id: 2, texte: "Les Martin veulent une villa à Marbella, 5 chambres, 2,5 M EUR." }];
  const vu = {};
  const r = await trier(ENV, decrire(OLIE), candidats, claude('[{"id": 2, "pourquoi": "Les Martin : villa à Marbella, 5 chambres, budget 2,5 M EUR"}, {"id": 9, "pourquoi": "inventé"}]', vu));
  assert.deepEqual(r.map((x) => x.souvenir.id), [2]);
  assert.match(vu.corps.messages[0].content, /Le bien : Villa Olie[\s\S]*1\. M\. Keller[\s\S]*2\. Les Martin/);
  assert.equal(vu.corps.output_config.effort, "low");
  assert.deepEqual(await trier({}, "bien", candidats), [], "sans modèle, personne");
});

test("un client qui colle : Greg est prévenu, une seule fois, et Alix s'en souvient", async () => {
  const { a, m, memoire } = agent();
  await memoire.retenir("M. Keller cherche un attique à Genève, 4 millions de francs.", "client");
  await memoire.retenir("Les Martin veulent une villa à Marbella, 5 chambres, budget 2,5 millions d'euros.", "client");
  await memoire.retenir("Greg préfère les messages courts.", "préférence");
  const envoyes = [];
  const vu = {};
  const outils = { memoire, gestion: gestion(), compte: "gl", envoyer: async (t) => envoyes.push(t), envoi: claude('[{"id": 2, "pourquoi": "Les Martin : villa à Marbella, 5 chambres, budget 2,5 M EUR"}]', vu) };
  const texte = await rapprocher(a, "EYDC-52Q9", outils);
  assert.equal(texte, "Nouveau bien en ligne : Villa Olie, Marbella, EUR 2’195’000.- (réf. EYDC-52Q9).\nIl pourrait intéresser ce client :\n- Les Martin : villa à Marbella, 5 chambres, budget 2,5 M EUR\nJe lui prépare un message ?");
  assert.deepEqual(envoyes, [texte]);
  assert.doesNotMatch(vu.corps.messages[0].content, /préfère les messages courts/, "seuls les clients sont jugés");
  assert.match(contexteInitiatives(m.get("initiatives"), Date.now()), /Ce que tu as signalé[\s\S]*Nouveau bien en ligne : Villa Olie/);
  assert.equal(await rapprocher(a, "EYDC-52Q9", outils), null, "pas deux fois le même bien");
  assert.equal(envoyes.length, 1);
});

test("personne ne colle, un bien confidentiel, un bien d'un autre compte : rien ne part", async () => {
  const { a, memoire } = agent();
  await memoire.retenir("M. Keller cherche un attique à Genève, 4 millions de francs.", "client");
  const envoyes = [];
  const base = { memoire, compte: "gl", envoyer: async (t) => envoyes.push(t) };
  assert.equal(await rapprocher(a, "EYDC-52Q9", { ...base, gestion: gestion(), envoi: claude("[]") }), null);
  const prive = { ...OLIE, reference: "PRIV-0001", slug: "prive", prive: true };
  assert.equal(await rapprocher(a, "PRIV-0001", { ...base, gestion: gestion([prive]), envoi: claude('[{"id": 1}]') }), null);
  assert.equal(await rapprocher(a, "AUTR-0001", { ...base, gestion: gestion(), envoi: claude('[{"id": 1}]') }), null);
  assert.equal(envoyes.length, 0);
});

test("ce qui est signalé quitte le contexte après trois jours", () => {
  const maintenant = Date.now();
  assert.equal(contexteInitiatives([{ texte: "Vieux.", date: maintenant - 4 * 24 * 3600_000 }], maintenant), "");
  assert.equal(contexteInitiatives(undefined, maintenant), "");
});

test("plusieurs clients : le pluriel", () => {
  const t = message(OLIE, [{ souvenir: { texte: "a" }, pourquoi: "Les Martin" }, { souvenir: { texte: "b" }, pourquoi: "M. Roux" }]);
  assert.match(t, /Il pourrait intéresser ces clients :\n- Les Martin\n- M\. Roux\nJe leur prépare un message \?$/);
});
