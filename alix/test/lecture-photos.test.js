import { test } from "node:test";
import assert from "node:assert/strict";
import { lireLecture, lirePhotos } from "../src/lecture-photos.js";
import { decrireMedia } from "../src/annonces.js";

test("la lecture rendue par Gemini : une ligne par photo, sinon rien", () => {
  assert.deepEqual(lireLecture('{"photos":["Séjour, vue sur le lac","Cuisine neuve"]}', 2), ["Séjour, vue sur le lac", "Cuisine neuve"]);
  assert.equal(lireLecture('{"photos":["Séjour"]}', 2), null);
  assert.equal(lireLecture("illisible", 1), null);
});

test("Alix lit ce qu'on voit sur les photos de Greg, et le dit dans le message reçu", async () => {
  const avant = globalThis.fetch;
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.startsWith("https://graph.facebook.com/")) return Response.json({ url: "https://media.exemple/p", file_size: jpeg.length });
    if (u === "https://media.exemple/p") return new Response(jpeg);
    return Response.json({});
  };
  const envoi = async () => Response.json({ candidates: [{ content: { parts: [{ text: '{"photos":["Séjour lumineux, vue sur le lac","Façade, jardin et piscine"]}' }] } }] });
  try {
    const medias = [{ id: "a", genre: "image" }, { id: "b", genre: "image" }, { id: "c", genre: "video" }];
    await lirePhotos({ GEMINI_API_KEY: "g", META_TOKEN: "t", GRAPH: "v26.0" }, medias, envoi);
    assert.equal(medias[0].lecture, "Séjour lumineux, vue sur le lac");
    assert.equal(medias[2].lecture, undefined, "une vidéo n'est pas lue");
    assert.equal(decrireMedia({ ...medias[0], n: 1 }), "[Photo reçue : média 1, on y voit : Séjour lumineux, vue sur le lac]");
  } finally {
    globalThis.fetch = avant;
  }
});

test("sans clé Gemini, rien ne change", async () => {
  const medias = [{ id: "a", genre: "image" }];
  await lirePhotos({}, medias, async () => { throw new Error("ne doit pas être appelé"); });
  assert.equal(medias[0].lecture, undefined);
  assert.equal(decrireMedia({ ...medias[0], n: 1 }), "[Photo reçue : média 1]");
});
