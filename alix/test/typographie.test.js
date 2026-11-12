import { test } from "node:test";
import assert from "node:assert/strict";
import { sansArtefacts, sansArtefactsProfond } from "../src/typographie.js";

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
