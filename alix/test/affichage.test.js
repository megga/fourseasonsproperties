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
