// La recherche par critères, sur le résumé de la gestion.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chercherBiens, filtrer } from "../src/recherche.js";

const A = [
  { slug: "cologny-villa", titre: "Villa vue lac", localite: "Cologny", adresse: "1223 Cologny", categorie: "Villa", transaction: "vente", prix: "CHF 8’500’000.-", montant: 8500000, devise: "CHF", periode: null, chambres: 5, surface: 450, terrain: 2000, equipements: ["pool", "garden"], enLigne: true },
  { slug: "cologny-demeure", titre: "Demeure", localite: "Cologny", adresse: "1223 Cologny", categorie: "Maison individuelle", transaction: "vente", prix: "Prix sur demande", montant: null, devise: "CHF", periode: null, chambres: 6, surface: 960, terrain: 3000, equipements: ["pool"], enLigne: true },
  { slug: "carouge-appart", titre: "Appartement lumineux", localite: "Carouge", adresse: "1227 Carouge", categorie: "Appartement", transaction: "vente", prix: "CHF 1’700’000.-", montant: 1700000, devise: "CHF", periode: null, chambres: 3, surface: 120, terrain: null, equipements: [], enLigne: true },
  { slug: "geneve-attique", titre: "Attique", localite: "Genève", adresse: "1204 Genève", categorie: "Attique", transaction: "location", prix: "CHF 30’000.-/mois", montant: 30000, devise: "CHF", periode: "mois", chambres: 4, surface: 300, terrain: null, equipements: ["pool"], enLigne: true },
  { slug: "marbella-villa", titre: "Villa", localite: "Marbella", adresse: "Marbella", categorie: "Villa", transaction: "vente", prix: "EUR 2’000’000.-", montant: 2000000, devise: "EUR", periode: null, chambres: 4, surface: 300, terrain: 800, equipements: ["pool"], enLigne: true },
  { slug: "vandoeuvres-cachee", titre: "Maison", localite: "Vandœuvres", adresse: "1253 Vandœuvres", categorie: "Villa", transaction: "vente", prix: "CHF 4’000’000.-", montant: 4000000, devise: "CHF", periode: null, chambres: 5, surface: 300, terrain: 1500, equipements: [], masquee: true },
];
const slugs = (c) => filtrer(A, c).map((a) => a.slug);

test("budget, transaction et devise", () => {
  assert.deepEqual(slugs({ transaction: "vente", budget_max: 9000000 }), ["carouge-appart", "cologny-villa", "cologny-demeure"]);
  assert.deepEqual(slugs({ budget_min: 2000000, budget_max: 3000000, devise: "EUR" }), ["marbella-villa", "cologny-demeure"]);
  assert.deepEqual(slugs({ transaction: "location", budget_max: 35000 }), ["geneve-attique"]);
});

test("chambres, surface, terrain, équipements", () => {
  assert.deepEqual(slugs({ chambres_min: 5 }), ["cologny-villa", "cologny-demeure"]);
  assert.deepEqual(slugs({ surface_min: 400, equipements: ["pool", "garden"] }), ["cologny-villa"]);
  assert.deepEqual(slugs({ terrain_min: 1000, transaction: "vente" }), ["cologny-villa", "cologny-demeure"]);
});

test("communes, types et mots, sans accents ni pluriel ; les masquées jamais", () => {
  assert.deepEqual(slugs({ communes: ["cologny", "Genève"] }), ["geneve-attique", "cologny-villa", "cologny-demeure"]);
  assert.deepEqual(slugs({ categories: ["villas"] }), ["marbella-villa", "cologny-villa"]);
  assert.deepEqual(slugs({ categories: ["maison"] }), ["cologny-demeure"]);
  assert.deepEqual(slugs({ mots: "vue lac" }), ["cologny-villa"]);
  assert.deepEqual(slugs({ communes: ["Vandoeuvres"] }), []);
});

test("un site pas encore redéployé : le prix affiché se lit", () => {
  const anciennes = A.map(({ montant, devise, periode, ...a }) => a);
  assert.deepEqual(filtrer(anciennes, { transaction: "location", budget_max: 35000 }).map((a) => [a.slug, a.montant, a.periode]), [["geneve-attique", 30000, "mois"]]);
});

test("l'outil : une ligne par bien, prix sur demande signalé", async () => {
  globalThis.fetch = async (url) => (String(url).endsWith("/api/gestion/resume") ? Response.json({ annonces: A }) : Response.json({}, { status: 404 }));
  const env = { GESTION_URL: "https://fourseasonsproperties.ch", GESTION_ALIX_CLE: "k".repeat(40) };
  const r = await chercherBiens(env, "gl@fourseasonsgroup.ch", { communes: ["Cologny"] });
  assert.equal(r, [
    "2 bien(s) (slug | titre | type | prix | chiffres) :",
    "cologny-villa | Villa vue lac, Cologny | Villa, à vendre | CHF 8’500’000.- | 5 ch., 450 m², terrain 2000 m²",
    "cologny-demeure | Demeure, Cologny | Maison individuelle, à vendre | prix sur demande | 6 ch., 960 m², terrain 3000 m²",
  ].join("\n"));
  assert.match(await chercherBiens(env, "gl@fourseasonsgroup.ch", { communes: ["Lausanne"] }), /^Aucun bien ne correspond/);
});
