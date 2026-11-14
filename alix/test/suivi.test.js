import { test } from "node:test";
import assert from "node:assert/strict";
import { delaiSuivi, prevenirVisiteur, texteSuivi } from "../src/visiteurs/suivi.js";

const heure = (iso) => Date.parse(iso);

test("six heures plus tard, sauf la nuit : alors 9 h, heure de Genève", () => {
  assert.equal(delaiSuivi(heure("2026-11-14T09:00:00+01:00")), 6 * 3600);
  // 16 h + 6 h = 22 h : repoussé au lendemain 9 h (17 heures).
  assert.equal(delaiSuivi(heure("2026-11-14T16:00:00+01:00")), 17 * 3600);
});

test("le message, dans la langue de la personne, avec le sujet", () => {
  assert.equal(texteSuivi("fr", "la villa MBOL-1E00"), "Greg a bien reçu votre demande concernant la villa MBOL-1E00. Il reviendra vers vous personnellement demain.");
  assert.equal(texteSuivi("en", ""), "Greg has received your request about your enquiry. He will get back to you personally tomorrow.");
});

async function avecFetch(fn) {
  const corps = [];
  const avant = globalThis.fetch;
  globalThis.fetch = async (u, o) => (corps.push(JSON.parse(o.body)), Response.json({ messages: [{ id: "x" }] }));
  try { return { r: await fn(), corps }; } finally { globalThis.fetch = avant; }
}
const ENV = { META_TOKEN: "t", META_NUMERO_ID: "1", GRAPH: "v26.0", MODELE_SUIVI_VISITEUR: "fsp_suivi_visiteur" };

test("dans les 24 heures, un message libre ; au-delà, le modèle Meta", async () => {
  const maintenant = heure("2026-11-14T15:00:00+01:00");
  const dedans = await avecFetch(() => prevenirVisiteur(ENV, { numero: "+447700900123", entrant: maintenant - 3600_000, langue: "en", sujet: "the villa" }, maintenant));
  assert.equal(dedans.r, "libre");
  assert.equal(dedans.corps[0].type, "text");
  const dehors = await avecFetch(() => prevenirVisiteur(ENV, { numero: "+447700900123", entrant: maintenant - 30 * 3600_000, langue: "fr", sujet: "la villa" }, maintenant));
  assert.equal(dehors.r, "modele");
  assert.equal(dehors.corps[0].template.name, "fsp_suivi_visiteur");
  assert.equal(dehors.corps[0].template.language.code, "fr");
});
