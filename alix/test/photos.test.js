import { test } from "node:test";
import assert from "node:assert/strict";
import { listePhotos } from "../src/photos.js";
import { outilAnnonces } from "../src/annonces.js";

const ENV = { GESTION_ALIX_CLE: "k".repeat(40), GESTION_URL: "https://fourseasonsproperties.ch" };
const PHOTOS = [["a.jpg", "La façade"], ["b.jpg", "Le salon"], ["c.jpg", "La piscine"], ["d.jpg", "Le jardin"]];
const etat = { compte: "gl@fourseasonsgroup.ch", medias: [], tour: 1 };

function reseau(photos = PHOTOS) {
  const envois = [];
  globalThis.fetch = async (url, o = {}) => {
    const chemin = String(url).replace("https://fourseasonsproperties.ch/api/gestion", "");
    if (chemin === "/annonces/villa" && (o.method || "GET") === "GET") {
      return Response.json({ sha: "s", annonce: { slug: "villa", titre: "Villa", localite: "Cologny", photos, en: {}, description: [] } });
    }
    if (chemin === "/annonces/villa/photos" && o.method === "PUT") {
      envois.push(JSON.parse(o.body));
      return Response.json({ photos: JSON.parse(o.body).photos.length });
    }
    return Response.json({ erreur: "Introuvable." }, { status: 404 });
  };
  return envois;
}
const outil = (nom, e) => outilAnnonces(ENV, nom, { slug: "villa", ...e }, etat);

test("voir_annonce numérote les photos, la 1 en couverture", async () => {
  reseau();
  const r = await outil("voir_annonce", {});
  assert.match(r, /Photos \(4, la 1 en couverture\) :\n1\. La façade\n2\. Le salon\n3\. La piscine\n4\. Le jardin/);
  assert.equal(listePhotos([]), "Photos : aucune (pas encore en ligne)");
});

test("« mets la troisième en couverture » : elle passe en tête, les autres gardent leur ordre", async () => {
  const envois = reseau();
  assert.match(await outil("couverture_photo", { numero: 3 }), /Photo 3 mise en couverture/);
  assert.deepEqual(envois[0], { avant: ["a.jpg", "b.jpg", "c.jpg", "d.jpg"], photos: ["c.jpg", "a.jpg", "b.jpg", "d.jpg"] });
  assert.match(await outil("couverture_photo", { numero: 1 }), /déjà la couverture/);
  assert.equal(envois.length, 1);
  await assert.rejects(outil("couverture_photo", { numero: 7 }), /pas de photo 7 : l'annonce en a 4/);
});

test("« supprime la dernière » ; jamais toutes", async () => {
  const envois = reseau();
  assert.match(await outil("retirer_photos", { numeros: [4] }), /1 photo\(s\) retirée\(s\) \(4\).*il en reste 3/);
  assert.deepEqual(envois[0].photos, ["a.jpg", "b.jpg", "c.jpg"]);
  assert.match(await outil("retirer_photos", { numeros: [1, 3] }), /la suivante devient la couverture/);
  assert.deepEqual(envois[1].photos, ["b.jpg", "d.jpg"]);
  await assert.rejects(outil("retirer_photos", { numeros: [1, 2, 3, 4] }), /au moins une photo/);
  await assert.rejects(outil("retirer_photos", { numeros: [2, 2] }), /deux fois/);
  assert.equal(envois.length, 2);
});

test("remettre dans l'ordre : toutes les photos, chacune une fois", async () => {
  const envois = reseau();
  await outil("ordonner_photos", { ordre: [4, 3, 2, 1] });
  assert.deepEqual(envois[0].photos, ["d.jpg", "c.jpg", "b.jpg", "a.jpg"]);
  await assert.rejects(outil("ordonner_photos", { ordre: [2, 1] }), /il en manque/);
  await assert.rejects(outil("ordonner_photos", { ordre: [1, 0, 2, 3] }), /pas de photo 0/);
  assert.equal(envois.length, 1);
});

test("une erreur de la gestion (photos changées entre-temps) remonte à Alix", async () => {
  reseau();
  globalThis.fetch = (f => async (url, o = {}) => (o.method === "PUT" ? Response.json({ erreur: "Les photos de l'annonce ont changé entre-temps : relisez-les." }, { status: 409 }) : f(url, o)))(globalThis.fetch);
  await assert.rejects(outil("couverture_photo", { numero: 2 }), /changé entre-temps/);
});
