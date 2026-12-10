import { test } from "node:test";
import assert from "node:assert/strict";
import { recevoir } from "../src/entree.js";

// Une vraie image PNG de 1 × 1 pixel : pdf-lib la lit comme une photo.
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
const CLE = "k".repeat(40);
const ENV = (extra = {}) => ({
  GESTION_ALIX_CLE: CLE, GESTION_URL: "https://gestion.test",
  ANNONCES_COMPTES: JSON.stringify({ "+41791252627": "gl@fourseasonsgroup.ch", "+41790000001": "julien@example.ch" }), ...extra,
});
const FICHE = {
  langue: "fr", titre: "Villa à Cologny", adresse: "Cologny", confidentiel: null, prix: "Prix sur demande", accroche: "Vue lac.",
  description: ["Une belle villa."], chiffres: [{ libelle: "Chambres", valeur: "6" }], details: [["Type", "Villa"]], equipements: ["Piscine"],
  reference: "G8LR-2DW8", photos: ["/images/a.png"], contact: { nom: "Grégory", fonction: "Fondateur", email: "gl@fourseasonsgroup.ch", telephone: "" },
};
const demander = (corps, env = ENV(), cle = CLE, methode = "POST") =>
  recevoir(new Request("https://fourseasons-alix/fiche-pdf", { method: methode, headers: { authorization: `Bearer ${cle}`, "content-type": "application/json" }, body: methode === "POST" ? JSON.stringify(corps) : undefined }), env);

async function avecGestion(f, essai) {
  const vrai = globalThis.fetch;
  const appels = [];
  globalThis.fetch = async (url, init) => { appels.push([String(url), init]); return f(String(url), init); };
  try { return await essai(appels); } finally { globalThis.fetch = vrai; }
}
const gestionFactice = (url) => url.includes("/fiche") ? Response.json({ fiche: structuredClone(FICHE) }) : new Response(PNG);

test("la route refuse sans la clé, hors POST et sur un slug douteux", async () => {
  assert.equal((await demander({ slug: "villa" }, ENV(), "autre")).status, 401);
  assert.equal((await demander(null, ENV(), CLE, "GET")).status, 405);
  assert.equal((await demander({ slug: "../x" })).status, 400);
  assert.equal((await demander({ slug: "villa" }, ENV({ GESTION_ALIX_CLE: "court" }))).status, 401);
});

test("la route renvoie un vrai PDF en pièce jointe, au compte du courtier qui télécharge", async () => {
  await avecGestion(gestionFactice, async (appels) => {
    const r = await demander({ slug: "geneve-villa", compte: "Julien@example.ch", langue: "fr", version: "marque" });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "application/pdf");
    assert.match(r.headers.get("content-disposition"), /attachment; filename="villa-a-cologny\.pdf"/);
    const octets = new Uint8Array(await r.arrayBuffer());
    assert.equal(String.fromCharCode(...octets.slice(0, 5)), "%PDF-");
    assert.ok(appels.every(([, i]) => i.headers["x-gestion-compte"] === "julien@example.ch"));
  });
});

test("un compte inconnu retombe sur le premier, la version anonyme retire le contact, l'anglais se nomme -en", async () => {
  await avecGestion(gestionFactice, async (appels) => {
    const r = await demander({ slug: "geneve-villa", compte: "intrus@x.ch", langue: "en", version: "anonyme" });
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-disposition"), /villa-a-cologny-en\.pdf/);
    assert.ok(appels.every(([, i]) => i.headers["x-gestion-compte"] === "gl@fourseasonsgroup.ch"));
  });
});

test("une annonce inconnue répond 404, une panne de la gestion 500", async () => {
  await avecGestion(() => Response.json({ erreur: "Annonce introuvable." }, { status: 404 }), async () => {
    assert.equal((await demander({ slug: "absente" })).status, 404);
  });
  await avecGestion(() => new Response("boum", { status: 500 }), async () => {
    assert.equal((await demander({ slug: "villa" })).status, 500);
  });
});
