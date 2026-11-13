// La rédaction des annonces (12.11.2026, après « Annières, Greg, Julien ») :
// Gemini rédige d'après les mots de Greg et ses photos (redaction.js), les
// garde-fous refusent un texte qui nomme l'équipe ou n'est qu'une liste
// (garde.js), et une annonce n'est créée qu'après un brouillon montré et
// accepté au message suivant (brouillon.js).
import { test } from "node:test";
import assert from "node:assert/strict";

import { fautesTextes } from "../src/garde.js";
import { lireRedaction, rediger } from "../src/redaction.js";
import { outilAnnonces } from "../src/annonces.js";
import { journalOutil } from "../src/conversation.js";

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]);
const ENV = {
  ANNONCES_COMPTES: JSON.stringify({ "+41791252627": "gl@fourseasonsgroup.ch" }), GESTION_ALIX_CLE: "k".repeat(40),
  GESTION_URL: "https://fourseasonsproperties.ch", META_TOKEN: "j", META_NUMERO_ID: "N1", GRAPH: "v26.0", GEMINI_API_KEY: "g",
};
const TEXTES = {
  titre: "Maison les pieds dans l'eau à Annières", titre_en: "Waterfront house in Annières",
  accroche: "Une maison de 300 m² au bord du lac, avec huit chambres.", accroche_en: "A 300 m² lakeside house with eight bedrooms.",
  description: "Au bord du lac, la maison s'ouvre sur l'eau.\n\n- Accès direct au lac\n- Huit chambres", description_en: "On the lakeshore, the house opens onto the water.\n\n- Direct lake access\n- Eight bedrooms",
  adresse_en: "1247 Annières, Geneva",
};
const etat = (extra = {}) => ({ compte: "gl@fourseasonsgroup.ch", numero: "+41791252627", medias: [], aConfirmer: null, brouillon: null, derniere: null, tour: 1, ...extra });
const photos = (n) => Array.from({ length: n }, (_, i) => ({ n: i + 1, id: `media-${i + 1}`, genre: "image", type: "image/jpeg" }));

/** Gemini, la gestion et Meta simulés ; `redige` : ce que Gemini rend. */
function reseau(redige = TEXTES) {
  const r = { gemini: [], gestion: [] };
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    if (u.includes("generativelanguage")) {
      r.gemini.push(JSON.parse(o.body));
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(redige) }] } }] });
    }
    if (u.startsWith("https://graph.facebook.com/v26.0/media-")) return Response.json({ url: `https://media.exemple/${u.split("/").pop()}`, file_size: JPEG.length });
    if (u.startsWith("https://media.exemple/") || u.includes("/gestion/images/")) return new Response(JPEG);
    if (u.startsWith("https://graph.facebook.com/")) return u.endsWith("/media") ? Response.json({ id: "pdf" }) : Response.json({});
    if (u.includes("/api/gestion/")) {
      const chemin = u.replace(/^.*\/api\/gestion/, "");
      r.gestion.push({ methode: o.method || "GET", chemin, corps: o.body });
      if (chemin === "/annonces" && o.method === "POST") return Response.json({ annonce: { slug: "corsier-maison" } }, { status: 201 });
      if (chemin.endsWith("/photos")) return Response.json({ photos: 2 }, { status: 201 });
      if (chemin === "/annonces/corsier-annieres" && (o.method || "GET") === "GET") {
        return Response.json({ sha: "s1", annonce: { slug: "corsier-annieres", titre: "Annières, Greg, Julien", localite: "Corsier", categorie: "Maison", transaction: "vente", details: [["Chambres", "8"]], equipements: [], photos: [["a-01.jpg", "x"], ["a-02.jpg", "y"]] } });
      }
      if (chemin === "/annonces/corsier-annieres" && o.method === "PUT") return Response.json({ annonce: { titre: JSON.parse(o.body).champs.titre } });
      return Response.json({ erreur: "introuvable" }, { status: 404 });
    }
    return Response.json({}, { status: 404 });
  };
  return r;
}
const FAITS = { commune: "corsier", categorie: "Maison", transaction: "vente", adresse: "1247 Annières, Genève", prix: { montant: 10000000, devise: "CHF" }, surface: 300, chambres: 8 };

test("garde-fous : « Annières, Greg, Julien » est refusé ; un vrai titre passe", () => {
  const fautes = fautesTextes({ titre: "Annières, Greg, Julien" });
  assert.ok(fautes.some((f) => /nomme « Greg »/.test(f)));
  assert.ok(fautes.some((f) => /liste de mots/.test(f)));
  assert.deepEqual(fautesTextes({ titre: "Villa contemporaine avec vue sur le lac", accroche: "Une villa lumineuse face au Léman." }), []);
  assert.ok(fautesTextes({ accroche: "Fiche PDF pour Julien" }).length >= 2);
  assert.ok(fautesTextes({ titre: "Villa" }).some((f) => /trop court/.test(f)));
});

test("la rédactrice reçoit les faits, les mots du courtier et les photos ; elle rend six textes", async () => {
  const r = reseau();
  const t = await rediger(ENV, { faits: { commune: "corsier" }, notes: "pieds dans l'eau, pour Greg et Julien", photos: [JPEG, Uint8Array.from([1, 2, 3])] });
  assert.equal(t.titre, TEXTES.titre);
  const corps = r.gemini[0];
  assert.match(corps.systemInstruction.parts[0].text, /Jamais le nom d'une personne/);
  assert.match(corps.contents[0].parts[0].text, /pieds dans l'eau/);
  assert.deepEqual(corps.contents[0].parts.slice(1).map((p) => p.inline_data.mime_type), ["image/jpeg"], "seules les vraies images partent");
  assert.throws(() => lireRedaction('{"titre":"x"}'), /incomplète/);
  await assert.rejects(rediger({}, { faits: {} }), /GEMINI_API_KEY/);
});

test("brouillon puis création : rien n'est créé avant le oui, au message suivant", async () => {
  const r = reseau();
  const e = etat({ medias: photos(2) });
  const brouillon = await outilAnnonces(ENV, "preparer_annonce", { ...FAITS, medias: [1, 2], notes: "Une maison pieds dans l'eau à Annières, huit chambres. C'est pour Greg et Julien." }, e);
  assert.match(brouillon, /^Brouillon prêt, rien n'est encore créé/);
  assert.match(brouillon, /Titre : Maison les pieds dans l'eau à Annières/);
  assert.match(brouillon, /CHF 10’000’000, 300 m², 8 chambres, 2 photo\(s\)/);
  assert.equal(r.gestion.length, 0, "rien n'est écrit sur le site");
  assert.equal(r.gemini[0].contents[0].parts.length, 3, "les deux photos sont regardées");
  await assert.rejects(outilAnnonces(ENV, "creer_annonce", {}, e), /pas encore vu le brouillon/);
  e.tour = 2;
  const cree = await outilAnnonces(ENV, "creer_annonce", {}, e);
  assert.match(cree, /Annonce créée, slug corsier-maison, avec 2 photo\(s\)/);
  const champs = JSON.parse(r.gestion[0].corps).champs;
  assert.equal(champs.titre, TEXTES.titre);
  assert.equal(champs.en.adresse, "1247 Annières, Geneva");
  assert.equal(champs.notes, undefined, "les mots du courtier ne vont pas au site");
  assert.equal(e.brouillon, null);
  await assert.rejects(outilAnnonces(ENV, "creer_annonce", {}, e), /aucun brouillon/);
});

test("une rédaction qui nommerait l'équipe est refusée : rien n'est créé", async () => {
  reseau({ ...TEXTES, titre: "Annières, Greg, Julien" });
  const e = etat({ medias: photos(1) });
  await assert.rejects(outilAnnonces(ENV, "preparer_annonce", { ...FAITS, medias: [1] }, e), /nomme « Greg »/);
  assert.equal(e.brouillon, null);
});

test("une correction refait le brouillon sans tout reprendre ; « réécris » refait les textes", async () => {
  const r = reseau();
  const e = etat({ medias: photos(1) });
  await outilAnnonces(ENV, "preparer_annonce", { ...FAITS, medias: [1] }, e);
  e.tour = 2;
  const corrige = await outilAnnonces(ENV, "preparer_annonce", { titre: "Maison au bord du lac à Annières" }, e);
  assert.match(corrige, /Titre : Maison au bord du lac à Annières/);
  assert.match(corrige, /CHF 10’000’000/);
  assert.equal(r.gemini.length, 1, "la correction du titre ne refait pas la rédaction");
  await outilAnnonces(ENV, "preparer_annonce", { rediger: true }, e);
  assert.equal(r.gemini.length, 2);
  await assert.rejects(outilAnnonces(ENV, "preparer_annonce", { categorie: "Villa" }, etat()), /il manque : commune, transaction, adresse, prix/);
});

test("réécrire une annonce en ligne : nouvelle rédaction d'après ses photos, appliquée au oui", async () => {
  const r = reseau();
  const e = etat();
  const propose = await outilAnnonces(ENV, "reecrire_annonce", { slug: "corsier-annieres", notes: "elle est pieds dans l'eau" }, e);
  assert.match(propose, /Nouvelle rédaction proposée pour « Annières, Greg, Julien », Corsier ; rien n'est changé/);
  assert.equal(r.gemini[0].contents[0].parts.length, 3, "ses deux photos sont regardées");
  assert.ok(!r.gestion.some((q) => q.methode === "PUT"));
  await assert.rejects(outilAnnonces(ENV, "confirmer_action", { slug: "corsier-annieres" }, e), /pas encore confirmé/);
  e.tour = 2;
  assert.match(await outilAnnonces(ENV, "confirmer_action", { slug: "corsier-annieres" }, e), /Nouvelle rédaction enregistrée : « Maison les pieds dans l'eau à Annières »/);
  const put = JSON.parse(r.gestion.find((q) => q.methode === "PUT").corps);
  assert.equal(put.sha, "s1");
  assert.deepEqual(put.champs.description, ["Au bord du lac, la maison s'ouvre sur l'eau.", ["liste", ["Accès direct au lac", "Huit chambres"]]]);
  assert.equal(put.champs.en.titre, TEXTES.titre_en);
});

test("une fiche d'un bien hors du site : sans titre dicté, rédigée ; un titre qui nomme l'équipe, refusé", async () => {
  const r = reseau();
  const e = etat({ medias: photos(1) });
  const fait = await outilAnnonces(ENV, "fiche_pdf", { version: "anonyme", langue: "fr", medias: [1], notes: "maison pieds dans l'eau, huit chambres" }, e);
  assert.match(fait, /^Fiche PDF envoyée dans la conversation \(maison-les-pieds-dans-l-eau-a-annieres-anonyme\.pdf/);
  assert.equal(r.gemini.length, 1);
  await assert.rejects(outilAnnonces(ENV, "fiche_pdf", { version: "anonyme", langue: "fr", medias: [1], titre: "Annières, Greg, Julien", description: "Une maison au bord du lac, avec huit chambres." }, e), /nomme « Greg »/);
});

test("le journal d'un outil : raccourci, jamais un mot de passe", () => {
  const j = JSON.parse(journalOutil({ slug: "x", mot_de_passe: "Saphir-Rive-4821", description: "a".repeat(400), prix: { montant: 1 } }));
  assert.equal(j.mot_de_passe, "(masqué)");
  assert.equal(j.description.length, 161);
  assert.deepEqual(j.prix, { montant: 1 });
});

test("Marbella et Dubaï : le quartier est demandé, jamais inventé", async () => {
  const faits = { categorie: "Villa", transaction: "vente", adresse: "Nueva Andalucía, Marbella", prix: { montant: 3000000, devise: "EUR" } };
  await assert.rejects(outilAnnonces(ENV, "preparer_annonce", { ...faits, commune: "marbella", hors_suisse: true }, etat()), /il manque : quartier/);
  await assert.rejects(outilAnnonces(ENV, "preparer_annonce", { ...faits, commune: "Dubaï", hors_suisse: true }, etat()), /il manque : quartier/);
});
