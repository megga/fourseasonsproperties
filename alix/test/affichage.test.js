import { test } from "node:test";
import assert from "node:assert/strict";
import { REGLE_AFFICHAGE, bloc, blocs, phrase } from "../src/affichage.js";
import { CONSIGNES_ANNONCES } from "../src/annonces.js";
import { CONSIGNES_VISITEUR } from "../src/visiteurs/conversation.js";
import { CONSIGNES_PARTENAIRE } from "../src/partenaires/conversation.js";

test("la règle d'affichage stricte est dans les consignes de Greg, des visiteurs et des partenaires", () => {
  for (const c of [CONSIGNES_ANNONCES, CONSIGNES_VISITEUR, CONSIGNES_PARTENAIRE]) assert.ok(c.includes(REGLE_AFFICHAGE));
  assert.match(REGLE_AFFICHAGE, /règle stricte, jamais d'exception/);
  assert.match(REGLE_AFFICHAGE, /un bloc par bien/);
  assert.doesNotMatch(REGLE_AFFICHAGE, /[—–·]/);
});

test("un bloc : son titre en gras, ses lignes, rien s'il est vide ; les blocs séparés d'une seule ligne vide", () => {
  assert.equal(bloc("Recherche", "Villa à Cologny."), "*Recherche*\nVilla à Cologny.");
  assert.equal(bloc("Biens", ["- A", "", "- B"]), "*Biens*\n- A\n- B");
  assert.equal(bloc("Vide", ["", null]), "");
  assert.equal(blocs("*Titre*", "", bloc("Recherche", "Une villa."), "Que puis-je faire ?"), "*Titre*\n\n*Recherche*\nUne villa.\n\nQue puis-je faire ?");
});

test("une phrase : majuscule au début, point à la fin, même après une parenthèse", () => {
  assert.equal(phrase("une maison à vendre, Cologny"), "Une maison à vendre, Cologny.");
  assert.equal(phrase("toujours la fiche partenaire (sans prix, anonyme)"), "Toujours la fiche partenaire (sans prix, anonyme).");
  assert.equal(phrase("Déjà finie."), "Déjà finie.");
  assert.equal(phrase(""), "");
});

test("Greg est tutoyé : règle absolue en tête des consignes et rappel à chaque tour", async () => {
  const { contexteAnnonces } = await import("../src/annonces.js");
  assert.match(CONSIGNES_ANNONCES.slice(0, 600), /TUTOIEMENT, RÈGLE ABSOLUE/);
  assert.match(CONSIGNES_ANNONCES, /Les anciens messages de la conversation le vouvoient : c'est fini, ne les imite pas/);
  const ctx = contexteAnnonces({ compte: "gl@x.ch", medias: [] }, Date.parse("2026-11-14T10:00:00Z"), () => "14 novembre");
  assert.match(ctx, /Rappel : tu le tutoies, même si l'historique le vouvoie\./);
});

test("la vue sur le lac devient un critère de recherche, transmis à la vitrine", async () => {
  const { criteresDe, parametresVitrine } = await import("../src/partenaires/vitrine.js");
  const c = criteresDe({ type: "appartement", communes: ["Cologny"], vue_lac: true });
  assert.equal(c.vueLac, true);
  assert.equal(parametresVitrine(c).vue, "lac");
  assert.equal(parametresVitrine(criteresDe({ communes: ["Cologny"] })).vue, undefined);
});

test("le choix des photos lit une réponse coupée au lieu de l'abandonner", async () => {
  const { lireChoix } = await import("../src/choix-photos.js");
  assert.deepEqual(lireChoix('{"ordre": [4, 1, 7', 10, 11), [4, 1, 7]);
  assert.deepEqual(lireChoix('{"ordre": [2, 3]}', 10, 11), [2, 3]);
  assert.equal(lireChoix("rien", 10, 11), null);
});
