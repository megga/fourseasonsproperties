// Le carrousel des biens (src/carrousel.js) : une carte par bien, la photo par
// un lien signé que le site accepte, jamais dans un vocal ni pour un seul bien.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

import { OUTIL_CARROUSEL, outilCarrousel, texteCarte } from "../src/carrousel.js";

const CLE = "k".repeat(40);
const ENV = { GESTION_ALIX_CLE: CLE, GESTION_URL: "https://fourseasonsproperties.ch", META_TOKEN: "jeton", META_NUMERO_ID: "N1", GRAPH: "v26.0" };
const BIENS = [
  { slug: "cologny-villa", titre: "Villa avec vue", localite: "Cologny", prix: "CHF 4’200’000.-", chambres: 5, surface: 420, enLigne: true, couverture: "cologny-card.jpg" },
  { slug: "vandoeuvres-demeure", titre: "Demeure de maître", localite: "Vandœuvres", prix: "Prix sur demande", chambres: 6, surface: 735, enLigne: true, couverture: "vandoeuvres-01.jpg" },
  { slug: "cologny-masquee", titre: "Masquée", localite: "Cologny", prix: "CHF 1", enLigne: true, masquee: true, couverture: "m.jpg" },
  { slug: "cologny-sans-photo", titre: "Sans photo", localite: "Cologny", prix: "CHF 1", enLigne: false, couverture: null },
];

function reseau() {
  const envoyes = [];
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    if (u.endsWith("/api/gestion/resume")) return Response.json({ annonces: BIENS });
    if (u.startsWith("https://graph.facebook.com/")) return (envoyes.push(JSON.parse(o.body)), Response.json({}));
    return Response.json({}, { status: 404 });
  };
  return envoyes;
}
const etat = (extra = {}) => ({ compte: "gl@fourseasonsgroup.ch", numero: "+41791252627", ...extra });

test("montrer_biens : une carte par bien en ligne, photo signée, texte et bouton vers la fiche", async () => {
  const envoyes = reseau();
  const r = await outilCarrousel(ENV, "montrer_biens", { slugs: ["cologny-villa", "vandoeuvres-demeure", "cologny-masquee", "cologny-sans-photo"], introduction: "Vos biens autour de Cologny" }, etat());
  assert.match(r, /^2 carte\(s\) envoyée\(s\) ; écartés \(pas en ligne, masqués ou sans photo\) : cologny-masquee, cologny-sans-photo/);
  const [m] = envoyes;
  assert.equal(m.type, "interactive");
  assert.equal(m.interactive.type, "carousel");
  assert.equal(m.interactive.body.text, "Vos biens autour de Cologny");
  const [c0, c1] = m.interactive.action.cards;
  assert.equal(c0.card_index, 0);
  assert.equal(c1.card_index, 1);
  assert.equal(c0.body.text, "Villa avec vue\nCologny, CHF 4’200’000.-\n5 chambres, 420 m²");
  assert.deepEqual(c0.action, { name: "cta_url", parameters: { display_text: "Voir la fiche", url: "https://fourseasonsproperties.ch/property/cologny-villa" } });
  // La photo : le lien signé que le site accepte (genre « photo », ce fichier, une heure au plus).
  const [, fichier, fin, signature] = /^https:\/\/fourseasonsproperties\.ch\/images\/([^?]+)\?jeton=(\d+)\.([0-9a-f]{64})$/.exec(c0.header.image.link);
  assert.equal(fichier, "cologny-card.jpg");
  assert.ok(Number(fin) - Date.now() / 1000 <= 3600);
  assert.equal(signature, createHmac("sha256", CLE).update(`photo:${fichier}:${fin}`).digest("hex"));
});

test("pas de cartes dans un vocal, ni pour un seul bien, ni pour un autre outil", async () => {
  const envoyes = reseau();
  assert.match(await outilCarrousel(ENV, "montrer_biens", { slugs: ["cologny-villa", "vandoeuvres-demeure"], introduction: "x" }, etat({ vocalSeul: true })), /Pas de cartes dans une réponse vocale/);
  assert.match(await outilCarrousel(ENV, "montrer_biens", { slugs: ["cologny-villa", "cologny-villa"], introduction: "x" }, etat()), /Un seul bien/);
  assert.match(await outilCarrousel(ENV, "montrer_biens", { slugs: ["cologny-villa", "cologny-masquee"], introduction: "x" }, etat()), /Pas assez de biens en ligne/);
  assert.equal(await outilCarrousel(ENV, "voir_annonce", {}, etat()), null);
  assert.equal(envoyes.length, 0);
  assert.equal(OUTIL_CARROUSEL.parameters.properties.slugs.maxItems, 10);
});

test("le texte d'une carte : trois lignes au plus, 160 caractères, sans tiret long", () => {
  const t = texteCarte({ titre: "Villa — rare, avec vue sur le lac et le Jet d'eau depuis chacune des pièces de vie principales", localite: "Cologny", prix: "Prix sur demande", chambres: 1 });
  assert.ok(t.length <= 160 && t.split("\n").length <= 3);
  assert.doesNotMatch(t, /[—–]/);
  assert.match(t, /\n1 chambre$/);
});
