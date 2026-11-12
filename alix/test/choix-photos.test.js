// Le choix des photos d'une fiche par Gemini (choix-photos.js) : la
// couverture, puis les plus belles ; l'ordre d'origine s'il ne répond pas.
import { test } from "node:test";
import assert from "node:assert/strict";

import { choisirPhotos, lireChoix } from "../src/choix-photos.js";
import { ficheDuSite } from "../src/fiche/site.js";

// Des « JPEG » distincts : l'en-tête, puis leur numéro.
const photo = (i) => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, i]);
const gemini = (texte, recu) => async (u, o) => (recu?.push(JSON.parse(o.body)), Response.json({ candidates: [{ content: { parts: [{ text: texte }] } }] }));

test("le choix se lit : numéros valides, sans doublon, au plus max", () => {
  assert.deepEqual(lireChoix('{"ordre":[3,1,3,9,2]}', 4, 2), [3, 1]);
  assert.equal(lireChoix('{"ordre":[]}', 4, 2), null);
  assert.equal(lireChoix("pas du JSON", 4, 2), null);
});

test("Gemini voit les photos et rend la couverture d'abord, puis les plus belles", async () => {
  const recu = [];
  const choisies = await choisirPhotos({ GEMINI_API_KEY: "g" }, [photo(1), photo(2), photo(3), Uint8Array.from([1, 2])], { max: 2 }, gemini('{"ordre":[3,1]}', recu));
  assert.deepEqual(choisies.map((o) => o[4]), [3, 1]);
  const parts = recu[0].contents[0].parts;
  assert.match(parts[0].text, /La couverture d'abord/);
  assert.match(parts[0].text, /au plus 2 photos/);
  assert.equal(parts.length, 4, "seules les trois vraies images partent");
});

test("sans clé, ou si Gemini échoue, les premières photos dans leur ordre", async () => {
  const p = [photo(1), photo(2), photo(3)];
  assert.deepEqual((await choisirPhotos({}, p, { max: 2 })).map((o) => o[4]), [1, 2]);
  assert.deepEqual((await choisirPhotos({ GEMINI_API_KEY: "g" }, p, { max: 2 }, async () => new Response("panne", { status: 500 }))).map((o) => o[4]), [1, 2]);
  assert.deepEqual((await choisirPhotos({ GEMINI_API_KEY: "g" }, p, { max: 2 }, gemini('{"ordre":[42]}'))).map((o) => o[4]), [1, 2]);
});

test("la fiche d'une annonce du site : vingt photos regardées, onze choisies ; l'ordre du site si la personne l'a choisi", async () => {
  const lues = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith("/fiche?langue=fr")) return Response.json({ fiche: { titre: "Villa", photos: Array.from({ length: 25 }, (_, i) => `/gestion/images/p${i + 1}.jpg`) } });
    if (u.includes("/gestion/images/p")) {
      const i = Number(/p(\d+)\.jpg/.exec(u)[1]);
      lues.push(i);
      return new Response(photo(i));
    }
    if (u.includes("generativelanguage")) return Response.json({ candidates: [{ content: { parts: [{ text: '{"ordre":[7,2,15]}' }] } }] });
    return Response.json({}, { status: 404 });
  };
  const env = { GESTION_URL: "https://fourseasonsproperties.ch", GESTION_ALIX_CLE: "k", GEMINI_API_KEY: "g" };
  const choisie = await ficheDuSite(env, "gl@x", "villa");
  assert.equal(lues.length, 20);
  assert.deepEqual(choisie.photos.map((o) => o[4]), [7, 2, 15]);
  lues.length = 0;
  const gardee = await ficheDuSite(env, "gl@x", "villa", { garderOrdre: true, photosMax: 4 });
  assert.deepEqual(lues, [1, 2, 3, 4]);
  assert.deepEqual(gardee.photos.map((o) => o[4]), [1, 2, 3, 4]);
});
