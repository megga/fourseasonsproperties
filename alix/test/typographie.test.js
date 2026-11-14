import { test } from "node:test";
import assert from "node:assert/strict";
import { pourWhatsApp, sansArtefacts, sansArtefactsProfond, sansNomDeFamille } from "../src/typographie.js";

test("ni point médian ni tiret long dans ce qu'Alix écrit", () => {
  assert.equal(sansArtefacts("Villa Liora – villa contemporaine"), "Villa Liora, villa contemporaine");
  assert.equal(sansArtefacts("deux maisons — chacune avec sa cuisine —, la villa"), "deux maisons (chacune avec sa cuisine), la villa");
  assert.equal(sansArtefacts("every element—from the cabinetry to the lighting—contributes"), "every element (from the cabinetry to the lighting) contributes");
  assert.equal(sansArtefacts("Arrivée 17:00–20:00"), "Arrivée 17:00-20:00");
  assert.equal(sansArtefacts("Cologny · Villa · 6 chambres"), "Cologny, Villa, 6 chambres");
  assert.equal(sansArtefacts("Rien à changer, ici."), "Rien à changer, ici.");
  assert.equal(sansArtefacts("Ligne une\n— Ligne deux"), "Ligne une\nLigne deux");
});

test("les arguments d'un outil sont nettoyés à toute profondeur", () => {
  const e = sansArtefactsProfond({ slug: "cologny-villa", titre: "A — B", en: { titre: "A — B" }, description: ["x – y"], medias: [3, 4] });
  assert.deepEqual(e, { slug: "cologny-villa", titre: "A, B", en: { titre: "A, B" }, description: ["x, y"], medias: [3, 4] });
});

test("pourWhatsApp : le gras d'une étoile, pas de titre « # », des puces « - », une seule ligne vide", async () => {
  const { pourWhatsApp } = await import("../src/typographie.js");
  assert.equal(pourWhatsApp("## Vos biens\n\n\n**Villa avec vue**, CHF 4’200’000\n• Piscine\n* Jardin"), "*Vos biens*\n\n*Villa avec vue*, CHF 4’200’000\n- Piscine\n- Jardin");
  assert.equal(pourWhatsApp("*Déjà en gras* et _italique_"), "*Déjà en gras* et _italique_");
  assert.equal(pourWhatsApp("Prix : 2 * 3"), "Prix : 2 * 3");
});

test("jamais le nom de famille de Greg dans ce qu'Alix dit en son nom", () => {
  assert.equal(pourWhatsApp("Grégory Lyonnet vous rappellera."), "Greg vous rappellera.");
  assert.equal(sansNomDeFamille("Greg Lyonnet est en visite, M. Lyonnet reviendra."), "Greg est en visite, Greg reviendra.");
  assert.equal(sansNomDeFamille("Le dossier de Gregory LYONNET."), "Le dossier de Greg.");
  assert.equal(sansNomDeFamille("Anna et Grégory Smith"), "Anna et Grégory Smith", "un client prénommé Grégory n'est pas touché");
  assert.equal(sansArtefacts("Cordialement, Grégory Lyonnet"), "Cordialement, Grégory Lyonnet", "la signature d'un courriel que Greg envoie lui-même reste");
});

test("tout ce qui part sur WhatsApp perd le nom de famille de Greg : texte, modèle, légende, liste", async () => {
  const { envoyerTexte, envoyerModele, envoyerDocument } = await import("../src/meta.js");
  const corps = [];
  const avant = globalThis.fetch;
  globalThis.fetch = async (u, o) => (corps.push(o.body), Response.json({}));
  const env = { META_TOKEN: "t", META_NUMERO_ID: "1", GRAPH: "v26.0" };
  try {
    await envoyerTexte(env, "+41790000000", "Grégory Lyonnet vous rappelle.");
    await envoyerModele(env, "+41790000000", "fsp_rappel", "fr", ["Rappel de M. Lyonnet"], "x");
    await envoyerDocument(env, "+41790000000", "id", "fiche.pdf", "De la part de Greg Lyonnet");
  } finally {
    globalThis.fetch = avant;
  }
  assert.equal(corps.length, 3);
  for (const c of corps) assert.doesNotMatch(c, /Lyonnet/);
  assert.match(corps[0], /Greg vous rappelle/);
});

test("la voix ne prononce jamais le nom de famille de Greg", async () => {
  const { aDire } = await import("../src/voix.js");
  assert.equal(aDire("Grégory Lyonnet vous rappelle."), "Greg vous rappelle.");
});
