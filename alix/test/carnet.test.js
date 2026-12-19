// Le carnet du marché (src/carnet.js, src/carnet-greg.js) : noter, calculer, analyser, avec la source de chaque chiffre.
import assert from "node:assert/strict";
import { test } from "node:test";

import { Marche, analyse, familleDe, releve, statistiques } from "../src/carnet.js";
import { outilCarnet } from "../src/carnet-greg.js";
import { espace } from "./bouchons/espaces.js";

const JOUR = 24 * 3600_000;

test("un relevé : prix au m² calculé, fourchette, date, famille", () => {
  const v = releve({ nature: "vente", lieu: "Cologny", type: "Villa", devise: "CHF", prix: 9_000_000, surface: 360, date: "2026-09", texte: "vendue en septembre" });
  assert.equal(v.prix_m2, 25000);
  assert.equal(v.famille, "maison");
  assert.equal(new Date(v.date).getUTCMonth(), 8);
  const a = releve({ nature: "avis", lieu: "Cologny", type: "maison", devise: "CHF", prix_m2_bas: 30000, prix_m2_haut: 25000 });
  assert.deepEqual([a.bas, a.haut, a.prix_m2], [25000, 30000, 27500]);
  assert.equal(familleDe("Attique"), "appartement");
  assert.equal(familleDe("Château"), "maison");
});

test("un relevé impossible est refusé, avec la raison", () => {
  // La surface du terrain prise pour l'habitable : CHF 3’600 le m² pour une villa à 9 M sur 2500 m², plausible ; 9 M sur 20 m², non.
  assert.throws(() => releve({ nature: "vente", lieu: "Cologny", type: "villa", devise: "CHF", prix: 9_000_000, surface: 20 }), /CHF 450’000 le m² n'est pas plausible/);
  assert.throws(() => releve({ nature: "vente", lieu: "Cologny", type: "villa", devise: "CHF" }), /il faut un prix au m²/);
  assert.throws(() => releve({ nature: "annonce", lieu: "Cologny", type: "villa", devise: "CHF", prix_m2: 20000 }), /avec son lien/);
  assert.throws(() => releve({ nature: "rumeur", lieu: "Cologny", type: "villa", devise: "CHF", prix_m2: 20000 }), /nature/);
  assert.throws(() => releve({ nature: "vente", lieu: "Cologny", type: "villa", devise: "USD", prix_m2: 20000 }), /devise/);
});

test("statistiques : médiane, quartiles, valeurs hors norme écartées à partir de cinq", () => {
  const s = statistiques([20000, 22000, 24000, 26000, 28000, 95000]);
  assert.equal(s.n, 5);
  assert.equal(s.ecartees, 1);
  assert.equal(s.mediane, 24000);
  assert.deepEqual([s.q1, s.q3, s.min, s.max], [22000, 26000, 20000, 28000]);
  assert.deepEqual(statistiques([95000, 20000]).ecartees, 0, "en deçà de cinq, rien n'est écarté");
});

const r = (x) => ({ id: 1, quartier: null, famille: "maison", devise: "CHF", bas: null, haut: null, texte: null, lien: null, date: Date.now(), ...x });

test("l'analyse sépare les sources, dit les prix demandés, et dit quand c'est trop peu", () => {
  const releves = [
    r({ nature: "vente", lieu: "Cologny", prix_m2: 24000, date: Date.UTC(2026, 9, 3) }),
    r({ nature: "avis", lieu: "Cologny", prix_m2: 27500, bas: 25000, haut: 30000, texte: "les belles villas" }),
    ...[22000, 26000, 27000, 29000, 31000].map((m, i) => r({ id: 10 + i, nature: "annonce", lieu: "Cologny", prix_m2: m, lien: `https://homegate.ch/${i}` })),
    r({ nature: "annonce", lieu: "Cologny", famille: "appartement", prix_m2: 18000, lien: "https://x" }),
    r({ nature: "vente", lieu: "Vandœuvres", prix_m2: 19000 }),
  ];
  const annonces = [{ enLigne: true, transaction: "vente", localite: "Cologny", categorie: "Villa", montant: 8_500_000, surface: 340, devise: "CHF" }];
  const t = analyse({ lieu: "cologny", type: "villa" }, releves, annonces);
  assert.match(t, /^Marché, cologny, maisons \(chiffres calculés : rends-les tels quels/);
  assert.match(t, /- Ventes réalisées, notées par Greg \(du 03\.10\.2026 au 03\.10\.2026\) : 1 relevé, trop peu pour une médiane : CHF 24’000\/m²/);
  assert.match(t, /- Avis de Greg, le .* : de CHF 25’000 à CHF 30’000\/m² \(« les belles villas »\)/);
  assert.match(t, /- Annonces relevées sur les portails, prix demandés et non prix de vente .* : 5 relevés, médiane CHF 27’000\/m², la moitié entre CHF 26’000 et CHF 29’000, de CHF 22’000 à CHF 31’000/);
  assert.match(t, /- Nos biens en ligne, prix demandés : 1 relevé, trop peu pour une médiane : CHF 25’000\/m²/);
  assert.doesNotMatch(t, /18’000|19’000/, "ni les appartements ni Vandœuvres");
});

test("l'analyse : aucune donnée, devises séparées, relevés anciens signalés", () => {
  assert.match(analyse({ lieu: "Anières" }, [], []), /aucun relevé .* avant de dire quoi que ce soit/);
  const t = analyse({ lieu: "Marbella" }, [r({ nature: "vente", lieu: "Marbella", devise: "EUR", prix_m2: 6000, date: Date.now() - 400 * JOUR }), r({ nature: "vente", lieu: "Marbella", devise: "CHF", prix_m2: 6500 })], []);
  assert.match(t, /En EUR :\n- Ventes réalisées[^\n]*EUR 6’000\/m² ; certains datent de plus d'un an/);
  assert.match(t, /En CHF :/);
});

test("le carnet de l'agence : noter, pas de doublon d'annonce, analyser avec nos biens, retirer", async () => {
  const env = { MARCHE: null };
  env.MARCHE = espace(Marche, env);
  const gestion = { annonces: [{ enLigne: true, transaction: "vente", localite: "Cologny", categorie: "Villa", montant: 9_000_000, surface: 360, devise: "CHF" }] };
  const vraiFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json(gestion);
  try {
    const avec = { compte: "gl@fourseasonsgroup.ch", numero: "+41791252627" };
    const dit = await outilCarnet({ ...env, GESTION_URL: "https://x", GESTION_ALIX_CLE: "k".repeat(40) }, "noter_marche", { nature: "avis", lieu: "Cologny", type: "villa", devise: "CHF", prix_m2_bas: 25000, prix_m2_haut: 30000, texte: "les villas" }, avec);
    assert.match(dit, /^Noté \(relevé 1\) : Cologny, maison, de CHF 25’000 à CHF 30’000 le m², avis de Greg\. Confirme en une ligne\.$/);
    const annonce = { nature: "annonce", lieu: "Cologny", type: "villa", devise: "CHF", prix: 12_000_000, surface: 400, lien: "https://homegate.ch/1" };
    await outilCarnet(env, "noter_marche", annonce, avec);
    assert.match(await outilCarnet(env, "noter_marche", { ...annonce, prix: 11_000_000 }, avec), /^Mis à jour \(relevé 2\)/);
    const liste = await outilCarnet(env, "releves_marche", { lieu: "cologny" }, avec);
    assert.match(liste, /2\. \[annonce, .*\] Cologny, maison : CHF 27’500\/m² \(400 m²\), https:\/\/homegate\.ch\/1/);
    assert.match(await outilCarnet({ ...env, GESTION_URL: "https://x", GESTION_ALIX_CLE: "k".repeat(40) }, "analyser_marche", { lieu: "Cologny" }, avec), /Nos biens en ligne, prix demandés : 1 relevé, trop peu pour une médiane : CHF 25’000\/m²/);
    assert.match(await outilCarnet(env, "retirer_releve", { numero: 1 }, avec), /^Relevé retiré : 1\./);
    await assert.rejects(outilCarnet(env, "retirer_releve", { numero: 1 }, avec), /pas de relevé 1/);
    // Un autre numéro de la même agence lit le même carnet.
    assert.match(await outilCarnet(env, "releves_marche", {}, { ...avec, numero: "+41790001111" }), /^2\. \[annonce/);
  } finally {
    globalThis.fetch = vraiFetch;
  }
});
